import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

// Test helpers for the shadcn/ui `Select` (WS-250): its options exist only while it is open,
// so `user.selectOptions` does not work on it.

/** Opens a select and chooses the option with this name. */
export async function choose(user: UserEvent, select: HTMLElement, option: string): Promise<void> {
  await user.click(select);
  // Within the list: a role query over the whole page is slow in jsdom.
  await user.click(
    within(await screen.findByRole("listbox")).getByRole("option", { name: option }),
  );
}

/** The options a select offers, in order. The select is closed again. */
export async function optionsOf(user: UserEvent, select: HTMLElement): Promise<string[]> {
  await user.click(select);
  const names = within(await screen.findByRole("listbox"))
    .getAllByRole("option")
    .map((option) => option.textContent);
  await user.keyboard("{Escape}");
  return names;
}
