import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useNewestRead } from "./use-newest-read";

// The guard for one-off reads (WS-241 section 1, WT-34 decision 1).
describe("useNewestRead (WS-241 test 1)", () => {
  it("lets a read apply its answer while no newer read has started", () => {
    const { result } = renderHook(() => useNewestRead());

    const isNewest = result.current.start();

    expect(isNewest()).toBe(true);
  });

  it("makes an older read stale once a newer one starts, whatever answers first", () => {
    const { result } = renderHook(() => useNewestRead());

    const older = result.current.start();
    const newer = result.current.start();

    expect(newer()).toBe(true);
    expect(older()).toBe(false);
  });

  it("makes every read begun so far stale on invalidate, and a read started after it is newest", () => {
    const { result } = renderHook(() => useNewestRead());
    const first = result.current.start();
    const second = result.current.start();

    act(() => {
      result.current.invalidate();
    });
    const after = result.current.start();

    expect(first()).toBe(false);
    expect(second()).toBe(false);
    expect(after()).toBe(true);
  });

  it("keeps its count across renders, so a check made after a render reads the current one", () => {
    const { result, rerender } = renderHook(() => useNewestRead());
    const older = result.current.start();

    rerender();
    result.current.start();

    expect(older()).toBe(false);
  });
});
