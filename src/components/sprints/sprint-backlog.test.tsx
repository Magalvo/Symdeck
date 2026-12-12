import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  COLUMNS,
  doing,
  done,
  full,
  json,
  opa,
  page,
  PROJECT,
  todo,
} from "@/components/board/test-data";
import { bodyOf, calls, hold, installFetch, on, problem } from "@/components/fake-api";
import { expectFieldHelp } from "@/components/field-help/expect-field-help";
import { InterfaceLanguageProvider } from "@/components/interface-language";
import { FakeSource } from "@/hooks/fake-event-source";
import { formatCalendarDate, type InterfaceLanguage } from "@/lib/i18n";
import type { Project } from "@/lib/schemas/projects";
import type { Sprint } from "@/lib/schemas/sprints";

import {
  ALL_SPRINTS,
  BACKLOG,
  COMPLETED_SPRINTS,
  inBacklog,
  OPEN_SPRINTS,
  refOf,
  sprint,
  sprintChanged,
} from "./test-data";

const navigation = vi.hoisted(() => ({ search: new URLSearchParams() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/projects/OPA/backlog",
  useSearchParams: () => navigation.search,
}));

const { ProjectFrame } = await import("@/components/projects/project-frame");
const { Backlog } = await import("@/components/backlog/backlog");

// The backlog of a project with sprints (WS-144 sections 4 to 6 and 9): tests 2, 4, 6, 7,
// and the backlog's parts of tests 11, 12 and 13.

const sprints: Project = { ...opa, sprintsEnabled: true };

const s4 = sprint(4, "active", "2026-12-01", "2026-12-14", {
  goal: "Ship the release",
  progress: { doneTasks: 3, totalTasks: 8, donePoints: 12, totalPoints: 30, unestimated: 2 },
});
const s5 = sprint(5, "planned", "2026-12-15", "2026-12-28", { goal: "Polish", version: 2 });
const s6 = sprint(6, "planned", "2026-12-29", "2027-01-11");
const s3 = sprint(3, "completed", "2026-11-17", "2026-11-30", {
  progress: { doneTasks: 5, totalTasks: 6, donePoints: 13, totalPoints: 15, unestimated: 0 },
});

const b1 = inBacklog(1, s5, { title: "Plan the release", storyPoints: 3 });
const b2 = inBacklog(2, null, { title: "Fix the login" });
const b3 = inBacklog(3, s5, { title: "Write the notes", storyPoints: 2 });
const b5 = inBacklog(5, null, { title: "Tidy the docs" });
// A sub-task of b1, in its sprint.
const sub = inBacklog(7, s5, {
  title: "Draft the notes",
  parent: { id: b1.id, key: b1.key, title: b1.title },
});

async function renderBacklog({
  project = sprints,
  canWriteTasks = true,
  canManageSprints = true,
  open = [s4, s5, s6],
  language = "en",
}: {
  project?: Project;
  canWriteTasks?: boolean;
  canManageSprints?: boolean;
  open?: Sprint[];
  language?: InterfaceLanguage;
} = {}) {
  on(PROJECT, json(project));
  on(OPEN_SPRINTS, page(open));
  const user = userEvent.setup();
  render(
    <InterfaceLanguageProvider language={language}>
      <ProjectFrame projectKey="OPA" canManageProjects={false}>
        <Backlog canWriteTasks={canWriteTasks} canManageSprints={canManageSprints} />
      </ProjectFrame>
    </InterfaceLanguageProvider>,
  );
  await screen.findByRole("region", { name: "Backlog" });
  return user;
}

function region(name: string) {
  return screen.getByRole("region", { name });
}

function rowsOf(name: string) {
  return within(region(name)).queryAllByRole("listitem");
}

function keysOf(name: string) {
  return rowsOf(name).map((row) => /OPA-\d+/.exec(row.textContent)?.[0]);
}

function messages() {
  return screen.getByRole("status", { name: "Backlog messages" });
}

beforeEach(() => {
  installFetch();
  navigation.search = new URLSearchParams();
  FakeSource.all = [];
  FakeSource.autoOpen = true;
  vi.stubGlobal("EventSource", FakeSource);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 5, 12, 0));
  on(COLUMNS, page([todo, doing, done]));
  on(BACKLOG, page([b1, b2, b3, b5]));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Backlog with sprints: the sections (WS-144 section 4, test 2)", () => {
  it("shows the active sprint, the planned sprints by start date, the backlog, then the completed sprints", async () => {
    await renderBacklog({ open: [s4, s6, s5] });

    const names = screen
      .getAllByRole("region")
      .map((item) => item.getAttribute("aria-label") ?? item.querySelector("h2")?.textContent ?? "")
      .filter((name) => /sprint|backlog/i.test(name));
    expect(names).toEqual([
      "Active sprint: Sprint 4",
      "Sprint 5",
      "Sprint 6",
      "Backlog",
      "Completed sprints",
    ]);
  });

  it("sums up the active sprint without listing its tasks, with a link to the board", async () => {
    await renderBacklog();

    const active = region("Active sprint: Sprint 4");
    expect(active).toHaveTextContent("Dec 1, 2026 – Dec 14, 2026");
    expect(active).toHaveTextContent("9 days left");
    expect(active).toHaveTextContent("Ship the release");
    const bar = within(active).getByRole("progressbar", { name: "3 of 8 tasks done" });
    expect(bar).toHaveAttribute("aria-valuenow", "3");
    expect(bar).toHaveAttribute("aria-valuemax", "8");
    expect(active).toHaveTextContent("12 / 30 points");
    expect(active).toHaveTextContent("2 not estimated");
    expect(within(active).getByRole("link", { name: "Open the board" })).toHaveAttribute(
      "href",
      "/projects/OPA",
    );
    expect(within(active).queryAllByRole("listitem")).toHaveLength(0);
  });

  it("shows each planned sprint's dates, goal, tasks and points, then its tasks in backlog order", async () => {
    await renderBacklog();

    const planned = region("Sprint 5");
    expect(planned).toHaveTextContent("Dec 15, 2026 – Dec 28, 2026");
    expect(planned).toHaveTextContent("Polish");
    expect(planned).toHaveTextContent("2 tasks");
    expect(planned).toHaveTextContent("5 points");
    expect(keysOf("Sprint 5")).toEqual(["OPA-1", "OPA-3"]);
  });

  it("keeps a planned sprint with no tasks, and says how to fill it", async () => {
    await renderBacklog();

    expect(region("Sprint 6")).toHaveTextContent("No tasks yet. Drag tasks here or use Move to.");
    expect(region("Sprint 6")).toHaveTextContent("0 tasks");
  });

  it("lists the unscheduled tasks in the backlog's section, with Add task", async () => {
    await renderBacklog();

    expect(keysOf("Backlog")).toEqual(["OPA-2", "OPA-5"]);
    expect(within(region("Backlog")).getByRole("button", { name: "Add task" })).toBeVisible();
  });

  it("opens the completed sprints on demand, each with its frozen progress and a link to its tasks", async () => {
    on(COMPLETED_SPRINTS, page([s3]));
    const user = await renderBacklog();

    const completed = region("Completed sprints");
    const disclosure = within(completed).getByRole("button", { name: "Completed sprints" });
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
    expect(calls("GET").some(([url]) => url.includes("state=completed"))).toBe(false);

    await user.click(disclosure);

    expect(disclosure).toHaveAttribute("aria-expanded", "true");
    const link = await within(completed).findByRole("link", { name: "Sprint 3" });
    expect(link).toHaveAttribute("href", `/tasks?projectId=OPA&sprintId=${s3.id}`);
    expect(completed).toHaveTextContent("Nov 17, 2026 – Nov 30, 2026");
    expect(within(completed).getByRole("progressbar", { name: "5 of 6 tasks done" })).toBeVisible();
  });

  it("says when no sprint is active, and offers no link to the board", async () => {
    await renderBacklog({ open: [s5, s6] });

    expect(screen.queryByRole("region", { name: /^Active sprint/ })).not.toBeInTheDocument();
    expect(screen.getByText("No sprint is active.")).toBeVisible();
  });

  it("filters within each section", async () => {
    navigation.search = new URLSearchParams("q=notes");
    on(`${BACKLOG}&q=notes`, page([b3]));
    await renderBacklog();

    await waitFor(() => {
      expect(keysOf("Sprint 5")).toEqual(["OPA-3"]);
    });
    expect(region("Backlog")).toHaveTextContent("No matching tasks");
  });
});

describe("Backlog with sprints: moving tasks (WS-144 section 5, test 4)", () => {
  it("replaces Move to board with a Move to menu of sections", async () => {
    const user = await renderBacklog();

    expect(screen.queryByRole("button", { name: /^Move to board/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Actions for OPA-1" }));

    const menu = screen.getByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Move to top", "Move to bottom", "Sprint 6", "Backlog", "Active sprint"]);
    expect(within(menu).getByRole("menuitem", { name: "Move to top" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("moves a task to another sprint in one request, with its sprint and anchor", async () => {
    on(`POST /api/v1/tasks/${b2.id}/move`, json(full({ ...b2, sprint: refOf(s6), version: 2 })));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Actions for OPA-2" }));
    await user.click(screen.getByRole("menuitem", { name: "Sprint 6" }));

    expect(calls("POST")).toHaveLength(1);
    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({ columnId: null, sprintId: s6.id, version: 1 });
    expect(keysOf("Sprint 6")).toEqual(["OPA-2"]);
    expect(keysOf("Backlog")).toEqual(["OPA-5"]);
    expect(messages()).toHaveTextContent("OPA-2 was moved to Sprint 6, position 1 of 1.");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Actions for OPA-2" })).toHaveFocus();
    });
  });

  it("unschedules a task moved to Backlog, after the last unscheduled task", async () => {
    on(`POST /api/v1/tasks/${b1.id}/move`, json(full({ ...b1, sprint: null, version: 2 })));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Actions for OPA-1" }));
    await user.click(screen.getByRole("menuitem", { name: "Backlog" }));

    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({
      columnId: null,
      sprintId: null,
      afterTaskId: b5.id,
      version: 1,
    });
    expect(keysOf("Backlog")).toEqual(["OPA-2", "OPA-5", "OPA-1"]);
  });

  it("moves a task to the bottom of its own sprint", async () => {
    on(`POST /api/v1/tasks/${b1.id}/move`, json(full({ ...b1, version: 2 })));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Actions for OPA-1" }));
    await user.click(screen.getByRole("menuitem", { name: "Move to bottom" }));

    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({
      columnId: null,
      sprintId: s5.id,
      afterTaskId: b3.id,
      version: 1,
    });
    expect(keysOf("Sprint 5")).toEqual(["OPA-3", "OPA-1"]);
  });

  it("sends a task to the active sprint on the board", async () => {
    on(`POST /api/v1/tasks/${b2.id}/move`, json(full({ ...b2, columnId: todo.id, version: 2 })));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Actions for OPA-2" }));
    await user.click(screen.getByRole("menuitem", { name: "Active sprint" }));

    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({ columnId: todo.id, version: 1 });
    await waitFor(() => {
      expect(keysOf("Backlog")).toEqual(["OPA-5"]);
    });
    expect(messages()).toHaveTextContent("OPA-2 was moved to To do.");
  });

  it("offers a sub-task only moves within its section", async () => {
    on(BACKLOG, page([b1, sub, b2, b3]));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Actions for OPA-7" }));

    expect(
      within(screen.getByRole("menu"))
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Move to top", "Move to bottom"]);
  });

  it("rolls a failed move back and explains it", async () => {
    on(`POST /api/v1/tasks/${b2.id}/move`, problem(409, "version_conflict"));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Actions for OPA-2" }));
    await user.click(screen.getByRole("menuitem", { name: "Sprint 6" }));

    await waitFor(() => {
      expect(messages()).toHaveTextContent(
        "Someone else changed OPA-2. The backlog was refreshed.",
      );
    });
    expect(keysOf("Backlog")).toEqual(["OPA-2", "OPA-5"]);
  });

  it("gives every row a drag handle that names it", async () => {
    await renderBacklog();

    const handle = screen.getByRole("button", { name: "Move OPA-1 Plan the release" });
    expect(handle).toHaveAttribute("aria-roledescription", "sortable");
    await waitFor(() => {
      expect(handle).toHaveAccessibleDescription(/arrow keys/);
    });
  });
});

describe("Backlog with sprints: creating and editing (WS-144 section 6, test 6)", () => {
  it("offers Create sprint with Sprint N and dates after the latest sprint, for 14 days", async () => {
    on(ALL_SPRINTS, page([s3, s4, s5, s6]));
    const created = sprint(8, "planned", "2027-01-12", "2027-01-26", { name: "Hardening" });
    on("POST /api/v1/projects/OPA/sprints", json(created, 201));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Create sprint" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a sprint" });
    await waitFor(() => {
      expect(within(dialog).getByLabelText("Name")).toHaveValue("Sprint 5");
    });
    expect(within(dialog).getByLabelText("Start date")).toHaveValue("2027-01-12");
    expect(within(dialog).getByLabelText("End date")).toHaveValue("2027-01-26");

    await user.clear(within(dialog).getByLabelText("Name"));
    await user.type(within(dialog).getByLabelText("Name"), "Hardening");
    await user.type(within(dialog).getByLabelText("Goal"), "Fix what hurts");
    await user.click(within(dialog).getByRole("button", { name: "Create sprint" }));

    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({
      name: "Hardening",
      goal: "Fix what hurts",
      startDate: "2027-01-12",
      endDate: "2027-01-26",
    });
    expect(await screen.findByRole("region", { name: "Hardening" })).toBeVisible();
    expect(messages()).toHaveTextContent("Hardening was created.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  // WS-151 test 4: help next to a sprint's goal and dates.
  it("has help next to the goal and dates, and creates the same sprint with a box open (WS-151)", async () => {
    on(ALL_SPRINTS, page([s3, s4, s5, s6]));
    const created = sprint(8, "planned", "2027-01-12", "2027-01-26", { name: "Hardening" });
    on("POST /api/v1/projects/OPA/sprints", json(created, 201));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Create sprint" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a sprint" });
    await waitFor(() => {
      expect(within(dialog).getByLabelText("Name")).toHaveValue("Sprint 5");
    });
    expectFieldHelp(dialog, [
      ["Goal", "goal"],
      ["Start date", "start date"],
      ["End date", "end date"],
    ]);
    await user.click(within(dialog).getByRole("button", { name: "About goal" }));
    await user.type(within(dialog).getByLabelText("Goal"), "Fix what hurts");
    await user.click(within(dialog).getByRole("button", { name: "About end date" }));
    await user.click(within(dialog).getByRole("button", { name: "Create sprint" }));

    expect(calls("POST")).toHaveLength(1);
    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({
      name: "Sprint 5",
      goal: "Fix what hurts",
      startDate: "2027-01-12",
      endDate: "2027-01-26",
    });
  });

  it("shows the page's sentence for each field's 400 under it (WS-188)", async () => {
    on(ALL_SPRINTS, page([s4, s5, s6]));
    on(
      "POST /api/v1/projects/OPA/sprints",
      problem(400, "invalid_request", [
        { path: "endDate", message: "The end date may not be before the start date." },
        { path: "name", message: "Too long." },
      ]),
    );
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Create sprint" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a sprint" });
    await waitFor(() => {
      expect(within(dialog).getByLabelText("Name")).toHaveValue("Sprint 4");
    });
    fireEvent.change(within(dialog).getByLabelText("End date"), {
      target: { value: "2027-01-01" },
    });
    await user.click(within(dialog).getByRole("button", { name: "Create sprint" }));

    await waitFor(() => {
      expect(within(dialog).getByLabelText("End date")).toHaveAccessibleDescription(
        "The end date may not be before the start date.",
      );
    });
    expect(within(dialog).getByLabelText("Name")).toHaveAccessibleDescription(
      "Use at most 100 characters.",
    );
    expect(within(dialog).getByLabelText("End date")).toHaveAttribute("aria-invalid", "true");
  });

  it("edits a planned sprint with its version, sending what changed", async () => {
    on(`PATCH /api/v1/sprints/${s5.id}`, json({ ...s5, name: "Sprint 5b", version: 3 }));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Actions for Sprint 5" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Sprint 5" });
    expect(within(dialog).getByLabelText("Goal")).toHaveValue("Polish");
    await user.clear(within(dialog).getByLabelText("Name"));
    await user.type(within(dialog).getByLabelText("Name"), "Sprint 5b");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(bodyOf(calls("PATCH")[0]?.[1])).toEqual({ name: "Sprint 5b", version: 2 });
    expect(await screen.findByRole("region", { name: "Sprint 5b" })).toBeVisible();
    expect(messages()).toHaveTextContent("Sprint 5b was saved.");
  });

  it("shows their version on a conflict, and says so", async () => {
    const theirs = { ...s5, name: "Their name", goal: "Theirs", version: 4 };
    on(`PATCH /api/v1/sprints/${s5.id}`, () =>
      Response.json(
        {
          type: "about:blank",
          title: "Conflict",
          status: 409,
          code: "version_conflict",
          detail: "A problem.",
          requestId: "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f",
          current: theirs,
        },
        { status: 409, headers: { "Content-Type": "application/problem+json" } },
      ),
    );
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Actions for Sprint 5" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Sprint 5" });
    await user.type(within(dialog).getByLabelText("Goal"), " more");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Someone else changed this sprint. Their version is shown; make your change again.",
    );
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Their name");
    expect(within(dialog).getByLabelText("Goal")).toHaveValue("Theirs");
  });

  it("edits the active sprint from its summary", async () => {
    const user = await renderBacklog();

    await user.click(
      within(region("Active sprint: Sprint 4")).getByRole("button", { name: "Edit Sprint 4" }),
    );

    expect(screen.getByRole("dialog", { name: "Edit Sprint 4" })).toBeVisible();
  });
});

describe("Backlog with sprints: deleting and starting (WS-144 section 6, test 7)", () => {
  it("deletes a planned sprint after saying its tasks go back to the backlog", async () => {
    on(`DELETE /api/v1/sprints/${s5.id}`, () => new Response(null, { status: 204 }));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Actions for Sprint 5" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dialog = screen.getByRole("alertdialog", { name: "Delete Sprint 5?" });
    expect(dialog).toHaveTextContent("Its 2 tasks go back to the backlog, unscheduled.");
    on(BACKLOG, page([b1, b2, b3, b5].map((item) => ({ ...item, sprint: null }))));
    on(OPEN_SPRINTS, page([s4, s6]));
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(calls("DELETE")).toHaveLength(1);
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Sprint 5" })).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(keysOf("Backlog")).toEqual(["OPA-1", "OPA-2", "OPA-3", "OPA-5"]);
    });
    expect(messages()).toHaveTextContent("Sprint 5 was deleted.");
  });

  it("offers no Delete for the active sprint", async () => {
    await renderBacklog();

    expect(
      within(region("Active sprint: Sprint 4")).queryByRole("button", { name: /Delete/ }),
    ).not.toBeInTheDocument();
    expect(
      within(region("Active sprint: Sprint 4")).queryByRole("button", { name: /Actions for/ }),
    ).not.toBeInTheDocument();
  });

  it("starts a planned sprint after saying how many tasks go to the first column", async () => {
    on(`POST /api/v1/sprints/${s5.id}/start`, json({ ...s5, state: "active", version: 3 }));
    const user = await renderBacklog({ open: [s5, s6] });

    await user.click(within(region("Sprint 5")).getByRole("button", { name: /^Start sprint/ }));
    const dialog = screen.getByRole("alertdialog", { name: "Start Sprint 5?" });
    expect(dialog).toHaveTextContent("Its 2 tasks go to the first column, To do.");
    on(BACKLOG, page([b2, b5]));
    on(OPEN_SPRINTS, page([{ ...s5, state: "active", version: 3 }, s6]));
    await user.click(within(dialog).getByRole("button", { name: "Start sprint" }));

    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({ version: 2 });
    await waitFor(() => {
      expect(messages()).toHaveTextContent("Sprint 5 started.");
    });
    expect(screen.getByRole("link", { name: "Go to the board" })).toHaveAttribute(
      "href",
      "/projects/OPA",
    );
    expect(await screen.findByRole("region", { name: "Active sprint: Sprint 5" })).toBeVisible();
    await waitFor(() => {
      expect(keysOf("Backlog")).toEqual(["OPA-2", "OPA-5"]);
    });
  });

  it("explains that another sprint is active", async () => {
    on(`POST /api/v1/sprints/${s5.id}/start`, problem(409, "sprint_active"));
    const user = await renderBacklog();

    await user.click(within(region("Sprint 5")).getByRole("button", { name: /^Start sprint/ }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Start sprint" }),
    );

    await waitFor(() => {
      expect(messages()).toHaveTextContent("Complete the active sprint first.");
    });
  });

  it("explains that the sprint has already started", async () => {
    on(`POST /api/v1/sprints/${s5.id}/start`, problem(409, "sprint_not_planned"));
    const user = await renderBacklog({ open: [s5, s6] });

    await user.click(within(region("Sprint 5")).getByRole("button", { name: /^Start sprint/ }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Start sprint" }),
    );

    await waitFor(() => {
      expect(messages()).toHaveTextContent("This sprint has already started.");
    });
  });

  // WS-204 test 4: a code the page did not name reads its Problem sentence, not the
  // page's generic one.
  it("explains a refusal it names no sentence for with the Problem sentence", async () => {
    on(`POST /api/v1/sprints/${s5.id}/start`, problem(403, "forbidden"));
    on(`DELETE /api/v1/sprints/${s5.id}`, problem(409, "sprint_completed"));
    const user = await renderBacklog({ open: [s5, s6] });

    await user.click(within(region("Sprint 5")).getByRole("button", { name: /^Start sprint/ }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Start sprint" }),
    );
    await waitFor(() => {
      expect(messages()).toHaveTextContent("You are not allowed to do this.");
    });

    await user.click(screen.getByRole("button", { name: "Actions for Sprint 5" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );
    await waitFor(() => {
      // The sprint's own sentence: the default speaks of a task (WS-204 review).
      expect(messages()).toHaveTextContent("This sprint is completed and can no longer change.");
    });
  });

  it("explains a refusal of an edit it names no sentence for (WS-204 test 4)", async () => {
    on(`PATCH /api/v1/sprints/${s5.id}`, problem(409, "sprint_not_planned"));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Actions for Sprint 5" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Sprint 5" });
    await user.type(within(dialog).getByLabelText("Goal"), " more");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This sprint has already started.",
    );
  });
});

describe("Backlog with sprints: the sprint rules in words (WS-144 section 9, test 11)", () => {
  it("explains a refusal of the rules with the task page's sentence", async () => {
    on(`POST /api/v1/tasks/${b2.id}/move`, problem(409, "no_active_sprint"));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Actions for OPA-2" }));
    await user.click(screen.getByRole("menuitem", { name: "Active sprint" }));

    await waitFor(() => {
      expect(messages()).toHaveTextContent(
        "No sprint is active. Start one from the backlog to put tasks on the board.",
      );
    });
  });

  it("explains subtask_follows_parent on a move between sprints", async () => {
    on(`POST /api/v1/tasks/${b2.id}/move`, problem(409, "subtask_follows_parent"));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Actions for OPA-2" }));
    await user.click(screen.getByRole("menuitem", { name: "Sprint 6" }));

    await waitFor(() => {
      expect(messages()).toHaveTextContent(
        "A sub-task stays where its parent is. Move the parent instead.",
      );
    });
  });
});

describe("Backlog with sprints: live (WS-144 section 9, test 12)", () => {
  it.each(["Start", "Edit", "Delete"] as const)(
    "keeps %s bound to the sprint named on open (WS-149)",
    async (action) => {
      const user = await renderBacklog({ open: [s5, s6] });
      if (action === "Start") {
        await user.click(within(region("Sprint 5")).getByRole("button", { name: /^Start sprint/ }));
      } else {
        await user.click(screen.getByRole("button", { name: "Actions for Sprint 5" }));
        await user.click(screen.getByRole("menuitem", { name: action }));
      }
      const dialog = screen.getByRole(action === "Edit" ? "dialog" : "alertdialog", {
        name: new RegExp(`^${action} Sprint 5`),
      });
      const next = { ...s6, name: "Other sprint", state: "active" as const, version: 2 };
      const renamed = { ...s5, name: "Renamed", version: 3 };
      on(OPEN_SPRINTS, page([next, renamed]));
      await act(() => {
        FakeSource.latest().send("sprint.changed", sprintChanged(next.id, 2));
        return Promise.resolve();
      });
      expect(await screen.findByText("Other sprint")).toBeVisible();
      expect(dialog).toHaveAccessibleName(new RegExp(`^${action} Sprint 5`));
      if (action === "Edit") await user.type(within(dialog).getByLabelText("Goal"), " more");
      const method = { Start: "POST", Edit: "PATCH", Delete: "DELETE" }[action];
      const path = `/api/v1/sprints/${s5.id}${action === "Start" ? "/start" : ""}`;
      on(`${method} ${path}`, problem(409, "version_conflict"));
      await user.click(
        within(dialog).getByRole("button", {
          name: { Start: "Start sprint", Edit: "Save", Delete: "Delete" }[action],
        }),
      );
      expect(calls(method).map(([url]) => url)).toEqual([path]);
    },
  );

  it("reads the sprints again on sprint.changed", async () => {
    await renderBacklog();
    on(OPEN_SPRINTS, page([s4, { ...s5, name: "Renamed", version: 3 }, s6]));

    act(() => {
      FakeSource.latest().send("sprint.changed", sprintChanged(s5.id, 3));
    });

    expect(await screen.findByRole("region", { name: "Renamed" })).toBeVisible();
  });

  it("reads the whole backlog again when the active sprint changed", async () => {
    await renderBacklog({ open: [s5, s6] });
    on(OPEN_SPRINTS, page([{ ...s5, state: "active", version: 3 }, s6]));
    on(BACKLOG, page([b2, b5]));

    act(() => {
      FakeSource.latest().send("sprint.changed", sprintChanged(s5.id, 3));
    });

    expect(await screen.findByRole("region", { name: "Active sprint: Sprint 5" })).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByText("Plan the release")).not.toBeInTheDocument();
    });
  });
});

describe("Backlog with sprints: read-only (WS-144 section 2, test 13)", () => {
  it("shows a Viewer every section and no control that writes", async () => {
    on(COMPLETED_SPRINTS, page([s3]));
    const user = await renderBacklog({ canWriteTasks: false, canManageSprints: false });

    expect(region("Active sprint: Sprint 4")).toBeVisible();
    expect(keysOf("Sprint 5")).toEqual(["OPA-1", "OPA-3"]);
    expect(keysOf("Backlog")).toEqual(["OPA-2", "OPA-5"]);
    expect(screen.queryByRole("button", { name: "Create sprint" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Start sprint/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Actions for/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Edit/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Move OPA/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Completed sprints" }));
    expect(await screen.findByRole("link", { name: "Sprint 3" })).toBeVisible();
  });

  it("lets a Member move tasks but not manage sprints", async () => {
    await renderBacklog({ canManageSprints: false });

    expect(screen.getByRole("button", { name: "Actions for OPA-1" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create sprint" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Start sprint/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Actions for Sprint 5" })).not.toBeInTheDocument();
  });

  it("offers nothing that writes on an archived project", async () => {
    await renderBacklog({ project: { ...sprints, archivedAt: "2026-12-01T10:00:00.000Z" } });

    expect(screen.queryByRole("button", { name: "Create sprint" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Actions for/ })).not.toBeInTheDocument();
  });
});

/** Lets the page handle what is pending, with every timer faked. */
async function pass(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function open() {
  act(() => {
    FakeSource.latest().open();
  });
}

/** The page with its stream closed and every timer faked: its tests never wait for real. */
async function renderClosed(project: Project = sprints) {
  vi.useRealTimers();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 11, 5, 12, 0));
  FakeSource.autoOpen = false;
  on(PROJECT, json(project));
  render(
    <ProjectFrame projectKey="OPA" canManageProjects={false}>
      <Backlog canWriteTasks canManageSprints />
    </ProjectFrame>,
  );
  await pass(0);
}

function sprintReads() {
  return calls("GET").filter(([url]) => `GET ${url}` === OPEN_SPRINTS).length;
}

describe("Backlog with sprints: the totals follow the tasks (WS-148 section 2, test 8)", () => {
  it.each(["task.moved", "task.updated", "task.created", "task.deleted", "task.restored"])(
    "after another person's %s",
    async (type) => {
      on(OPEN_SPRINTS, page([s4, s5, s6]));
      await renderClosed();
      open();
      await pass(2_000);
      expect(screen.getByRole("progressbar", { name: "3 of 8 tasks done" })).toBeVisible();
      const progress = { ...s4.progress, doneTasks: 4, totalTasks: 9, donePoints: 15 };
      on(OPEN_SPRINTS, page([{ ...s4, progress }, s5, s6]));
      on(`GET /api/v1/tasks/${b1.id}`, json(full({ ...b1, version: 2 })));

      act(() => {
        FakeSource.latest().send(type, { ...sprintChanged(b1.id, 2), type, entity: "task" });
      });
      await pass(1_000);

      expect(screen.getByRole("progressbar", { name: "4 of 9 tasks done" })).toBeVisible();
      expect(screen.getByText(/15 \/ 30 points/)).toBeVisible();
    },
  );
});

describe("Backlog with sprints: a sprint the page does not know (WS-148 section 4, test 9)", () => {
  async function unknown() {
    on(OPEN_SPRINTS, page([s4, s6]));
    await renderClosed();
    open();
    await pass(0);
  }

  it("shows its tasks under its name with no control, and asks for one read", async () => {
    await unknown();

    expect(keysOf("Sprint 5")).toEqual(["OPA-1", "OPA-3"]);
    expect(region("Sprint 5")).toHaveTextContent("2 tasks");
    expect(within(region("Sprint 5")).queryByRole("button")).not.toBeInTheDocument();
    expect(keysOf("Backlog")).toEqual(["OPA-2", "OPA-5"]);
    expect(sprintReads()).toBe(1);
    await pass(60_000);
    expect(sprintReads()).toBe(2);
  });

  it("moves them to its section once it is known, where they can be moved", async () => {
    await unknown();
    expect(screen.queryByRole("button", { name: "Actions for OPA-1" })).not.toBeInTheDocument();
    on(OPEN_SPRINTS, page([s4, s5, s6]));
    await pass(1_000);

    expect(screen.getAllByRole("region", { name: "Sprint 5" })).toHaveLength(1);
    expect(region("Sprint 5")).toHaveTextContent("Polish");
    fireEvent.keyDown(screen.getByRole("button", { name: "Actions for OPA-1" }), { key: "Enter" });
    await pass(0);
    on(`POST /api/v1/tasks/${b1.id}/move`, json(full({ ...b1, version: 2 })));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to bottom" }));
    await pass(0);
    expect(bodyOf(calls("POST")[0]?.[1])).toMatchObject({ sprintId: s5.id });
  });

  it("is not a place to move to, and the other rows still move", async () => {
    await unknown();
    fireEvent.keyDown(screen.getByRole("button", { name: "Actions for OPA-2" }), { key: "Enter" });
    await pass(0);
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Move to top",
      "Move to bottom",
      "Sprint 6",
      "Active sprint",
    ]);
  });

  it("keeps its section under a filter that hides its tasks", async () => {
    navigation.search = new URLSearchParams("q=login");
    on(`${BACKLOG}&q=login`, page([b2]));
    await unknown();
    expect(region("Sprint 5")).toHaveTextContent("No matching tasks");
  });

  it("asks again for another set of unknown sprints", async () => {
    await unknown();
    await pass(10_000);
    expect(sprintReads()).toBe(2);
    const s7 = sprint(7, "planned", "2027-01-12", "2027-01-25");
    on(BACKLOG, page([b1, b2, inBacklog(8, s7)]));
    act(() => {
      FakeSource.latest().drop();
    });
    open();
    await pass(0);
    // The reconnect's own read, then the new set's.
    await pass(10_000);
    expect(sprintReads()).toBe(4);
    expect(keysOf("Sprint 7")).toEqual(["OPA-8"]);
  });
});

describe("Backlog with sprints: a read that fails (WS-148 section 5, test 11)", () => {
  it("keeps the backlog, an open dialog and what is typed in it, and says so with Retry", async () => {
    on(ALL_SPRINTS, page([s4, s5, s6]));
    const user = await renderBacklog();
    await user.click(screen.getByRole("button", { name: "Create sprint" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a sprint" });
    await user.type(within(dialog).getByLabelText("Goal"), "Half typed");
    on(OPEN_SPRINTS, problem(500, "internal_error"));
    act(() => {
      FakeSource.latest().send("sprint.changed", sprintChanged(s5.id, 3));
    });

    expect(await screen.findByText("The sprints could not be refreshed.")).toBeInTheDocument();
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Goal")).toHaveValue("Half typed");

    await user.keyboard("{Escape}");
    expect(keysOf("Sprint 5")).toEqual(["OPA-1", "OPA-3"]);
    on(OPEN_SPRINTS, page([s4, { ...s5, name: "Renamed", version: 3 }, s6]));
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("region", { name: "Renamed" })).toBeVisible();
    expect(screen.queryByText("The sprints could not be refreshed.")).not.toBeInTheDocument();
  });
});

describe("Backlog with sprints: the new sprint's defaults cannot be read (WS-237)", () => {
  const notice = "Could not read the project's sprints, so no name or dates are proposed.";

  it("says so with Retry, proposes nothing, and creates what the person typed (test 2)", async () => {
    on(ALL_SPRINTS, problem(500, "internal_error"));
    const created = sprint(8, "planned", "2027-02-01", "2027-02-14", { name: "Hardening" });
    on("POST /api/v1/projects/OPA/sprints", json(created, 201));
    const user = await renderBacklog();

    await user.click(screen.getByRole("button", { name: "Create sprint" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a sprint" });
    expect(await within(dialog).findByText(notice)).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Retry" })).toBeVisible();
    expect(within(dialog).getByLabelText("Name")).toHaveValue("");
    expect(within(dialog).getByLabelText("Start date")).toHaveValue("");
    expect(within(dialog).getByLabelText("End date")).toHaveValue("");

    await user.type(within(dialog).getByLabelText("Name"), "Hardening");
    fireEvent.change(within(dialog).getByLabelText("Start date"), {
      target: { value: "2027-02-01" },
    });
    fireEvent.change(within(dialog).getByLabelText("End date"), {
      target: { value: "2027-02-14" },
    });
    await user.click(within(dialog).getByRole("button", { name: "Create sprint" }));

    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({
      name: "Hardening",
      startDate: "2027-02-01",
      endDate: "2027-02-14",
    });
    expect(await screen.findByRole("region", { name: "Hardening" })).toBeVisible();
  });

  it("proposes the defaults once Retry reads the sprints (test 3)", async () => {
    on(ALL_SPRINTS, problem(500, "internal_error"));
    const user = await renderBacklog();
    await user.click(screen.getByRole("button", { name: "Create sprint" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a sprint" });
    await within(dialog).findByText(notice);

    on(ALL_SPRINTS, page([s3, s4, s5, s6]));
    await user.click(within(dialog).getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(within(dialog).getByLabelText("Name")).toHaveValue("Sprint 5");
    });
    expect(within(dialog).getByLabelText("Start date")).toHaveValue("2027-01-12");
    expect(within(dialog).getByLabelText("End date")).toHaveValue("2027-01-26");
    expect(within(dialog).queryByText(notice)).not.toBeInTheDocument();
  });

  it("keeps the notice and the focus while Retry reads, then focuses the name (test 6)", async () => {
    on(ALL_SPRINTS, problem(500, "internal_error"));
    const user = await renderBacklog();
    await user.click(screen.getByRole("button", { name: "Create sprint" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a sprint" });
    await within(dialog).findByText(notice);

    const answer = hold(ALL_SPRINTS);
    await user.click(within(dialog).getByRole("button", { name: "Retry" }));
    expect(within(dialog).getByText(notice)).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Retry" })).toHaveFocus();

    await act(async () => {
      await answer(page([s3, s4, s5, s6]));
    });
    await waitFor(() => {
      expect(within(dialog).queryByText(notice)).not.toBeInTheDocument();
    });
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Sprint 5");
    expect(within(dialog).getByLabelText("Name")).toHaveFocus();
  });

  it("ends a typed start date's sprint 14 days after it (test 7)", async () => {
    const answer = hold(ALL_SPRINTS);
    const user = await renderBacklog();
    await user.click(screen.getByRole("button", { name: "Create sprint" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a sprint" });
    fireEvent.change(within(dialog).getByLabelText("Start date"), {
      target: { value: "2027-03-01" },
    });

    await act(async () => {
      await answer(page([s3, s4, s5, s6]));
    });

    await waitFor(() => {
      expect(within(dialog).getByLabelText("Name")).toHaveValue("Sprint 5");
    });
    expect(within(dialog).getByLabelText("Start date")).toHaveValue("2027-03-01");
    expect(within(dialog).getByLabelText("End date")).toHaveValue("2027-03-15");
  });

  it("keeps a name typed before the defaults arrive, and fills the dates (test 4)", async () => {
    const answer = hold(ALL_SPRINTS);
    const user = await renderBacklog();
    await user.click(screen.getByRole("button", { name: "Create sprint" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a sprint" });
    await user.type(within(dialog).getByLabelText("Name"), "Hardening");

    await act(async () => {
      await answer(page([s3, s4, s5, s6]));
    });

    await waitFor(() => {
      expect(within(dialog).getByLabelText("Start date")).toHaveValue("2027-01-12");
    });
    expect(within(dialog).getByLabelText("End date")).toHaveValue("2027-01-26");
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Hardening");
  });

  it("says so in Portuguese (test 5)", async () => {
    on(ALL_SPRINTS, problem(500, "internal_error"));
    const user = await renderBacklog({ language: "pt-PT" });
    await user.click(screen.getByRole("button", { name: "Criar sprint" }));
    const dialog = await screen.findByRole("dialog", { name: "Criar um sprint" });

    expect(
      await within(dialog).findByText(
        "Não foi possível ler os sprints do projeto, por isso não se propõe nome nem datas.",
      ),
    ).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Tentar novamente" })).toBeVisible();
  });
});

describe("Backlog with sprints: during a drag (WS-148 section 6, test 11)", () => {
  async function ready() {
    on(OPEN_SPRINTS, page([s4, s5, s6]));
    await renderClosed();
    open();
    await pass(2_000);
  }

  function changed() {
    act(() => {
      FakeSource.latest().send("sprint.changed", sprintChanged(s6.id, null));
    });
  }

  async function pickUp(kind: "pointer" | "keyboard") {
    const handle = screen.getByRole("button", { name: "Move OPA-1 Plan the release" });
    if (kind === "pointer") {
      fireEvent.mouseDown(handle, { button: 0, clientX: 5, clientY: 5 });
      fireEvent.mouseMove(document, { buttons: 1, clientX: 5, clientY: 25 });
    } else {
      handle.focus();
      fireEvent.keyDown(handle, { code: "Space", key: " " });
    }
    await pass(50);
    expect(screen.getByText("Picked up OPA-1.")).toBeInTheDocument();
    return handle;
  }

  it.each(["pointer", "keyboard"] as const)(
    "a read that ends during a %s drag waits for its end",
    async (kind) => {
      await ready();
      const handle = await pickUp(kind);
      on(OPEN_SPRINTS, page([s4, { ...s5, name: "Renamed", version: 3 }]));
      changed();
      await pass(50);
      expect(sprintReads()).toBe(2);
      expect(region("Sprint 5")).toBeVisible();
      expect(region("Sprint 6")).toBeVisible();
      expect(handle).toBeInTheDocument();

      fireEvent.keyDown(document, { code: "Escape", key: "Escape" });
      await pass(50);
      expect(region("Renamed")).toBeVisible();
      expect(screen.queryByRole("region", { name: "Sprint 6" })).not.toBeInTheDocument();
    },
  );

  it("a read that fails during a drag says so only at its end", async () => {
    await ready();
    await pickUp("pointer");
    on(OPEN_SPRINTS, problem(500, "internal_error"));
    changed();
    await pass(50);
    expect(region("Sprint 5")).toBeVisible();
    expect(screen.queryByText("The sprints could not be refreshed.")).not.toBeInTheDocument();
    fireEvent.keyDown(document, { code: "Escape", key: "Escape" });
    await pass(50);
    expect(screen.getByText("The sprints could not be refreshed.")).toBeVisible();
  });

  it("is not left on by a drag whose list went away", async () => {
    await ready();
    await pickUp("pointer");
    on(PROJECT, json({ ...sprints, archivedAt: "2026-12-05T11:00:00.000Z", version: 99 }));
    act(() => {
      FakeSource.latest().send("project.changed", {
        ...sprintChanged(opa.id, 99),
        type: "project.changed",
        entity: "project",
      });
    });
    await pass(50);
    on(OPEN_SPRINTS, page([s4, { ...s5, name: "Renamed", version: 3 }, s6]));
    changed();
    await pass(50);
    expect(region("Renamed")).toBeVisible();
  });

  it("a drop onto a section that the held read removes is refused in words, in the right state", async () => {
    // jsdom lays nothing out: each section takes a band of the page, its rows in order.
    const bands: Readonly<Record<string, number>> = {
      "Sprint 5": 0,
      "Sprint 6": 400,
      Backlog: 800,
    };
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const top = bands[this.closest("section")?.querySelector("h2")?.textContent ?? ""] ?? 0;
      const row = this.closest("li");
      if (row === null) return new DOMRect(0, top, 600, 300);
      const index = [...(row.parentElement?.children ?? [])].indexOf(row);
      return new DOMRect(0, top + index * 90, 600, 80);
    });
    await ready();
    await pickUp("pointer");
    fireEvent.mouseMove(document, { buttons: 1, clientX: 50, clientY: 500 });
    await pass(50);
    expect(screen.getByText("OPA-1 is in Sprint 6, position 1 of 1.")).toBeInTheDocument();

    // Someone deletes Sprint 6, and the page reads that while the row hangs over it.
    on(OPEN_SPRINTS, page([s4, s5]));
    changed();
    await pass(50);
    expect(sprintReads()).toBe(2);
    expect(region("Sprint 6")).toBeVisible();
    on(
      `POST /api/v1/tasks/${b1.id}/move`,
      problem(400, "invalid_request", [{ path: "sprintId", message: "Not a sprint." }]),
    );
    fireEvent.mouseUp(document, { clientX: 50, clientY: 500 });
    await pass(1_000);

    // One request, for the sprint that was chosen; refused in words, and back in its place.
    expect(calls("POST")).toHaveLength(1);
    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({ columnId: null, sprintId: s6.id, version: 1 });
    expect(messages()).toHaveTextContent("Could not move OPA-1. The backlog was refreshed.");
    expect(keysOf("Sprint 5")).toEqual(["OPA-1", "OPA-3"]);
    expect(keysOf("Backlog")).toEqual(["OPA-2", "OPA-5"]);
    expect(screen.queryByRole("region", { name: "Sprint 6" })).not.toBeInTheDocument();
  });
});

// WS-188 tests 3 and 4: the sprint backlog and its dialogs in the reader's language. The
// sprint names, goals, task keys and column names stay stored, in the same order.
describe("Backlog with sprints: in Português (WS-188)", () => {
  it("writes its sections in Portuguese over the stored names, in the same order", async () => {
    await renderBacklog({ open: [s4, s6, s5], language: "pt-PT" });

    const names = screen
      .getAllByRole("region")
      .map((item) => item.getAttribute("aria-label") ?? item.querySelector("h2")?.textContent ?? "")
      .filter((name) => /sprint|backlog/i.test(name));
    expect(names).toEqual([
      "Sprint ativo: Sprint 4",
      "Sprint 5",
      "Sprint 6",
      "Backlog",
      "Sprints concluídos",
    ]);
    const active = region("Sprint ativo: Sprint 4");
    expect(active).toHaveTextContent("Faltam 9 dias");
    expect(within(active).getByRole("link", { name: "Abrir o quadro" })).toBeVisible();
    expect(within(active).getByRole("button", { name: "Editar Sprint 4" })).toBeVisible();
    const planned = region("Sprint 5");
    expect(planned).toHaveTextContent(
      `${formatCalendarDate("pt-PT", "2026-12-15")} – ${formatCalendarDate("pt-PT", "2026-12-28")}`,
    );
    expect(planned).toHaveTextContent("Polish");
    expect(planned).toHaveTextContent("2 tarefas · 5 pontos");
    expect(within(planned).getByRole("button", { name: "Iniciar sprint Sprint 5" })).toBeVisible();
    expect(keysOf("Sprint 5")).toEqual(["OPA-1", "OPA-3"]);
    expect(region("Sprint 6")).toHaveTextContent(
      "Ainda sem tarefas. Arraste tarefas para aqui ou use Mover para.",
    );
    expect(region("Sprint 6")).toHaveTextContent("0 tarefas");
    expect(
      within(region("Backlog")).getByRole("button", { name: "Adicionar tarefa" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Criar sprint" })).toBeVisible();
  });

  it("names a row's moves in Portuguese, with the stored sprint names", async () => {
    const user = await renderBacklog({ language: "pt-PT" });

    await user.click(screen.getByRole("button", { name: "Ações de OPA-1" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Mover para o topo",
      "Mover para o fim",
      "Sprint 6",
      "Backlog",
      "Sprint ativo",
    ]);
  });

  it("creates a sprint in Portuguese, with the catalog's sentence for each field's 400", async () => {
    on(ALL_SPRINTS, page([s4, s5, s6]));
    on(
      "POST /api/v1/projects/OPA/sprints",
      problem(400, "invalid_request", [
        { path: "endDate", message: "The end date may not be before the start date." },
        { path: "name", message: "Too long." },
        { path: "goal", message: "Too long." },
      ]),
    );
    const user = await renderBacklog({ language: "pt-PT" });

    await user.click(screen.getByRole("button", { name: "Criar sprint" }));
    const dialog = await screen.findByRole("dialog", { name: "Criar um sprint" });
    expect(dialog).toHaveTextContent(
      "Começa planeado. Arraste tarefas para ele e depois inicie-o a partir do backlog.",
    );
    await waitFor(() => {
      expect(within(dialog).getByLabelText("Nome")).toHaveValue("Sprint 4");
    });
    fireEvent.change(within(dialog).getByLabelText("Data de fim"), {
      target: { value: "2027-01-01" },
    });
    expect(within(dialog).getByLabelText("Objetivo")).toBeVisible();
    expect(within(dialog).getByLabelText("Data de início")).toHaveValue("2027-01-12");
    await user.click(within(dialog).getByRole("button", { name: "Criar sprint" }));

    await waitFor(() => {
      expect(within(dialog).getByLabelText("Data de fim")).toHaveAccessibleDescription(
        "A data de fim não pode ser anterior à data de início.",
      );
    });
    expect(within(dialog).getByLabelText("Nome")).toHaveAccessibleDescription(
      "Use no máximo 100 carateres.",
    );
    expect(within(dialog).getByLabelText("Objetivo")).toHaveAccessibleDescription(
      "Use no máximo 2000 carateres.",
    );
  });

  it("asks before starting and deleting, in Portuguese, and explains sprint_active", async () => {
    on(`POST /api/v1/sprints/${s5.id}/start`, problem(409, "sprint_active"));
    const user = await renderBacklog({ language: "pt-PT" });

    await user.click(screen.getByRole("button", { name: "Ações de Sprint 5" }));
    await user.click(screen.getByRole("menuitem", { name: "Eliminar" }));
    const remove = screen.getByRole("alertdialog", { name: "Eliminar Sprint 5?" });
    expect(remove).toHaveTextContent("As suas 2 tarefas voltam ao backlog, sem sprint.");
    await user.click(within(remove).getByRole("button", { name: "Cancelar" }));

    await user.click(within(region("Sprint 5")).getByRole("button", { name: /^Iniciar sprint/ }));
    const start = screen.getByRole("alertdialog", { name: "Iniciar Sprint 5?" });
    expect(start).toHaveTextContent("As suas 2 tarefas vão para a primeira coluna, To do.");
    await user.click(within(start).getByRole("button", { name: "Iniciar sprint" }));

    await waitFor(() => {
      expect(screen.getByRole("status", { name: "Mensagens do backlog" })).toHaveTextContent(
        "Conclua primeiro o sprint ativo.",
      );
    });
  });

  it("opens the completed sprints in Portuguese", async () => {
    on(COMPLETED_SPRINTS, page([s3]));
    const user = await renderBacklog({ language: "pt-PT" });

    const completed = region("Sprints concluídos");
    await user.click(within(completed).getByRole("button", { name: "Sprints concluídos" }));

    expect(await within(completed).findByRole("link", { name: "Sprint 3" })).toBeVisible();
    expect(completed).toHaveTextContent(
      `${formatCalendarDate("pt-PT", "2026-11-17")} – ${formatCalendarDate("pt-PT", "2026-11-30")}`,
    );
    expect(
      within(completed).getByRole("progressbar", { name: "5 de 6 tarefas concluídas" }),
    ).toBeVisible();
  });

  it("says when no sprint is active, in Portuguese", async () => {
    await renderBacklog({ open: [s5, s6], language: "pt-PT" });

    expect(screen.getByText("Nenhum sprint está ativo.")).toBeVisible();
  });
});
