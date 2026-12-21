import AxeBuilder from "@axe-core/playwright";
import { type Locator, type Page } from "@playwright/test";

import { expect, test } from "./base";
import { E2E_BASE_URL } from "./environment";
import { showEveryone } from "./paged-lists";
import { seedAccount } from "./seed";

for (const colorScheme of ["light", "dark"] as const) {
  test(`the home page has no accessibility violations in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();

    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`the teams pages have no accessibility violations in ${colorScheme} mode`, async ({
    page,
  }) => {
    const email = `a11y-${crypto.randomUUID()}@example.com`;
    const password = "an e2e accessibility password";
    await seedAccount({ email, password, role: "manager", name: "Axe Manager" });
    const headers = { Origin: E2E_BASE_URL };
    expect(
      (
        await page.request.post("/api/v1/auth/sign-in", { headers, data: { email, password } })
      ).status(),
    ).toBe(200);
    const created = await page.request.post("/api/v1/teams", {
      headers,
      data: { name: `Axe ${crypto.randomUUID()}` },
    });
    const { id } = (await created.json()) as { id: string };
    await page.emulateMedia({ colorScheme });

    for (const [path, loaded] of [
      ["/teams", page.getByRole("table")],
      [`/teams/${id}`, page.getByText("No members yet.")],
    ] as const) {
      await page.goto(path);
      await expect(loaded).toBeVisible();
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        results.violations.map((violation) => violation.id),
        path,
      ).toEqual([]);
    }
  });
}

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function violations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return results.violations.map((violation) => violation.id);
}

/**
 * Signs `page` in as a new Manager and creates a project with one task; returns the
 * project's key. Each projects check below starts from its own, so that each stays short
 * (WS-054).
 */
async function projectWithATask(page: Page): Promise<string> {
  const email = `a11y-${crypto.randomUUID()}@example.com`;
  const password = "an e2e accessibility password";
  await seedAccount({ email, password, role: "manager", name: "Axe Manager" });
  const headers = { Origin: E2E_BASE_URL };
  expect(
    (
      await page.request.post("/api/v1/auth/sign-in", { headers, data: { email, password } })
    ).status(),
  ).toBe(200);
  const key = `A${crypto.randomUUID().replace(/-/g, "").slice(0, 7).toUpperCase()}`;
  expect(
    (await page.request.post("/api/v1/projects", { headers, data: { key, name: key } })).status(),
  ).toBe(201);
  expect(
    (
      await page.request.post(`/api/v1/projects/${key}/tasks`, {
        headers,
        data: { title: "A card on the board" },
      })
    ).status(),
  ).toBe(201);
  return key;
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`the projects pages have no accessibility violations in ${colorScheme} mode`, async ({
    page,
  }) => {
    const key = await projectWithATask(page);
    await page.emulateMedia({ colorScheme });

    for (const [path, loaded] of [
      ["/projects", page.getByRole("table")],
      [`/projects/${key}`, page.getByRole("button", { name: /A card on the board/ })],
      [`/projects/${key}/tasks/${key}-1`, page.getByRole("region", { name: "Activity" })],
      [`/projects/${key}/settings`, page.getByRole("row", { name: /In progress/ })],
    ] as const) {
      await page.goto(path);
      await expect(loaded).toBeVisible();
      expect(await violations(page), path).toEqual([]);
    }
  });

  test(`the epics page and an epic's dialog have no accessibility violations in ${colorScheme} mode`, async ({
    page,
  }) => {
    const key = await projectWithATask(page);
    await page.emulateMedia({ colorScheme });

    // The epics page and an epic's dialog (WS-039).
    expect(
      (
        await page.request.post(`/api/v1/projects/${key}/epics`, {
          headers: { Origin: E2E_BASE_URL },
          data: { title: "An epic", description: "With **Markdown**." },
        })
      ).status(),
    ).toBe(201);
    await page.goto(`/projects/${key}/epics`);
    await page.getByRole("button", { name: "An epic" }).click();
    await expect(page.getByRole("dialog", { name: "An epic" })).toBeVisible();
    expect(await violations(page), "epic dialog").toEqual([]);
    await page.keyboard.press("Escape");
    expect(await violations(page), "epics page").toEqual([]);
  });

  test(`the task dialog over the board has no accessibility violations in ${colorScheme} mode`, async ({
    page,
  }) => {
    const key = await projectWithATask(page);
    await page.emulateMedia({ colorScheme });

    // The task as a dialog over the board (WS-038).
    await page.goto(`/projects/${key}`);
    await page.getByRole("link", { name: "A card on the board" }).click();
    await expect(page.getByRole("dialog").getByRole("region", { name: "Activity" })).toBeVisible();
    expect(await violations(page), "task dialog").toEqual([]);
  });

  test(`a task's timeline with changes has no accessibility violations in ${colorScheme} mode (WS-119)`, async ({
    page,
  }) => {
    const key = await projectWithATask(page);
    await page.emulateMedia({ colorScheme });
    const headers = { Origin: E2E_BASE_URL };
    const task = (await (await page.request.get(`/api/v1/tasks/${key}-1`)).json()) as {
      version: number;
    };
    expect(
      (
        await page.request.patch(`/api/v1/tasks/${key}-1`, {
          headers,
          data: { description: "A **new** description", priority: "high", version: task.version },
        })
      ).status(),
    ).toBe(200);

    await page.goto(`/projects/${key}/tasks/${key}-1`);
    const timeline = page.getByRole("region", { name: "Activity" });
    await timeline.getByRole("button", { name: "Show changes" }).click();
    await expect(timeline.getByText("A **new** description")).toBeVisible();
    expect(await violations(page), "timeline").toEqual([]);
  });

  test(`the filtered board and backlog have no accessibility violations in ${colorScheme} mode (WS-120)`, async ({
    page,
  }) => {
    const key = await projectWithATask(page);
    await page.emulateMedia({ colorScheme });

    for (const path of [`/projects/${key}?type=bug&q=card`, `/projects/${key}/backlog?type=bug`]) {
      await page.goto(path);
      const bar = page.getByRole("search", { name: "Filter tasks" });
      await expect(bar.getByRole("button", { name: "Clear filters" })).toBeVisible();
      expect(await violations(page), path).toEqual([]);
      await bar.getByRole("button", { name: "Type", exact: true }).click();
      await expect(page.getByRole("menu")).toBeVisible();
      expect(await violations(page), `${path}, menu open`).toEqual([]);
      await page.keyboard.press("Escape");
    }
  });

  test(`the list view, filtered and sorted, has no accessibility violations in ${colorScheme} mode (WS-130)`, async ({
    page,
  }) => {
    const key = await projectWithATask(page);
    await page.emulateMedia({ colorScheme });

    for (const path of [
      `/tasks?projectId=${key}&sort=priority`,
      `/tasks?projectId=${key}&type=bug`,
    ]) {
      await page.goto(path);
      const bar = page.getByRole("search", { name: "Filter tasks" });
      // In the bar, or with the sentence when nothing matches (WS-250).
      await expect(page.getByRole("button", { name: "Clear filters" })).toBeVisible();
      await expect(page.getByRole("status", { name: "List status" })).toBeVisible();
      expect(await violations(page), path).toEqual([]);
      await bar.getByRole("button", { name: "Project", exact: true }).click();
      await expect(page.getByRole("menu")).toBeVisible();
      expect(await violations(page), `${path}, menu open`).toEqual([]);
      await page.keyboard.press("Escape");
    }
  });

  test(`a parent, a sub-task and a board with both have no accessibility violations in ${colorScheme} mode (WS-135)`, async ({
    page,
  }) => {
    const key = await projectWithATask(page);
    const headers = { Origin: E2E_BASE_URL };
    for (const title of ["A sub-task", "Another sub-task"]) {
      expect(
        (
          await page.request.post(`/api/v1/projects/${key}/tasks`, {
            headers,
            data: { title, parentId: `${key}-1` },
          })
        ).status(),
      ).toBe(201);
    }
    await page.emulateMedia({ colorScheme });

    for (const [path, loaded] of [
      [`/projects/${key}/tasks/${key}-1`, "0 of 2 done"],
      [`/projects/${key}/tasks/${key}-2`, "Remove parent"],
      [`/projects/${key}`, "A sub-task"],
    ] as const) {
      await page.goto(path);
      await expect(page.getByText(loaded).first()).toBeVisible();
      expect(await violations(page), path).toEqual([]);
    }
  });

  test(`a page with links of several types and the Add link dialog have no accessibility violations in ${colorScheme} mode (WS-136)`, async ({
    page,
  }) => {
    const key = await projectWithATask(page);
    const headers = { Origin: E2E_BASE_URL };
    for (const title of ["A blocker", "A duplicate", "A neighbour"]) {
      expect(
        (
          await page.request.post(`/api/v1/projects/${key}/tasks`, { headers, data: { title } })
        ).status(),
      ).toBe(201);
    }
    for (const [type, direction, other] of [
      ["blocks", "incoming", 2],
      ["duplicates", "outgoing", 3],
      ["relates_to", "outgoing", 4],
    ] as const) {
      expect(
        (
          await page.request.post(`/api/v1/tasks/${key}-1/links`, {
            headers,
            data: { type, direction, taskId: `${key}-${String(other)}` },
          })
        ).status(),
      ).toBe(200);
    }
    await page.emulateMedia({ colorScheme });

    await page.goto(`/projects/${key}/tasks/${key}-1`);
    const links = page.getByRole("region", { name: "Links" });
    await expect(links.getByText("Is blocked by")).toBeVisible();
    expect(await violations(page), "links").toEqual([]);

    await links.getByRole("button", { name: "Add link" }).click();
    const dialog = page.getByRole("dialog", { name: `Link ${key}-1 to another task` });
    await dialog.getByLabel("Find a task").fill("neighbour");
    await expect(dialog.getByRole("button", { name: `${key}-4 A neighbour` })).toBeVisible();
    expect(await violations(page), "Add link dialog").toEqual([]);
  });

  test(`the Backlog page and a task over it have no accessibility violations in ${colorScheme} mode (WS-109)`, async ({
    page,
  }) => {
    const key = await projectWithATask(page);
    await page.emulateMedia({ colorScheme });
    for (const title of ["A task in the backlog", "Another one"]) {
      expect(
        (
          await page.request.post(`/api/v1/projects/${key}/tasks`, {
            headers: { Origin: E2E_BASE_URL },
            data: { title, type: "bug", columnId: null },
          })
        ).status(),
      ).toBe(201);
    }

    await page.goto(`/projects/${key}/backlog`);
    await expect(page.getByRole("button", { name: `Move to board ${key}-3` })).toBeVisible();
    expect(await violations(page), "backlog").toEqual([]);

    await page.getByRole("link", { name: "A task in the backlog" }).click();
    await expect(page.getByRole("dialog").getByRole("region", { name: "Activity" })).toBeVisible();
    expect(await violations(page), "task dialog over the backlog").toEqual([]);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`the Agents pages and the token dialog have no accessibility violations in ${colorScheme} mode (WS-077)`, async ({
    page,
  }) => {
    const email = `a11y-agents-${crypto.randomUUID()}@example.com`;
    const password = "an e2e accessibility password";
    await seedAccount({ email, password, role: "admin", name: "Axe Admin" });
    const headers = { Origin: E2E_BASE_URL };
    expect(
      (
        await page.request.post("/api/v1/auth/sign-in", { headers, data: { email, password } })
      ).status(),
    ).toBe(200);
    const created = await page.request.post("/api/v1/agents", {
      headers,
      data: { name: `Axe bot ${crypto.randomUUID()}`, role: "worker_agent", projectIds: null },
    });
    expect(created.status()).toBe(201);
    const { id } = (await created.json()) as { id: string };
    await page.emulateMedia({ colorScheme });
    const axe = async () =>
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze()
      ).violations.map((violation) => violation.id);

    await page.goto("/agents");
    await expect(page.getByRole("heading", { name: "Agents", level: 1 })).toBeVisible();
    await expect(page.getByRole("table")).toBeVisible();
    expect(await axe()).toEqual([]);

    await page.goto(`/agents/${id}`);
    await expect(page.getByRole("heading", { name: "Tokens" })).toBeVisible();
    expect(await axe()).toEqual([]);

    await page.getByRole("button", { name: "Edit" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await axe()).toEqual([]);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Create token" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Token name").fill("Axe");
    await dialog.getByRole("button", { name: "Create token" }).click();
    await expect(dialog.getByLabel("Token", { exact: true })).toHaveValue(/^opk_/);
    expect(await axe()).toEqual([]);
  });
}

const COLOURS = [
  "gray",
  "red",
  "orange",
  "amber",
  "green",
  "teal",
  "blue",
  "indigo",
  "purple",
  "pink",
] as const;

for (const colorScheme of ["light", "dark"] as const) {
  test(`labels of every colour have no accessibility violations in ${colorScheme} mode (WS-108)`, async ({
    page,
  }) => {
    const key = await projectWithATask(page);
    const headers = { Origin: E2E_BASE_URL };
    const labelIds: string[] = [];
    for (const colour of COLOURS) {
      const created = await page.request.post(`/api/v1/projects/${key}/labels`, {
        headers,
        data: { name: `Label ${colour}`, colour },
      });
      expect(created.status()).toBe(201);
      labelIds.push(((await created.json()) as { id: string }).id);
    }
    expect(
      (
        await page.request.patch(`/api/v1/tasks/${key}-1`, {
          headers,
          data: { labelIds, version: 1 },
        })
      ).status(),
    ).toBe(200);
    await page.emulateMedia({ colorScheme });

    for (const [path, loaded] of [
      [`/projects/${key}`, page.getByRole("list", { name: "Labels" }).first()],
      [`/projects/${key}/tasks/${key}-1`, page.getByRole("group", { name: "Labels" })],
      [`/projects/${key}/settings`, page.getByRole("row", { name: /Label pink/ })],
    ] as const) {
      await page.goto(path);
      await expect(loaded).toBeVisible();
      expect(await violations(page), path).toEqual([]);
    }
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`priorities and an overdue date have no accessibility violations in ${colorScheme} mode (WS-110)`, async ({
    page,
  }) => {
    const key = await projectWithATask(page);
    const headers = { Origin: E2E_BASE_URL };
    // The viewer's today is fixed, so the past date below is overdue.
    await page.clock.setFixedTime(new Date("2030-06-15T12:00:00"));
    for (const [title, data] of [
      ["Low one", { priority: "low" }],
      ["Medium one", { priority: "medium" }],
      ["High one", { priority: "high", dueDate: "2030-07-01" }],
      ["Urgent and overdue", { priority: "urgent", dueDate: "2030-06-01" }],
      ["Overdue in the backlog", { priority: "high", dueDate: "2030-06-01", columnId: null }],
    ] as const) {
      expect(
        (
          await page.request.post(`/api/v1/projects/${key}/tasks`, {
            headers,
            data: { title, ...data },
          })
        ).status(),
      ).toBe(201);
    }
    await page.emulateMedia({ colorScheme });

    await page.goto(`/projects/${key}`);
    await expect(page.getByText("Overdue, due Jun 1, 2030")).toBeVisible();
    expect(await violations(page), "board").toEqual([]);

    await page.goto(`/projects/${key}/backlog`);
    await expect(page.getByText("Overdue, due Jun 1, 2030")).toBeVisible();
    expect(await violations(page), "backlog").toEqual([]);

    await page.goto(`/projects/${key}`);
    await page.getByRole("link", { name: "Urgent and overdue" }).click();
    await expect(page.getByRole("dialog").getByLabel("Due date")).toHaveValue("2030-06-01");
    expect(await violations(page), "task dialog").toEqual([]);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`a board with every column category, type and priority, and the sidebar, have no accessibility violations in ${colorScheme} mode (WS-155)`, async ({
    page,
  }) => {
    const key = await projectWithATask(page);
    const headers = { Origin: E2E_BASE_URL };
    const response = await page.request.get(`/api/v1/projects/${key}/columns`);
    const { items: columns } = (await response.json()) as {
      items: { id: string; category: string }[];
    };
    const [todo, doing, done] = ["todo", "in_progress", "done"].map(
      (category) => columns.find((column) => column.category === category)?.id,
    );
    for (const [title, data] of [
      ["A story", { type: "story", priority: "low", columnId: todo }],
      ["A bug", { type: "bug", priority: "high", columnId: doing }],
      ["A task", { type: "task", priority: "urgent", columnId: doing }],
      ["A medium story", { type: "story", priority: "medium", columnId: done }],
    ] as const) {
      expect(
        (
          await page.request.post(`/api/v1/projects/${key}/tasks`, {
            headers,
            data: { title, ...data },
          })
        ).status(),
      ).toBe(201);
    }
    await page.emulateMedia({ colorScheme });

    await page.goto(`/projects/${key}`);
    await expect(page.getByRole("link", { name: "A medium story" })).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Projects" }),
    ).toHaveAttribute("aria-current", "page");
    expect(await violations(page), "board").toEqual([]);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`the task page in two columns, editable and read-only, has no accessibility violations in ${colorScheme} mode (WS-156)`, async ({
    page,
    browser,
  }) => {
    const key = await projectWithATask(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ colorScheme });
    await page.goto(`/projects/${key}/tasks/${key}-1`);
    await expect(page.getByRole("complementary", { name: "Properties" })).toBeVisible();
    expect(await violations(page), "editable page").toEqual([]);

    const context = await browser.newContext({ baseURL: E2E_BASE_URL });
    const viewer = await context.newPage();
    const email = `a11y-viewer-${crypto.randomUUID()}@example.com`;
    const password = "an e2e accessibility password";
    await seedAccount({ email, password, role: "viewer", name: "Axe Viewer" });
    expect(
      (
        await viewer.request.post("/api/v1/auth/sign-in", {
          headers: { Origin: E2E_BASE_URL },
          data: { email, password },
        })
      ).status(),
    ).toBe(200);
    await viewer.setViewportSize({ width: 1280, height: 800 });
    await viewer.emulateMedia({ colorScheme });
    await viewer.goto(`/projects/${key}/tasks/${key}-1`);
    await expect(viewer.getByRole("complementary", { name: "Properties" })).toBeVisible();
    await expect(viewer.getByRole("button", { name: "Save changes" })).toHaveCount(0);
    expect(await violations(viewer), "read-only page").toEqual([]);
    await context.close();
  });
}

/** axe on the page as it is, then again with the pointer over `hovered` (WS-129, test 7). */
async function checkAtRestAndHovered(page: Page, hovered: Locator, where: string) {
  await expect(hovered).toBeVisible();
  expect(await violations(page), where).toEqual([]);
  await hovered.hover();
  expect(await violations(page), `${where}, hovered`).toEqual([]);
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`destructive buttons and menu items have no accessibility violations in ${colorScheme} mode (WS-129)`, async ({
    page,
  }) => {
    test.slow();
    const email = `a11y-destructive-${crypto.randomUUID()}@example.com`;
    const password = "an e2e accessibility password";
    await seedAccount({ email, password, role: "admin", name: "Axe Admin" });
    const headers = { Origin: E2E_BASE_URL };
    expect(
      (
        await page.request.post("/api/v1/auth/sign-in", { headers, data: { email, password } })
      ).status(),
    ).toBe(200);
    const team = await page.request.post("/api/v1/teams", {
      headers,
      data: { name: `Axe ${crypto.randomUUID()}` },
    });
    expect(team.status()).toBe(201);
    const teamId = ((await team.json()) as { id: string }).id;
    const agent = await page.request.post("/api/v1/agents", {
      headers,
      data: { name: `Axe bot ${crypto.randomUUID()}`, role: "worker_agent", projectIds: null },
    });
    expect(agent.status()).toBe(201);
    const agentId = ((await agent.json()) as { id: string }).id;
    const key = `D${crypto.randomUUID().replace(/-/g, "").slice(0, 7).toUpperCase()}`;
    expect(
      (await page.request.post("/api/v1/projects", { headers, data: { key, name: key } })).status(),
    ).toBe(201);
    await page.emulateMedia({ colorScheme });
    const confirmation = page.getByRole("alertdialog");

    // People: a person's menu, focused on "Deactivate", then its confirmation.
    await page.goto("/people");
    const row = page
      .getByRole("row")
      .filter({ has: page.getByRole("button", { name: /^Actions for/ }) })
      .filter({ hasNotText: "Deactivated" })
      .first();
    await row.getByRole("button", { name: /^Actions for/ }).click();
    const deactivate = page.getByRole("menuitem", { name: "Deactivate" });
    await deactivate.hover();
    await expect(deactivate).toBeFocused();
    // The menu only: while a Radix menu is open the page behind it is `aria-hidden`, which
    // axe reports as `aria-hidden-focus` whatever the colours (WS-129, implementation).
    const menu = await new AxeBuilder({ page }).include('[role="menu"]').withTags(TAGS).analyze();
    expect(
      menu.violations.map((violation) => violation.id),
      "People, menu",
    ).toEqual([]);
    await deactivate.click();
    await checkAtRestAndHovered(
      page,
      confirmation.getByRole("button", { name: "Deactivate" }),
      "People, confirmation",
    );
    await confirmation.getByRole("button", { name: "Cancel" }).click();

    // A team: "Delete team" and its confirmation.
    await page.goto(`/teams/${teamId}`);
    await checkAtRestAndHovered(page, page.getByRole("button", { name: "Delete team" }), "team");
    await page.getByRole("button", { name: "Delete team" }).click();
    await checkAtRestAndHovered(
      page,
      confirmation.getByRole("button", { name: "Delete" }),
      "team, confirmation",
    );
    await confirmation.getByRole("button", { name: "Cancel" }).click();

    // An agent: "Disable agent" and its confirmation.
    await page.goto(`/agents/${agentId}`);
    const disable = page.getByRole("button", { name: "Disable agent" });
    await checkAtRestAndHovered(page, disable, "agent");
    await disable.click();
    await checkAtRestAndHovered(
      page,
      confirmation.getByRole("button", { name: /^Disable/ }),
      "agent, confirmation",
    );
    await confirmation.getByRole("button", { name: "Cancel" }).click();

    // A project's settings: "Archive project", and the confirmation to delete a column.
    await page.goto(`/projects/${key}/settings`);
    const columns = page.getByRole("region", { name: "Columns" });
    await expect(columns.getByRole("row", { name: /Done/ })).toBeVisible();
    await checkAtRestAndHovered(
      page,
      page.getByRole("button", { name: "Archive project" }),
      "settings",
    );
    await page.getByRole("button", { name: "Delete Done" }).click();
    await checkAtRestAndHovered(
      page,
      confirmation.getByRole("button", { name: "Delete" }),
      "settings, delete column",
    );
    await confirmation.getByRole("button", { name: "Cancel" }).click();

    // An empty list, with its action (WS-250).
    await page.goto(`/projects/${key}/epics`);
    await expect(page.getByText("No open epics.")).toBeVisible();
    await expect(page.getByRole("button", { name: "New epic" })).toBeVisible();
    expect(await violations(page), "no epics").toEqual([]);

    // A task: its menu, the delete confirmation and an open select (WS-250). The open list
    // only, as for the menu above.
    const task = await page.request.post(`/api/v1/projects/${key}/tasks`, {
      headers,
      data: { title: "Axe task" },
    });
    expect(task.status()).toBe(201);
    await page.goto(`/projects/${key}/tasks/${key}-1`);
    await page.getByRole("button", { name: `Actions for ${key}-1` }).click();
    await page.getByRole("menuitem", { name: "Delete task" }).hover();
    const taskMenu = await new AxeBuilder({ page })
      .include('[role="menu"]')
      .withTags(TAGS)
      .analyze();
    expect(
      taskMenu.violations.map((violation) => violation.id),
      "task, menu",
    ).toEqual([]);
    await page.getByRole("menuitem", { name: "Delete task" }).click();
    await checkAtRestAndHovered(
      page,
      confirmation.getByRole("button", { name: "Delete" }),
      "task, confirmation",
    );
    await confirmation.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("region", { name: "Details" }).getByLabel("Priority").click();
    await page.getByRole("option", { name: "High", exact: true }).hover();
    const list = await new AxeBuilder({ page })
      .include('[role="listbox"]')
      .withTags(TAGS)
      .analyze();
    expect(
      list.violations.map((violation) => violation.id),
      "task, open select",
    ).toEqual([]);
  });
}

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`a loading skeleton ${reducedMotion === "reduce" ? "is still" : "pulses"} with reducedMotion "${reducedMotion}" (WS-129)`, async ({
    page,
  }) => {
    const email = `a11y-skeleton-${crypto.randomUUID()}@example.com`;
    const password = "an e2e accessibility password";
    await seedAccount({ email, password, role: "manager", name: "Axe Manager" });
    expect(
      (
        await page.request.post("/api/v1/auth/sign-in", {
          headers: { Origin: E2E_BASE_URL },
          data: { email, password },
        })
      ).status(),
    ).toBe(200);
    // Holds the teams list back, so the page stays on its skeleton.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/api\/v1\/teams\?/, async (route) => {
      await held;
      await route.continue();
    });
    await page.emulateMedia({ reducedMotion });

    await page.goto("/teams");
    const skeleton = page.locator('[data-slot="skeleton"]').first();
    await expect(skeleton).toBeVisible();
    const animation = await skeleton.evaluate((element) => ({
      name: getComputedStyle(element).animationName,
      running: element.getAnimations().length,
    }));
    release();

    expect(animation).toEqual(
      reducedMotion === "reduce" ? { name: "none", running: 0 } : { name: "pulse", running: 1 },
    );
  });
}

/** Signs `page` in as a new Admin, who may also create agents. */
async function signInAsAdmin(page: Page): Promise<void> {
  const email = `a11y-help-${crypto.randomUUID()}@example.com`;
  const password = "an e2e accessibility password";
  await seedAccount({ email, password, role: "admin", name: "Axe Admin" });
  expect(
    (
      await page.request.post("/api/v1/auth/sign-in", {
        headers: { Origin: E2E_BASE_URL },
        data: { email, password },
      })
    ).status(),
  ).toBe(200);
}

/** The help button is at least 24 by 24 pixels, and its open box fits the viewport. */
async function checkHelpOpen(page: Page, button: Locator, name: string): Promise<void> {
  // A dialog opens with a zoom from 95 %: measured before it ends, the button is smaller
  // than it is. Wait for the animations of the button and of what contains it.
  await button.evaluate(async (element) => {
    const running = element.ownerDocument.getAnimations().filter((animation) => {
      const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
      return target?.contains(element) ?? false;
    });
    await Promise.allSettled(running.map((animation) => animation.finished));
  });
  const size = await button.boundingBox();
  expect(size?.width ?? 0).toBeGreaterThanOrEqual(24);
  expect(size?.height ?? 0).toBeGreaterThanOrEqual(24);
  await button.click();
  const box = page.getByRole("dialog", { name });
  await expect(box).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const shown = await box.boundingBox();
  const viewport = page.viewportSize();
  expect(shown).not.toBeNull();
  expect(viewport).not.toBeNull();
  if (shown !== null && viewport !== null) {
    expect(shown.x).toBeGreaterThanOrEqual(0);
    expect(shown.x + shown.width).toBeLessThanOrEqual(viewport.width);
  }
}

// WS-151 test 5: a help box open, in both themes, at 320 pixels and at full width.
for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [320, 1280] as const) {
    test(`a field's help box has no accessibility violations in ${colorScheme} mode at ${String(width)} pixels (WS-151)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await signInAsAdmin(page);
      const key = `H${crypto.randomUUID().replace(/-/g, "").slice(0, 7).toUpperCase()}`;
      const headers = { Origin: E2E_BASE_URL };
      expect(
        (
          await page.request.post("/api/v1/projects", { headers, data: { key, name: key } })
        ).status(),
      ).toBe(201);
      expect(
        (
          await page.request.post(`/api/v1/projects/${key}/tasks`, {
            headers,
            data: { title: "A task with help" },
          })
        ).status(),
      ).toBe(201);
      await page.emulateMedia({ colorScheme });

      // A task's details.
      await page.goto(`/projects/${key}/tasks/${key}-1`);
      // The first load of a task can be slow while the other workers start too.
      await expect(page.getByRole("heading", { level: 2, name: "A task with help" })).toBeVisible({
        timeout: 15_000,
      });
      await checkHelpOpen(
        page,
        page.getByRole("button", { name: "About story points" }),
        "About story points",
      );
      expect(await violations(page), "task details, box open").toEqual([]);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "About story points" })).toBeFocused();

      // The agent form.
      await page.goto("/agents");
      await page.getByRole("button", { name: "New agent" }).click();
      const form = page.getByRole("dialog", { name: "New agent" });
      await expect(form).toBeVisible();
      await checkHelpOpen(page, form.getByRole("button", { name: "About scopes" }), "About scopes");
      expect(await violations(page), "agent form, box open").toEqual([]);
      await page.keyboard.press("Escape");
      await expect(form).toBeVisible();
    });
  }
}

// WS-151 test 6: on a touch device, a tap opens a box and a tap outside closes it.
test.describe("a field's help on a touch device (WS-151)", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });

  test("opens with a tap and closes with a tap outside", async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto("/agents");
    await page.getByRole("button", { name: "New agent" }).tap();
    const form = page.getByRole("dialog", { name: "New agent" });
    const button = form.getByRole("button", { name: "About role" });

    await button.tap();
    const box = page.getByRole("dialog", { name: "About role" });
    await expect(box).toBeVisible();
    await expect(button).toHaveAttribute("aria-expanded", "true");

    const heading = await form.getByRole("heading", { name: "New agent" }).boundingBox();
    expect(heading).not.toBeNull();
    if (heading !== null) await page.touchscreen.tap(heading.x + 4, heading.y + 4);

    await expect(box).toBeHidden();
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(form).toBeVisible();
  });
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`avatars have no accessibility violations in ${colorScheme} mode (WS-171)`, async ({
    page,
  }) => {
    const email = `a11y-avatar-${crypto.randomUUID()}@example.com`;
    const password = "an e2e accessibility password";
    await seedAccount({ email, password, role: "admin", name: "Ada Lovelace" });
    const headers = { Origin: E2E_BASE_URL };
    expect(
      (
        await page.request.post("/api/v1/auth/sign-in", { headers, data: { email, password } })
      ).status(),
    ).toBe(200);
    const me = (await (await page.request.get("/api/v1/me")).json()) as { id: string };
    const team = await page.request.post("/api/v1/teams", {
      headers,
      data: { name: `Axe ${crypto.randomUUID()}` },
    });
    expect(team.status()).toBe(201);
    const teamId = ((await team.json()) as { id: string }).id;
    expect(
      (
        await page.request.post(`/api/v1/teams/${teamId}/members`, {
          headers,
          data: { accountId: me.id },
        })
      ).status(),
    ).toBe(200);
    const key = `V${crypto.randomUUID().replace(/-/g, "").slice(0, 7).toUpperCase()}`;
    expect(
      (await page.request.post("/api/v1/projects", { headers, data: { key, name: key } })).status(),
    ).toBe(201);
    const created = await page.request.post(`/api/v1/projects/${key}/tasks`, {
      headers,
      data: { title: "Assigned card" },
    });
    expect(created.status()).toBe(201);
    const task = (await created.json()) as { id: string; version: number };
    expect(
      (
        await page.request.patch(`/api/v1/tasks/${task.id}`, {
          headers,
          data: { assigneeAccountId: me.id, version: task.version },
        })
      ).status(),
    ).toBe(200);
    await page.emulateMedia({ colorScheme });

    await page.goto("/");
    const trigger = page.getByRole("button", { name: "Account menu" });
    await expect(trigger.locator("[data-avatar]")).toBeVisible();
    expect(await violations(page), "account menu trigger").toEqual([]);
    await trigger.click();
    const menu = page.getByRole("menu");
    await expect(menu.getByText("Ada Lovelace")).toBeVisible();
    await expect(menu.locator("[data-avatar]")).toBeVisible();
    const openMenu = await new AxeBuilder({ page })
      .include('[role="menu"]')
      .withTags(TAGS)
      .analyze();
    expect(
      openMenu.violations.map((violation) => violation.id),
      "account menu",
    ).toEqual([]);
    await page.keyboard.press("Escape");

    await page.goto("/people");
    await showEveryone(page);
    const person = page.getByRole("row").filter({ hasText: email });
    await expect(person.locator("[data-avatar]")).toBeVisible();
    await expect(person.getByText("Ada Lovelace")).toBeVisible();
    expect(await violations(page), "people").toEqual([]);

    await page.goto(`/teams/${teamId}`);
    const member = page.getByRole("row", { name: /Ada Lovelace/ });
    await expect(member.locator("[data-avatar]")).toBeVisible();
    await expect(member.getByText("Ada Lovelace")).toBeVisible();
    expect(await violations(page), "team").toEqual([]);

    await page.goto(`/projects/${key}`);
    const card = page.locator("div.bg-card", {
      has: page.getByRole("link", { name: "Assigned card" }),
    });
    await expect(card.locator("[data-avatar]")).toBeVisible();
    await expect(card.getByText("Ada Lovelace")).toBeVisible();
    expect(await violations(page), "board").toEqual([]);

    await page.goto(`/tasks?projectId=${key}`);
    const row = page.getByRole("row", { name: /Assigned card/ });
    await expect(row.locator("[data-avatar]")).toBeVisible();
    await expect(row.getByText("Ada Lovelace")).toBeVisible();
    expect(await violations(page), "list").toEqual([]);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`the home dashboard has no accessibility violations in ${colorScheme} mode (WS-173)`, async ({
    page,
  }) => {
    const email = `a11y-home-${crypto.randomUUID()}@example.com`;
    const password = "an e2e accessibility password";
    await seedAccount({ email, password, role: "admin", name: "Ada Lovelace" });
    const headers = { Origin: E2E_BASE_URL };
    expect(
      (
        await page.request.post("/api/v1/auth/sign-in", { headers, data: { email, password } })
      ).status(),
    ).toBe(200);
    const me = (await (await page.request.get("/api/v1/me")).json()) as { id: string };
    const key = `H${crypto.randomUUID().replace(/-/g, "").slice(0, 7).toUpperCase()}`;
    expect(
      (await page.request.post("/api/v1/projects", { headers, data: { key, name: key } })).status(),
    ).toBe(201);
    expect(
      (
        await page.request.post(`/api/v1/projects/${key}/tasks`, {
          headers,
          data: { title: "Assigned card", assigneeAccountId: me.id },
        })
      ).status(),
    ).toBe(201);
    await page.emulateMedia({ colorScheme });
    await page.goto("/");

    const open = page.getByRole("region", { name: "Open tasks" });
    await expect(open.locator("[data-avatar]")).toBeVisible();
    await expect(open.getByText("Ada Lovelace")).toBeVisible();
    expect(await violations(page), "home dashboard").toEqual([]);
  });
}
