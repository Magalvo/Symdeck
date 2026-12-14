import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { installFetch, on, problem } from "@/components/fake-api";
import { InterfaceLanguageProvider } from "@/components/interface-language";
import { PROJECT_EXPORT_FORMAT, PROJECT_EXPORT_VERSION } from "@/lib/schemas/project-export";

import { ExportProjectButton } from "./export-project-button";

const PROJECT_ID = "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f";
const EXPORT = `POST /api/v1/projects/${PROJECT_ID}/export`;

function document(): unknown {
  const when = "2026-12-14T12:00:00.000Z";
  return {
    format: PROJECT_EXPORT_FORMAT,
    version: PROJECT_EXPORT_VERSION,
    project: {
      id: PROJECT_ID,
      key: "OPA",
      name: "Portable",
      description: "",
      visibility: "organization",
      sprintsEnabled: false,
      archivedAt: null,
      nextTaskNumber: 1,
      triageTeamId: null,
      version: 1,
      createdByAccountId: null,
      createdAt: when,
      updatedAt: when,
    },
    columns: [],
    epics: [],
    labels: [],
    taskLabels: [],
    sprints: [],
    tasks: [],
    comments: [],
    events: [],
    links: { internal: [], external: [] },
    attachments: [],
    routingRules: [],
    bugReports: [],
    grants: { directAccountIds: [], teamIds: [] },
    accounts: [],
    teams: [],
  };
}

function renderButton(announce: (message: string) => void): void {
  render(
    <InterfaceLanguageProvider language="en">
      <ExportProjectButton projectId={PROJECT_ID} projectKey="OPA" announce={announce} />
    </InterfaceLanguageProvider>,
  );
}

describe("ExportProjectButton", () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click");

  beforeEach(() => {
    installFetch();
    click.mockImplementation(() => undefined);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:export");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  });

  it("downloads the export and says so", async () => {
    const user = userEvent.setup();
    on(EXPORT, () => Response.json(document()));
    const announce = vi.fn<(message: string) => void>();
    renderButton(announce);

    await user.click(screen.getByRole("button", { name: "Export project" }));

    expect(announce).toHaveBeenCalledWith("Exported OPA.");
    expect(click).toHaveBeenCalled();
  });

  it("says when the export fails", async () => {
    const user = userEvent.setup();
    on(EXPORT, problem(403, "forbidden"));
    const announce = vi.fn<(message: string) => void>();
    renderButton(announce);

    await user.click(screen.getByRole("button", { name: "Export project" }));

    expect(announce).toHaveBeenCalledWith("You are not allowed to do this.");
  });
});
