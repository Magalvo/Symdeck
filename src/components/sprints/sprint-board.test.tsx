import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  COLUMNS,
  doing,
  done,
  full,
  json,
  onBoardTasks,
  opa,
  OPEN_TASKS,
  page,
  PROJECT,
  task,
  todo,
} from "@/components/board/test-data";
import { bodyOf, calls, hold, installFetch, on, problem } from "@/components/fake-api";
import { expectFieldHelp } from "@/components/field-help/expect-field-help";
import { InterfaceLanguageProvider } from "@/components/interface-language";
import { FakeSource } from "@/hooks/fake-event-source";
import { formatCalendarDate, type InterfaceLanguage } from "@/lib/i18n";
import type { Project } from "@/lib/schemas/projects";
import type { Sprint } from "@/lib/schemas/sprints";
import type { TaskSummary } from "@/lib/schemas/tasks";

import { ALL_SPRINTS, OPEN_SPRINTS, refOf, sprint, sprintChanged } from "./test-data";

const navigation = vi.hoisted(() => ({ search: new URLSearchParams() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/projects/OPA",
  useSearchParams: () => navigation.search,
}));

const { ProjectFrame } = await import("@/components/projects/project-frame");
const { Board } = await import("@/components/board/board");

// The board of a project with sprints (WS-144 sections 7 to 9): tests 8, 9 and 10, and the
// board's parts of tests 11, 12 and 13.

const sprints: Project = { ...opa, sprintsEnabled: true };

const s4 = sprint(4, "active", "2026-12-01", "2026-12-14", {
  goal: "Ship the release",
  version: 3,
  progress: { doneTasks: 3, totalTasks: 8, donePoints: 12, totalPoints: 30, unestimated: 2 },
});
const s5 = sprint(5, "planned", "2026-12-15", "2026-12-28");
const s6 = sprint(6, "planned", "2026-12-29", "2027-01-11");

function inSprint(number: number, columnId: string, extra: Partial<TaskSummary> = {}) {
  return task(number, columnId, { sprint: refOf(s4), ...extra });
}

function subOf(parent: TaskSummary) {
  return { parent: { id: parent.id, key: parent.key, title: parent.title } };
}

// Families (WS-142 section 5): t2 is done with its sub-tasks t3, t4 and t7, two of them
// unfinished; t5 is not done, so its done sub-task t6 leaves with it; t1 is alone.
const t1 = inSprint(1, todo.id, { title: "Write the board" });
const t2 = inSprint(2, done.id, { title: "Ship the login" });
const t3 = inSprint(3, doing.id, subOf(t2));
const t4 = inSprint(4, done.id, subOf(t2));
const t5 = inSprint(5, doing.id, { title: "A story" });
const t6 = inSprint(6, done.id, subOf(t5));
const t7 = inSprint(7, todo.id, subOf(t2));

async function renderBoard({
  project = sprints,
  canWriteTasks = true,
  canManageSprints = true,
  open = [s4, s5, s6],
  openRead = page(open),
  language = "en",
}: {
  project?: Project;
  canWriteTasks?: boolean;
  canManageSprints?: boolean;
  open?: Sprint[];
  /** The answer to the read of the open sprints; `open` by default. */
  openRead?: () => Response;
  language?: InterfaceLanguage;
} = {}) {
  on(PROJECT, json(project));
  on(OPEN_SPRINTS, openRead);
  const user = userEvent.setup();
  const tree = (manage: boolean) => (
    <InterfaceLanguageProvider language={language}>
      <ProjectFrame projectKey="OPA" canManageProjects={false}>
        <Board canWriteTasks={canWriteTasks} canManageSprints={manage} />
      </ProjectFrame>
    </InterfaceLanguageProvider>
  );
  const view = render(tree(canManageSprints));
  await screen.findByRole("status", {
    name: language === "en" ? "Board messages" : "Mensagens do quadro",
  });
  return Object.assign(user, {
    losePermission: () => {
      view.rerender(tree(false));
    },
  });
}

async function renderWithHeader(options: Parameters<typeof renderBoard>[0] = {}) {
  const user = await renderBoard(options);
  await screen.findByRole("region", { name: /^Done/ });
  await screen.findByRole("region", { name: /^(Active sprint|Sprint ativo)/ });
  return user;
}

function header() {
  return screen.getByRole("region", { name: "Active sprint: Sprint 4" });
}

function messages() {
  return screen.getByRole("status", { name: "Board messages" });
}

function column(name: string) {
  return screen.getByRole("region", { name: new RegExp(`^${name}`) });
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
  onBoardTasks([t1, t7, t3, t5, t2, t4, t6]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Board with sprints: the header (WS-144 section 7, test 8)", () => {
  it("shows the active sprint's name, dates, days left, goal, progress and points above the filter", async () => {
    await renderWithHeader();

    expect(header()).toHaveTextContent("Dec 1, 2026 – Dec 14, 2026");
    expect(header()).toHaveTextContent("9 days left");
    expect(header()).toHaveTextContent("Ship the release");
    expect(
      within(header()).getByRole("progressbar", { name: "3 of 8 tasks done" }),
    ).toHaveAttribute("aria-valuenow", "3");
    expect(header()).toHaveTextContent("12 / 30 points");
    expect(header()).toHaveTextContent("2 not estimated");
    // Above the filter bar.
    const bar = screen.getByRole("search", { name: "Filter tasks" });
    expect(header().compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(bar).queryByRole("button", { name: "Sprint" })).not.toBeInTheDocument();
  });

  it("says how long ago an overrun sprint ended", async () => {
    vi.setSystemTime(new Date(2026, 11, 16, 12, 0));
    await renderWithHeader();

    expect(header()).toHaveTextContent("Ended 2 days ago");
  });

  it("offers Complete sprint to a Manager only", async () => {
    await renderWithHeader();
    expect(within(header()).getByRole("button", { name: "Complete sprint" })).toBeVisible();
  });

  it("adds a task to the active sprint, and says so", async () => {
    const added = inSprint(40, todo.id, { title: "New one" });
    on("POST /api/v1/projects/OPA/tasks", json(full(added), 201));
    const user = await renderWithHeader();

    await user.click(within(column("To do")).getByRole("button", { name: "Add task" }));
    const dialog = screen.getByRole("dialog", { name: "Add a task to To do" });
    await user.type(within(dialog).getByLabelText("Title"), "New one");
    await user.click(within(dialog).getByRole("button", { name: "Add task" }));

    await waitFor(() => {
      expect(messages()).toHaveTextContent("OPA-40 was added to Sprint 4, To do.");
    });
  });
});

describe("Board with sprints: no active sprint (WS-144 section 7, test 9)", () => {
  it("shows an empty state linking to the backlog, and no columns", async () => {
    onBoardTasks([]);
    await renderBoard({ open: [s5, s6] });

    expect(await screen.findByText("No sprint is active.")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Plan and start a sprint in the backlog" }),
    ).toHaveAttribute("href", "/projects/OPA/backlog");
    expect(screen.queryByRole("region", { name: /^To do/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /^Active sprint/ })).not.toBeInTheDocument();
  });
});

describe("Board with sprints: the sprints cannot be read (WS-237 test 1)", () => {
  it("shows the error and Retry with no columns, filter bar or Add task, and the board after Retry", async () => {
    const user = await renderBoard({ openRead: problem(500, "internal_error") });

    expect(await screen.findByText("Could not load the sprint.")).toBeVisible();
    // The board's own read answered: its columns would be drawn by now.
    await waitFor(() => {
      expect(screen.queryByText("Loading the board…")).not.toBeInTheDocument();
    });
    expect(screen.queryByRole("region", { name: /^To do/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("search", { name: "Filter tasks" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /^Active sprint/ })).not.toBeInTheDocument();

    on(OPEN_SPRINTS, page([s4, s5, s6]));
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("region", { name: "Active sprint: Sprint 4" })).toBeVisible();
    expect(screen.queryByText("Could not load the sprint.")).not.toBeInTheDocument();
    expect(column("To do")).toBeVisible();
    expect(screen.getByRole("search", { name: "Filter tasks" })).toBeVisible();
  });
});

describe("Board with sprints: completing (WS-144 section 8, test 10)", () => {
  async function openComplete(options: Parameters<typeof renderBoard>[0] = {}) {
    const user = await renderWithHeader(options);
    await user.click(within(header()).getByRole("button", { name: "Complete sprint" }));
    return { user, dialog: screen.getByRole("dialog", { name: "Complete Sprint 4?" }) };
  }

  function target(dialog: HTMLElement): HTMLSelectElement {
    return within(dialog).getByLabelText("Move the unfinished work to");
  }

  const completePath = `/api/v1/sprints/${s4.id}/complete`;
  const completed = {
    ...s4,
    state: "completed" as const,
    version: 4,
    unfinishedSubtasksKept: 0,
  };
  const started = { ...s6, state: "active" as const, version: 2 };

  async function changeOpen(open: Sprint[], id = s4.id, version: number | null = 4) {
    on(OPEN_SPRINTS, page(open));
    await act(() => {
      FakeSource.latest().send("sprint.changed", sprintChanged(id, version));
      return Promise.resolve();
    });
  }

  it.each(["separate", "combined"])(
    "closes instead of retargeting on %s reads (WS-149)",
    async (reads) => {
      const { user, dialog } = await openComplete();
      const submit = within(dialog).getByRole("button", { name: "Complete sprint" });
      onBoardTasks([]);
      if (reads === "separate") {
        await changeOpen([s5, s6]);
        expect(await screen.findByText("No sprint is active.")).toBeVisible();
      }
      await changeOpen([s5, started], started.id, 2);
      const next = await screen.findByText("Active sprint: Sprint 6", { exact: true });
      fireEvent.click(submit);
      const retargeted = screen.queryByRole("dialog", { name: "Complete Sprint 6?" });
      if (retargeted)
        await user.click(within(retargeted).getByRole("button", { name: "Complete sprint" }));
      expect(calls("POST")).toHaveLength(0);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(messages()).toHaveTextContent("Sprint 4 is no longer active.");
      expect(next).toBeVisible();
      await waitFor(() =>
        expect(screen.getByRole("group", { name: "Project board" })).toHaveFocus(),
      );
    },
  );

  // WS-151 test 4: help next to where the unfinished work goes.
  it("has help next to the destination, and completes the same with its box open (WS-151)", async () => {
    const { user, dialog } = await openComplete();
    on(`POST ${completePath}`, json(completed));

    expectFieldHelp(dialog, [["Move the unfinished work to", "unfinished work"]]);
    await user.click(within(dialog).getByRole("button", { name: "About unfinished work" }));
    const before = target(dialog).value;
    await user.click(within(dialog).getByRole("button", { name: "Complete sprint" }));

    expect(calls("POST").map(([url]) => url)).toEqual([completePath]);
    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({
      moveUnfinishedTo: before,
      version: s4.version,
    });
  });

  it("uses the renamed sprint and latest version, keeping the same id (WS-149)", async () => {
    const { user } = await openComplete();
    on(`POST ${completePath}`, json({ ...completed, name: "Release sprint", version: 5 }));
    await changeOpen([
      { ...s4, name: "Release sprint", endDate: "2026-12-16", version: 4 },
      s5,
      s6,
    ]);
    const dialog = await screen.findByRole("dialog", { name: "Complete Release sprint?" });
    await user.click(within(dialog).getByRole("button", { name: "Complete sprint" }));
    expect(calls("POST").map(([url]) => url)).toEqual([completePath]);
    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({ moveUnfinishedTo: s5.id, version: 4 });
  });

  it("can only send the original sprint while the replacement read is in flight (WS-149)", async () => {
    const { user, dialog } = await openComplete();
    const release = hold(OPEN_SPRINTS);
    on(`POST ${completePath}`, problem(409, "sprint_not_active"));
    onBoardTasks([]);
    await changeOpen([s5, started], started.id, 2);

    await user.click(within(dialog).getByRole("button", { name: "Complete sprint" }));
    expect(calls("POST").map(([url]) => url)).toEqual([completePath]);
    await act(() => release(page([s5, started])));
    expect(await screen.findByText("Active sprint: Sprint 6", { exact: true })).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([true, false])(
    "announces its own completion once (event first: %s)",
    async (eventFirst) => {
      const { user, dialog } = await openComplete();
      const answer = hold(`POST ${completePath}`);
      await user.click(within(dialog).getByRole("button", { name: "Complete sprint" }));
      expect(calls("POST").map(([url]) => url)).toEqual([completePath]);
      onBoardTasks([]);
      if (eventFirst) {
        await changeOpen([s5, started], started.id, 2);
        expect(await screen.findByText("Active sprint: Sprint 6", { exact: true })).toBeVisible();
        expect(screen.getByRole("dialog", { name: "Complete Sprint 4?" })).toBeVisible();
        expect(screen.getByLabelText("Board messages")).not.toHaveTextContent("no longer active");
      }
      await act(() => answer(json(completed)));
      if (!eventFirst) await changeOpen([s5, started], started.id, 2);
      await waitFor(() => expect(messages()).toHaveTextContent("Sprint 4 completed:"));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    },
  );

  it.each(["deleted", "active", "completed"] as const)(
    "requires a new destination when it is %s (WS-149)",
    async (state) => {
      const { user, dialog } = await openComplete();
      const changed = {
        ...s5,
        state: state === "deleted" ? ("planned" as const) : state,
        version: 2,
      };
      await changeOpen(
        [s4, s6, ...(state === "deleted" ? [] : [changed])],
        s5.id,
        state === "deleted" ? null : 2,
      );
      const unavailable = await within(dialog).findByRole("option", {
        name: "Sprint 5 (no longer available)",
      });
      expect(unavailable).toBeDisabled();
      expect(target(dialog)).toHaveValue(s5.id);
      expect(within(dialog).getByRole("alert")).toHaveTextContent(
        "Sprint 5 can no longer take the work. Choose another place.",
      );
      const submit = within(dialog).getByRole("button", { name: "Complete sprint" });
      expect(submit).toBeDisabled();
      const form = submit.closest("form");
      if (form === null) throw new Error("Missing sprint completion form");
      fireEvent.submit(form);
      expect(calls("POST")).toHaveLength(0);
      on(`POST ${completePath}`, json(completed));
      await user.selectOptions(target(dialog), s6.id);
      await user.click(submit);
      expect(bodyOf(calls("POST")[0]?.[1])).toEqual({ moveUnfinishedTo: s6.id, version: 3 });
    },
  );

  it("waits for the full board reload to settle before sending counts (WS-149)", async () => {
    const { user, dialog } = await openComplete();
    const release = hold(OPEN_TASKS);
    const reads = calls("GET").filter(([url]) => url === OPEN_TASKS.slice(4)).length;
    act(() => {
      FakeSource.latest().open();
    });
    await waitFor(() => {
      expect(calls("GET").filter(([url]) => url === OPEN_TASKS.slice(4))).toHaveLength(reads + 1);
    });
    const submit = within(dialog).getByRole("button", { name: "Complete sprint" });
    expect(submit).toBeDisabled();
    await user.click(submit);
    expect(calls("POST")).toHaveLength(0);
    await act(() => release(page([t1])));
    await waitFor(() => expect(submit).toBeEnabled());
    expect(dialog).toHaveTextContent("1 unfinished task leaves the board.");
  });

  it("closes New sprint along with the completion and restores focus (WS-149)", async () => {
    const { user, dialog } = await openComplete();
    on(ALL_SPRINTS, page([s4, s5, s6]));
    await user.selectOptions(target(dialog), "New sprint…");
    const create = await screen.findByRole("dialog", { name: "Create a sprint" });
    await user.type(within(create).getByLabelText("Name"), " draft");
    await changeOpen([s5, s6]);
    expect(await screen.findByText("No sprint is active.")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(messages()).toHaveTextContent("Sprint 4 is no longer active.");
    await waitFor(() => expect(screen.getByRole("group", { name: "Project board" })).toHaveFocus());
  });

  it.each(["archive", "permission"])(
    "closes and announces when access changes: %s (WS-149)",
    async (reason) => {
      const { user, dialog } = await openComplete();
      const submit = within(dialog).getByRole("button", { name: "Complete sprint" });
      if (reason === "permission") {
        user.losePermission();
      } else {
        on(PROJECT, json({ ...sprints, version: 9, archivedAt: "2026-12-05T12:00:00.000Z" }));
        await act(() => {
          FakeSource.latest().send("project.changed", {
            ...sprintChanged(opa.id, 9),
            type: "project.changed",
            entity: "project",
          });
          return Promise.resolve();
        });
      }
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
      fireEvent.click(submit);
      expect(calls("POST")).toHaveLength(0);
      expect(messages()).toHaveTextContent(
        reason === "archive" ? "The project is archived." : "You can no longer manage sprints.",
      );
      await waitFor(() =>
        expect(screen.getByRole("group", { name: "Project board" })).toHaveFocus(),
      );
    },
  );

  it("counts the done tasks, the unfinished ones and the sub-tasks kept with a done parent", async () => {
    const { dialog } = await openComplete();

    expect(dialog).toHaveTextContent("2 done tasks stay as the sprint's record.");
    expect(dialog).toHaveTextContent("3 unfinished tasks leave the board.");
    expect(dialog).toHaveTextContent(
      "2 unfinished sub-tasks stay with their done parent, as part of the record.",
    );
  });

  it("offers the planned sprints, the backlog and a new sprint, the next planned one first", async () => {
    const { dialog } = await openComplete();

    expect([...target(dialog).options].map((option) => option.text)).toEqual([
      "Sprint 5",
      "Sprint 6",
      "Backlog (unscheduled)",
      "New sprint…",
    ]);
    expect(target(dialog).selectedOptions[0]?.text).toBe("Sprint 5");
  });

  it("chooses the backlog by default when no sprint is planned", async () => {
    const { dialog } = await openComplete({ open: [s4] });

    expect(target(dialog).selectedOptions[0]?.text).toBe("Backlog (unscheduled)");
  });

  it("completes the sprint, says what happened, and follows at once", async () => {
    on(`POST /api/v1/sprints/${s4.id}/complete`, () =>
      Response.json({
        ...s4,
        state: "completed",
        completedAt: "2026-12-05T12:00:00.000Z",
        version: 4,
        progress: { doneTasks: 3, totalTasks: 7, donePoints: 0, totalPoints: 0, unestimated: 7 },
        unfinishedSubtasksKept: 2,
      }),
    );
    const { user, dialog } = await openComplete();
    on(OPEN_SPRINTS, page([s5, s6]));
    onBoardTasks([]);

    await user.click(within(dialog).getByRole("button", { name: "Complete sprint" }));

    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({ moveUnfinishedTo: s5.id, version: 3 });
    await waitFor(() => {
      expect(messages()).toHaveTextContent(
        "Sprint 4 completed: 2 done, 3 moved to Sprint 5. 2 unfinished sub-tasks stay with their done parent.",
      );
    });
    expect(await screen.findByText("No sprint is active.")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("sends the unfinished work to the backlog with null", async () => {
    on(`POST /api/v1/sprints/${s4.id}/complete`, () =>
      Response.json({
        ...s4,
        state: "completed",
        version: 4,
        unfinishedSubtasksKept: 0,
      }),
    );
    const { user, dialog } = await openComplete();

    await user.selectOptions(target(dialog), "Backlog (unscheduled)");
    await user.click(within(dialog).getByRole("button", { name: "Complete sprint" }));

    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({ moveUnfinishedTo: null, version: 3 });
    await waitFor(() => {
      expect(messages()).toHaveTextContent("Sprint 4 completed: 2 done, 3 moved to the backlog.");
    });
  });

  it("creates a new sprint first with New sprint…, then selects it", async () => {
    const s7 = sprint(7, "planned", "2027-01-12", "2027-01-26");
    on(ALL_SPRINTS, page([s4, s5, s6]));
    on("POST /api/v1/projects/OPA/sprints", json(s7, 201));
    const { user, dialog } = await openComplete();

    await user.selectOptions(target(dialog), "New sprint…");
    const create = await screen.findByRole("dialog", { name: "Create a sprint" });
    await waitFor(() => {
      expect(within(create).getByLabelText("Name")).toHaveValue("Sprint 4");
    });
    await user.click(within(create).getByRole("button", { name: "Create sprint" }));

    const again = await screen.findByRole("dialog", { name: "Complete Sprint 4?" });
    await waitFor(() => {
      expect(target(again).selectedOptions[0]?.text).toBe("Sprint 7");
    });
  });

  it("explains that the sprint is no longer active, and reads the board again", async () => {
    on(`POST /api/v1/sprints/${s4.id}/complete`, problem(409, "sprint_not_active"));
    const { user, dialog } = await openComplete();
    const reads = calls("GET").filter(([url]) => url === OPEN_TASKS.slice(4)).length;
    on(OPEN_SPRINTS, page([s5, s6]));
    onBoardTasks([]);

    await user.click(within(dialog).getByRole("button", { name: "Complete sprint" }));

    await waitFor(() => {
      expect(messages()).toHaveTextContent("This sprint is no longer active.");
    });
    await waitFor(() => {
      expect(calls("GET").filter(([url]) => url === OPEN_TASKS.slice(4)).length).toBeGreaterThan(
        reads,
      );
    });
    expect(await screen.findByText("No sprint is active.")).toBeVisible();
  });
});

describe("Board with sprints: the sprint rules in words (WS-144 section 9, test 11)", () => {
  it("explains a refused move with the task page's sentence", async () => {
    on(`POST /api/v1/tasks/${t1.id}/move`, problem(409, "sprint_completed"));
    const user = await renderWithHeader();

    await user.click(screen.getByRole("button", { name: `Actions for ${t1.key}` }));
    await user.click(screen.getByRole("menuitem", { name: "In progress" }));

    await waitFor(() => {
      expect(messages()).toHaveTextContent("This task belongs to a completed sprint's record.");
    });
  });
});

describe("Board with sprints: live (WS-144 section 9, test 12)", () => {
  it("reads the header again on sprint.changed", async () => {
    await renderWithHeader();
    on(OPEN_SPRINTS, page([{ ...s4, goal: "A new goal", version: 4 }, s5, s6]));
    const reads = calls("GET").filter(([url]) => url === OPEN_TASKS.slice(4)).length;

    act(() => {
      FakeSource.latest().send("sprint.changed", sprintChanged(s4.id, 4));
    });

    await waitFor(() => {
      expect(header()).toHaveTextContent("A new goal");
    });
    // The same sprint is active: the board is not read again.
    expect(calls("GET").filter(([url]) => url === OPEN_TASKS.slice(4))).toHaveLength(reads);
  });

  it("reads the whole board again when another sprint starts", async () => {
    onBoardTasks([]);
    await renderBoard({ open: [s5, s6] });
    await screen.findByText("No sprint is active.");
    const started = { ...s5, state: "active" as const, version: 2 };
    on(OPEN_SPRINTS, page([started, s6]));
    onBoardTasks([task(9, todo.id, { title: "Started work", sprint: refOf(started) })]);

    act(() => {
      FakeSource.latest().send("sprint.changed", sprintChanged(s5.id, 2));
    });

    expect(await screen.findByRole("region", { name: "Active sprint: Sprint 5" })).toBeVisible();
    expect(await within(column("To do")).findByText("Started work")).toBeVisible();
  });

  it("reads the board again when someone completes the sprint", async () => {
    await renderWithHeader();
    on(OPEN_SPRINTS, page([s5, s6]));
    onBoardTasks([]);

    act(() => {
      FakeSource.latest().send("sprint.changed", sprintChanged(s4.id, 4));
    });

    expect(await screen.findByText("No sprint is active.")).toBeVisible();
  });
});

// Before the drag tests: one of them leaves a pointer drag running, whose listeners
// swallow the next clicks of the file.
// WS-188 tests 5 and 6: the board's sprint chrome in the reader's language. The sprint's
// name, its goal and the column names stay stored.
describe("Board with sprints: in Português (WS-188)", () => {
  it("writes the active sprint's header in Portuguese, the same calendar days", async () => {
    await renderWithHeader({ language: "pt-PT" });

    const portuguese = screen.getByRole("region", { name: "Sprint ativo: Sprint 4" });
    expect(portuguese).toHaveTextContent(
      `${formatCalendarDate("pt-PT", "2026-12-01")} – ${formatCalendarDate("pt-PT", "2026-12-14")}`,
    );
    expect(portuguese).toHaveTextContent("Faltam 9 dias");
    expect(portuguese).toHaveTextContent("Ship the release");
    expect(
      within(portuguese).getByRole("progressbar", { name: "3 de 8 tarefas concluídas" }),
    ).toBeVisible();
    expect(portuguese).toHaveTextContent("12 / 30 pontos");
    expect(portuguese).toHaveTextContent("2 sem estimativa");
    expect(within(portuguese).getByRole("button", { name: "Concluir sprint" })).toBeVisible();
  });

  it("says that no sprint is active, with the way to the backlog, in Portuguese", async () => {
    onBoardTasks([]);
    await renderBoard({ open: [s5, s6], language: "pt-PT" });

    expect(await screen.findByText("Nenhum sprint está ativo.")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Planeie e inicie um sprint no backlog" }),
    ).toHaveAttribute("href", "/projects/OPA/backlog");
  });

  it("asks to complete the sprint and says what happened, in Portuguese", async () => {
    on(`POST /api/v1/sprints/${s4.id}/complete`, () =>
      Response.json({
        ...s4,
        state: "completed",
        completedAt: "2026-12-05T12:00:00.000Z",
        version: 4,
        progress: { doneTasks: 3, totalTasks: 7, donePoints: 0, totalPoints: 0, unestimated: 7 },
        unfinishedSubtasksKept: 2,
      }),
    );
    const user = await renderWithHeader({ language: "pt-PT" });
    await user.click(screen.getByRole("button", { name: "Concluir sprint" }));
    const dialog = await screen.findByRole("dialog", { name: "Concluir Sprint 4?" });

    expect(dialog).toHaveTextContent("2 tarefas concluídas ficam como registo do sprint.");
    expect(dialog).toHaveTextContent("3 tarefas por terminar saem do quadro.");
    expect(dialog).toHaveTextContent(
      "2 subtarefas por terminar ficam com a tarefa-mãe concluída, como parte do registo.",
    );
    const select = within(dialog).getByLabelText<HTMLSelectElement>(
      "Mover o trabalho por terminar para",
    );
    expect([...select.options].map((option) => option.text)).toEqual([
      "Sprint 5",
      "Sprint 6",
      "Backlog (sem sprint)",
      "Novo sprint…",
    ]);
    on(OPEN_SPRINTS, page([s5, s6]));
    onBoardTasks([]);
    await user.click(within(dialog).getByRole("button", { name: "Concluir sprint" }));

    await waitFor(() => {
      expect(screen.getByRole("status", { name: "Mensagens do quadro" })).toHaveTextContent(
        "Sprint 4 concluído. Concluídas: 2; movidas para Sprint 5: 3. 2 subtarefas por " +
          "terminar ficam com a tarefa-mãe concluída.",
      );
    });
  });
});

describe("Board with sprints: read-only (WS-144 section 2, test 13)", () => {
  it("shows a Viewer the header and no control that writes", async () => {
    await renderWithHeader({ canWriteTasks: false, canManageSprints: false });

    expect(header()).toHaveTextContent("Ship the release");
    expect(within(header()).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();
  });

  it("shows a Member no Complete sprint", async () => {
    await renderWithHeader({ canManageSprints: false });

    expect(
      within(header()).queryByRole("button", { name: "Complete sprint" }),
    ).not.toBeInTheDocument();
  });

  it("offers no Complete sprint on an archived project", async () => {
    await renderWithHeader({ project: { ...sprints, archivedAt: "2026-12-01T10:00:00.000Z" } });

    expect(
      within(header()).queryByRole("button", { name: "Complete sprint" }),
    ).not.toBeInTheDocument();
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
      <Board canWriteTasks canManageSprints />
    </ProjectFrame>,
  );
  await pass(0);
}

function sprintReads() {
  return calls("GET").filter(([url]) => `GET ${url}` === OPEN_SPRINTS).length;
}

describe("Board with sprints: the totals follow the tasks (WS-148 section 2, test 8)", () => {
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
      on(`GET /api/v1/tasks/${t1.id}`, json(full({ ...t1, version: 2 })));

      act(() => {
        FakeSource.latest().send(type, { ...sprintChanged(t1.id, 2), type, entity: "task" });
      });
      await pass(1_000);

      expect(screen.getByRole("progressbar", { name: "4 of 9 tasks done" })).toBeVisible();
      expect(screen.getByText(/15 \/ 30 points/)).toBeVisible();
    },
  );
});

describe("Board with sprints: a change in the gap (WS-148 section 2, test 10)", () => {
  const started = { ...s5, state: "active" as const, version: 2 };

  /** The board as read without the stream, before its first open. */
  async function inGap(project: Project = sprints, open = [s4, s5, s6]) {
    on(OPEN_SPRINTS, page(open));
    await renderClosed(project);
    await pass(3_000);
  }

  function startSprint5() {
    on(OPEN_SPRINTS, page([started, s6]));
    onBoardTasks([task(9, todo.id, { title: "Started work", sprint: refOf(started) })]);
  }

  it("shows the sprint that was started over its own tasks", async () => {
    await inGap();
    expect(header()).toBeVisible();
    startSprint5();
    open();
    await pass(0);
    expect(screen.getByRole("region", { name: "Active sprint: Sprint 5" })).toBeVisible();
    expect(screen.queryByRole("region", { name: /Sprint 4$/ })).not.toBeInTheDocument();
    expect(within(column("To do")).getByText("Started work")).toBeVisible();
    expect(screen.queryByText("Write the board")).not.toBeInTheDocument();
  });

  it("says that no sprint is active once none is", async () => {
    await inGap();
    expect(screen.queryByText("No sprint is active.")).not.toBeInTheDocument();
    on(OPEN_SPRINTS, page([s5, s6]));
    onBoardTasks([]);
    open();
    await pass(0);
    expect(screen.getByText("No sprint is active.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();
  });

  it("no longer says it when one was started", async () => {
    onBoardTasks([]);
    await inGap(sprints, [s5, s6]);
    expect(screen.getByText("No sprint is active.")).toBeVisible();
    startSprint5();
    open();
    await pass(0);
    expect(screen.queryByText("No sprint is active.")).not.toBeInTheDocument();
    expect(within(column("To do")).getByText("Started work")).toBeVisible();
  });

  it("follows sprints turned on, with no sprint request before (test 12)", async () => {
    await inGap({ ...opa, version: 1 });
    expect(sprintReads()).toBe(0);
    on(PROJECT, json({ ...sprints, version: 2 }));
    open();
    await pass(0);
    // The board's snapshot renders at once (WS-162), so the sprints' 0 ms timer is created
    // inside a fake-timer tick, which schedules it 1 ms ahead.
    await pass(1);
    expect(header()).toBeVisible();
  });

  it("follows sprints turned off (test 12)", async () => {
    await inGap();
    on(PROJECT, json({ ...opa, version: 9 }));
    open();
    await pass(0);
    expect(screen.queryByRole("region", { name: /^Active sprint/ })).not.toBeInTheDocument();
    expect(column("To do")).toBeVisible();
  });
});

describe("Board with sprints: a read that fails (WS-148 section 5, test 11)", () => {
  it("keeps the board, says so with Retry, and stops saying it once a read succeeds", async () => {
    on(OPEN_SPRINTS, page([s4, s5, s6]));
    await renderClosed();
    open();
    await pass(2_000);
    on(OPEN_SPRINTS, problem(500, "internal_error"));
    act(() => {
      FakeSource.latest().send("sprint.changed", sprintChanged(s4.id, 4));
    });
    await pass(0);
    expect(header()).toBeVisible();
    expect(screen.getByText("The sprints could not be refreshed.")).toBeVisible();

    on(OPEN_SPRINTS, page([{ ...s4, goal: "Newer", version: 4 }, s5, s6]));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await pass(0);
    expect(screen.queryByText("The sprints could not be refreshed.")).not.toBeInTheDocument();
    expect(header()).toHaveTextContent("Newer");
  });
});

describe("Board with sprints: during a drag (WS-148 section 6, test 11)", () => {
  it.each(["pointer", "keyboard"])(
    "a completion read during a %s drag waits for its end",
    async (kind) => {
      on(OPEN_SPRINTS, page([s4, s5, s6]));
      await renderClosed();
      open();
      await pass(2_000);
      const handle = screen.getByRole("button", { name: `Move ${t1.key} ${t1.title}` });
      if (kind === "pointer") {
        fireEvent.mouseDown(handle, { button: 0, clientX: 5, clientY: 5 });
        fireEvent.mouseMove(document, { buttons: 1, clientX: 5, clientY: 25 });
      } else {
        handle.focus();
        fireEvent.keyDown(handle, { code: "Space", key: " " });
      }
      await pass(50);
      expect(screen.getByText(`Picked up ${t1.key}.`)).toBeInTheDocument();
      on(OPEN_SPRINTS, page([s5, s6]));
      onBoardTasks([]);
      act(() => {
        FakeSource.latest().send("sprint.changed", sprintChanged(s4.id, 4));
      });
      await pass(50);
      expect(sprintReads()).toBe(2);
      expect(header()).toBeVisible();
      expect(handle).toBeInTheDocument();

      fireEvent.keyDown(document, { code: "Escape", key: "Escape" });
      await pass(50);
      expect(screen.getByText("No sprint is active.")).toBeVisible();
    },
  );

  it("is not left on by a drag whose board went away", async () => {
    on(OPEN_SPRINTS, page([s4, s5, s6]));
    await renderClosed();
    open();
    await pass(2_000);
    const handle = screen.getByRole("button", { name: `Move ${t1.key} ${t1.title}` });
    fireEvent.mouseDown(handle, { button: 0, clientX: 5, clientY: 5 });
    fireEvent.mouseMove(document, { buttons: 1, clientX: 5, clientY: 25 });
    await pass(50);
    expect(screen.getByText(`Picked up ${t1.key}.`)).toBeInTheDocument();
    on(PROJECT, json({ ...sprints, archivedAt: "2026-12-05T11:00:00.000Z", version: 99 }));
    act(() => {
      FakeSource.latest().send("project.changed", {
        ...sprintChanged(opa.id, 99),
        type: "project.changed",
        entity: "project",
      });
    });
    await pass(50);
    on(OPEN_SPRINTS, page([{ ...s4, goal: "Newer", version: 4 }, s5, s6]));
    act(() => {
      FakeSource.latest().send("sprint.changed", sprintChanged(s4.id, 4));
    });
    await pass(50);
    expect(header()).toHaveTextContent("Newer");
  });
});
