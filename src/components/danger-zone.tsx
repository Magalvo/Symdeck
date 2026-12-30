"use client";

import { type ReactNode, useId } from "react";

import { useInterfaceLanguage } from "@/components/interface-language";

/**
 * The last section of a page (WS-250 section 3): the action that ends what the page shows,
 * away from the everyday ones. `description` says what it does; `children` is its button.
 */
export function DangerZone({
  description,
  children,
}: Readonly<{ description: string; children: ReactNode }>) {
  const { t } = useInterfaceLanguage();
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="mt-4 grid gap-3 rounded-lg border border-destructive/40 p-4"
    >
      <h2 id={id} className="text-lg font-semibold">
        {t("page.dangerZone")}
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-muted-foreground">{description}</p>
        {children}
      </div>
    </section>
  );
}
