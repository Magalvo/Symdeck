import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  COLUMNS,
  doing,
  done,
  full,
  json,
  opa,
  page,
  PROJECT,
  task,
  todo,
} from "@/components/board/test-data";
import { installFetch, on, problem } from "@/components/fake-api";
import { FakeSource } from "@/hooks/fake-event-source";
import type { TaskSummary } from "@/lib/schemas/tasks";

const navigation = vi.hoisted(() => ({ search: new URLSearchParams() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/projects/OPA/backlog",
  useSearchParams: () => navigation.search,
}));

const { ProjectFrame } = await import("@/components/projects/project-frame");
const { Backlog } = await import("./backlog");

// WS-238: a keyboard drag that ends without a drop releases the events it held.

const BACKLOG = "GET /api/v1/projects/OPA/backlog?limit=100";
const BUGS = `${BACKLOG}&type=bug`;

function inBacklog(number: number, extra: Partial<TaskSummary> = {}): TaskSummary {
  return task(number, "", { columnId: null, ...extra });
}

const t1 = inBacklog(1, { title: "Plan the release" });
const t2 = inBacklog(2, { title: "Fix the login", type: "bug", severity: "high" });
const t3 = inBacklog(3, { title: "A story", type: "story" });

async function renderBacklog() {
  on(PROJECT, json(opa));
  const user = userEvent.setup();
  render(
    <ProjectFrame projectKey="OPA" canManageProjects={false}>
      <Backlog canWriteTasks />
    </ProjectFrame>,
  );
  await screen.findByRole("region", { name: "Backlog" });
  return user;
}

/** Picks a row up with the keyboard; the drag stays on until a drop or Escape. */
async function pickUp(key: string, title: string) {
  const handle = await screen.findByRole("button", { name: `Move ${key} ${title}` });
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

/** Another person renames a task: the backlog shows it once no hold is on. */
function rename(summary: TaskSummary, title: string, version = 2) {
  on(`GET /api/v1/tasks/${summary.id}`, json(full({ ...summary, title, version })));
  send("task.updated", "task", summary.id, version);
}

beforeEach(() => {
  installFetch();
  navigation.search = new URLSearchParams();
  FakeSource.all = [];
  FakeSource.autoOpen = true;
  vi.stubGlobal("EventSource", FakeSource);
  on(COLUMNS, page([todo, doing, done]));
  on(BACKLOG, page([t1, t2, t3]));
});

describe("Backlog: a keyboard drag interrupted (WS-238)", () => {
  it("by a failed read releases its hold: Retry loads the backlog, with what arrived", async () => {
    const user = await renderBacklog();
    await pickUp(t1.key, t1.title);
    // Another row is sent to the board; the move and the backlog's read both fail.
    on(`POST /api/v1/tasks/${t3.id}/move`, problem(500, "internal_error"));
    on(BACKLOG, problem(500, "internal_error"));
    await user.click(screen.getByRole("button", { name: `Move to board ${t3.key}` }));
    expect(await screen.findByText("Could not load the backlog.")).toBeVisible();

    on(BACKLOG, page([t1, { ...t2, title: "Fix the logout", version: 2 }, t3]));
    rename(t2, "Fix the logout");
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Fix the logout")).toBeVisible();
    expect(screen.queryByText("Could not load the backlog.")).not.toBeInTheDocument();
  });

  it("by the backlog turning read-only releases its hold", async () => {
    await renderBacklog();
    await pickUp(t1.key, t1.title);
    on(PROJECT, json({ ...opa, archivedAt: "2026-12-12T10:00:00.000Z", version: 4 }));
    send("project.changed", "project", opa.id, 4);
    expect(await screen.findByText(/This project is archived/)).toBeVisible();

    rename(t2, "Fix the logout");

    expect(await screen.findByText("Fix the logout")).toBeVisible();
  });

  it("by its list emptying under a filter releases its hold", async () => {
    navigation.search = new URLSearchParams("type=bug");
    on(BUGS, page([t2]));
    await renderBacklog();
    await pickUp(t2.key, t2.title);

    // Another person makes it a story: the filter no longer matches any row.
    on(BUGS, page([]));
    rename(t2, t2.title);
    expect(await screen.findByText("No matching tasks", {}, { timeout: 3_000 })).toBeVisible();

    // Then a bug again, renamed: it matches, as renamed.
    on(BUGS, page([t2]));
    rename(t2, "Fix the logout", 3);

    expect(await screen.findByText("Fix the logout", {}, { timeout: 3_000 })).toBeVisible();
  });
});

describe("Backlog: a keyboard drag that ends as today (WS-238)", () => {
  it.each([
    ["Escape", "Escape"],
    ["the drop", " "],
  ])("holds what arrives until %s, then applies it", async (_end, key) => {
    await renderBacklog();
    await pickUp(t1.key, t1.title);
    rename(t2, "Fix the logout");
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(screen.queryByText("Fix the logout")).not.toBeInTheDocument();

    fireEvent.keyDown(document.activeElement ?? document.body, {
      code: key === " " ? "Space" : key,
      key,
    });

    expect(await screen.findByText("Fix the logout")).toBeVisible();
  });
});
