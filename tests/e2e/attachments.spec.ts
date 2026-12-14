import { readFile } from "node:fs/promises";

import { expect, test } from "./base";
import { E2E_BASE_URL } from "./environment";
import { seedAccount } from "./seed";

test("an editor sees quota, uploads an attachment and downloads its original contents", async ({
  browser,
  page,
}) => {
  const unique = crypto.randomUUID().slice(0, 7);
  const email = `attachments-${unique}@example.com`;
  const password = "an e2e attachments password, long enough";
  await seedAccount({ email, password, role: "manager", name: "Attachment editor" });
  const headers = { Origin: E2E_BASE_URL };
  expect(
    (
      await page.request.post("/api/v1/auth/sign-in", { headers, data: { email, password } })
    ).status(),
  ).toBe(200);
  const key = `F${unique.toUpperCase()}`;
  expect(
    (
      await page.request.post("/api/v1/projects", {
        headers,
        data: { key, name: "Evidence project" },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await page.request.post(`/api/v1/projects/${key}/tasks`, {
        headers,
        data: { title: "Evidence" },
      })
    ).status(),
  ).toBe(201);

  await page.goto(`/projects/${key}/tasks/${key}-1`);
  const section = page.getByRole("region", { name: "Attachments" });
  const quota = section.getByText(/available of/);
  await expect(quota).toBeVisible();
  const initialQuota = await quota.textContent();

  const bytes = Buffer.from("The original evidence.");
  await section.getByLabel("Upload an attachment").setInputFiles({
    name: "evidence.txt",
    mimeType: "text/plain",
    buffer: bytes,
  });
  const button = section.getByRole("button", { name: "evidence.txt", exact: true });
  await expect(button).toBeVisible();
  await expect(quota).not.toHaveText(initialQuota ?? "");
  const downloadPromise = page.waitForEvent("download");
  await button.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("evidence.txt");
  expect(await readFile(await download.path())).toEqual(bytes);
  await expect(page.getByText("attached evidence.txt", { exact: false })).toBeVisible();

  const readerEmail = `attachment-reader-${unique}@example.com`;
  await seedAccount({ email: readerEmail, password, role: "viewer", name: "Attachment reader" });
  const reader = await browser.newContext({ baseURL: E2E_BASE_URL });
  try {
    expect(
      (
        await reader.request.post("/api/v1/auth/sign-in", {
          headers,
          data: { email: readerEmail, password },
        })
      ).status(),
    ).toBe(200);
    const readerPage = await reader.newPage();
    await readerPage.goto(`/projects/${key}/tasks/${key}-1`);
    const readerSection = readerPage.getByRole("region", { name: "Attachments" });
    await expect(
      readerSection.getByRole("button", { name: "evidence.txt", exact: true }),
    ).toBeVisible();
    await expect(readerSection.getByLabel("Upload an attachment")).toHaveCount(0);
  } finally {
    await reader.close();
  }
});
