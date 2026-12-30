import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { bodyOf, calls, hold, installFetch, on, problem } from "@/components/fake-api";
import { expectFieldHelp } from "@/components/field-help/expect-field-help";
import { InterfaceLanguageProvider } from "@/components/interface-language";
import { FakeSource } from "@/hooks/fake-event-source";
import { formatTimestamp, type InterfaceLanguage } from "@/lib/i18n";
import type { Column } from "@/lib/schemas/columns";
import type { ProjectEvent } from "@/lib/schemas/events";
import type { Label } from "@/lib/schemas/labels";
import type { Project } from "@/lib/schemas/projects";
import type { TaskSummary } from "@/lib/schemas/tasks";
import type { TeamSummary } from "@/lib/schemas/teams";
import type { TriageSettings } from "@/lib/schemas/triage";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/projects/OPA/settings",
}));

const { ProjectFrame } = await import("./project-frame");
const { ProjectSettings } = await import("./project-settings");

const PROJECT_ID = "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f";

const opa: Project = {
  id: PROJECT_ID,
  key: "OPA",
  name: "Opanel",
  description: "The *tracker*.",
  archivedAt: null,
  sprintsEnabled: false,
  version: 3,
  createdAt: "2026-11-12T10:00:00.000Z",
  updatedAt: "2026-11-12T10:00:00.000Z",
};

function column(id: string, name: string, category: Column["category"], version = 1): Column {
  return {
    id,
    projectId: PROJECT_ID,
    name,
    category,
    version,
    createdAt: "2026-11-12T10:00:00.000Z",
    updatedAt: "2026-11-12T10:00:00.000Z",
  };
}

const todo = column("11111111-1111-4111-8111-111111111111", "To do", "todo");
const doing = column("22222222-2222-4222-8222-222222222222", "In progress", "in_progress", 2);
const done = column("33333333-3333-4333-8333-333333333333", "Done", "done", 4);

const deleted: TaskSummary = {
  id: "44444444-4444-4444-8444-444444444444",
  key: "OPA-3",
  number: 3,
  projectId: PROJECT_ID,
  type: "task",
  title: "Old idea",
  columnId: todo.id,
  assigneeTeam: null,
  assignee: null,
  epic: null,
  parent: null,
  reporter: { id: "55555555-5555-4555-8555-555555555555", name: "Ada", kind: "human" },
  severity: null,
  fingerprint: null,
  occurrences: 0,
  lastReportedAt: null,
  priority: "none",
  dueDate: null,
  storyPoints: null,
  sprint: null,
  labels: [],
  subtasks: null,
  version: 2,
  createdAt: "2026-11-12T10:00:00.000Z",
  updatedAt: "2026-11-13T10:00:00.000Z",
  deletedAt: "2026-11-13T10:00:00.000Z",
};

function team(id: string, name: string): TeamSummary {
  return { id, name, memberCount: 1, createdAt: "2026-11-12T10:00:00.000Z" };
}

const web = team("77777777-7777-4777-8777-777777777777", "Web");
const platform = team("88888888-8888-4888-8888-888888888888", "Platform");
const qa = team("99999999-9999-4999-8999-999999999999", "QA");

const noTriage: TriageSettings = {
  triageTeamId: null,
  rules: { frontend: null, api: null, backend: null },
  version: 3,
};

const PROJECT = "GET /api/v1/projects/OPA";
const ACCESS = "GET /api/v1/projects/OPA/access";
const TRIAGE = "GET /api/v1/projects/OPA/triage";
const PATCH_TRIAGE = "PATCH /api/v1/projects/OPA/triage";
const TEAMS = "GET /api/v1/teams?limit=100";
const COLUMNS = "GET /api/v1/projects/OPA/columns";
const DELETED = "GET /api/v1/projects/OPA/tasks?limit=50&deleted=true";
const LABELS = "GET /api/v1/projects/OPA/labels";

function label(id: string, name: string, colour: Label["colour"], version = 1): Label {
  return {
    id,
    projectId: PROJECT_ID,
    name,
    colour,
    version,
    createdAt: "2026-11-12T10:00:00.000Z",
    updatedAt: "2026-11-12T10:00:00.000Z",
  };
}

const bug = label("bbbb0000-0000-4000-8000-000000000001", "Bug", "red", 2);
const ui = label("bbbb0000-0000-4000-8000-000000000002", "UI", "blue");

function json(body: unknown, status = 200) {
  return () => Response.json(body, { status });
}

function columns(items: Column[]) {
  return json({ items, nextCursor: null });
}

async function renderSettings({
  project = opa,
  canRestoreTasks = true,
  canManageTriage = true,
  cols = [todo, doing, done],
  tasks = [deleted],
  triage = noTriage,
  teams = [web, platform, qa],
  labels = [bug, ui],
  language = "en",
  access = { visibility: "organization", directGrants: [] },
}: {
  project?: Project;
  canRestoreTasks?: boolean;
  canManageTriage?: boolean;
  cols?: Column[];
  tasks?: TaskSummary[];
  triage?: TriageSettings;
  teams?: TeamSummary[];
  labels?: Label[];
  language?: InterfaceLanguage;
  access?: { visibility: string; directGrants: { id: string; name: string; kind: string }[] };
} = {}) {
  on(PROJECT, json(project));
  on(ACCESS, json(access));
  on(COLUMNS, columns(cols));
  on(DELETED, json({ items: tasks, nextCursor: null }));
  on(TRIAGE, json(triage));
  on(TEAMS, json({ items: teams, nextCursor: null }));
  on(LABELS, json({ items: labels, nextCursor: null }));
  const user = userEvent.setup();
  render(
    <InterfaceLanguageProvider language={language}>
      <ProjectFrame projectKey="OPA" canManageProjects>
        <ProjectSettings canRestoreTasks={canRestoreTasks} canManageTriage={canManageTriage} />
      </ProjectFrame>
    </InterfaceLanguageProvider>,
  );
  const pt = language === "pt-PT";
  await screen.findByRole("heading", { level: 2, name: pt ? "Detalhes" : "Details" });
  await screen.findByRole("row", { name: /In progress/ });
  await screen.findByLabelText(pt ? "Equipa de triagem" : "Triage team");
  await screen.findByRole("region", { name: pt ? "Etiquetas" : "Labels" });
  return user;
}

it("lets a project manager remove a direct grant from project settings", async () => {
  const account = { id: "77777777-7777-4777-8777-777777777777", name: "Rita", kind: "human" };
  const path = `/api/v1/projects/OPA/access/${account.id}`;
  on(`DELETE ${path}`, () => {
    on(ACCESS, json({ visibility: "restricted", directGrants: [] }));
    return new Response(null, { status: 204 });
  });
  const user = await renderSettings({
    access: { visibility: "restricted", directGrants: [account] },
  });

  const access = screen.getByRole("region", { name: "Project access" });
  await user.click(await within(access).findByRole("button", { name: "Remove access for Rita" }));
  await within(access).findByText("There are no direct grants.");
  expect(calls("DELETE")).toHaveLength(1);
});

function triageSelect(name: string): HTMLSelectElement {
  return within(section("Triage")).getByLabelText(name);
}

function section(name: string) {
  return screen.getByRole("region", { name });
}

function status() {
  return screen.getByRole("status");
}

/** The page's one Save, in the bar under its sections (WS-199). */
function saveButton(name = "Save") {
  return screen.getByRole("button", { name });
}

function discardButton(name = "Discard changes") {
  return screen.getByRole("button", { name });
}

beforeEach(() => {
  installFetch();
});

describe("ProjectSettings: one Save bar (WS-199)", () => {
  const chosen: TriageSettings = {
    triageTeamId: qa.id,
    rules: { frontend: web.id, api: platform.id, backend: null },
    version: 3,
  };

  function nameField() {
    return within(section("Details")).getByLabelText("Name");
  }

  it("shows one Save and Discard, none in Details or Triage, enabled only while something is unsaved (test 1)", async () => {
    const user = await renderSettings();

    expect(screen.getAllByRole("button", { name: "Save" })).toHaveLength(1);
    expect(within(section("Details")).queryByRole("button", { name: "Save" })).toBeNull();
    expect(within(section("Triage")).queryByRole("button", { name: "Save" })).toBeNull();
    expect(saveButton()).toBeDisabled();
    expect(discardButton()).toBeDisabled();

    await user.type(nameField(), "2");
    expect(saveButton()).toBeEnabled();
    expect(discardButton()).toBeEnabled();

    await user.type(nameField(), "{Backspace}");
    expect(saveButton()).toBeDisabled();

    await user.selectOptions(triageSelect("API"), "Platform");
    expect(saveButton()).toBeEnabled();
    expect(discardButton()).toBeEnabled();
  });

  it("sends only the details on the project's version when only the name changed, on Enter too (test 2)", async () => {
    on("PATCH /api/v1/projects/OPA", json({ ...opa, name: "Opanel 2", version: 4 }));
    const user = await renderSettings();

    await user.type(nameField(), " 2{Enter}");

    await waitFor(() => {
      expect(status()).toHaveTextContent("Saved.");
    });
    expect(calls("PATCH")).toHaveLength(1);
    expect(calls("PATCH")[0]?.[0]).toBe("/api/v1/projects/OPA");
    expect(bodyOf(calls("PATCH")[0]?.[1])).toEqual({
      name: "Opanel 2",
      description: "The *tracker*.",
      version: 3,
    });
    expect(saveButton()).toBeDisabled();
  });

  it("saves the details, then the triage on the version the details answered (test 3)", async () => {
    const user = await renderSettings({ triage: chosen });
    on("PATCH /api/v1/projects/OPA", json({ ...opa, name: "Opanel 2", version: 4 }));
    on(PATCH_TRIAGE, json({ ...chosen, rules: { ...chosen.rules, backend: web.id }, version: 5 }));
    on(PROJECT, json({ ...opa, name: "Opanel 2", version: 5 }));

    await user.selectOptions(triageSelect("Backend"), "Web");
    await user.type(nameField(), " 2");
    await user.click(saveButton());

    await waitFor(() => {
      expect(status()).toHaveTextContent("Saved.");
    });
    expect(calls("PATCH").map(([url]) => url)).toEqual([
      "/api/v1/projects/OPA",
      "/api/v1/projects/OPA/triage",
    ]);
    expect(bodyOf(calls("PATCH")[0]?.[1])).toMatchObject({ version: 3 });
    expect(bodyOf(calls("PATCH")[1]?.[1])).toEqual({
      triageTeamId: qa.id,
      rules: { frontend: web.id, api: platform.id, backend: web.id },
      version: 4,
    });
    expect(triageSelect("Backend")).toHaveValue(web.id);
    await waitFor(() => {
      expect(saveButton()).toBeDisabled();
    });
  });

  it("sends nothing for a name the browser refuses and puts the focus on it, with its message (test 4)", async () => {
    const user = await renderSettings();

    await user.selectOptions(triageSelect("API"), "Platform");
    await user.clear(nameField());
    await user.click(saveButton());

    expect(within(section("Details")).getByText("Enter a name.")).toBeInTheDocument();
    expect(nameField()).toHaveFocus();
    expect(nameField()).toHaveAttribute("aria-invalid", "true");
    expect(calls("PATCH")).toHaveLength(0);
  });

  it("says Details saved and why Triage was not, keeping the triage choices (test 5)", async () => {
    const user = await renderSettings();
    on("PATCH /api/v1/projects/OPA", json({ ...opa, name: "Opanel 2", version: 4 }));
    on(
      PATCH_TRIAGE,
      problem(400, "invalid_request", [{ path: "rules.api", message: "There is no such team." }]),
    );

    await user.type(nameField(), " 2");
    await user.selectOptions(triageSelect("API"), "Platform");
    on(TEAMS, json({ items: [web, qa], nextCursor: null }));
    await user.click(saveButton());

    await waitFor(() => {
      expect(status()).toHaveTextContent(
        "Details saved. Triage was not saved: A team you chose no longer exists. The list of teams was refreshed.",
      );
    });
    expect(bodyOf(calls("PATCH")[1]?.[1])).toMatchObject({ version: 4 });
    expect(triageSelect("API")).toHaveValue(platform.id);
    expect(nameField()).toHaveValue("Opanel 2");
    expect(saveButton()).toBeEnabled();
  });

  it("sends no triage after a version conflict on Details, and shows the current details (test 6)", async () => {
    const theirs = { ...opa, name: "Their name", description: "Theirs", version: 5 };
    const user = await renderSettings();
    on(
      "PATCH /api/v1/projects/OPA",
      json(
        {
          type: "about:blank",
          title: "Conflict",
          status: 409,
          code: "version_conflict",
          detail: "Changed.",
          requestId: "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f",
          current: theirs,
        },
        409,
      ),
    );

    await user.type(nameField(), " mine");
    await user.selectOptions(triageSelect("API"), "Platform");
    await user.click(saveButton());

    expect(await within(section("Details")).findByDisplayValue("Their name")).toBeVisible();
    expect(status()).toHaveTextContent(
      "Someone else changed this project. Their version is shown; make your change again.",
    );
    expect(calls("PATCH")).toHaveLength(1);
    expect(triageSelect("API")).toHaveValue(platform.id);
  });

  it("saves only the details for someone without teams:manage, the triage read-only (test 7)", async () => {
    on("PATCH /api/v1/projects/OPA", json({ ...opa, name: "Opanel 2", version: 4 }));
    const user = await renderSettings({ canManageTriage: false, triage: chosen });

    for (const name of ["Triage team", "Frontend", "API", "Backend"]) {
      expect(triageSelect(name)).toBeDisabled();
    }
    await user.type(nameField(), " 2");
    await user.click(saveButton());

    await waitFor(() => {
      expect(status()).toHaveTextContent("Saved.");
    });
    expect(calls("PATCH").map(([url]) => url)).toEqual(["/api/v1/projects/OPA"]);
  });

  it("puts both sections back on Discard changes (test 8)", async () => {
    const user = await renderSettings({ triage: chosen });

    await user.type(nameField(), " 2");
    await user.type(within(section("Details")).getByLabelText("Description"), " More.");
    await user.selectOptions(triageSelect("Triage team"), "No team");
    await user.click(discardButton());

    expect(nameField()).toHaveValue("Opanel");
    expect(within(section("Details")).getByLabelText("Description")).toHaveValue("The *tracker*.");
    expect(triageSelect("Triage team")).toHaveValue(qa.id);
    expect(saveButton()).toBeDisabled();
    expect(discardButton()).toBeDisabled();
    expect(calls("PATCH")).toHaveLength(0);
  });

  it("shows no Save or Discard on an archived project, and Unarchive still works (test 9)", async () => {
    const archived = { ...opa, archivedAt: "2026-11-16T10:00:00.000Z" };
    on("POST /api/v1/projects/OPA/unarchive", json({ ...opa, version: 5 }));
    const user = await renderSettings({ project: archived });

    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Discard changes" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Unarchive project" }));

    await vi.waitFor(() => {
      expect(status()).toHaveTextContent("OPA was unarchived.");
    });
    expect(saveButton()).toBeDisabled();
  });
});

describe("ProjectSettings: details", () => {
  it("fills the form and saves name and description with the version", async () => {
    on("PATCH /api/v1/projects/OPA", json({ ...opa, name: "Opanel 2", version: 4 }));
    const user = await renderSettings();
    const details = section("Details");
    expect(within(details).getByLabelText("Name")).toHaveValue("Opanel");
    expect(within(details).getByLabelText("Description")).toHaveValue("The *tracker*.");

    await user.clear(within(details).getByLabelText("Name"));
    await user.type(within(details).getByLabelText("Name"), "Opanel 2");
    await user.click(saveButton());

    expect(await screen.findByRole("heading", { level: 1, name: "Opanel 2" })).toBeVisible();
    expect(bodyOf(calls("PATCH")[0]?.[1])).toEqual({
      name: "Opanel 2",
      description: "The *tracker*.",
      version: 3,
    });
    expect(status()).toHaveTextContent("Saved.");
  });

  it("refills the form from the current project on a version conflict and says why", async () => {
    const theirs = { ...opa, name: "Their name", description: "Theirs", version: 5 };
    on(
      "PATCH /api/v1/projects/OPA",
      json(
        {
          type: "about:blank",
          title: "Conflict",
          status: 409,
          code: "version_conflict",
          detail: "Changed.",
          requestId: "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f",
          current: theirs,
        },
        409,
      ),
    );
    const user = await renderSettings();
    const details = section("Details");

    await user.type(within(details).getByLabelText("Name"), " mine");
    await user.click(saveButton());

    expect(await within(details).findByDisplayValue("Their name")).toBeVisible();
    expect(within(details).getByLabelText("Description")).toHaveValue("Theirs");
    expect(status()).toHaveTextContent(
      "Someone else changed this project. Their version is shown; make your change again.",
    );
  });

  it("checks the name in the browser before sending", async () => {
    const user = await renderSettings();
    const details = section("Details");

    await user.clear(within(details).getByLabelText("Name"));
    await user.click(saveButton());

    expect(within(details).getByText("Enter a name.")).toBeInTheDocument();
    expect(calls("PATCH")).toHaveLength(0);
  });

  it("archives after confirming, then shows everything read-only but Unarchive", async () => {
    const archived = { ...opa, archivedAt: "2026-11-16T10:00:00.000Z", version: 4 };
    on("POST /api/v1/projects/OPA/archive", json(archived));
    const user = await renderSettings();

    await user.click(screen.getByRole("button", { name: "Archive project" }));
    const confirm = screen.getByRole("alertdialog", { name: "Archive OPA?" });
    expect(confirm).toHaveTextContent("Everything in it becomes read-only until it is unarchived.");
    await user.click(within(confirm).getByRole("button", { name: "Archive" }));

    expect(await screen.findByText("Archived")).toBeVisible();
    expect(status()).toHaveTextContent("OPA was archived.");
    expect(screen.getByText("This project is archived, so it is read-only.")).toBeVisible();
    expect(within(section("Details")).getByLabelText("Name")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add column" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete Done" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Restore OPA-3" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Unarchive project" })).toBeEnabled();
  });

  it("keeps Archive in the danger zone, after every other section (WS-250)", async () => {
    await renderSettings();

    const zone = screen.getByRole("region", { name: "Danger zone" });
    expect(within(zone).getByRole("button", { name: "Archive project" })).toBeVisible();
    expect(screen.getAllByRole("region").at(-1)).toBe(zone);
    expect(
      within(section("Details")).queryByRole("button", { name: "Archive project" }),
    ).toBeNull();
  });

  it("unarchives without asking", async () => {
    const archived = { ...opa, archivedAt: "2026-11-16T10:00:00.000Z" };
    on("POST /api/v1/projects/OPA/unarchive", json({ ...opa, version: 5 }));
    const user = await renderSettings({ project: archived });

    await user.click(screen.getByRole("button", { name: "Unarchive project" }));

    await vi.waitFor(() => {
      expect(status()).toHaveTextContent("OPA was unarchived.");
    });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(within(section("Details")).getByLabelText("Name")).toBeEnabled();
  });
});

describe("ProjectSettings: columns", () => {
  it("lists the columns in board order with their category", async () => {
    await renderSettings();

    const rows = within(section("Columns")).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell")[0]?.textContent)).toEqual([
      "To do",
      "In progress",
      "Done",
    ]);
    expect(rows[1]?.querySelectorAll("td")[1]).toHaveTextContent("In progress");
    expect(screen.queryByRole("button", { name: "Move To do up" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Move Done down" })).not.toBeInTheDocument();
  });

  it("adds a column at the end and reads the list again", async () => {
    const review = column("66666666-6666-4666-8666-666666666666", "Review", "in_progress");
    on("POST /api/v1/projects/OPA/columns", json(review, 201));
    const user = await renderSettings();

    await user.click(screen.getByRole("button", { name: "Add column" }));
    const dialog = screen.getByRole("dialog", { name: "Add a column" });
    await user.type(within(dialog).getByLabelText("Name"), "Review");
    await user.selectOptions(within(dialog).getByLabelText("Category"), "In progress");
    on(COLUMNS, columns([todo, doing, done, review]));
    await user.click(within(dialog).getByRole("button", { name: "Add column" }));

    expect(await screen.findByRole("row", { name: /Review/ })).toBeVisible();
    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({ name: "Review", category: "in_progress" });
    expect(status()).toHaveTextContent("Added Review.");
  });

  it("edits a column's name and category with its version", async () => {
    const renamed = { ...doing, name: "Doing", version: 3 };
    on(`PATCH /api/v1/columns/${doing.id}`, json(renamed));
    const user = await renderSettings();

    await user.click(screen.getByRole("button", { name: "Edit In progress" }));
    const dialog = screen.getByRole("dialog", { name: "Edit column" });
    expect(within(dialog).getByLabelText("Category")).toHaveValue("in_progress");
    await user.clear(within(dialog).getByLabelText("Name"));
    await user.type(within(dialog).getByLabelText("Name"), "Doing");
    on(COLUMNS, columns([todo, renamed, done]));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("row", { name: /Doing/ })).toBeVisible();
    expect(bodyOf(calls("PATCH")[0]?.[1])).toEqual({
      name: "Doing",
      category: "in_progress",
      version: 2,
    });
  });

  it("moves a column up and down with the right anchor and version", async () => {
    on(`POST /api/v1/columns/${done.id}/move`, json({ ...done, version: 5 }));
    on(`POST /api/v1/columns/${todo.id}/move`, json({ ...todo, version: 2 }));
    on(`POST /api/v1/columns/${doing.id}/move`, json({ ...doing, version: 3 }));
    const user = await renderSettings();

    await user.click(screen.getByRole("button", { name: "Move Done up" }));
    await vi.waitFor(() => {
      expect(calls("POST")).toHaveLength(1);
    });
    await user.click(screen.getByRole("button", { name: "Move To do down" }));
    await vi.waitFor(() => {
      expect(calls("POST")).toHaveLength(2);
    });
    await user.click(screen.getByRole("button", { name: "Move In progress up" }));
    await vi.waitFor(() => {
      expect(calls("POST")).toHaveLength(3);
    });

    expect(calls("POST").map(([url, init]) => [url, bodyOf(init)])).toEqual([
      [`/api/v1/columns/${done.id}/move`, { afterColumnId: todo.id, version: 4 }],
      [`/api/v1/columns/${todo.id}/move`, { afterColumnId: doing.id, version: 1 }],
      [`/api/v1/columns/${doing.id}/move`, { afterColumnId: null, version: 2 }],
    ]);
  });

  it("deletes a column after confirming", async () => {
    on(`DELETE /api/v1/columns/${doing.id}`, () => new Response(null, { status: 204 }));
    const user = await renderSettings();

    await user.click(screen.getByRole("button", { name: "Delete In progress" }));
    const confirm = screen.getByRole("alertdialog", { name: "Delete In progress?" });
    on(COLUMNS, columns([todo, done]));
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));

    await vi.waitFor(() => {
      expect(screen.queryByRole("row", { name: /In progress/ })).not.toBeInTheDocument();
    });
    expect(status()).toHaveTextContent("Deleted In progress.");
  });

  it.each([
    ["last_done_column", "A project needs at least one Done column."],
    ["column_not_empty", "Move or delete its tasks first."],
    ["project_archived", "The project is archived."],
  ])("explains a refused delete (%s) and reads the list again", async (code, message) => {
    on(`DELETE /api/v1/columns/${done.id}`, problem(409, code));
    const user = await renderSettings();
    const before = calls("GET").filter(([url]) => url.endsWith("/columns")).length;

    await user.click(screen.getByRole("button", { name: "Delete Done" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );

    await vi.waitFor(() => {
      expect(status()).toHaveTextContent(message);
    });
    expect(calls("GET").filter(([url]) => url.endsWith("/columns")).length).toBe(before + 1);
    expect(screen.getByRole("row", { name: /Done/ })).toBeVisible();
  });

  it("explains a version conflict on a move and refreshes the list", async () => {
    on(`POST /api/v1/columns/${done.id}/move`, problem(409, "version_conflict"));
    const user = await renderSettings();

    await user.click(screen.getByRole("button", { name: "Move Done up" }));

    await vi.waitFor(() => {
      expect(status()).toHaveTextContent(
        "Someone else changed the columns. The list was refreshed.",
      );
    });
  });
});

describe("ProjectSettings: deleted tasks", () => {
  it("lists deleted tasks with key, title and time, and restores one", async () => {
    on(
      `POST /api/v1/tasks/${deleted.id}/restore`,
      json({ ...deleted, description: "", links: [], subtaskList: [], deletedAt: null }),
    );
    const user = await renderSettings();
    const tasks = section("Deleted tasks");
    const row = within(tasks).getByRole("row", { name: /OPA-3/ });
    expect(within(row).getByText("Old idea")).toBeVisible();
    expect(within(row).getByText(formatTimestamp("en", deleted.deletedAt ?? ""))).toBeVisible();

    await user.click(within(row).getByRole("button", { name: "Restore OPA-3" }));

    await vi.waitFor(() => {
      expect(within(tasks).queryByRole("row", { name: /OPA-3/ })).not.toBeInTheDocument();
    });
    expect(status()).toHaveTextContent("OPA-3 was restored to To do.");
  });

  it("says a restored backlog task went back to the backlog (WS-101)", async () => {
    const later = { ...deleted, columnId: null };
    on(
      `POST /api/v1/tasks/${deleted.id}/restore`,
      json({ ...later, description: "", links: [], subtaskList: [], deletedAt: null }),
    );
    const user = await renderSettings({ tasks: [later] });

    await user.click(
      within(section("Deleted tasks")).getByRole("button", { name: "Restore OPA-3" }),
    );

    await vi.waitFor(() => {
      expect(status()).toHaveTextContent("OPA-3 was restored to the backlog.");
    });
  });

  describe("says what the restore answered (WS-147)", () => {
    const parent = { id: "66666666-6666-4666-8666-666666666666", key: "OPA-1", title: "Parent" };

    /** Restores the listed task, which comes back as `answer`; counts the column reads. */
    async function restore(
      item: TaskSummary,
      answer: Partial<TaskSummary>,
      columnsAnswer: Parameters<typeof on>[1] = columns([todo, doing, done]),
    ) {
      on(
        `POST /api/v1/tasks/${deleted.id}/restore`,
        json({
          ...item,
          ...answer,
          description: "",
          links: [],
          subtaskList: [],
          deletedAt: null,
        }),
      );
      const user = await renderSettings({ tasks: [item] });
      const reads = () => calls("GET").filter(([url]) => url.endsWith("/columns")).length;
      const before = reads();
      on(COLUMNS, columnsAnswer);
      await user.click(
        within(section("Deleted tasks")).getByRole("button", { name: "Restore OPA-3" }),
      );
      await vi.waitFor(() => {
        expect(status()).toHaveTextContent(/restored/);
      });
      return { said: status().textContent, reads: reads() - before };
    }

    it("names the column of the answer, not of the list", async () => {
      expect(await restore(deleted, { columnId: doing.id })).toEqual({
        said: "OPA-3 was restored to In progress.",
        reads: 1,
      });
    });

    it("names the column as it is called now", async () => {
      const renamed = column(todo.id, "Ready", "todo", 2);
      expect(await restore(deleted, {}, columns([renamed, doing, done]))).toMatchObject({
        said: "OPA-3 was restored to Ready.",
      });
    });

    it("names the column of a task that was listed in the backlog", async () => {
      expect(await restore({ ...deleted, columnId: null }, { columnId: todo.id })).toMatchObject({
        said: "OPA-3 was restored to To do.",
      });
    });

    it("names the backlog, reading no column, for a task that was listed in a column", async () => {
      expect(await restore(deleted, { columnId: null })).toEqual({
        said: "OPA-3 was restored to the backlog.",
        reads: 0,
      });
    });

    it("says 'its column' when the columns cannot be read, which is no error", async () => {
      expect(await restore(deleted, {}, problem(500, "internal_error"))).toEqual({
        said: "OPA-3 was restored to its column.",
        reads: 1,
      });
      expect(screen.queryByRole("button", { name: "Restore OPA-3" })).not.toBeInTheDocument();
    });

    it("says 'its column' when the column is gone", async () => {
      expect(await restore(deleted, {}, columns([doing, done]))).toEqual({
        said: "OPA-3 was restored to its column.",
        reads: 1,
      });
    });

    it("says it is no longer a sub-task, in a column", async () => {
      expect(await restore({ ...deleted, parent }, { parent: null })).toMatchObject({
        said: "OPA-3 was restored to To do. It is no longer a sub-task.",
      });
    });

    it("says it is no longer a sub-task, in the backlog", async () => {
      expect(await restore({ ...deleted, parent }, { parent: null, columnId: null })).toMatchObject(
        {
          said: "OPA-3 was restored to the backlog. It is no longer a sub-task.",
        },
      );
    });

    it("does not say it of one that kept its parent", async () => {
      expect(await restore({ ...deleted, parent, columnId: null }, {})).toMatchObject({
        said: "OPA-3 was restored to the backlog.",
      });
    });
  });

  it("says when nothing is deleted", async () => {
    await renderSettings({ tasks: [] });

    expect(await within(section("Deleted tasks")).findByText("No deleted tasks.")).toBeVisible();
  });

  it("is not shown without permission to restore", async () => {
    await renderSettings({ canRestoreTasks: false });

    expect(screen.queryByRole("region", { name: "Deleted tasks" })).not.toBeInTheDocument();
    expect(calls("GET").some(([url]) => url.includes("deleted=true"))).toBe(false);
  });
});

describe("ProjectSettings: live (WS-049 section 5)", () => {
  function send(type: ProjectEvent["type"], entity: string, entityId: string, version: number) {
    act(() => {
      FakeSource.latest().send(type, {
        id: crypto.randomUUID(),
        type,
        projectId: PROJECT_ID,
        entity,
        entityId,
        version,
        actorAccountId: "55555555-5555-4555-8555-555555555555",
        at: "2026-11-18T10:00:00.000Z",
      });
    });
  }

  async function renderLive() {
    const user = await renderSettings();
    act(() => {
      FakeSource.latest().open();
    });
    return user;
  }

  it("takes someone else's change to the details when nothing is unsaved", async () => {
    await renderLive();
    on(PROJECT, json({ ...opa, name: "Opanel, renamed", version: 4 }));

    send("project.changed", "project", PROJECT_ID, 4);

    await waitFor(() => {
      expect(within(section("Details")).getByLabelText("Name")).toHaveValue("Opanel, renamed");
    });
  });

  it("keeps unsaved details, says so, and saves on the old version", async () => {
    on("PATCH /api/v1/projects/OPA", problem(409, "version_conflict"));
    const user = await renderLive();
    await user.type(within(section("Details")).getByLabelText("Description"), " Mine.");
    on(PROJECT, json({ ...opa, name: "Opanel, renamed", version: 4 }));

    send("project.changed", "project", PROJECT_ID, 4);

    await waitFor(() => {
      expect(status()).toHaveTextContent(
        "Someone else changed this project. Saving will show their version first.",
      );
    });
    expect(within(section("Details")).getByLabelText("Description")).toHaveValue(
      "The *tracker*. Mine.",
    );
    await user.click(saveButton());
    expect(bodyOf(calls("PATCH")[0]?.[1])).toMatchObject({ version: 3 });
  });

  it("reads the columns again when one changes", async () => {
    await renderLive();
    on(COLUMNS, columns([todo, { ...doing, name: "Doing", version: 3 }, done]));

    send("column.changed", "column", doing.id, 3);

    expect(await screen.findByRole("row", { name: /Doing/ })).toBeInTheDocument();
  });

  it("reads the deleted tasks again when a task is deleted or restored", async () => {
    await renderLive();
    on(DELETED, json({ items: [], nextCursor: null }));

    send("task.restored", "task", deleted.id, 3);

    await waitFor(() => {
      expect(screen.queryByText("Old idea")).not.toBeInTheDocument();
    });
  });

  it("reads everything again after a reconnect", async () => {
    await renderLive();
    on(
      COLUMNS,
      columns([
        todo,
        doing,
        done,
        column("66666666-6666-4666-8666-666666666666", "Review", "in_progress"),
      ]),
    );

    act(() => {
      FakeSource.latest().drop();
      FakeSource.latest().open();
    });

    expect(await screen.findByRole("row", { name: /Review/ })).toBeInTheDocument();
  });
});

describe("ProjectSettings: triage (WS-092)", () => {
  const chosen: TriageSettings = {
    triageTeamId: qa.id,
    rules: { frontend: web.id, api: platform.id, backend: null },
    version: 3,
  };

  function conflict(current: TriageSettings) {
    return json(
      {
        type: "about:blank",
        title: "Conflict",
        status: 409,
        code: "version_conflict",
        detail: "Changed.",
        requestId: "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f",
        current,
      },
      409,
    );
  }

  function sendProjectChanged(version: number) {
    act(() => {
      FakeSource.latest().send("project.changed", {
        id: crypto.randomUUID(),
        type: "project.changed",
        projectId: PROJECT_ID,
        entity: "project",
        entityId: PROJECT_ID,
        version,
        actorAccountId: "55555555-5555-4555-8555-555555555555",
        at: "2026-11-20T10:00:00.000Z",
      });
    });
  }

  function save() {
    return saveButton();
  }

  it("shows the hint and a select per layer, each set from the settings", async () => {
    await renderSettings({ triage: chosen });
    const triage = section("Triage");

    expect(triage).toHaveTextContent(
      "Bugs of an unknown layer, or of a layer with no team, go to the triage team.",
    );
    for (const name of ["Triage team", "Frontend", "API", "Backend"]) {
      const options = within(triageSelect(name)).getAllByRole("option");
      expect(options.map((option) => option.textContent)).toEqual([
        "No team",
        "Web",
        "Platform",
        "QA",
      ]);
    }
    expect(triageSelect("Triage team")).toHaveValue(qa.id);
    expect(triageSelect("Frontend")).toHaveValue(web.id);
    expect(triageSelect("API")).toHaveValue(platform.id);
    expect(triageSelect("Backend")).toHaveValue("");
  });

  it("shows a team it does not know as Unknown team", async () => {
    const other = "abababab-abab-4bab-8bab-abababababab";
    await renderSettings({ triage: { ...noTriage, triageTeamId: other } });

    expect(triageSelect("Triage team")).toHaveValue(other);
    expect(
      within(triageSelect("Triage team")).getByRole("option", { selected: true }),
    ).toHaveTextContent("Unknown team");
  });

  it("saves every value with the version it holds and shows the answer", async () => {
    on(PROJECT, json({ ...opa, version: 4 }));
    const user = await renderSettings({ triage: chosen });
    on(
      PATCH_TRIAGE,
      json({
        triageTeamId: null,
        rules: { ...chosen.rules, backend: platform.id },
        version: 4,
      }),
    );

    await user.selectOptions(triageSelect("Triage team"), "No team");
    await user.selectOptions(triageSelect("Backend"), "Platform");
    await user.click(save());

    await waitFor(() => {
      expect(status()).toHaveTextContent("Saved.");
    });
    expect(bodyOf(calls("PATCH")[0]?.[1])).toEqual({
      triageTeamId: null,
      rules: { frontend: web.id, api: platform.id, backend: platform.id },
      version: 3,
    });
    expect(triageSelect("Triage team")).toHaveValue("");
    expect(triageSelect("Backend")).toHaveValue(platform.id);
  });

  it("brings the frame's project to the new version, so Details saves without a conflict", async () => {
    const user = await renderSettings();
    on(PATCH_TRIAGE, json({ ...chosen, version: 4 }));
    on(PROJECT, json({ ...opa, version: 4 }));
    on("PATCH /api/v1/projects/OPA", json({ ...opa, description: "New.", version: 5 }));

    await user.selectOptions(triageSelect("Triage team"), "QA");
    await user.click(save());
    await waitFor(() => {
      expect(status()).toHaveTextContent("Saved.");
    });
    await waitFor(() => {
      expect(calls("GET").filter(([url]) => url === "/api/v1/projects/OPA")).toHaveLength(2);
    });
    const details = section("Details");
    await user.clear(within(details).getByLabelText("Description"));
    await user.type(within(details).getByLabelText("Description"), "New.");
    await user.click(saveButton());

    await waitFor(() => {
      expect(calls("PATCH")).toHaveLength(2);
    });
    expect(bodyOf(calls("PATCH")[1]?.[1])).toMatchObject({ version: 4 });
  });

  it("shows the current settings on a version conflict and says why", async () => {
    const user = await renderSettings();
    on(PATCH_TRIAGE, conflict({ ...chosen, version: 6 }));

    await user.selectOptions(triageSelect("Backend"), "QA");
    await user.click(save());

    await waitFor(() => {
      expect(triageSelect("Triage team")).toHaveValue(qa.id);
    });
    expect(triageSelect("Backend")).toHaveValue("");
    expect(status()).toHaveTextContent(
      "The project changed since these settings were loaded. The current settings are shown; make your change again.",
    );

    on(PATCH_TRIAGE, json({ ...chosen, version: 7 }));
    // The current settings shown are not a change: Save waits for one (WS-199).
    expect(save()).toBeDisabled();
    await user.selectOptions(triageSelect("Backend"), "QA");
    await user.click(save());
    await waitFor(() => {
      expect(calls("PATCH")).toHaveLength(2);
    });
    expect(bodyOf(calls("PATCH")[1]?.[1])).toMatchObject({ version: 6 });
  });

  it("says when the project is archived", async () => {
    const user = await renderSettings();
    on(PATCH_TRIAGE, problem(409, "project_archived"));

    await user.selectOptions(triageSelect("API"), "Platform");
    await user.click(save());

    await waitFor(() => {
      expect(status()).toHaveTextContent("The project is archived.");
    });
  });

  it("reads the teams again when a chosen team no longer exists, keeping the choices", async () => {
    const user = await renderSettings();
    on(
      PATCH_TRIAGE,
      problem(400, "invalid_request", [{ path: "rules.api", message: "There is no such team." }]),
    );

    await user.selectOptions(triageSelect("API"), "Platform");
    on(TEAMS, json({ items: [web, qa], nextCursor: null }));
    await user.click(save());

    await waitFor(() => {
      expect(status()).toHaveTextContent(
        "A team you chose no longer exists. The list of teams was refreshed.",
      );
    });
    await waitFor(() => {
      expect(
        within(triageSelect("Frontend")).queryByRole("option", { name: "Platform" }),
      ).toBeNull();
    });
    expect(triageSelect("API")).toHaveValue(platform.id);
  });

  it("keeps the choices when saving fails otherwise", async () => {
    const user = await renderSettings();
    on(PATCH_TRIAGE, problem(500, "internal_error"));

    await user.selectOptions(triageSelect("Frontend"), "Web");
    await user.click(save());

    await waitFor(() => {
      expect(status()).toHaveTextContent("Could not save. Try again.");
    });
    expect(triageSelect("Frontend")).toHaveValue(web.id);
  });

  it.each([
    ["an archived project", { project: { ...opa, archivedAt: "2026-11-19T10:00:00.000Z" } }],
    ["someone without teams:manage", { canManageTriage: false }],
  ])("is read-only for %s", async (_name, options) => {
    await renderSettings(options);

    for (const name of ["Triage team", "Frontend", "API", "Backend"]) {
      expect(triageSelect(name)).toBeDisabled();
    }
    expect(within(section("Triage")).queryByRole("button", { name: "Save" })).toBeNull();
  });

  it.each([TRIAGE, TEAMS])("says when %s fails to load, and retries", async (failing) => {
    on(PROJECT, json(opa));
    on(COLUMNS, columns([todo, doing, done]));
    on(DELETED, json({ items: [], nextCursor: null }));
    on(TRIAGE, json(chosen));
    on(TEAMS, json({ items: [web, platform, qa], nextCursor: null }));
    on(failing, problem(500, "internal_error"));
    const user = userEvent.setup();
    render(
      <ProjectFrame projectKey="OPA" canManageProjects>
        <ProjectSettings canRestoreTasks canManageTriage />
      </ProjectFrame>,
    );

    expect(await screen.findByText("Could not load the triage settings.")).toBeVisible();

    on(TRIAGE, json(chosen));
    on(TEAMS, json({ items: [web, platform, qa], nextCursor: null }));
    await user.click(within(section("Triage")).getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(triageSelect("Triage team")).toHaveValue(qa.id);
    });
  });

  describe("live", () => {
    async function renderLive() {
      const user = await renderSettings();
      act(() => {
        FakeSource.latest().open();
      });
      return user;
    }

    it("reads the settings again on a newer project version when nothing is unsaved", async () => {
      await renderLive();
      on(PROJECT, json({ ...opa, version: 4 }));
      on(TRIAGE, json({ ...chosen, version: 4 }));

      sendProjectChanged(4);

      await waitFor(() => {
        expect(triageSelect("Triage team")).toHaveValue(qa.id);
      });
    });

    it("keeps unsaved choices, says so, and saves on the old version", async () => {
      const user = await renderLive();
      on(PATCH_TRIAGE, conflict({ ...chosen, version: 4 }));
      await user.selectOptions(triageSelect("Backend"), "Web");
      on(PROJECT, json({ ...opa, version: 4 }));
      on(TRIAGE, json({ ...chosen, version: 4 }));

      sendProjectChanged(4);

      await waitFor(() => {
        expect(status()).toHaveTextContent(
          "The project changed since these settings were loaded. Saving will show the current settings first.",
        );
      });
      expect(triageSelect("Backend")).toHaveValue(web.id);
      expect(triageSelect("Triage team")).toHaveValue("");
      await user.click(save());
      await waitFor(() => {
        expect(calls("PATCH")).toHaveLength(1);
      });
      expect(bodyOf(calls("PATCH")[0]?.[1])).toMatchObject({ version: 3 });
    });

    it("reads the settings and the teams again after a reconnect", async () => {
      const ops = team("cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd", "Ops");
      await renderLive();
      on(TRIAGE, json({ ...noTriage, triageTeamId: ops.id }));
      on(TEAMS, json({ items: [web, platform, qa, ops], nextCursor: null }));

      act(() => {
        FakeSource.latest().drop();
        FakeSource.latest().open();
      });

      await waitFor(() => {
        expect(
          within(triageSelect("Triage team")).getByRole("option", { selected: true }),
        ).toHaveTextContent("Ops");
      });
    });
  });
});

describe("ProjectSettings: labels (WS-108)", () => {
  function labels() {
    return section("Labels");
  }

  it("lists the labels by name with their colour", async () => {
    await renderSettings();

    const rows = (await within(labels()).findAllByRole("row")).slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Bug");
    expect(rows[0]).toHaveTextContent("Red");
    expect(rows[1]).toHaveTextContent("UI");
    expect(rows[1]).toHaveTextContent("Blue");
  });

  it("says when the project has no labels", async () => {
    await renderSettings({ labels: [] });

    expect(await within(labels()).findByText("No labels yet.")).toBeVisible();
  });

  it("adds a label with a name and a colour", async () => {
    const docs = label("bbbb0000-0000-4000-8000-000000000003", "Docs", "green");
    on("POST /api/v1/projects/OPA/labels", json(docs, 201));
    const user = await renderSettings();

    await user.click(within(labels()).getByRole("button", { name: "Add label" }));
    const dialog = screen.getByRole("dialog", { name: "Add a label" });
    await user.type(within(dialog).getByLabelText("Name"), "Docs");
    await user.click(within(dialog).getByRole("radio", { name: "Green" }));
    on(LABELS, json({ items: [bug, docs, ui], nextCursor: null }));
    await user.click(within(dialog).getByRole("button", { name: "Add label" }));

    expect(await within(labels()).findByRole("row", { name: /Docs/ })).toBeVisible();
    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({ name: "Docs", colour: "green" });
    expect(status()).toHaveTextContent("Added label Docs.");
  });

  it("edits a label, sending only what changed with its version", async () => {
    on(`PATCH /api/v1/labels/${bug.id}`, json({ ...bug, colour: "pink", version: 3 }));
    const user = await renderSettings();

    await user.click(await within(labels()).findByRole("button", { name: "Edit Bug" }));
    const dialog = screen.getByRole("dialog", { name: "Edit label" });
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Bug");
    expect(within(dialog).getByRole("radio", { name: "Red" })).toBeChecked();
    await user.click(within(dialog).getByRole("radio", { name: "Pink" }));
    on(LABELS, json({ items: [{ ...bug, colour: "pink", version: 3 }, ui], nextCursor: null }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(bodyOf(calls("PATCH")[0]?.[1])).toEqual({ colour: "pink", version: 2 });
    expect(await within(labels()).findByRole("row", { name: /Pink/ })).toBeVisible();
  });

  it("deletes a label after a confirmation that says it leaves every task", async () => {
    on(`DELETE /api/v1/labels/${ui.id}`, () => new Response(null, { status: 204 }));
    const user = await renderSettings();

    await user.click(await within(labels()).findByRole("button", { name: "Delete UI" }));
    const confirm = screen.getByRole("alertdialog", { name: "Delete label UI?" });
    expect(confirm).toHaveTextContent("It is removed from every task that has it.");
    on(LABELS, json({ items: [bug], nextCursor: null }));
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));

    await vi.waitFor(() => {
      expect(within(labels()).queryByRole("row", { name: /UI/ })).not.toBeInTheDocument();
    });
    expect(status()).toHaveTextContent("Deleted label UI.");
  });

  it.each([
    ["label_name_taken", "Another label has this name."],
    ["too_many_labels", "This project already has 200 labels."],
    ["project_archived", "The project is archived."],
    // WS-204 test 4: a code the section named no sentence for reads its Problem sentence.
    ["forbidden", "You are not allowed to do this."],
  ])("explains a refused addition (%s)", async (code, message) => {
    on("POST /api/v1/projects/OPA/labels", problem(409, code));
    const user = await renderSettings();

    await user.click(within(labels()).getByRole("button", { name: "Add label" }));
    const dialog = screen.getByRole("dialog", { name: "Add a label" });
    await user.type(within(dialog).getByLabelText("Name"), "Bug");
    await user.click(within(dialog).getByRole("button", { name: "Add label" }));

    expect(await within(dialog).findByText(message)).toBeVisible();
  });

  it("explains a version conflict and reads the labels again", async () => {
    on(`PATCH /api/v1/labels/${bug.id}`, problem(409, "version_conflict"));
    const user = await renderSettings();
    await within(labels()).findByRole("button", { name: "Edit Bug" });
    const before = calls("GET").filter(([url]) => url.endsWith("/labels")).length;

    await user.click(within(labels()).getByRole("button", { name: "Edit Bug" }));
    const dialog = screen.getByRole("dialog", { name: "Edit label" });
    await user.click(within(dialog).getByRole("radio", { name: "Pink" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    await vi.waitFor(() => {
      expect(status()).toHaveTextContent(
        "Someone else changed this label. The list was refreshed.",
      );
    });
    expect(calls("GET").filter(([url]) => url.endsWith("/labels")).length).toBe(before + 1);
  });

  it("is read-only on an archived project", async () => {
    await renderSettings({ project: { ...opa, archivedAt: "2026-11-20T10:00:00.000Z" } });

    await within(labels()).findByText("Bug");
    expect(within(labels()).queryByRole("button", { name: "Add label" })).not.toBeInTheDocument();
    expect(within(labels()).queryByRole("button", { name: "Edit Bug" })).not.toBeInTheDocument();
  });

  it("reads the labels again on label.changed", async () => {
    await renderSettings();
    act(() => {
      FakeSource.latest().open();
    });
    on(LABELS, json({ items: [{ ...bug, name: "Defect", version: 3 }, ui], nextCursor: null }));

    act(() => {
      FakeSource.latest().send("label.changed", {
        id: crypto.randomUUID(),
        type: "label.changed",
        projectId: PROJECT_ID,
        entity: "label",
        entityId: bug.id,
        version: 3,
        actorAccountId: "55555555-5555-4555-8555-555555555555",
        at: "2026-11-18T10:00:00.000Z",
      });
    });

    expect(await within(labels()).findByRole("row", { name: /Defect/ })).toBeVisible();
  });
});

describe("ProjectSettings: the focus returns to the opener (WS-129)", () => {
  function labels() {
    return section("Labels");
  }

  function addColumn() {
    return within(section("Columns")).getByRole("button", { name: "Add column" });
  }

  it("returns from Add column to Add column, on Escape and after a save (test 2)", async () => {
    const review = column("66666666-6666-4666-8666-666666666666", "Review", "todo");
    on("POST /api/v1/projects/OPA/columns", json(review, 201));
    const user = await renderSettings();

    await user.click(addColumn());
    expect(screen.getByRole("dialog", { name: "Add a column" })).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(addColumn()).toHaveFocus();
    });

    await user.click(addColumn());
    const dialog = screen.getByRole("dialog", { name: "Add a column" });
    await user.type(within(dialog).getByLabelText("Name"), "Review");
    on(COLUMNS, columns([todo, doing, done, review]));
    await user.click(within(dialog).getByRole("button", { name: "Add column" }));
    await screen.findByRole("row", { name: /Review/ });
    await waitFor(() => {
      expect(addColumn()).toHaveFocus();
    });
  });

  it("returns from Edit column to the row's Edit button, on Escape and after a save (test 2)", async () => {
    const renamed = { ...doing, name: "Doing", version: 3 };
    on(`PATCH /api/v1/columns/${doing.id}`, json(renamed));
    const user = await renderSettings();

    await user.click(screen.getByRole("button", { name: "Edit In progress" }));
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Edit In progress" })).toHaveFocus();
    });

    await user.click(screen.getByRole("button", { name: "Edit In progress" }));
    const dialog = screen.getByRole("dialog", { name: "Edit column" });
    await user.clear(within(dialog).getByLabelText("Name"));
    await user.type(within(dialog).getByLabelText("Name"), "Doing");
    on(COLUMNS, columns([todo, renamed, done]));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await screen.findByRole("row", { name: /Doing/ });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Edit Doing" })).toHaveFocus();
    });
  });

  it("returns from a cancelled column delete to Delete, and from a confirmed one to Add column (test 3)", async () => {
    on(`DELETE /api/v1/columns/${doing.id}`, () => new Response(null, { status: 204 }));
    const user = await renderSettings();

    await user.click(screen.getByRole("button", { name: "Delete In progress" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }),
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Delete In progress" })).toHaveFocus();
    });

    await user.click(screen.getByRole("button", { name: "Delete In progress" }));
    on(COLUMNS, columns([todo, done]));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );
    await vi.waitFor(() => {
      expect(screen.queryByRole("row", { name: /In progress/ })).not.toBeInTheDocument();
    });
    expect(addColumn()).toHaveFocus();
  });

  it("returns from Add label, Edit label and Delete label to their openers (test 4)", async () => {
    on(`DELETE /api/v1/labels/${ui.id}`, () => new Response(null, { status: 204 }));
    const user = await renderSettings();
    const add = within(labels()).getByRole("button", { name: "Add label" });

    await user.click(add);
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(add).toHaveFocus();
    });

    await user.click(within(labels()).getByRole("button", { name: "Edit Bug" }));
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(within(labels()).getByRole("button", { name: "Edit Bug" })).toHaveFocus();
    });

    await user.click(within(labels()).getByRole("button", { name: "Delete UI" }));
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(within(labels()).getByRole("button", { name: "Delete UI" })).toHaveFocus();
    });

    await user.click(within(labels()).getByRole("button", { name: "Delete UI" }));
    on(LABELS, json({ items: [bug], nextCursor: null }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );
    await vi.waitFor(() => {
      expect(within(labels()).queryByRole("row", { name: /UI/ })).not.toBeInTheDocument();
    });
    expect(within(labels()).getByRole("button", { name: "Add label" })).toHaveFocus();
  });

  it("returns from Edit label to the row's Edit button after a save (test 4)", async () => {
    on(`PATCH /api/v1/labels/${bug.id}`, json({ ...bug, colour: "pink", version: 3 }));
    const user = await renderSettings();

    await user.click(within(labels()).getByRole("button", { name: "Edit Bug" }));
    const dialog = screen.getByRole("dialog", { name: "Edit label" });
    await user.click(within(dialog).getByRole("radio", { name: "Pink" }));
    on(LABELS, json({ items: [{ ...bug, colour: "pink", version: 3 }, ui], nextCursor: null }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    await within(labels()).findByRole("row", { name: /Pink/ });
    await waitFor(() => {
      expect(within(labels()).getByRole("button", { name: "Edit Bug" })).toHaveFocus();
    });
  });

  it("returns to Add column when the edited column was deleted meanwhile (test 5)", async () => {
    const user = await renderSettings();
    act(() => {
      FakeSource.latest().open();
    });

    await user.click(screen.getByRole("button", { name: "Edit In progress" }));
    on(COLUMNS, columns([todo, done]));
    act(() => {
      FakeSource.latest().send("column.changed", {
        id: crypto.randomUUID(),
        type: "column.changed",
        projectId: PROJECT_ID,
        entity: "column",
        entityId: doing.id,
        version: 3,
        actorAccountId: "55555555-5555-4555-8555-555555555555",
        at: "2026-11-18T10:00:00.000Z",
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Delete In progress" })).not.toBeInTheDocument();
    });
    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(addColumn()).toHaveFocus();
    });
  });

  it("returns from Archive to its button, then to Unarchive and back (test 6)", async () => {
    const archived = { ...opa, archivedAt: "2026-11-16T10:00:00.000Z", version: 4 };
    on("POST /api/v1/projects/OPA/archive", json(archived));
    on("POST /api/v1/projects/OPA/unarchive", json({ ...opa, version: 5 }));
    const user = await renderSettings();

    await user.click(screen.getByRole("button", { name: "Archive project" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }),
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Archive project" })).toHaveFocus();
    });

    await user.click(screen.getByRole("button", { name: "Archive project" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Archive" }),
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Unarchive project" })).toHaveFocus();
    });

    await user.click(screen.getByRole("button", { name: "Unarchive project" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Archive project" })).toHaveFocus();
    });
  });

  it("keeps the focus on Archive project when archiving fails (test 6)", async () => {
    on("POST /api/v1/projects/OPA/archive", problem(500, "internal_error"));
    const user = await renderSettings();

    await user.click(screen.getByRole("button", { name: "Archive project" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Archive" }),
    );

    await waitFor(() => {
      expect(status().textContent).not.toBe("");
    });
    expect(screen.getByRole("button", { name: "Archive project" })).toHaveFocus();
  });
});

// WS-151 test 4: help next to the column category and the triage teams.
describe("ProjectSettings: field help (WS-151)", () => {
  it("has help next to the triage teams, and none in the details", async () => {
    await renderSettings();

    expectFieldHelp(section("Details"), []);
    expectFieldHelp(section("Triage"), [
      ["Triage team", "triage team"],
      ["Frontend", "Frontend team"],
      ["API", "API team"],
      ["Backend", "Backend team"],
    ]);
  });

  it("saves the same triage with a box open", async () => {
    const user = await renderSettings();
    on(PATCH_TRIAGE, json({ ...noTriage, triageTeamId: qa.id, version: 4 }));

    await user.click(within(section("Triage")).getByRole("button", { name: "About triage team" }));
    await user.selectOptions(triageSelect("Triage team"), "QA");
    await user.click(saveButton());

    await waitFor(() => {
      expect(calls("PATCH")).toHaveLength(1);
    });
    expect(bodyOf(calls("PATCH")[0]?.[1])).toEqual({
      triageTeamId: qa.id,
      rules: { frontend: null, api: null, backend: null },
      version: noTriage.version,
    });
  });

  it("has help next to a column's category, and adds the same column with its box open", async () => {
    const review = column("66666666-6666-4666-8666-666666666666", "Review", "in_progress");
    on("POST /api/v1/projects/OPA/columns", json(review, 201));
    const user = await renderSettings();

    await user.click(screen.getByRole("button", { name: "Add column" }));
    const dialog = screen.getByRole("dialog", { name: "Add a column" });
    expectFieldHelp(dialog, [["Category", "category"]]);
    await user.type(within(dialog).getByLabelText("Name"), "Review");
    await user.click(within(dialog).getByRole("button", { name: "About category" }));
    await user.selectOptions(within(dialog).getByLabelText("Category"), "In progress");
    await user.click(within(dialog).getByRole("button", { name: "Add column" }));

    await waitFor(() => {
      expect(calls("POST")).toHaveLength(1);
    });
    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({ name: "Review", category: "in_progress" });
  });
});

// WS-186 tests 3 to 6: the settings in the reader's interface language. Stored names stay.
describe("ProjectSettings in Portuguese", () => {
  function regionPt(name: string) {
    return screen.getByRole("region", { name });
  }

  it("writes the details in Portuguese and archives with a Portuguese confirmation (test 3)", async () => {
    on(
      "POST /api/v1/projects/OPA/archive",
      json({ ...opa, archivedAt: "2026-11-14T10:00:00.000Z" }),
    );
    const user = await renderSettings({ language: "pt-PT" });
    const details = regionPt("Detalhes");

    expect(screen.getByRole("heading", { level: 1, name: "Opanel" })).toBeVisible();
    expect(within(details).getByLabelText("Nome")).toHaveValue("Opanel");
    expect(within(details).getByLabelText("Descrição")).toHaveValue("The *tracker*.");
    expect(saveButton("Guardar")).toBeVisible();

    const zone = regionPt("Zona de perigo");
    await user.click(within(zone).getByRole("button", { name: "Arquivar projeto" }));
    const confirm = screen.getByRole("alertdialog", { name: "Arquivar OPA?" });
    expect(
      within(confirm).getByText("Tudo o que contém fica só de leitura até ser desarquivado."),
    ).toBeVisible();
    expect(within(confirm).getByRole("button", { name: "Cancelar" })).toBeVisible();
    await user.click(within(confirm).getByRole("button", { name: "Arquivar" }));

    expect(await within(zone).findByRole("button", { name: "Desarquivar projeto" })).toBeVisible();
    expect(status()).toHaveTextContent("OPA foi arquivado.");
    expect(
      screen.getByText("Este projeto está arquivado, por isso é só de leitura."),
    ).toBeVisible();
  });

  it("says the catalog's sentence for a problem code, never the detail (test 3)", async () => {
    on("PATCH /api/v1/projects/OPA", problem(409, "project_archived"));
    const user = await renderSettings({ language: "pt-PT" });
    const details = regionPt("Detalhes");

    await user.clear(within(details).getByLabelText("Nome"));
    await user.click(saveButton("Guardar"));
    expect(within(details).getByText("Introduza um nome.")).toBeInTheDocument();

    await user.type(within(details).getByLabelText("Nome"), "Opanel 2");
    await user.click(saveButton("Guardar"));

    await vi.waitFor(() => {
      expect(status()).toHaveTextContent("O projeto está arquivado.");
    });
    expect(status()).not.toHaveTextContent("A problem.");
  });

  it("says the Portuguese conflict sentence on a version conflict, not the detail (test 3)", async () => {
    const theirs = { ...opa, name: "Their name", version: 5 };
    on(
      "PATCH /api/v1/projects/OPA",
      json(
        {
          type: "about:blank",
          title: "Conflict",
          status: 409,
          code: "version_conflict",
          detail: "Changed.",
          requestId: "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f",
          current: theirs,
        },
        409,
      ),
    );
    const user = await renderSettings({ language: "pt-PT" });
    const details = regionPt("Detalhes");

    await user.type(within(details).getByLabelText("Nome"), " mine");
    await user.click(saveButton("Guardar"));

    expect(await within(details).findByDisplayValue("Their name")).toBeVisible();
    expect(status()).toHaveTextContent(
      "Outra pessoa alterou este projeto. É mostrada a versão dela; faça a sua alteração de novo.",
    );
    expect(status()).not.toHaveTextContent("Changed.");
  });

  it("keeps the stored column names beside the category's Portuguese words (test 4)", async () => {
    on(`DELETE /api/v1/columns/${done.id}`, problem(409, "last_done_column"));
    const user = await renderSettings({ language: "pt-PT" });
    const columnsRegion = regionPt("Colunas");

    expect(
      within(columnsRegion)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Coluna", "Categoria", "Ações"]);
    const row = within(columnsRegion).getByRole("row", { name: /^To do/ });
    expect(within(row).getByText("To do")).toBeVisible();
    expect(within(row).getByText("Por fazer")).toBeVisible();
    expect(within(row).getByRole("button", { name: "Editar To do" })).toBeVisible();
    expect(within(row).getByRole("button", { name: "Mover To do para baixo" })).toBeVisible();

    await user.click(within(columnsRegion).getByRole("button", { name: "Adicionar coluna" }));
    const dialog = screen.getByRole("dialog", { name: "Adicionar uma coluna" });
    expect(
      within(within(dialog).getByLabelText("Categoria"))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Por fazer", "Em curso", "Concluído"]);
    await user.keyboard("{Escape}");

    await user.click(within(columnsRegion).getByRole("button", { name: "Eliminar Done" }));
    const confirm = screen.getByRole("alertdialog", { name: "Eliminar Done?" });
    await user.click(within(confirm).getByRole("button", { name: "Eliminar" }));

    await vi.waitFor(() => {
      expect(status()).toHaveTextContent(
        "Um projeto precisa de pelo menos uma coluna da categoria Concluído.",
      );
    });
  });

  it("announces a column move in Portuguese with the stored name (test 4)", async () => {
    on(`POST /api/v1/columns/${done.id}/move`, json({ ...done, version: 5 }));
    const user = await renderSettings({ language: "pt-PT" });

    await user.click(screen.getByRole("button", { name: "Mover Done para cima" }));

    await vi.waitFor(() => {
      expect(status()).toHaveTextContent("Done foi movida para cima.");
    });
  });

  it("writes the labels' chrome and colours in Portuguese, the names as stored (test 5)", async () => {
    on("POST /api/v1/projects/OPA/labels", problem(409, "label_name_taken"));
    const user = await renderSettings({ language: "pt-PT" });
    const labelsRegion = regionPt("Etiquetas");

    expect(
      within(labelsRegion)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Etiqueta", "Cor", "Ações"]);
    const row = within(labelsRegion).getByRole("row", { name: /Bug/ });
    expect(within(row).getByText("Bug")).toBeVisible();
    expect(within(row).getByText("Vermelho")).toBeVisible();
    expect(within(row).getByRole("button", { name: "Editar Bug" })).toBeVisible();

    await user.click(within(labelsRegion).getByRole("button", { name: "Adicionar etiqueta" }));
    const dialog = screen.getByRole("dialog", { name: "Adicionar uma etiqueta" });
    expect(within(dialog).getByRole("radio", { name: "Cinzento" })).toBeChecked();
    await user.type(within(dialog).getByLabelText("Nome"), "Bug");
    await user.click(within(dialog).getByRole("button", { name: "Adicionar etiqueta" }));

    expect(await within(dialog).findByText("Outra etiqueta já tem este nome.")).toBeVisible();
  });

  it("writes triage and the deleted tasks in Portuguese, the time in its words (test 6)", async () => {
    on(
      `POST /api/v1/tasks/${deleted.id}/restore`,
      json({ ...deleted, description: "", links: [], subtaskList: [], deletedAt: null }),
    );
    const user = await renderSettings({ language: "pt-PT" });

    const triage = regionPt("Triagem");
    const select = within(triage).getByLabelText<HTMLSelectElement>("Equipa de triagem");
    expect(within(select).getByRole("option", { name: "Nenhuma equipa" })).toBeInTheDocument();
    expect(within(select).getByRole("option", { name: "Web" })).toBeInTheDocument();
    expect(within(triage).queryByRole("button", { name: "Guardar" })).toBeNull();
    expect(saveButton("Guardar")).toBeVisible();
    expect(discardButton("Descartar alterações")).toBeVisible();

    const tasks = regionPt("Tarefas eliminadas");
    expect(
      within(tasks)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Tarefa", "Título", "Eliminada em", "Ações"]);
    const row = within(tasks).getByRole("row", { name: /OPA-3/ });
    expect(within(row).getByText(formatTimestamp("pt-PT", deleted.deletedAt ?? ""))).toBeVisible();

    await user.click(within(row).getByRole("button", { name: "Restaurar OPA-3" }));

    await vi.waitFor(() => {
      expect(status()).toHaveTextContent("OPA-3 foi restaurada em To do.");
    });
  });
});

describe("ProjectSettings: a save is not someone else's change (WS-235)", () => {
  const PATCH_PROJECT = "PATCH /api/v1/projects/OPA";

  function projectChanged(version: number) {
    FakeSource.latest().send("project.changed", {
      id: crypto.randomUUID(),
      type: "project.changed",
      projectId: PROJECT_ID,
      entity: "project",
      entityId: PROJECT_ID,
      version,
      actorAccountId: "55555555-5555-4555-8555-555555555555",
      at: "2026-12-12T10:00:00.000Z",
    });
  }

  /** Lets every pending answer be handled, inside the caller's `act`, so nothing renders. */
  async function settle() {
    for (let turn = 0; turn < 5; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  async function renderLive(options?: Parameters<typeof renderSettings>[0]) {
    const user = await renderSettings(options);
    act(() => {
      FakeSource.latest().open();
    });
    return user;
  }

  function description() {
    return within(section("Details")).getByLabelText("Description");
  }

  it("details: the save answers, then its own event arrives before the next render: Saved. stays (test 1)", async () => {
    const user = await renderLive();
    const answer = hold(PATCH_PROJECT);
    await user.type(description(), " Mine.");
    await user.click(saveButton());
    const mine = { ...opa, description: "The *tracker*. Mine.", version: 4 };
    on(PROJECT, json(mine));

    await act(async () => {
      await answer(json(mine));
      await settle();
      projectChanged(4);
      await settle();
    });

    await waitFor(() => {
      expect(status()).toHaveTextContent("Saved.");
    });
    expect(status()).not.toHaveTextContent("Someone else changed this project");
    expect(description()).toHaveValue("The *tracker*. Mine.");
  });

  it("details: the save's own event arrives while the save runs: Saved. and no leftover kept edits (test 2)", async () => {
    const user = await renderLive();
    const answer = hold(PATCH_PROJECT);
    await user.type(description(), " Mine.");
    await user.click(saveButton());
    const mine = { ...opa, description: "The *tracker*. Mine.", version: 4 };
    on(PROJECT, json(mine));

    await act(async () => {
      projectChanged(4);
      await settle();
    });
    await act(async () => {
      await answer(json(mine));
    });

    await waitFor(() => {
      expect(status()).toHaveTextContent("Saved.");
    });
    expect(description()).toHaveValue("The *tracker*. Mine.");

    // Nothing is unsaved now: someone else's change is taken, not held as if it were.
    on(PROJECT, json({ ...mine, name: "Their name", version: 5 }));
    act(() => {
      projectChanged(5);
    });
    await waitFor(() => {
      expect(within(section("Details")).getByLabelText("Name")).toHaveValue("Their name");
    });
    expect(status()).toHaveTextContent("Saved.");
  });

  describe("triage (test 3)", () => {
    const chosen: TriageSettings = { ...noTriage, triageTeamId: qa.id, version: 4 };

    it("the save answers, then its own event arrives before the next render: Saved. stays", async () => {
      const user = await renderLive();
      const answer = hold(PATCH_TRIAGE);
      await user.selectOptions(triageSelect("Triage team"), "QA");
      await user.click(saveButton());
      on(PROJECT, json({ ...opa, version: 4 }));
      on(TRIAGE, json(chosen));

      await act(async () => {
        await answer(json(chosen));
        await settle();
        projectChanged(4);
        await settle();
      });

      await waitFor(() => {
        expect(status()).toHaveTextContent("Saved.");
      });
      expect(status()).not.toHaveTextContent("The project changed since");
      expect(triageSelect("Triage team")).toHaveValue(qa.id);
    });

    it("the save's own event arrives while the save runs: Saved., and the next change is read", async () => {
      const user = await renderLive();
      const answer = hold(PATCH_TRIAGE);
      await user.selectOptions(triageSelect("Triage team"), "QA");
      await user.click(saveButton());
      on(PROJECT, json({ ...opa, version: 4 }));
      on(TRIAGE, json(chosen));

      await act(async () => {
        projectChanged(4);
        await settle();
      });
      await act(async () => {
        await answer(json(chosen));
      });

      await waitFor(() => {
        expect(status()).toHaveTextContent("Saved.");
      });
      expect(triageSelect("Triage team")).toHaveValue(qa.id);

      on(PROJECT, json({ ...opa, version: 5 }));
      on(TRIAGE, json({ ...chosen, triageTeamId: web.id, version: 5 }));
      act(() => {
        projectChanged(5);
      });
      await waitFor(() => {
        expect(triageSelect("Triage team")).toHaveValue(web.id);
      });
      expect(status()).toHaveTextContent("Saved.");
    });
  });

  it("details: someone else's newer version heard during the save is shown when the save answers (test 5)", async () => {
    const user = await renderLive();
    const answer = hold(PATCH_PROJECT);
    await user.type(description(), " Mine.");
    await user.click(saveButton());
    const mine = { ...opa, description: "The *tracker*. Mine.", version: 4 };
    const theirs = { ...mine, name: "Their name", version: 5 };
    on(PROJECT, json(theirs));

    await act(async () => {
      projectChanged(4);
      projectChanged(5);
      await settle();
    });
    await act(async () => {
      await answer(json(mine));
    });

    await waitFor(() => {
      expect(within(section("Details")).getByLabelText("Name")).toHaveValue("Their name");
    });
    expect(description()).toHaveValue("The *tracker*. Mine.");
    expect(status()).toHaveTextContent("Saved.");
  });

  it("details: someone else's version heard during a save that fails keeps the edits, and the next save shows theirs first (test 5)", async () => {
    const user = await renderLive();
    const answer = hold(PATCH_PROJECT);
    await user.type(description(), " Mine.");
    await user.click(saveButton());
    on(PROJECT, json({ ...opa, name: "Their name", version: 5 }));

    await act(async () => {
      projectChanged(5);
      await settle();
    });
    await act(async () => {
      await answer(problem(500, "internal_error"));
    });

    await waitFor(() => {
      expect(status()).toHaveTextContent("Could not save. Try again.");
    });
    expect(within(section("Details")).getByLabelText("Name")).toHaveValue("Opanel");
    expect(description()).toHaveValue("The *tracker*. Mine.");

    on(PATCH_PROJECT, problem(409, "version_conflict"));
    await user.click(saveButton());
    await waitFor(() => {
      expect(calls("PATCH")).toHaveLength(2);
    });
    expect(bodyOf(calls("PATCH")[1]?.[1])).toMatchObject({ version: 3 });
  });

  describe("a project read again after a save keeps the frame's newer version (WS-243)", () => {
    const newest = { ...opa, name: "Newest name", version: 6 };

    function projectReads() {
      return calls("GET").filter(([url]) => url === "/api/v1/projects/OPA").length;
    }

    function header() {
      return screen.getByRole("heading", { level: 1 });
    }

    /**
     * The form's read after its save is held; a newer change makes the frame read too, and
     * that read answers first. Then the form's read answers with the older version.
     */
    async function answerOutOfOrder(formRead: (response: () => Response) => Promise<void>) {
      const frameRead = hold(PROJECT);
      act(() => {
        projectChanged(6);
      });
      await act(async () => {
        await frameRead(json(newest));
      });
      await waitFor(() => {
        expect(header()).toHaveTextContent("Newest name");
      });
      await act(async () => {
        await formRead(json({ ...opa, name: "Their name", version: 5 }));
        await settle();
      });
    }

    it("details: the read after the save answers last with an older version (test 1)", async () => {
      const user = await renderLive();
      const answer = hold(PATCH_PROJECT);
      await user.type(description(), " Mine.");
      await user.click(saveButton());
      on(PROJECT, json({ ...opa, name: "Their name", version: 5 }));
      await act(async () => {
        projectChanged(5);
        await settle();
      });
      const formRead = hold(PROJECT);
      const before = projectReads();
      await act(async () => {
        await answer(json({ ...opa, description: "The *tracker*. Mine.", version: 4 }));
        await settle();
      });
      expect(projectReads()).toBe(before + 1);

      await answerOutOfOrder(formRead);

      expect(header()).toHaveTextContent("Newest name");
      expect(within(section("Details")).getByLabelText("Name")).toHaveValue("Newest name");
    });

    it("triage: the read after the save answers last with an older version (test 2)", async () => {
      const user = await renderLive();
      const answer = hold(PATCH_TRIAGE);
      await user.selectOptions(triageSelect("Triage team"), "QA");
      await user.click(saveButton());
      const formRead = hold(PROJECT);
      await act(async () => {
        await answer(json({ ...noTriage, triageTeamId: qa.id, version: 5 }));
        await settle();
      });
      on(TRIAGE, json({ ...noTriage, triageTeamId: qa.id, version: 6 }));

      await answerOutOfOrder(formRead);

      expect(header()).toHaveTextContent("Newest name");
      expect(within(section("Details")).getByLabelText("Name")).toHaveValue("Newest name");
    });
  });
});
