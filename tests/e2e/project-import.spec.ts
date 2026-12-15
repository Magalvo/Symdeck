import { expect, test } from "./base";
import { E2E_BASE_URL } from "./environment";
import { seedAccount } from "./seed";

test("imports a restricted project and shows its external reference and original author (WS-213)", async ({
  page,
}) => {
  const unique = crypto.randomUUID().slice(0, 7);
  const suffix = unique.toUpperCase();
  const email = `project-import-${unique}@example.com`;
  const password = "an e2e project import password, long enough";
  const name = `Original author ${unique}`;
  const sourceKey = `S${suffix}`;
  const otherKey = `X${suffix}`;
  const destinationKey = `D${suffix}`;
  const headers = { Origin: E2E_BASE_URL };

  await seedAccount({ email, password, name, role: "manager" });
  expect(
    (
      await page.request.post("/api/v1/auth/sign-in", { headers, data: { email, password } })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.post("/api/v1/projects", {
        headers,
        data: { key: sourceKey, name: "Original project", visibility: "restricted" },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await page.request.post("/api/v1/projects", {
        headers,
        data: { key: otherKey, name: "Outside project" },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await page.request.post(`/api/v1/projects/${sourceKey}/tasks`, {
        headers,
        data: { title: "Work to import" },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await page.request.post(`/api/v1/projects/${otherKey}/tasks`, {
        headers,
        data: { title: "Outside ticket" },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await page.request.post(`/api/v1/tasks/${sourceKey}-1/links`, {
        headers,
        data: { type: "blocks", direction: "outgoing", taskId: `${otherKey}-1` },
      })
    ).status(),
  ).toBe(200);
  const archive = await page.request.post(`/api/v1/projects/${sourceKey}/export`, { headers });
  expect(archive.status()).toBe(200);

  await page.goto("/projects");
  await page.getByRole("button", { name: "Preview import" }).click();
  const dialog = page.getByRole("dialog", { name: "Preview import" });
  await dialog.getByLabel("Export file").setInputFiles({
    name: "source.symdeck-project.json",
    mimeType: "application/json",
    buffer: await archive.body(),
  });
  await dialog.getByLabel("Destination key").fill(destinationKey);
  await dialog.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(dialog.getByText(`Destination key ${destinationKey} is available.`)).toBeVisible();
  await dialog.getByRole("button", { name: "Import project" }).click();
  await expect(page).toHaveURL(`/projects/${destinationKey}`);

  await page.goto(`/projects/${destinationKey}/tasks/${destinationKey}-1`);
  const references = page.getByRole("region", { name: "External references" });
  await expect(references.getByText(`${otherKey}-1`)).toBeVisible();
  await expect(references.getByText("Outside ticket")).toBeVisible();
  await expect(references.getByRole("link")).toHaveCount(0);
  const details = page.getByRole("region", { name: "Details" });
  await expect(details.getByText(name)).toBeVisible();
  await expect(details.getByText("Historical author")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Activity" }).getByText("Historical author").first(),
  ).toBeVisible();
});
