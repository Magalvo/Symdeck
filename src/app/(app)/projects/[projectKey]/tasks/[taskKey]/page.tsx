import type { Metadata } from "next";

import { Page } from "@/components/page";
import { TaskDetail } from "@/components/task/task-detail";
import { getTranslator } from "@/server/auth/interface-language";

import { taskAccess } from "../../task-access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("taskPage.title") };
}

/** A task as its own page: a direct visit, a reload or a shared link (WS-038). */
export default async function TaskRoute({
  params,
}: {
  params: Promise<{ projectKey: string; taskKey: string }>;
}) {
  const access = await taskAccess(params);
  return (
    <Page kind="detail">
      <TaskDetail {...access} mode="page" />
    </Page>
  );
}
