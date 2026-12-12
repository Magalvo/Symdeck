import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { expectFieldHelp } from "@/components/field-help/expect-field-help";
import { InterfaceLanguageProvider } from "@/components/interface-language";

const push = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

const { AcceptForm } = await import("./accept-form");

const TOKEN = "T".repeat(43);
const replaceState = vi.fn();
const fetchMock = vi.fn<typeof fetch>();
const password = "a long enough password";

/** A `200` as the contract describes it: the person, signed in. */
const ACCEPTED = {
  id: "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f",
  kind: "human",
  name: "Grace",
  email: "grace@example.com",
  role: "member",
  signedIn: true,
};

function setAddress(hash: string) {
  Object.defineProperty(window, "location", {
    value: { hash, pathname: "/accept", search: "" },
    writable: true,
  });
}

function problem(
  status: number,
  body: Record<string, unknown> = {},
  headers: Record<string, string> = {},
) {
  return new Response(
    JSON.stringify({
      type: "about:blank",
      title: "Problem",
      status,
      code: "invalid_link",
      detail: "A problem.",
      requestId: "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f",
      ...body,
    }),
    { status, headers: { "Content-Type": "application/problem+json", ...headers } },
  );
}

async function fillAndSubmit(confirmation = password) {
  const user = userEvent.setup();
  render(<AcceptForm />);
  await user.type(await screen.findByLabelText("Password"), password);
  await user.type(screen.getByLabelText("Confirm password"), confirmation);
  await user.click(screen.getByRole("button", { name: "Set password" }));
}

describe("AcceptForm", () => {
  beforeEach(() => {
    push.mockReset();
    refresh.mockReset();
    replaceState.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(window.history, "replaceState").mockImplementation(replaceState);
    setAddress(`#${TOKEN}`);
  });

  it("reads the token from the address fragment and removes the fragment at once", async () => {
    render(<AcceptForm />);

    expect(await screen.findByLabelText("Password")).toBeInTheDocument();
    expect(replaceState).toHaveBeenCalledWith(null, "", "/accept");
  });

  it("says the link is not valid, with no form, when there is no token", async () => {
    setAddress("");

    render(<AcceptForm />);

    expect(await screen.findByText("This link is not valid.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  });

  it("tells the person they will be signed out everywhere else", async () => {
    render(<AcceptForm />);

    expect(await screen.findByText("You will be signed out everywhere else.")).toBeInTheDocument();
  });

  it("sends nothing when the confirmation does not match", async () => {
    await fillAndSubmit("something else entirely");

    expect(screen.getByText("The passwords do not match.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts the token and the password only, then goes to the app and refreshes", async () => {
    fetchMock.mockResolvedValue(Response.json(ACCEPTED, { status: 200 }));

    await fillAndSubmit();

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/");
    });
    expect(refresh).toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/v1/account-links/accept");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(typeof init?.body === "string" ? init.body : "{}")).toEqual({
      token: TOKEN,
      password,
    });
  });

  it("goes to the sign-in page with a notice when the password is set but no session was made (WS-057)", async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        {
          id: "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f",
          kind: "human",
          name: "Grace",
          email: "grace@example.com",
          role: "member",
          signedIn: false,
        },
        { status: 200 },
      ),
    );

    await fillAndSubmit();

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/sign-in?notice=password-set");
    });
  });

  it("explains a refused link on a 404, and that a password just set may already work (WS-057)", async () => {
    fetchMock.mockResolvedValueOnce(problem(404));
    await fillAndSubmit();
    expect(
      await screen.findByText(
        "This link is no longer valid. If you just set your password with it, sign in with that password; otherwise ask an administrator for a new one.",
      ),
    ).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows the page's sentence for the password's field error of a 400, not the wire's (WS-180)", async () => {
    fetchMock.mockResolvedValueOnce(
      problem(400, {
        code: "invalid_request",
        errors: [{ path: "password", message: "Must be at least 12 characters" }],
      }),
    );

    await fillAndSubmit();

    expect(await screen.findByText("Use 12 to 128 characters.")).toBeInTheDocument();
    expect(screen.queryByText("Must be at least 12 characters")).not.toBeInTheDocument();
  });

  it("says how long to wait on a 429", async () => {
    fetchMock.mockResolvedValueOnce(
      problem(429, { code: "rate_limited" }, { "Retry-After": "540" }),
    );
    await fillAndSubmit();
    expect(
      await screen.findByText("Too many attempts. Try again in 9 minutes."),
    ).toBeInTheDocument();
  });

  it("names a refusal with a Problem code in words (WS-239)", async () => {
    fetchMock.mockResolvedValueOnce(problem(403, { code: "forbidden" }));
    await fillAndSubmit();
    expect(await screen.findByRole("alert")).toHaveTextContent("You are not allowed to do this.");
    expect(push).not.toHaveBeenCalled();
  });

  it.each([
    ["a server error", () => Promise.resolve(problem(500, { code: "internal_error" }))],
    ["a network error", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("says the password may already be set on %s (WS-057)", async (_case, respond) => {
    fetchMock.mockImplementationOnce(respond);

    await fillAndSubmit();

    expect(
      await screen.findByText(
        "We could not confirm the change. Your password may already be set: try signing in with it. If that does not work, ask an administrator for a new link.",
      ),
    ).toBeInTheDocument();
  });

  it("disables the button while sending", async () => {
    fetchMock.mockReturnValue(new Promise<Response>(() => undefined));

    await fillAndSubmit();

    expect(screen.getByRole("button", { name: /Setting password/ })).toBeDisabled();
  });

  // WS-151 test 4: help next to the password only.
  it("has help next to the password only, and sends the same with its box open (WS-151)", async () => {
    fetchMock.mockResolvedValue(Response.json(ACCEPTED, { status: 200 }));
    const user = userEvent.setup();
    const { container } = render(<AcceptForm />);
    await screen.findByLabelText("Password");

    expectFieldHelp(container, [["Password", "password"]]);
    await user.click(screen.getByRole("button", { name: "About password" }));
    await user.type(screen.getByLabelText("Password"), password);
    await user.type(screen.getByLabelText("Confirm password"), password);
    await user.click(screen.getByRole("button", { name: "Set password" }));

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/");
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(JSON.parse(typeof init?.body === "string" ? init.body : "{}")).toEqual({
      token: TOKEN,
      password,
    });
  });
});

describe("AcceptForm in Português (WS-180)", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(window.history, "replaceState").mockImplementation(replaceState);
  });

  function renderInPortuguese() {
    render(
      <InterfaceLanguageProvider language="pt-PT">
        <AcceptForm />
      </InterfaceLanguageProvider>,
    );
  }

  it("says the link is not valid", async () => {
    setAddress("");

    renderInPortuguese();

    expect(await screen.findByText("Esta ligação não é válida.")).toBeInTheDocument();
  });

  it("says the password's field error in the catalog's Portuguese", async () => {
    setAddress(`#${TOKEN}`);
    fetchMock.mockResolvedValueOnce(
      problem(400, {
        code: "invalid_request",
        errors: [{ path: "password", message: "Must be at least 12 characters" }],
      }),
    );
    const user = userEvent.setup();
    renderInPortuguese();

    await user.type(await screen.findByLabelText("Palavra-passe"), password);
    await user.type(screen.getByLabelText("Confirmar palavra-passe"), password);
    await user.click(screen.getByRole("button", { name: "Definir palavra-passe" }));

    expect(await screen.findByText("Use entre 12 e 128 carateres.")).toBeInTheDocument();
    expect(
      screen.getByText("A sessão será terminada em todos os outros locais."),
    ).toBeInTheDocument();
  });
});
