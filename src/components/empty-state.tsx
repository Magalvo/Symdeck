import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A page or a section with nothing in it (WS-250 section 2): an icon, a sentence and, for
 * someone who may do it, the action that fills it.
 */
export function EmptyState({
  icon: Icon,
  action = null,
  children,
}: Readonly<{ icon: LucideIcon; action?: ReactNode; children: ReactNode }>) {
  return (
    <div className="grid justify-items-start gap-3 rounded-lg border border-dashed p-6">
      <Icon aria-hidden="true" className="size-6 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{children}</p>
      {action}
    </div>
  );
}
