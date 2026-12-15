import { sql } from "drizzle-orm";

import type { WorkItemHolder } from "@/lib/schemas/work-item-identity";
import type { Database } from "@/server/db/client";

export async function findWorkItemHolder(
  executor: Pick<Database, "execute">,
  taskId: string,
): Promise<WorkItemHolder | null> {
  const [row] = await executor.execute<{ id: string; name: string; milliseconds: number }>(sql`
    select a.id, a.name, (extract(epoch from r.expires_at) * 1000)::float8 as milliseconds
    from work_item_reservations r
    join accounts a on a.id = r.account_id
    where r.task_id = ${taskId} and r.expires_at > clock_timestamp()`);
  return row
    ? { accountId: row.id, name: row.name, expiresAt: new Date(row.milliseconds).toISOString() }
    : null;
}
