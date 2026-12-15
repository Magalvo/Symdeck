import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { calls, installFetch, on, problem } from "@/components/fake-api";
import { InterfaceLanguageProvider } from "@/components/interface-language";
import type { ProjectImportPreview } from "@/lib/schemas/project-import";

import { PreviewImportDialog } from "./preview-import-dialog";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const ACCOUNT = "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f";
const TEAM = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const TASK = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";

function preview(taken: boolean): ProjectImportPreview {
  return {
    format: "symdeck.project-export",
    version: 1,
    fingerprint: "a".repeat(64),
    source: { key: "OPA", name: "Portable", visibility: "restricted" },
    destinationKey: { value: taken ? "OPA" : "NEW", taken },
    links: {
      internal: [
        {
          fromTaskId: TASK,
          toTaskId: "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f",
          fromTaskKey: "OPA-1",
          toTaskKey: "OPA-2",
          type: "relates_to",
        },
      ],
      external: [
        {
          taskId: TASK,
          type: "blocks",
          direction: "outgoing",
          otherTaskKey: "EXT-1",
          otherTaskTitle: "Outside",
          otherProjectKey: "EXT",
        },
      ],
    },
    identities: {
      accounts: [
        {
          sourceAccountId: ACCOUNT,
          name: "Mina",
          email: "mina@example.com",
          kind: "human",
          destinationAccountId: null,
        },
      ],
      teams: [{ sourceTeamId: TEAM, name: "Ghosts", destinationTeamId: null }],
    },
    grants: {
      restricted: true,
      accounts: [
        {
          sourceAccountId: ACCOUNT,
          name: "Mina",
          email: "mina@example.com",
          kind: "human",
          destinationAccountId: ACCOUNT,
        },
      ],
      teams: [{ sourceTeamId: TEAM, name: "Readers", destinationTeamId: TEAM }],
    },
    storage: { bytes: 16, limitBytes: 1024, fileLimitBytes: 100 },
  };
}

beforeEach(() => {
  installFetch();
  push.mockClear();
  on("GET /api/v1/people?limit=100", () =>
    Response.json({
      items: [{ id: ACCOUNT, name: "Mina", active: true }],
      nextCursor: null,
    }),
  );
  on("GET /api/v1/teams?limit=100", () =>
    Response.json({
      items: [{ id: TEAM, name: "Readers", memberCount: 1, createdAt: "2026-12-15T00:00:00Z" }],
      nextCursor: null,
    }),
  );
});

describe("PreviewImportDialog", () => {
  it("sends the file and shows the key, the two link lists, the mapping and the grants", async () => {
    on("POST /api/v1/project-imports/preview?destinationKey=NEW", () =>
      Response.json(preview(false)),
    );
    const user = userEvent.setup();
    render(<PreviewImportDialog />);

    await user.click(screen.getByRole("button", { name: "Preview import" }));
    const dialog = screen.getByRole("dialog", { name: "Preview import" });
    expect(
      within(dialog).getByText("Inspect an export before creating a project. Nothing is created."),
    ).toBeVisible();
    await user.upload(
      within(dialog).getByLabelText("Export file"),
      new File(["{}"], "OPA.symdeck-project.json", { type: "application/json" }),
    );
    await user.type(within(dialog).getByLabelText("Destination key"), "new");
    await user.click(within(dialog).getByRole("button", { name: "Preview" }));

    expect(await within(dialog).findByText("Destination key NEW is available.")).toBeVisible();
    const links = within(dialog).getByRole("region", { name: "Links" });
    expect(within(links).getByRole("heading", { name: "Internal links" })).toBeVisible();
    expect(within(links).getByText("OPA-1 relates to OPA-2")).toBeVisible();
    expect(within(links).getByText("EXT EXT-1 (blocks): Outside")).toBeVisible();
    const people = within(dialog).getByRole("region", { name: "People and teams" });
    expect(within(people).getByText("Mina: Leave empty")).toBeVisible();
    expect(within(people).getByText("Ghosts: Leave empty")).toBeVisible();
    const grants = within(dialog).getByRole("region", { name: "Project access" });
    expect(
      within(grants).getByText(
        "The imported project stays restricted. Confirm who gets access separately from these matches.",
      ),
    ).toBeVisible();
    expect(within(grants).getByText("Mina: Matches an existing identity")).toBeVisible();
    expect(within(grants).getByText("Readers: Matches an existing identity")).toBeVisible();
    expect(
      within(dialog).getByText("Files use 16 byte of 1,024 byte. Maximum per file 100 byte."),
    ).toBeVisible();
    const sent = calls("POST");
    expect(sent[0]?.[0]).toBe("/api/v1/project-imports/preview?destinationKey=NEW");
    expect(sent[0]?.[1]?.body).toBeInstanceOf(Blob);
  });

  it("says a taken key needs a different destination key", async () => {
    on("POST /api/v1/project-imports/preview", () => Response.json(preview(true)));
    const user = userEvent.setup();
    render(<PreviewImportDialog />);
    await user.click(screen.getByRole("button", { name: "Preview import" }));
    const dialog = screen.getByRole("dialog", { name: "Preview import" });
    await user.upload(
      within(dialog).getByLabelText("Export file"),
      new File(["{}"], "OPA.symdeck-project.json", { type: "application/json" }),
    );
    await user.click(within(dialog).getByRole("button", { name: "Preview" }));

    expect(
      await within(dialog).findByText("This key is taken. Choose a different destination key."),
    ).toBeVisible();
  });

  it("confirms separate mapping and grants and opens the destination, but replacing the file clears the preview", async () => {
    on("POST /api/v1/project-imports/preview?destinationKey=NEW", () =>
      Response.json(preview(false)),
    );
    on("POST /api/v1/project-imports", () =>
      Response.json(
        {
          id: TASK,
          key: "NEW",
          name: "Portable",
          description: "",
          archivedAt: null,
          sprintsEnabled: false,
          version: 1,
          createdAt: "2026-12-15T00:00:00Z",
          updatedAt: "2026-12-15T00:00:00Z",
        },
        { status: 201 },
      ),
    );
    const user = userEvent.setup();
    render(<PreviewImportDialog />);
    await user.click(screen.getByRole("button", { name: "Preview import" }));
    const file = screen.getByLabelText("Export file");
    await user.upload(file, new File(["{}"], "first.json", { type: "application/json" }));
    await user.type(screen.getByLabelText("Destination key"), "NEW");
    await user.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByRole("button", { name: "Import project" })).toBeVisible();
    await user.upload(
      file,
      new File(['{"changed":true}'], "changed.json", { type: "application/json" }),
    );
    expect(screen.queryByRole("button", { name: "Import project" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Preview" }));
    await user.selectOptions(await screen.findByLabelText("Mina"), ACCOUNT);
    await user.selectOptions(screen.getByLabelText("Team access"), TEAM);
    await user.click(screen.getByRole("button", { name: "Import project" }));
    const sent = calls("POST").find(([url]) => url === "/api/v1/project-imports")?.[1]?.body;
    expect(sent).toBeInstanceOf(Blob);
    if (!(sent instanceof Blob)) throw new Error("Missing confirmation upload");
    expect(JSON.parse(await sent.text())).toEqual({
      document: { changed: true },
      confirmation: {
        fingerprint: "a".repeat(64),
        destinationKey: "NEW",
        accounts: [{ sourceId: ACCOUNT, destinationId: ACCOUNT }],
        teams: [{ sourceId: TEAM, destinationId: null }],
        grants: { accountIds: [], teamIds: [TEAM] },
      },
    });
    expect(push).toHaveBeenCalledWith("/projects/NEW");
  });

  it("shows a confirmation failure and keeps the chosen mapping", async () => {
    on("POST /api/v1/project-imports/preview?destinationKey=NEW", () =>
      Response.json(preview(false)),
    );
    on(
      "POST /api/v1/project-imports",
      problem(400, "invalid_request", [
        { path: "confirmation.fingerprint", message: "Preview this export before confirming." },
      ]),
    );
    const user = userEvent.setup();
    render(<PreviewImportDialog />);
    await user.click(screen.getByRole("button", { name: "Preview import" }));
    await user.upload(
      screen.getByLabelText("Export file"),
      new File(["{}"], "first.json", { type: "application/json" }),
    );
    await user.type(screen.getByLabelText("Destination key"), "NEW");
    await user.click(screen.getByRole("button", { name: "Preview" }));
    await user.selectOptions(await screen.findByLabelText("Mina"), ACCOUNT);
    await user.click(screen.getByRole("button", { name: "Import project" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not import the project.");
    expect(screen.getByLabelText("Mina")).toHaveValue(ACCOUNT);
    expect(push).not.toHaveBeenCalled();
  });

  it("writes the dialog in Portuguese", async () => {
    const user = userEvent.setup();
    render(
      <InterfaceLanguageProvider language="pt-PT">
        <PreviewImportDialog />
      </InterfaceLanguageProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Pré-visualizar importação" }));
    expect(screen.getByRole("dialog", { name: "Pré-visualizar importação" })).toBeVisible();
  });
});
