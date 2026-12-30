import { render, screen } from "@testing-library/react";
import { InboxIcon } from "lucide-react";
import { describe, expect, it } from "vitest";

import { EmptyState } from "./empty-state";

describe("EmptyState (WS-250)", () => {
  it("shows a sentence and an action, and hides the icon from assistive technology", () => {
    const { container } = render(
      <EmptyState icon={InboxIcon} action={<button type="button">Add one</button>}>
        Nothing yet.
      </EmptyState>,
    );

    expect(screen.getByText("Nothing yet.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add one" })).toBeVisible();
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});
