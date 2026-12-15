import { z } from "zod";

export const repositoryIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/);
export const workItemHolderSchema = z
  .strictObject({
    accountId: z.uuid(),
    name: z.string(),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: "WorkItemHolder" });

export type WorkItemHolder = z.infer<typeof workItemHolderSchema>;
