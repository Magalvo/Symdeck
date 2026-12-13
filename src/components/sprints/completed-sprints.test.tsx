// The completed-sprints panel follows the person (WS-242): a closed panel stays closed, the
// newest read wins, and an open panel reads again on a sprint change or a reconnect.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { json, opa, page, PROJECT } from "@/components/board/test-data";
import { calls, hold, installFetch, on, problem } from "@/components/fake-api";
import { InterfaceLanguageProvider } from "@/components/interface-language";
import { ProjectEventsProvider } from "@/components/projects/project-events";
import { FakeSource } from "@/hooks/fake-event-source";
import type { Project } from "@/lib/schemas/projects";

import { CompletedSprints } from "./completed-sprints";
import { COMPLETED_SPRINTS, sprint, sprintChanged } from "./test-data";

const project: Project = { ...opa, sprintsEnabled: true };

const s3 = sprint(3, "completed", "2026-11-17", "2026-11-30");
const s4 = sprint(4, "completed", "2026-12-01", "2026-12-14", { version: 5 });

async function renderPanel() {
  on(PROJECT, json(project));
  const user = userEvent.setup();
  render(
    <InterfaceLanguageProvider language="en">
      <ProjectEventsProvider project={project} setProject={vi.fn()}>
        <CompletedSprints projectKey="OPA" />
      </ProjectEventsProvider>
    </InterfaceLanguageProvider>,
  );
  // The page's stream opens before anything happens, as on a page that works.
  await waitFor(() => {
    expect(FakeSource.latest().readyState).toBe(1);
  });
  return user;
}

function panel() {
  return screen.getByRole("region", { name: "Completed sprints" });
}

function disclosure() {
  return within(panel()).getByRole("button", { name: "Completed sprints" });
}

/** How many times the completed sprints were read. */
function reads(): number {
  return calls("GET").filter(([url]) => url.includes("state=completed")).length;
}

/** Lets the page handle whatever answers are already there. */
async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

/** The stream drops and opens again: events may have been missed. */
function reconnect() {
  act(() => {
    FakeSource.latest().drop();
    FakeSource.latest().open();
  });
}

function sendSprintChanged(sprintId: string, version: number | null) {
  act(() => {
    FakeSource.latest().send("sprint.changed", sprintChanged(sprintId, version));
  });
}

beforeEach(() => {
  installFetch();
  FakeSource.all = [];
  FakeSource.autoOpen = true;
  vi.stubGlobal("EventSource", FakeSource);
});

describe("Completed sprints: a closed panel stays closed (WS-242 test 1)", () => {
  it("stays closed when the read it began before closing answers", async () => {
    const user = await renderPanel();
    const release = hold(COMPLETED_SPRINTS);
    await user.click(disclosure());
    expect(within(panel()).getByText("Loading the completed sprints…")).toBeVisible();

    await user.click(disclosure());
    await act(() => release(page([s3])));

    expect(disclosure()).toHaveAttribute("aria-expanded", "false");
    expect(within(panel()).queryByRole("link", { name: "Sprint 3" })).not.toBeInTheDocument();
  });
});

describe("Completed sprints: the newest read wins (WS-242 tests 2 and 3)", () => {
  it("shows the newer list when the read of an earlier opening answers last", async () => {
    const user = await renderPanel();
    const older = hold(COMPLETED_SPRINTS);
    await user.click(disclosure());
    await user.click(disclosure());
    const newer = hold(COMPLETED_SPRINTS);
    await user.click(disclosure());

    await act(() => newer(page([s4, s3])));
    await act(() => older(page([s3])));

    expect(disclosure()).toHaveAttribute("aria-expanded", "true");
    expect(within(panel()).getByRole("link", { name: "Sprint 4" })).toBeVisible();
    expect(within(panel()).getByRole("link", { name: "Sprint 3" })).toBeVisible();
  });

  it("shows the newer list when a read before a sprint change answers last", async () => {
    const user = await renderPanel();
    const older = hold(COMPLETED_SPRINTS);
    await user.click(disclosure());
    const newer = hold(COMPLETED_SPRINTS);
    sendSprintChanged(s4.id, 5);

    await act(() => newer(page([s4, s3])));
    await act(() => older(page([s3])));

    expect(within(panel()).getByRole("link", { name: "Sprint 4" })).toBeVisible();
  });

  it("says the read failed when the newest read fails before any list was shown", async () => {
    const user = await renderPanel();
    const older = hold(COMPLETED_SPRINTS);
    await user.click(disclosure());
    const newer = hold(COMPLETED_SPRINTS);
    sendSprintChanged(s4.id, 5);

    await act(() => newer(problem(500, "internal")));
    await act(() => older(page([s3])));

    expect(within(panel()).getByRole("alert")).toHaveTextContent(
      "Could not load the completed sprints.",
    );
    expect(within(panel()).queryByRole("link", { name: "Sprint 3" })).not.toBeInTheDocument();
  });
});

describe("Completed sprints: an open panel follows the sprints (WS-242 tests 4 to 6)", () => {
  it("shows a sprint completed while it is open", async () => {
    on(COMPLETED_SPRINTS, page([s3]));
    const user = await renderPanel();
    await user.click(disclosure());
    expect(await within(panel()).findByRole("link", { name: "Sprint 3" })).toBeVisible();

    on(COMPLETED_SPRINTS, page([s4, s3]));
    sendSprintChanged(s4.id, 5);

    expect(await within(panel()).findByRole("link", { name: "Sprint 4" })).toBeVisible();
    expect(within(panel()).queryByText("Loading the completed sprints…")).not.toBeInTheDocument();
  });

  it("reads again after a reconnect", async () => {
    on(COMPLETED_SPRINTS, page([s3]));
    const user = await renderPanel();
    await user.click(disclosure());
    await within(panel()).findByRole("link", { name: "Sprint 3" });

    on(COMPLETED_SPRINTS, page([s4, s3]));
    reconnect();

    expect(await within(panel()).findByRole("link", { name: "Sprint 4" })).toBeVisible();
  });

  it("keeps the list shown, with no alert, when a read after an event fails", async () => {
    on(COMPLETED_SPRINTS, page([s3]));
    const user = await renderPanel();
    await user.click(disclosure());
    await within(panel()).findByRole("link", { name: "Sprint 3" });

    on(COMPLETED_SPRINTS, problem(500, "internal"));
    sendSprintChanged(s4.id, 5);
    await settle();

    expect(within(panel()).getByRole("link", { name: "Sprint 3" })).toBeVisible();
    expect(within(panel()).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("replaces the error with the list when a read after an event succeeds", async () => {
    on(COMPLETED_SPRINTS, problem(500, "internal"));
    const user = await renderPanel();
    await user.click(disclosure());
    expect(await within(panel()).findByRole("alert")).toBeVisible();

    on(COMPLETED_SPRINTS, page([s3]));
    sendSprintChanged(s4.id, 5);

    expect(await within(panel()).findByRole("link", { name: "Sprint 3" })).toBeVisible();
    expect(within(panel()).queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Completed sprints: a closed panel reads nothing (WS-242 test 7)", () => {
  it("reads nothing on a sprint change before it was ever opened", async () => {
    on(COMPLETED_SPRINTS, page([s3]));
    await renderPanel();

    sendSprintChanged(s4.id, 5);
    await settle();

    expect(reads()).toBe(0);
  });

  it("reads nothing on a sprint change or a reconnect once closed", async () => {
    on(COMPLETED_SPRINTS, page([s3]));
    const user = await renderPanel();
    await user.click(disclosure());
    await within(panel()).findByRole("link", { name: "Sprint 3" });
    await user.click(disclosure());

    sendSprintChanged(s4.id, 5);
    reconnect();
    await settle();

    expect(reads()).toBe(1);
    expect(disclosure()).toHaveAttribute("aria-expanded", "false");
  });

  it("reads nothing on a sprint change that arrives before the close is shown", async () => {
    on(COMPLETED_SPRINTS, page([s3]));
    const user = await renderPanel();
    await user.click(disclosure());
    await within(panel()).findByRole("link", { name: "Sprint 3" });

    // One batch: the event lands before React renders the closed panel.
    act(() => {
      fireEvent.click(disclosure());
      FakeSource.latest().send("sprint.changed", sprintChanged(s4.id, 5));
    });
    await settle();

    expect(reads()).toBe(1);
  });
});
