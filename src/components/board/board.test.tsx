import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bodyOf, calls, hold, installFetch, on, problem } from "@/components/fake-api";
import { expectFieldHelp } from "@/components/field-help/expect-field-help";
import { InterfaceLanguageProvider } from "@/components/interface-language";
import { sprint } from "@/components/sprints/test-data";
import { FakeSource } from "@/hooks/fake-event-source";
import type { InterfaceLanguage } from "@/lib/i18n";
import type { Project } from "@/lib/schemas/projects";

import {
  COLUMNS,
  doing,
  done,
  doneWindow,
  full,
  HIDDEN,
  HIDE,
  json,
  onBoardTasks,
  opa,
  OPEN_TASKS,
  page,
  PROJECT,
  PROJECT_ID,
  task,
  TASKS,
  todo,
} from "./test-data";

const navigation = vi.hoisted(() => ({
  search: new URLSearchParams(),
  replace: () => undefined,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navigation.replace, refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/projects/OPA",
  useSearchParams: () => navigation.search,
}));

const { ProjectFrame } = await import("@/components/projects/project-frame");
const { Board } = await import("./board");

const ada = { id: "66666666-6666-4666-8666-666666666666", name: "Ada Lovelace", active: true };
const bob = { id: "77777777-7777-4777-8777-777777777777", name: "Bob Ross", active: false };
const web = { id: "88888888-8888-4888-8888-888888888888", name: "Frontend" };

const t1 = task(1, todo.id, { title: "Write the board", assignee: ada, assigneeTeam: web });
const t2 = task(2, todo.id, { title: "Fix the login", type: "bug", assignee: bob });
const t3 = task(3, doing.id, { title: "A story", type: "story" });

async function renderBoard({
  project = opa,
  canWriteTasks = true,
  language = "en",
}: { project?: Project; canWriteTasks?: boolean; language?: InterfaceLanguage } = {}) {
  on(PROJECT, json(project));
  const user = userEvent.setup();
  render(
    <InterfaceLanguageProvider language={language}>
      <ProjectFrame projectKey="OPA" canManageProjects={false}>
        <Board canWriteTasks={canWriteTasks} />
      </ProjectFrame>
    </InterfaceLanguageProvider>,
  );
  await screen.findByRole("region", { name: /^Done/ });
  return user;
}

function columnRegion(name: string) {
  return screen.getByRole("region", { name: new RegExp(`^${name}`) });
}

beforeEach(() => {
  installFetch();
  navigation.search = new URLSearchParams();
  navigation.replace = vi.fn();
  FakeSource.all = [];
  FakeSource.autoOpen = true;
  vi.stubGlobal("EventSource", FakeSource);
  on(COLUMNS, page([todo, doing, done]));
  onBoardTasks([t1, t2, t3]);
  on(HIDDEN, json({ columnIds: [] }));
});

describe("Board: showing", () => {
  it("says it is loading first", async () => {
    on(PROJECT, json(opa));
    render(
      <ProjectFrame projectKey="OPA" canManageProjects={false}>
        <Board canWriteTasks />
      </ProjectFrame>,
    );

    expect(await screen.findByText("Loading the board…")).toBeInTheDocument();
    await screen.findByRole("region", { name: /^Done/ });
  });

  it("shows the columns in board order with category and count", async () => {
    await renderBoard();

    const headings = within(screen.getByRole("region", { name: "Board" })).getAllByRole("heading", {
      level: 2,
    });
    expect(headings.map((heading) => heading.textContent)).toEqual([
      "To do",
      "In progress",
      "Done",
    ]);
    expect(columnRegion("To do")).toHaveTextContent("2 tasks");
    expect(columnRegion("In progress")).toHaveTextContent("1 task");
    expect(
      within(columnRegion("In progress")).getByText("In progress", { selector: "span" }),
    ).toBeInTheDocument();
    expect(within(columnRegion("Done")).getByText("No tasks")).toBeInTheDocument();
  });

  it("marks each column's category with a top accent and a hidden dot (WS-155)", async () => {
    await renderBoard();

    for (const [name, accent] of [
      ["To do", "border-t-muted-foreground/40"],
      ["In progress", "border-t-info"],
      ["Done", "border-t-success"],
    ] as const) {
      expect(columnRegion(name)).toHaveClass("border-t-2", accent);
      const dot = columnRegion(name).querySelector("[data-category-dot]");
      expect(dot).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("shows each card with key, title, type, assignee and team, in order", async () => {
    await renderBoard();

    const cards = within(columnRegion("To do")).getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent("OPA-1");
    expect(cards[0]).toHaveTextContent("Write the board");
    expect(cards[0]).toHaveTextContent("Task");
    expect(cards[0]).toHaveTextContent("Ada Lovelace");
    expect(cards[0]).toHaveTextContent("Frontend");
    expect(cards[1]).toHaveTextContent("Bug");
    expect(cards[1]).toHaveTextContent("Bob Ross (inactive)");
    expect(within(columnRegion("In progress")).getByRole("listitem")).toHaveTextContent("Story");
  });

  it("shows a bug's severity as a named badge and its count above 1 (WS-091)", async () => {
    onBoardTasks([
      task(1, todo.id, { type: "bug", severity: "high", occurrences: 3 }),
      task(2, todo.id, { type: "bug", severity: "low", occurrences: 1 }),
      task(3, todo.id, { type: "bug" }),
    ]);
    await renderBoard();

    const [first, second, third] = within(columnRegion("To do")).getAllByRole("listitem");
    for (const hidden of within(columnRegion("To do")).getAllByText("Severity:", {
      exact: false,
    })) {
      expect(hidden).toHaveClass("sr-only");
    }
    expect(first).toHaveTextContent("Severity: High");
    expect(first).toHaveTextContent("3 reports");
    expect(second).toHaveTextContent("Severity: Low");
    expect(second).not.toHaveTextContent("reports");
    expect(third).not.toHaveTextContent("Severity");
    expect(third).not.toHaveTextContent("reports");
  });

  it("explains a failure to load, and retries", async () => {
    on(OPEN_TASKS, problem(500, "internal_error"));
    on(PROJECT, json(opa));
    const user = userEvent.setup();
    render(
      <ProjectFrame projectKey="OPA" canManageProjects={false}>
        <Board canWriteTasks />
      </ProjectFrame>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the board.");
    onBoardTasks([t1]);
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Write the board")).toBeInTheDocument();
  });

  it("has a focusable board region that scrolls on its own", async () => {
    await renderBoard();

    expect(screen.getByRole("region", { name: "Board" })).toHaveAttribute("tabindex", "0");
  });
});

describe("Board: adding a task", () => {
  it("adds a task to a column with title and type, and announces it", async () => {
    on(
      "POST /api/v1/projects/OPA/tasks",
      json(full(task(4, doing.id, { title: "New one", type: "bug" })), 201),
    );
    const user = await renderBoard();

    await user.click(within(columnRegion("In progress")).getByRole("button", { name: "Add task" }));
    const dialog = screen.getByRole("dialog", { name: "Add a task to In progress" });
    expect(within(dialog).getByLabelText("Type")).toHaveValue("task");
    await user.type(within(dialog).getByLabelText("Title"), "  New one ");
    await user.selectOptions(within(dialog).getByLabelText("Type"), "Bug");
    await user.click(within(dialog).getByRole("button", { name: "Add task" }));

    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({
      title: "New one",
      type: "bug",
      columnId: doing.id,
    });
    const cards = within(columnRegion("In progress")).getAllByRole("listitem");
    expect(cards[1]).toHaveTextContent("OPA-4");
    expect(screen.getByRole("status", { name: "Board messages" })).toHaveTextContent(
      "OPA-4 was added to In progress.",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("requires a title", async () => {
    const user = await renderBoard();

    await user.click(within(columnRegion("To do")).getByRole("button", { name: "Add task" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Add task" }));

    expect(within(dialog).getByLabelText("Title")).toHaveAccessibleDescription("Enter a title.");
    expect(calls("POST")).toEqual([]);
  });

  it("shows the page's sentence for the API's field error, not the wire's message (WS-182)", async () => {
    on(
      "POST /api/v1/projects/OPA/tasks",
      problem(400, "invalid_request", [{ path: "title", message: "Too long." }]),
    );
    const user = await renderBoard();

    await user.click(within(columnRegion("To do")).getByRole("button", { name: "Add task" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Something");
    await user.click(within(dialog).getByRole("button", { name: "Add task" }));

    expect(within(dialog).getByLabelText("Title")).toHaveAccessibleDescription(
      "Use at most 200 characters.",
    );
  });

  it("turns the board read-only when the project turns out to be archived", async () => {
    on("POST /api/v1/projects/OPA/tasks", problem(409, "project_archived"));
    const user = await renderBoard();
    on(PROJECT, json({ ...opa, archivedAt: "2026-11-16T10:00:00.000Z", version: 4 }));

    await user.click(within(columnRegion("To do")).getByRole("button", { name: "Add task" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Something");
    await user.click(within(dialog).getByRole("button", { name: "Add task" }));

    expect(
      await screen.findByText("This project is archived. The board is read-only."),
    ).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Board messages" })).toHaveTextContent(
      "The project is archived.",
    );
    expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();
  });

  it("returns focus to the column's button when the dialog is closed with Escape", async () => {
    const user = await renderBoard();
    const button = within(columnRegion("Done")).getByRole("button", { name: "Add task" });

    await user.click(button);
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(button).toHaveFocus();
    });
  });
});

describe("Board: who may change it", () => {
  it("gives each card a drag handle for the keyboard, with instructions (WS-038)", async () => {
    await renderBoard();

    const handle = within(columnRegion("To do")).getByRole("button", {
      name: "Move OPA-1 Write the board",
    });
    expect(handle).toHaveAttribute("aria-roledescription", "sortable");
    expect(handle).toHaveAttribute("tabindex", "0");
    // `@dnd-kit` mounts the instructions after its first render.
    await waitFor(() => {
      expect(handle).toHaveAccessibleDescription(/Space or Enter/);
    });
  });

  it("links each card's title to its task, for writers and readers", async () => {
    await renderBoard();
    expect(
      within(columnRegion("To do")).getByRole("link", { name: "Write the board" }),
    ).toHaveAttribute("href", "/projects/OPA/tasks/OPA-1");
  });

  it("links the title of a read-only card too", async () => {
    await renderBoard({ canWriteTasks: false });
    expect(
      within(columnRegion("To do")).getByRole("link", { name: "Write the board" }),
    ).toHaveAttribute("href", "/projects/OPA/tasks/OPA-1");
  });

  it("is read-only for someone without tasks:write: no Add task, no draggable cards", async () => {
    await renderBoard({ canWriteTasks: false });

    expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move OPA-1/ })).not.toBeInTheDocument();
    expect(screen.getByText("Write the board")).toBeInTheDocument();
    expect(
      screen.queryByText("This project is archived. The board is read-only."),
    ).not.toBeInTheDocument();
  });

  it("is read-only for everyone on an archived project, and says why", async () => {
    await renderBoard({ project: { ...opa, archivedAt: "2026-11-16T10:00:00.000Z" } });

    expect(
      screen.getByText("This project is archived. The board is read-only."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move OPA-1/ })).not.toBeInTheDocument();
  });
});

describe("Board: live (WS-048 section 6)", () => {
  function projectChanged(version: number) {
    act(() => {
      FakeSource.latest().send("project.changed", {
        id: crypto.randomUUID(),
        type: "project.changed",
        projectId: opa.id,
        entity: "project",
        entityId: opa.id,
        version,
        actorAccountId: "55555555-5555-4555-8555-555555555555",
        at: "2026-11-18T10:00:00.000Z",
      });
    });
  }

  function projectReads(): number {
    return calls("GET").filter(([url]) => url === "/api/v1/projects/OPA").length;
  }

  it("shows a bug's new count when it is reported again (WS-091)", async () => {
    const bug = task(2, todo.id, { type: "bug", severity: "high", occurrences: 2 });
    onBoardTasks([t1, bug]);
    await renderBoard();
    expect(within(columnRegion("To do")).getAllByRole("listitem")[1]).toHaveTextContent(
      "2 reports",
    );
    on(`GET /api/v1/tasks/${bug.id}`, json(full({ ...bug, occurrences: 3, version: 2 })));

    act(() => {
      FakeSource.latest().send("task.updated", {
        id: crypto.randomUUID(),
        type: "task.updated",
        projectId: opa.id,
        entity: "task",
        entityId: bug.id,
        version: 2,
        actorAccountId: "55555555-5555-4555-8555-555555555555",
        at: "2026-11-20T10:00:00.000Z",
      });
    });

    await waitFor(() => {
      expect(within(columnRegion("To do")).getAllByRole("listitem")[1]).toHaveTextContent(
        "3 reports",
      );
    });
  });

  it("turns read-only and says so when someone archives the project", async () => {
    await renderBoard();
    on(PROJECT, json({ ...opa, archivedAt: "2026-11-18T10:00:00.000Z", version: 4 }));

    projectChanged(4);

    expect(await screen.findByRole("status", { name: "Board messages" })).toHaveTextContent(
      "This project was archived. The board is read-only.",
    );
    expect(screen.getByText("This project is archived. The board is read-only.")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Add task/ })).not.toBeInTheDocument();
  });

  it("turns writable again and says so when someone unarchives it", async () => {
    await renderBoard({ project: { ...opa, archivedAt: "2026-11-16T10:00:00.000Z", version: 4 } });
    on(PROJECT, json({ ...opa, version: 5 }));

    projectChanged(5);

    await waitFor(() => {
      expect(screen.getByRole("status", { name: "Board messages" })).toHaveTextContent(
        "This project was unarchived.",
      );
    });
    expect(
      screen.queryByText("This project is archived. The board is read-only."),
    ).not.toBeInTheDocument();
  });

  it("does not read the project again for a version it already holds", async () => {
    await renderBoard();
    const before = projectReads();

    projectChanged(opa.version);

    expect(projectReads()).toBe(before);
  });

  it("says when live updates are paused", async () => {
    await renderBoard();
    expect(screen.queryByText("Live updates are paused. Reconnecting…")).not.toBeInTheDocument();

    act(() => {
      FakeSource.latest().refuse();
    });

    expect(screen.getByRole("status", { name: "Live updates" })).toHaveTextContent(
      "Live updates are paused. Reconnecting…",
    );
  });
});

// Overdue on the board (WS-110 test 6): only outside a done column, and live.

describe("Board: overdue (WS-110)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 23, 12, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks a past-due card outside a done column, not in one, and follows a live move", async () => {
    const late = task(4, todo.id, { title: "Late", dueDate: "2026-11-20" });
    const finished = task(5, done.id, { title: "Finished", dueDate: "2026-11-20" });
    onBoardTasks([late, finished]);
    await renderBoard();

    expect(within(columnRegion("To do")).getByRole("listitem")).toHaveTextContent(
      "Overdue, due Nov 20, 2026",
    );
    expect(within(columnRegion("Done")).getByRole("listitem")).toHaveTextContent(
      "Due Nov 20, 2026",
    );
    expect(within(columnRegion("Done")).getByRole("listitem")).not.toHaveTextContent("Overdue");

    const moved = { ...late, columnId: done.id, version: 2 };
    on(`GET /api/v1/tasks/${late.id}`, json(full(moved)));
    on(doneWindow(done.id), page([moved, finished]));
    act(() => {
      FakeSource.latest().send("task.moved", {
        id: crypto.randomUUID(),
        type: "task.moved",
        projectId: PROJECT_ID,
        entity: "task",
        entityId: late.id,
        version: 2,
        actorAccountId: "55555555-5555-4555-8555-555555555555",
        at: "2026-11-23T10:00:00.000Z",
      });
    });

    await waitFor(() => {
      expect(within(columnRegion("Done")).getAllByRole("listitem")).toHaveLength(2);
    });
    expect(columnRegion("Done")).not.toHaveTextContent("Overdue");
  });
});

describe("Board: moving without dragging (WS-111 section 1)", () => {
  const MOVE_T1 = `POST /api/v1/tasks/${t1.id}/move`;

  function boardMessage() {
    return screen.getByRole("status", { name: "Board messages" });
  }

  async function openMenu(user: ReturnType<typeof userEvent.setup>, key: string) {
    await user.click(screen.getByRole("button", { name: `Actions for ${key}` }));
    return screen.findByRole("menu");
  }

  it("gives a writable card a menu with the four moves and every other column (test 4)", async () => {
    const user = await renderBoard();

    const menu = await openMenu(user, "OPA-1");

    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Move to top", "Move up", "Move down", "Move to bottom", "In progress", "Done"]);
    expect(within(menu).getByText("Move to")).toBeInTheDocument();
    // The first card of its column: it cannot go up.
    expect(within(menu).getByRole("menuitem", { name: "Move to top" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(within(menu).getByRole("menuitem", { name: "Move up" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(within(menu).getByRole("menuitem", { name: "Move down" })).not.toHaveAttribute(
      "aria-disabled",
    );
  });

  it("gives no menu to a Viewer, nor on an archived project (test 5)", async () => {
    await renderBoard({ canWriteTasks: false });
    expect(screen.queryByRole("button", { name: /^Actions for/ })).not.toBeInTheDocument();
  });

  it("gives no menu on an archived project (test 5)", async () => {
    await renderBoard({ project: { ...opa, archivedAt: "2026-11-16T10:00:00.000Z" } });
    expect(screen.queryByRole("button", { name: /^Actions for/ })).not.toBeInTheDocument();
  });

  it("moves a card down at once, saves it, and announces its place (test 6)", async () => {
    on(MOVE_T1, json(full({ ...t1, version: 2 })));
    const user = await renderBoard();

    const menu = await openMenu(user, "OPA-1");
    await user.click(within(menu).getByRole("menuitem", { name: "Move down" }));

    expect(
      within(columnRegion("To do"))
        .getAllByRole("button", { name: /^Actions for/ })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["Actions for OPA-2", "Actions for OPA-1"]);
    await waitFor(() => {
      expect(boardMessage()).toHaveTextContent("OPA-1 was moved to To do, position 2 of 2.");
    });
    const [[url, init]] = calls("POST") as [[string, RequestInit]];
    expect(url).toBe(`/api/v1/tasks/${t1.id}/move`);
    expect(bodyOf(init)).toEqual({ columnId: todo.id, afterTaskId: t2.id, version: 1 });
  });

  it("moves a card to the end of another column and keeps the focus on its menu (test 7)", async () => {
    on(MOVE_T1, json(full({ ...t1, columnId: doing.id, version: 2 })));
    const user = await renderBoard();

    const menu = await openMenu(user, "OPA-1");
    await user.click(within(menu).getByRole("menuitem", { name: "In progress" }));

    const moved = within(columnRegion("In progress")).getByRole("button", {
      name: "Actions for OPA-1",
    });
    await waitFor(() => {
      expect(moved).toHaveFocus();
    });
    await waitFor(() => {
      expect(boardMessage()).toHaveTextContent("OPA-1 was moved to In progress, position 2 of 2.");
    });
    const [[, init]] = calls("POST") as [[string, RequestInit]];
    expect(bodyOf(init)).toEqual({ columnId: doing.id, afterTaskId: t3.id, version: 1 });
  });

  it("opens the menu with Enter and does not pick the card up (test 8)", async () => {
    const user = await renderBoard();

    screen.getByRole("button", { name: "Actions for OPA-1" }).focus();
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(screen.queryByText(/Picked up/)).not.toBeInTheDocument();
  });

  it("reloads the board and explains a conflict, as a drag does (test 9)", async () => {
    on(MOVE_T1, problem(409, "version_conflict"));
    const user = await renderBoard();

    const menu = await openMenu(user, "OPA-1");
    await user.click(within(menu).getByRole("menuitem", { name: "Move to bottom" }));

    await waitFor(() => {
      expect(boardMessage()).toHaveTextContent(
        "Someone else changed OPA-1. The board was refreshed.",
      );
    });
    // Loaded once on opening, once after the failure: the open columns' tasks and the Done
    // column's last ones each time (WS-200).
    expect(
      calls("GET").filter(([url]) => url.startsWith("/api/v1/projects/OPA/tasks")),
    ).toHaveLength(4);
  });

  it("disables the menus while a move is saved (test 10)", async () => {
    const release = hold(MOVE_T1);
    const user = await renderBoard();

    const menu = await openMenu(user, "OPA-1");
    await user.click(within(menu).getByRole("menuitem", { name: "Move down" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Actions for OPA-2" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });
    // It keeps the focus, but opens nothing while the move is saved.
    await user.click(screen.getByRole("button", { name: "Actions for OPA-2" }));
    screen.getByRole("button", { name: "Actions for OPA-2" }).focus();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await act(() => release(json(full({ ...t1, version: 2 }))));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Actions for OPA-2" })).toHaveAttribute(
        "aria-disabled",
        "false",
      );
    });
  });
});

describe("Board: filtered (WS-120 test 6)", () => {
  const BUGS = "GET /api/v1/projects/OPA/tasks?limit=100&type=bug";

  it("shows only matching cards, every column, and says when one has none", async () => {
    navigation.search = new URLSearchParams("type=bug");
    on(BUGS, page([t2]));
    await renderBoard();

    await waitFor(() => {
      expect(within(columnRegion("To do")).queryByText("Write the board")).not.toBeInTheDocument();
    });
    expect(within(columnRegion("To do")).getByText("Fix the login")).toBeVisible();
    expect(within(columnRegion("In progress")).getByText("No matching tasks")).toBeVisible();
    expect(screen.getByRole("status", { name: "Filter results" })).toHaveTextContent(
      "1 of 3 tasks match.",
    );
  });

  it("writes a change of filter to the URL", async () => {
    const user = await renderBoard();

    await user.click(await screen.findByRole("button", { name: "Type" }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: "Bug" }));

    expect(navigation.replace).toHaveBeenLastCalledWith("/projects/OPA?type=bug", {
      scroll: false,
    });
  });

  it("moves a card among the cards shown, with a shown card as its anchor", async () => {
    const t4 = task(4, todo.id, { title: "Another bug", type: "bug" });
    onBoardTasks([t1, t2, t4, t3]);
    navigation.search = new URLSearchParams("type=bug");
    on(BUGS, page([t2, t4]));
    on(`POST /api/v1/tasks/${t4.id}/move`, json(full({ ...t4, version: 2 })));
    const user = await renderBoard();
    await waitFor(() => {
      expect(within(columnRegion("To do")).queryByText("Write the board")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: `Actions for ${t4.key}` }));
    await user.click(screen.getByRole("menuitem", { name: "Move up" }));

    // t4 goes above t2, the card shown above it, and stays below the hidden t1.
    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({
      columnId: todo.id,
      afterTaskId: t1.id,
      version: t4.version,
    });
  });

  // WS-236 test 1: a failed filter shows no cards, a notice and Retry.
  it("shows no cards, a notice and Retry when the filter's read fails, and Retry shows the matches", async () => {
    navigation.search = new URLSearchParams("type=bug");
    on(BUGS, problem(500, "internal_error"));
    const user = await renderBoard();

    expect(await screen.findByRole("alert")).toHaveTextContent("The filter could not be applied.");
    const board = screen.getByRole("region", { name: "Board" });
    expect(within(board).queryByText("Write the board")).not.toBeInTheDocument();
    expect(within(board).queryByText("Fix the login")).not.toBeInTheDocument();
    expect(within(board).queryByText("A story")).not.toBeInTheDocument();

    on(BUGS, page([t2]));
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await within(columnRegion("To do")).findByText("Fix the login")).toBeVisible();
    expect(within(board).queryByText("Write the board")).not.toBeInTheDocument();
    expect(screen.queryByText("The filter could not be applied.")).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Filter results" })).toHaveTextContent(
      "1 of 3 tasks match.",
    );
  });
});

describe("Board: hidden columns (WS-227)", () => {
  function shownColumns(): string[] {
    return screen
      .getAllByRole("region", { hidden: true })
      .map((region) => region.getAttribute("aria-labelledby"))
      .flatMap((id) => (id === null ? [] : [document.getElementById(id)?.textContent ?? ""]));
  }

  async function openColumnsMenu(user: ReturnType<typeof userEvent.setup>, name = "Columns") {
    await user.click(await screen.findByRole("button", { name }));
    return screen.findByRole("menu");
  }

  it("hides a column for the person, saves it, and shows it again in its place", async () => {
    on(HIDE, json({ columnIds: [doing.id] }));
    const user = await renderBoard();

    const menu = await openColumnsMenu(user);
    const item = within(menu).getByRole("menuitemcheckbox", { name: "In progress" });
    expect(item).toBeChecked();
    await user.click(item);

    await waitFor(() => {
      expect(shownColumns()).toEqual(["To do", "Done"]);
    });
    expect(bodyOf(calls("PUT")[0]?.[1])).toEqual({ columnIds: [doing.id] });
    expect(screen.getByRole("button", { name: "Columns (1 hidden)", hidden: true })).toBeVisible();

    on(HIDE, json({ columnIds: [] }));
    await user.click(
      within(screen.getByRole("menu")).getByRole("menuitemcheckbox", { name: "In progress" }),
    );

    await waitFor(() => {
      expect(shownColumns()).toEqual(["To do", "In progress", "Done"]);
    });
    expect(bodyOf(calls("PUT")[1]?.[1])).toEqual({ columnIds: [] });
  });

  it("sends one save after another, in the order of the changes", async () => {
    const release = hold(HIDE);
    on(HIDE, json({ columnIds: [todo.id, doing.id] }));
    const user = await renderBoard();

    const menu = await openColumnsMenu(user);
    await user.click(within(menu).getByRole("menuitemcheckbox", { name: "To do" }));
    await user.click(within(menu).getByRole("menuitemcheckbox", { name: "In progress" }));
    expect(calls("PUT")).toHaveLength(1);

    await act(() => release(json({ columnIds: [todo.id] })));

    await waitFor(() => {
      expect(calls("PUT")).toHaveLength(2);
    });
    expect(bodyOf(calls("PUT")[1]?.[1])).toEqual({ columnIds: [todo.id, doing.id] });
    await waitFor(() => {
      expect(shownColumns()).toEqual(["Done"]);
    });
  });

  it("starts from the saved choice and keeps the last shown column", async () => {
    on(HIDDEN, json({ columnIds: [todo.id, doing.id] }));
    const user = await renderBoard();

    await waitFor(() => {
      expect(shownColumns()).toEqual(["Done"]);
    });
    const menu = await openColumnsMenu(user, "Columns (2 hidden)");
    expect(within(menu).getByRole("menuitemcheckbox", { name: "To do" })).not.toBeChecked();
    expect(within(menu).getByRole("menuitemcheckbox", { name: "Done" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("shows the column again and says so when the save fails", async () => {
    on(HIDE, problem(500, "internal_error"));
    const user = await renderBoard();

    const menu = await openColumnsMenu(user);
    await user.click(within(menu).getByRole("menuitemcheckbox", { name: "To do" }));
    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.getByRole("status", { name: "Board messages" })).toHaveTextContent(
        "Could not save which columns you hide.",
      );
    });
    expect(shownColumns()).toEqual(["To do", "In progress", "Done"]);
  });

  it("offers no move to a hidden column in a card's menu", async () => {
    on(HIDDEN, json({ columnIds: [doing.id] }));
    const user = await renderBoard();
    await waitFor(() => {
      expect(shownColumns()).toEqual(["To do", "Done"]);
    });

    await user.click(screen.getByRole("button", { name: "Actions for OPA-1" }));

    const menu = screen.getByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Done" })).toBeVisible();
    expect(within(menu).queryByRole("menuitem", { name: "In progress" })).not.toBeInTheDocument();
  });
});

describe("Board: no Sprint filter (WS-143 test 7, question 1)", () => {
  it("leaves the menu out, even in a project with sprints", async () => {
    // The board of a project with sprints shows its columns while a sprint is active (WS-144).
    on(
      "GET /api/v1/projects/OPA/sprints?limit=100&state=active&state=planned",
      page([sprint(4, "active", "2026-12-01", "2026-12-14")]),
    );
    await renderBoard({ project: { ...opa, sprintsEnabled: true } });

    const bar = await screen.findByRole("search", { name: "Filter tasks" });
    expect(within(bar).getByRole("button", { name: "Epic" })).toBeVisible();
    expect(within(bar).queryByRole("button", { name: "Sprint" })).not.toBeInTheDocument();
  });
});

// WS-151 test 4: help next to the type of a new task.
describe("Board: field help (WS-151)", () => {
  it("has help next to the type only, and sends the same task with its box open", async () => {
    on(
      "POST /api/v1/projects/OPA/tasks",
      json(full(task(4, doing.id, { title: "New one", type: "bug" })), 201),
    );
    const user = await renderBoard();

    await user.click(within(columnRegion("In progress")).getByRole("button", { name: "Add task" }));
    const dialog = screen.getByRole("dialog", { name: "Add a task to In progress" });
    expectFieldHelp(dialog, [["Type", "type"]]);
    await user.type(within(dialog).getByLabelText("Title"), "New one");
    await user.click(within(dialog).getByRole("button", { name: "About type" }));
    await user.selectOptions(within(dialog).getByLabelText("Type"), "Bug");
    await user.click(within(dialog).getByRole("button", { name: "Add task" }));

    expect(calls("POST")).toHaveLength(1);
    expect(bodyOf(calls("POST")[0]?.[1])).toEqual({
      title: "New one",
      type: "bug",
      columnId: doing.id,
    });
  });
});

// WS-182 test 1: the board in the reader's interface language; stored text stays stored.
describe("Board: in Português (WS-182)", () => {
  it("writes its own copy in Portuguese and keeps the stored column names, titles and order", async () => {
    onBoardTasks([t1, t2, t3]);
    await renderBoard({ language: "pt-PT" });

    const board = screen.getByRole("region", { name: "Quadro" });
    expect(screen.getByRole("group", { name: "Quadro do projeto" })).toBeInTheDocument();
    expect(
      within(board)
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(["To do", "In progress", "Done"]);
    // The category is the app's word; the column title is the project's.
    expect(within(columnRegion("To do")).getByText("Por fazer")).toBeInTheDocument();
    expect(within(columnRegion("In progress")).getByText("Em curso")).toBeInTheDocument();
    expect(within(columnRegion("Done")).getByText("Concluído")).toBeInTheDocument();
    expect(columnRegion("To do")).toHaveTextContent("2 tarefas");
    expect(columnRegion("In progress")).toHaveTextContent("1 tarefa");
    expect(within(columnRegion("Done")).getByText("Sem tarefas")).toBeInTheDocument();
    expect(
      within(columnRegion("To do")).getByRole("button", { name: "Adicionar tarefa" }),
    ).toBeInTheDocument();
    const cards = within(columnRegion("To do")).getAllByRole("listitem");
    expect(cards.map((card) => card.querySelector("[data-title]")?.textContent)).toEqual([
      "Write the board",
      "Fix the login",
    ]);
    expect(cards[0]).toHaveTextContent("Tarefa");
    expect(cards[1]).toHaveTextContent("Erro");
    expect(cards[1]).toHaveTextContent("Bob Ross (conta inativa)");
    expect(screen.getByRole("status", { name: "Mensagens do quadro" })).toBeInTheDocument();
  });

  it("says how many tasks a filter keeps, and which columns have none, in Portuguese", async () => {
    navigation.search = new URLSearchParams("type=bug");
    on("GET /api/v1/projects/OPA/tasks?limit=100&type=bug", page([t2]));
    await renderBoard({ language: "pt-PT" });

    await waitFor(() => {
      expect(within(columnRegion("To do")).queryByText("Write the board")).not.toBeInTheDocument();
    });
    expect(
      within(columnRegion("In progress")).getByText("Nenhuma tarefa corresponde"),
    ).toBeVisible();
    expect(screen.getByText("1 de 3 tarefas correspondem.")).toBeInTheDocument();
  });

  // WS-236 test 6.
  it("says a filter could not be applied, with Retry, in Portuguese", async () => {
    navigation.search = new URLSearchParams("type=bug");
    on("GET /api/v1/projects/OPA/tasks?limit=100&type=bug", problem(500, "internal_error"));
    await renderBoard({ language: "pt-PT" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível aplicar o filtro.",
    );
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
  });

  it("says it is loading, and why it could not load, in Portuguese", async () => {
    on(OPEN_TASKS, problem(500, "internal_error"));
    on(PROJECT, json(opa));
    render(
      <InterfaceLanguageProvider language="pt-PT">
        <ProjectFrame projectKey="OPA" canManageProjects={false}>
          <Board canWriteTasks />
        </ProjectFrame>
      </InterfaceLanguageProvider>,
    );

    expect(await screen.findByText("A carregar o quadro…")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar o quadro.",
    );
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
  });

  it("offers a card's moves in Portuguese, names other columns as stored, and announces a move", async () => {
    on(`POST /api/v1/tasks/${t1.id}/move`, json(full({ ...t1, columnId: doing.id, version: 2 })));
    const user = await renderBoard({ language: "pt-PT" });

    await user.click(screen.getByRole("button", { name: "Ações de OPA-1" }));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Mover para o topo",
      "Mover para cima",
      "Mover para baixo",
      "Mover para o fim",
      "In progress",
      "Done",
    ]);
    expect(within(menu).getByText("Mover para")).toBeInTheDocument();
    await user.click(within(menu).getByRole("menuitem", { name: "In progress" }));

    expect(screen.getByRole("status", { name: "Mensagens do quadro" })).toHaveTextContent(
      "OPA-1 foi movida para In progress, posição 2 de 2.",
    );
  });

  it("adds a task through a Portuguese dialog that names the stored column", async () => {
    on(
      "POST /api/v1/projects/OPA/tasks",
      problem(400, "invalid_request", [{ path: "title", message: "Too long." }]),
    );
    const user = await renderBoard({ language: "pt-PT" });

    await user.click(
      within(columnRegion("In progress")).getByRole("button", { name: "Adicionar tarefa" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Adicionar uma tarefa a In progress" });
    expect(within(dialog).getByText("Fica no fim da coluna.")).toBeInTheDocument();
    expect(
      within(within(dialog).getByLabelText("Tipo"))
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Tarefa", "Erro", "História"]);
    await user.click(within(dialog).getByRole("button", { name: "Adicionar tarefa" }));
    expect(within(dialog).getByLabelText("Título")).toHaveAccessibleDescription(
      "Introduza um título.",
    );
    await user.type(within(dialog).getByLabelText("Título"), "Algo");
    await user.click(within(dialog).getByRole("button", { name: "Adicionar tarefa" }));

    expect(within(dialog).getByLabelText("Título")).toHaveAccessibleDescription(
      "Use no máximo 200 carateres.",
    );
  });
});

// WS-183 test 5: a filter on one column names the stored column, in either language.
describe("Board: a column filter's chip (WS-183 test 5)", () => {
  it("names the stored column, and its category in the reader's words", async () => {
    navigation.search = new URLSearchParams(`columnId=${doing.id}&category=todo`);
    on(`${TASKS}&category=todo&columnId=${doing.id}`, page([]));
    await renderBoard({ language: "pt-PT" });

    const chips = await screen.findByRole("list", { name: "Filtros ativos" });
    expect(
      within(chips).getByRole("button", { name: "Remover Coluna: In progress" }),
    ).toBeVisible();
    expect(
      within(chips).getByRole("button", { name: "Remover Categoria da coluna: Por fazer" }),
    ).toBeVisible();
  });
});

// WS-200 test 5: a Done column shows its last tasks, and the earlier ones on request. A few
// cards stand for the 50 the board loads (the board-sync tests count them): the button,
// the count and the focus are the same.
describe("Board: a Done column's recent tasks (WS-200 test 5)", () => {
  const finished = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) =>
      task(100 + from + index, done.id, { title: `Finished ${String(from + index)}` }),
    );

  it("says N+ and loads the earlier tasks above the cards, focus moving to the first card when none are left", async () => {
    onBoardTasks([t1, t2, t3, ...finished(4, 6)], "before-4");
    const user = await renderBoard();

    const column = columnRegion("Done");
    expect(column).toHaveTextContent("3+ tasks");
    const button = within(column).getByRole("button", { name: "Show earlier tasks" });
    // Above the first card.
    expect(
      button.compareDocumentPosition(within(column).getAllByRole("listitem")[0] as Node) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    on(`${doneWindow(done.id)}&cursor=before-4`, page(finished(1, 3).reverse()));
    await user.click(button);

    await waitFor(() => {
      expect(within(column).getAllByRole("listitem")).toHaveLength(6);
    });
    expect(column).toHaveTextContent("6 tasks");
    expect(within(column).queryByRole("button", { name: "Show earlier tasks" })).toBeNull();
    const cards = within(column).getAllByRole("listitem");
    expect(cards.map((card) => card.querySelector("[data-title]")?.textContent)).toEqual(
      finished(1, 6).map((item) => item.title),
    );
    const [first] = cards;
    if (first === undefined) throw new Error("no card");
    await waitFor(() => {
      expect(within(first).getByRole("link", { name: "Finished 1" })).toHaveFocus();
    });
  });

  it("keeps the focus on the button while earlier tasks are left, for readers too", async () => {
    onBoardTasks([t1, ...finished(5, 6)], "before-5");
    const user = await renderBoard({ canWriteTasks: false });

    const column = columnRegion("Done");
    on(`${doneWindow(done.id)}&cursor=before-5`, page(finished(3, 4).reverse(), "before-3"));
    await user.click(within(column).getByRole("button", { name: "Show earlier tasks" }));

    await waitFor(() => {
      expect(within(column).getAllByRole("listitem")).toHaveLength(4);
    });
    expect(column).toHaveTextContent("4+ tasks");
    expect(within(column).getByRole("button", { name: "Show earlier tasks" })).toHaveFocus();
  });

  it("names the count and the button in Portuguese", async () => {
    onBoardTasks([t1, ...finished(1, 2)], "before-1");
    await renderBoard({ language: "pt-PT" });

    const column = columnRegion("Done");
    expect(column).toHaveTextContent("2+ tarefas");
    expect(
      within(column).getByRole("button", { name: "Mostrar tarefas anteriores" }),
    ).toBeInTheDocument();
  });
});
