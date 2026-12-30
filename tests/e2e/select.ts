import type { Locator } from "@playwright/test";

/**
 * Chooses an option of the shadcn/ui `Select` (WS-250), whose options are in the page only
 * while it is open. A native select, elsewhere in the app, takes `selectOption`.
 */
export async function choose(select: Locator, option: string): Promise<void> {
  await select.click();
  await select.page().getByRole("option", { name: option, exact: true }).click();
}
