"use client";

import { useInterfaceLanguage } from "@/components/interface-language";
import { Button } from "@/components/ui/button";

/** A filter whose read failed: a notice and Retry, on the board and the backlog (WS-236). */
export function FilterFailed({ onRetry }: Readonly<{ onRetry: () => void }>) {
  const { t } = useInterfaceLanguage();
  return (
    <div className="flex items-center gap-2">
      <p role="alert" className="text-sm text-destructive">
        {t("filters.failed")}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("board.retry")}
      </Button>
    </div>
  );
}
