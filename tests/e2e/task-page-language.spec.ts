import { expect, test } from "./base";
import { E2E_BASE_URL } from "./environment";
import { seedAccount } from "./seed";

// WI-184: a Member reading Português opens a task. The chrome is Portuguese; the title,
// the description and the column's name stay as stored.

const password = "an e2e task-page-language password, long enough";
const headers = { Origin: E2E_BASE_URL };

test("a Member in Português reads the task page's chrome over the stored task", async ({
  browser,
}) => {
  const context = await browser.newContext({ baseURL: E2E_BASE_URL });
  const page = await context.newPage();
  try {
    const id = crypto.randomUUID().slice(0, 8);
    const email = `task-page-language-${id}@example.com`;
    await seedAccount({ email, password, role: "manager", name: `Manager ${id}` });
    const signIn = await page.request.post("/api/v1/auth/sign-in", {
      headers,
      data: { email, password },
    });
    expect(signIn.status()).toBe(200);

    const key = `T${crypto.randomUUID().replace(/-/g, "").slice(0, 7).toUpperCase()}`;
    const project = await page.request.post("/api/v1/projects", {
      headers,
      data: { key, name: `Language ${key}` },
    });
    expect(project.status()).toBe(201);
    const columns = (
      (await (await page.request.get(`/api/v1/projects/${key}/columns`)).json()) as {
        items: { id: string }[];
      }
    ).items;
    const created = await page.request.post(`/api/v1/projects/${key}/tasks`, {
      headers,
      data: {
        title: "Write the stored title",
        description: "The stored description",
        columnId: columns[0]?.id,
        priority: "high",
      },
    });
    expect(created.status()).toBe(201);
    const language = await page.request.patch("/api/v1/me", {
      headers,
      data: { interfaceLanguage: "pt-PT" },
    });
    expect(language.status()).toBe(200);

    await page.goto(`/projects/${key}/tasks/${key}-1`);

    await expect(
      page.getByRole("heading", { level: 2, name: "Write the stored title" }),
    ).toBeVisible();
    await expect(page).toHaveTitle(/^Tarefa/);
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-PT");
    const details = page.getByRole("region", { name: "Detalhes" });
    await expect(details.getByLabel("Título")).toHaveValue("Write the stored title");
    await expect(details.getByRole("textbox", { name: "Descrição" })).toHaveValue(
      "The stored description",
    );
    await expect(details.getByLabel("Coluna")).toHaveText("To do");
    await expect(details.getByLabel("Prioridade")).toHaveText("Alta");
    await expect(details.getByRole("button", { name: "Guardar alterações" })).toBeDisabled();
    await expect(page.getByRole("region", { name: "Ligações" })).toBeVisible();
    await page.getByRole("button", { name: `Ações de ${key}-1` }).click();
    await expect(page.getByRole("menuitem", { name: "Eliminar tarefa" })).toBeVisible();
  } finally {
    await context.close();
  }
});
