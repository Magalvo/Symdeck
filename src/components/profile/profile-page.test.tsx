import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}));

const { ProfilePage } = await import("./profile-page");
const { InterfaceLanguageProvider } = await import("@/components/interface-language");

const fetchMock = vi.fn<typeof fetch>();
const CURRENT = "my current password";
const NEXT = "a brand new password";

/** A `200` of `PATCH /api/v1/me` as the contract describes it. */
const ME = {
  id: "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f",
  kind: "human",
  name: "Grace",
  email: "grace@example.com",
  role: "member",
  permissions: [],
  projectIds: null,
  interfaceLanguage: "en",
};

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
      code: status === 429 ? "rate_limited" : "invalid_request",
      detail: "A problem.",
      requestId: "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f",
      ...body,
    }),
    { status, headers: { "Content-Type": "application/problem+json", ...headers } },
  );
}

function renderPage() {
  render(<ProfilePage name="Ada Lovelace" email="ada@example.com" />);
  return userEvent.setup();
}

function bodyOf(call: Parameters<typeof fetch> | undefined): unknown {
  const body = call?.[1]?.body;
  if (typeof body !== "string") throw new Error("expected a JSON string body");
  return JSON.parse(body);
}

async function changePassword(user: ReturnType<typeof userEvent.setup>, confirmation = NEXT) {
  await user.type(screen.getByLabelText("Current password"), CURRENT);
  await user.type(screen.getByLabelText("New password"), NEXT);
  await user.type(screen.getByLabelText("Confirm new password"), confirmation);
  await user.click(screen.getByRole("button", { name: "Change password" }));
}

describe("ProfilePage: name", () => {
  beforeEach(() => {
    refresh.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("is prefilled, and shows the email as something that cannot be changed", () => {
    renderPage();

    expect(screen.getByLabelText("Name")).toHaveValue("Ada Lovelace");
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    expect(screen.getByText("Your email cannot be changed.")).toBeInTheDocument();
  });

  it("sends only the name with PATCH /api/v1/me, says it is saved and refreshes the shell", async () => {
    fetchMock.mockResolvedValue(Response.json(ME));
    const user = renderPage();

    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Ada King");
    await user.click(screen.getByRole("button", { name: "Save name" }));

    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/v1/me");
    expect(init?.method).toBe("PATCH");
    expect(bodyOf(fetchMock.mock.calls[0])).toEqual({ name: "Ada King" });
  });

  it("shows the page's own sentence for the field error of a 400, not the wire's message", async () => {
    fetchMock.mockResolvedValue(
      problem(400, { errors: [{ path: "name", message: "Too long, at most 100." }] }),
    );
    const user = renderPage();

    await user.click(screen.getByRole("button", { name: "Save name" }));

    expect(await screen.findByText("Use 1 to 100 characters.")).toBeInTheDocument();
    expect(screen.queryByText("Too long, at most 100.")).not.toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("names a refused save in words (WS-239)", async () => {
    fetchMock.mockResolvedValue(problem(403, { code: "forbidden" }));
    const user = renderPage();

    await user.click(screen.getByRole("button", { name: "Save name" }));

    expect(await screen.findByText("You are not allowed to do this.")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("disables its button while the request is in flight", async () => {
    let resolve: (response: Response) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
    const user = renderPage();

    await user.click(screen.getByRole("button", { name: "Save name" }));

    expect(screen.getByRole("button", { name: "Save name" })).toBeDisabled();
    resolve(Response.json(ME));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Save name" })).toBeEnabled();
    });
  });
});

describe("ProfilePage: password", () => {
  beforeEach(() => {
    refresh.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("sends nothing when the confirmation does not match", async () => {
    const user = renderPage();

    await changePassword(user, "something else entirely");

    expect(screen.getByText("The new passwords do not match.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts only the current and new password, then clears the fields and confirms", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    const user = renderPage();

    await changePassword(user);

    expect(
      await screen.findByText("Password changed. You were signed out on your other devices."),
    ).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/v1/me/password");
    expect(init?.method).toBe("POST");
    expect(bodyOf(fetchMock.mock.calls[0])).toEqual({
      currentPassword: CURRENT,
      newPassword: NEXT,
    });
    expect(screen.getByLabelText("Current password")).toHaveValue("");
    expect(screen.getByLabelText("New password")).toHaveValue("");
    expect(screen.getByLabelText("Confirm new password")).toHaveValue("");
  });

  it("shows a wrong current password next to its field", async () => {
    fetchMock.mockResolvedValue(
      problem(400, {
        errors: [{ path: "currentPassword", message: "Wire wording." }],
      }),
    );
    const user = renderPage();

    await changePassword(user);

    expect(await screen.findByText("Is not your current password.")).toBeInTheDocument();
  });

  it("says how long to wait after a 429", async () => {
    fetchMock.mockResolvedValue(problem(429, {}, { "Retry-After": "120" }));
    const user = renderPage();

    await changePassword(user);

    expect(
      await screen.findByText("Too many attempts. Try again in 2 minutes."),
    ).toBeInTheDocument();
  });

  it("shows a generic message for anything else", async () => {
    fetchMock.mockResolvedValue(problem(500));
    const user = renderPage();

    await changePassword(user);

    expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();
  });

  it("names a refused change in words (WS-239)", async () => {
    fetchMock.mockResolvedValue(problem(403, { code: "forbidden" }));
    const user = renderPage();

    await changePassword(user);

    expect(await screen.findByText("You are not allowed to do this.")).toBeInTheDocument();
  });
});

describe("ProfilePage: interface language (WS-179)", () => {
  beforeEach(() => {
    refresh.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    document.documentElement.lang = "en";
  });

  function renderWithLanguage() {
    render(
      <InterfaceLanguageProvider language="en">
        <ProfilePage name="Ada Lovelace" email="ada@example.com" />
      </InterfaceLanguageProvider>,
    );
    return userEvent.setup();
  }

  it("offers English and Português, each named in its own language, with English chosen", () => {
    renderWithLanguage();

    const group = screen.getByRole("radiogroup", { name: "Interface language" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "English" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Português" })).not.toBeChecked();
  });

  it("speaks Portuguese at once when chosen, sends only the language, and refreshes", async () => {
    fetchMock.mockResolvedValue(Response.json({ ...ME, interfaceLanguage: "pt-PT" }));
    const user = renderWithLanguage();

    await user.click(screen.getByRole("radio", { name: "Português" }));

    expect(screen.getByRole("heading", { level: 1, name: "Perfil" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar nome" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Idioma da interface" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "English" })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("pt-PT");
    await waitFor(() => {
      expect(refresh).toHaveBeenCalled();
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/v1/me");
    expect(init?.method).toBe("PATCH");
    expect(bodyOf(fetchMock.mock.calls[0])).toEqual({ interfaceLanguage: "pt-PT" });
  });

  it("goes back to the language the account still holds when the save fails, and says so", async () => {
    fetchMock.mockResolvedValue(problem(500));
    const user = renderWithLanguage();

    await user.click(screen.getByRole("radio", { name: "Português" }));

    expect(
      await screen.findByText("Your interface language could not be saved. Please try again."),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "English" })).toBeChecked();
    expect(document.documentElement.lang).toBe("en");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("names a refused save in words, in the language it went back to (WS-239)", async () => {
    fetchMock.mockResolvedValue(problem(429, { code: "rate_limited" }));
    render(
      <InterfaceLanguageProvider language="pt-PT">
        <ProfilePage name="Ada Lovelace" email="ada@example.com" />
      </InterfaceLanguageProvider>,
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole("radio", { name: "English" }));

    expect(
      await screen.findByText("Demasiados pedidos. Aguarde um momento e tente novamente."),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Português" })).toBeChecked();
  });

  it("writes its own sentences in Portuguese, the field errors and the wait included", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ ...ME, interfaceLanguage: "pt-PT" }));
    fetchMock.mockResolvedValueOnce(
      problem(400, { errors: [{ path: "name", message: "Too long, at most 100." }] }),
    );
    fetchMock.mockResolvedValueOnce(problem(429, {}, { "Retry-After": "60" }));
    const user = renderWithLanguage();
    await user.click(screen.getByRole("radio", { name: "Português" }));

    await user.click(screen.getByRole("button", { name: "Guardar nome" }));
    expect(await screen.findByText("Use entre 1 e 100 carateres.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Palavra-passe atual"), CURRENT);
    await user.type(screen.getByLabelText("Nova palavra-passe"), NEXT);
    await user.type(screen.getByLabelText("Confirmar nova palavra-passe"), NEXT);
    await user.click(screen.getByRole("button", { name: "Alterar palavra-passe" }));
    expect(
      await screen.findByText("Demasiadas tentativas. Tente novamente dentro de 1 minuto."),
    ).toBeInTheDocument();
  });
});
