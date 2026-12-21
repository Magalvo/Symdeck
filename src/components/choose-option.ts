import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

// Test helpers for the shadcn/ui `Select` (WS-250): its options exist only while it is open,
// so `user.selectOptions` does not work on it.

/** Opens a select and chooses the option with this name. */
export async function choose(user: UserEvent, select: HTMLElement, option: string): Promise<void> {
  await user.click(select);
  await user.click(await screen.findByRole("option", { name: option }));
}

/** The options a select offers, in order. The select is closed again. */
export async function optionsOf(user: UserEvent, select: HTMLElement): Promise<string[]> {
  await user.click(select);
  const names = (await screen.findAllByRole("option")).map((option) => option.textContent);
  await user.keyboard("{Escape}");
  return names;
}
