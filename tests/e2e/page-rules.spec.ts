import type { Page } from "@playwright/test";

import { expect, test } from "./base";
import { E2E_BASE_URL } from "./environment";
import { seedAccount } from "./seed";

// The page rules of WS-250: pages of one kind are as wide as each other, and the board is the
// only one that takes the whole width. Measured on a wide window, where the limits apply.

const password = "an e2e page rules password";
const headers = { Origin: E2E_BASE_URL };

test.use({ viewport: { width: 1600, height: 900 } });

/** How wide the page at `path` is, in rem, once its heading is there. */
async function widthOf(page: Page, path: string): Promise<number> {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  return page
    .locator("[data-slot=page]")
    .evaluate(
      (element) =>
        element.getBoundingClientRect().width /
        parseFloat(getComputedStyle(document.documentElement).fontSize),
    );
}

async function create(page: Page, path: string, data: Record<string, unknown>): Promise<string> {
  const response = await page.request.post(`/api/v1/${path}`, { headers, data });
  expect(response.status(), path).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

test("pages of the same kind share one width, and the board takes all of it (WS-250)", async ({
  page,
}) => {
  test.slow();
  const email = `rules-${crypto.randomUUID()}@example.com`;
  await seedAccount({ email, password, role: "admin", name: "Rules Admin" });
  const signedIn = await page.request.post("/api/v1/auth/sign-in", {
    headers,
    data: { email, password },
  });
  expect(signedIn.status()).toBe(200);
  const key = `W${crypto.randomUUID().replace(/-/g, "").slice(0, 7).toUpperCase()}`;
  await create(page, "projects", { key, name: key });
  await create(page, `projects/${key}/tasks`, { title: "Measure me" });
  const team = await create(page, "teams", { name: `Rules ${crypto.randomUUID()}` });
  const agent = await create(page, "agents", {
    name: `Rules bot ${crypto.randomUUID()}`,
    role: "worker_agent",
    projectIds: null,
  });

  const kinds = {
    list: [
      "/",
      "/tasks",
      "/projects",
      "/projects/access-recovery",
      "/teams",
      "/people",
      "/agents",
      `/projects/${key}/list`,
      `/projects/${key}/backlog`,
      `/projects/${key}/epics`,
    ],
    detail: [`/teams/${team}`, `/agents/${agent}`, `/projects/${key}/tasks/${key}-1`],
    form: [`/projects/${key}/settings`, "/profile"],
  };
  const widths: Record<string, number> = {};
  for (const paths of Object.values(kinds)) {
    for (const path of paths) widths[path] = await widthOf(page, path);
  }

  expect(widths).toEqual({
    ...Object.fromEntries(kinds.list.map((path) => [path, 72])),
    ...Object.fromEntries(kinds.detail.map((path) => [path, 64])),
    ...Object.fromEntries(kinds.form.map((path) => [path, 48])),
  });

  await page.goto(`/projects/${key}`);
  await expect(page.getByRole("link", { name: "Measure me" })).toBeVisible();
  await expect(page.locator("[data-slot=page]")).toHaveCount(0);
  // All the room `main` has inside its padding.
  const spare = await page.locator("main").evaluate((main) => {
    const { paddingLeft, paddingRight } = getComputedStyle(main);
    const board = main.firstElementChild?.getBoundingClientRect().width ?? 0;
    return main.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - board;
  });
  expect(Math.round(spare)).toBe(0);
});
