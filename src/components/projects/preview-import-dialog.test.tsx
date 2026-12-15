import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { calls, installFetch, on } from "@/components/fake-api";
import { InterfaceLanguageProvider } from "@/components/interface-language";
import type { ProjectImportPreview } from "@/lib/schemas/project-import";

import { PreviewImportDialog } from "./preview-import-dialog";

const ACCOUNT = "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f";
const TEAM = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const TASK = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";

function preview(taken: boolean): ProjectImportPreview {
  return {
    format: "symdeck.project-export",
    version: 1,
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
