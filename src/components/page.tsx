import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** One content width per kind of page (WS-250 section 1). The board alone has no kind. */
const WIDTHS = {
  list: "max-w-6xl",
  detail: "max-w-5xl",
  form: "max-w-3xl",
} as const;

/** A page's content, as wide as its kind says. `className` is for the gap, never a width. */
export function Page({
  kind,
  className,
  children,
}: Readonly<{ kind: keyof typeof WIDTHS; className?: string; children: ReactNode }>) {
  return (
    <div data-slot="page" className={cn("grid w-full min-w-0", WIDTHS[kind], className)}>
      {children}
    </div>
  );
}
