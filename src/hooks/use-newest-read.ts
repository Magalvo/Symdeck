import { useCallback, useMemo, useRef } from "react";

export interface NewestRead {
  /**
   * Numbers a read about to start. The check it returns says, after the read's `await`,
   * whether its answer (or its failure) may be shown: only while no newer read has started
   * and the guard was not invalidated since.
   */
  start: () => () => boolean;
  /**
   * Makes every read begun so far stale: a write of one's own, newer than any read that
   * began before it, or a view the person closed.
   */
  invalidate: () => void;
}

/**
 * The guard for one-off reads (WS-241 section 1, WT-34 decision 1): a screen that reads
 * again shows only the newest read's answer, never an older one that arrives last.
 *
 * ```ts
 * const isNewest = reads.start();
 * const answer = await read();
 * if (isNewest()) show(answer);
 * ```
 */
export function useNewestRead(): NewestRead {
  const latest = useRef(0);

  const start = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    return () => mine === latest.current;
  }, []);

  const invalidate = useCallback(() => {
    latest.current += 1;
  }, []);

  return useMemo(() => ({ start, invalidate }), [start, invalidate]);
}
