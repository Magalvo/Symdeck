import { readFile } from "node:fs/promises";

import type { Page } from "@playwright/test";

import { expect, test } from "./base";
import { E2E_BASE_URL } from "./environment";
import { seedAccount } from "./seed";

const password = "an e2e attachments password, long enough";

async function signedInProject(
  page: Page,
  {
    email,
    key,
    projectName,
    taskTitle,
  }: { email: string; key: string; projectName: string; taskTitle: string },
) {
  await seedAccount({ email, password, role: "manager", name: "Attachment editor" });
  const headers = { Origin: E2E_BASE_URL };
  expect(
    (
      await page.request.post("/api/v1/auth/sign-in", { headers, data: { email, password } })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.post("/api/v1/projects", { headers, data: { key, name: projectName } })
    ).status(),
  ).toBe(201);
  expect(
    (
      await page.request.post(`/api/v1/projects/${key}/tasks`, {
        headers,
        data: { title: taskTitle },
      })
    ).status(),
  ).toBe(201);
  return headers;
}

test("an editor sees quota, uploads an attachment and downloads its original contents", async ({
  browser,
  page,
}) => {
  const unique = crypto.randomUUID().slice(0, 7);
  const email = `attachments-${unique}@example.com`;
  const key = `F${unique.toUpperCase()}`;
  const headers = await signedInProject(page, {
    email,
    key,
    projectName: "Evidence project",
    taskTitle: "Evidence",
  });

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
    await expect(readerSection.getByRole("button", { name: "Remove evidence.txt" })).toHaveCount(0);
  } finally {
    await reader.close();
  }
});

test("an editor removes one attachment and restores the ticket with the other file intact", async ({
  browser,
  page,
}) => {
  const unique = crypto.randomUUID().slice(0, 7);
  const email = `attachment-removal-${unique}@example.com`;
  const key = `R${unique.toUpperCase()}`;
  const headers = await signedInProject(page, {
    email,
    key,
    projectName: "File recovery",
    taskTitle: "Keep one document",
  });
  const taskKey = `${key}-1`;
  for (const name of ["obsolete.txt", "retained.txt"]) {
    const response = await page.request.post(
      `/api/v1/tasks/${taskKey}/attachments?filename=${name}`,
      { headers: { ...headers, "Content-Type": "text/plain" }, data: Buffer.from(name) },
    );
    expect(response.status()).toBe(201);
  }
  const taskPath = `/projects/${key}/tasks/${taskKey}`;
  await page.goto(taskPath);
  const attachments = page.getByRole("region", { name: "Attachments" });
  const quota = attachments.getByText(/available of/);
  const originalQuota = await quota.textContent();

  await attachments.getByRole("button", { name: "Remove obsolete.txt" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Remove obsolete.txt?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Remove attachment" }).click();
  await expect(attachments.getByRole("button", { name: "obsolete.txt", exact: true })).toHaveCount(
    0,
  );
  await expect(quota).not.toHaveText(originalQuota ?? "");
  await expect(page.getByText("removed obsolete.txt", { exact: false })).toBeVisible();

  expect((await page.request.delete(`/api/v1/tasks/${taskKey}`, { headers })).status()).toBe(204);
  await page.goto(`/projects/${key}/settings`);
  await page.getByRole("button", { name: `Restore ${taskKey}` }).click();
  await expect(page.getByRole("status")).toContainText(`${taskKey} was restored to To do.`);
  await page.goto(taskPath);
  const kept = attachments.getByRole("button", { name: "retained.txt", exact: true });
  await expect(kept).toBeVisible();
  await expect(attachments.getByRole("button", { name: "obsolete.txt", exact: true })).toHaveCount(
    0,
  );
  const download = page.waitForEvent("download");
  await kept.click();
  expect(await readFile(await (await download).path())).toEqual(Buffer.from("retained.txt"));

  const readerEmail = `attachment-removal-reader-${unique}@example.com`;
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
    await readerPage.goto(taskPath);
    const readerSection = readerPage.getByRole("region", { name: "Attachments" });
    const readable = readerSection.getByRole("button", { name: "retained.txt", exact: true });
    await expect(readable).toBeVisible();
    await expect(
      readerSection.getByRole("button", { name: "obsolete.txt", exact: true }),
    ).toHaveCount(0);
    await expect(readerSection.getByRole("button", { name: "Remove retained.txt" })).toHaveCount(0);
    const readerDownload = readerPage.waitForEvent("download");
    await readable.click();
    expect(await readFile(await (await readerDownload).path())).toEqual(
      Buffer.from("retained.txt"),
    );
  } finally {
    await reader.close();
  }
});
