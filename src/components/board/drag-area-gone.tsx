"use client";

import { useEffect } from "react";

/**
 * Rendered inside a `DndContext`: `onGone` runs when the context unmounts. `@dnd-kit` ends
 * no drag that way, so a drag whose area goes away (a failed read, a completed sprint, a list
 * that turns read-only or empty, the page itself) is ended by `onGone`, as a cancel ends it:
 * the hold is released and what it held is applied (WS-238). `onGone` must keep its identity,
 * since it also runs each time it changes.
 */
export function DragAreaGone({ onGone }: Readonly<{ onGone: () => void }>) {
  useEffect(() => onGone, [onGone]);
  return null;
}
