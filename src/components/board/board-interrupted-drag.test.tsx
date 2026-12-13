import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { installFetch, on, problem } from "@/components/fake-api";
import { OPEN_SPRINTS, refOf, sprint, sprintChanged } from "@/components/sprints/test-data";
import { FakeSource } from "@/hooks/fake-event-source";
import type { Project } from "@/lib/schemas/projects";

import {
  COLUMNS,
  doing,
  done,
  full,
  HIDDEN,
  json,
  onBoardTasks,
  opa,
  OPEN_TASKS,
  page,
  PROJECT,
  task,
  todo,
} from "./test-data";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/projects/OPA",
  useSearchParams: () => new URLSearchParams(),
}));

const { ProjectFrame } = await import("@/components/projects/project-frame");
const { Board } = await import("./board");

// WS-238: a keyboard drag that ends without a drop releases the events it held.

const t1 = task(1, todo.id, { title: "Write the board" });
const t2 = task(2, todo.id, { title: "Fix the login" });
const t3 = task(3, doing.id, { title: "A story" });

async function renderBoard(project: Project = opa) {
  on(PROJECT, json(project));
  const user = userEvent.setup();
  render(
    <ProjectFrame projectKey="OPA" canManageProjects={false}>
      <Board canWriteTasks canManageSprints />
    </ProjectFrame>,
  );
  await screen.findByRole("region", { name: /^Done/ });
  return user;
}

/** Picks a card up with the keyboard; the drag stays on until a drop or Escape. */
async function pickUp(key: string, title: string) {
  const handle = screen.getByRole("button", { name: `Move ${key} ${title}` });
  handle.focus();
  fireEvent.keyDown(handle, { code: "Space", key: " " });
  expect(await screen.findByText(`Picked up ${key}.`)).toBeInTheDocument();
}

function send(type: string, entity: string, entityId: string, version: number) {
  act(() => {
    FakeSource.latest().send(type, {
      id: crypto.randomUUID(),
      type,
      projectId: opa.id,
      entity,
      entityId,
      version,
      actorAccountId: "55555555-5555-4555-8555-555555555555",
      at: "2026-12-12T10:00:00.000Z",
    });
  });
}

/** Another person renames t2: the board shows it once no hold is on. */
function renameT2() {
  on(`GET /api/v1/tasks/${t2.id}`, json(full({ ...t2, title: "Fix the logout", version: 2 })));
  send("task.updated", "task", t2.id, 2);
}

beforeEach(() => {
  installFetch();
  FakeSource.all = [];
  FakeSource.autoOpen = true;
  vi.stubGlobal("EventSource", FakeSource);
  on(COLUMNS, page([todo, doing, done]));
  onBoardTasks([t1, t2, t3]);
  on(HIDDEN, json({ columnIds: [] }));
});

describe("Board: a keyboard drag interrupted (WS-238)", () => {
  it("by a failed read releases its hold: Retry loads the board, with what arrived", async () => {
    const user = await renderBoard();
    await pickUp(t1.key, t1.title);
    // Another card is moved with its menu; the move and the board's read both fail.
    on(`POST /api/v1/tasks/${t3.id}/move`, problem(500, "internal_error"));
    on(OPEN_TASKS, problem(500, "internal_error"));
    await user.click(screen.getByRole("button", { name: `Actions for ${t3.key}` }));
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Done" }),
    );
    expect(await screen.findByText("Could not load the board.")).toBeVisible();

    onBoardTasks([t1, { ...t2, title: "Fix the logout", version: 2 }, t3]);
    renameT2();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Fix the logout")).toBeVisible();
    expect(screen.queryByText("Could not load the board.")).not.toBeInTheDocument();
  });

  it("by a sprint completion releases its hold: a sprint started later is shown", async () => {
    const s4 = sprint(4, "active", "2026-12-01", "2026-12-14", { version: 3 });
    const s5 = sprint(5, "planned", "2026-12-15", "2026-12-28");
    onBoardTasks([{ ...t1, sprint: refOf(s4) }]);
    on(OPEN_SPRINTS, page([s4, s5]));
    on(`POST /api/v1/sprints/${s4.id}/complete`, () =>
      Response.json({ ...s4, state: "completed", version: 4, unfinishedSubtasksKept: 0 }),
    );
    const user = await renderBoard({ ...opa, sprintsEnabled: true });
    await screen.findByRole("region", { name: "Active sprint: Sprint 4" });
    await pickUp(t1.key, t1.title);

    await user.click(screen.getByRole("button", { name: "Complete sprint" }));
    const dialog = screen.getByRole("dialog", { name: "Complete Sprint 4?" });
    on(OPEN_SPRINTS, page([s5]));
    onBoardTasks([]);
    await user.click(within(dialog).getByRole("button", { name: "Complete sprint" }));
    expect(await screen.findByText("No sprint is active.")).toBeVisible();

    // Another person starts Sprint 5.
    const started = { ...s5, state: "active" as const, version: 2 };
    on(OPEN_SPRINTS, page([started]));
    onBoardTasks([task(9, todo.id, { title: "Started work", sprint: refOf(started) })]);
    act(() => {
      FakeSource.latest().send("sprint.changed", sprintChanged(s5.id, 2));
    });

    expect(
      await screen.findByRole("region", { name: "Active sprint: Sprint 5" }, { timeout: 3_000 }),
    ).toBeVisible();
    expect(await screen.findByText("Started work")).toBeVisible();
  });

  // The hold was already released here (WS-148); the drag's preview stayed drawn.
  it("by the board turning read-only shows what arrives after it", async () => {
    await renderBoard();
    await pickUp(t1.key, t1.title);
    on(PROJECT, json({ ...opa, archivedAt: "2026-12-12T10:00:00.000Z", version: 4 }));
    send("project.changed", "project", opa.id, 4);
    expect(
      await screen.findByText("This project is archived. The board is read-only."),
    ).toBeVisible();

    renameT2();

    expect(await screen.findByText("Fix the logout")).toBeVisible();
  });
});

describe("Board: a keyboard drag that ends as today (WS-238)", () => {
  it("holds what arrives until Escape, then applies it", async () => {
    await renderBoard();
    await pickUp(t1.key, t1.title);
    renameT2();
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(screen.queryByText("Fix the logout")).not.toBeInTheDocument();

    fireEvent.keyDown(document.activeElement ?? document.body, { code: "Escape", key: "Escape" });

    expect(await screen.findByText("Fix the logout")).toBeVisible();
  });

  it("holds what arrives until the drop, then applies it", async () => {
    await renderBoard();
    await pickUp(t1.key, t1.title);
    renameT2();
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(screen.queryByText("Fix the logout")).not.toBeInTheDocument();

    fireEvent.keyDown(document.activeElement ?? document.body, { code: "Space", key: " " });

    expect(await screen.findByText("Fix the logout")).toBeVisible();
  });
});
