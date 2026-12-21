"use client";

import { BotIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { useInterfaceLanguage } from "@/components/interface-language";
import { Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePagedList } from "@/hooks/use-paged-list";
import { callApi } from "@/lib/api-client";
import { PRODUCT_NAME } from "@/lib/product-name";
import { type Agent, type AgentPage, listAgentsContract } from "@/lib/schemas/agents";

import { AgentFormDialog } from "./agent-form";
import { AGENT_ROLE_KEY, formatTimestampOrNever } from "./labels";

const PAGE_SIZE = 50;

function listAgents(cursor?: string): Promise<AgentPage> {
  return callApi(listAgentsContract, { query: { limit: PAGE_SIZE, cursor } });
}

type Phase = "loading" | "error" | "ready";

/** The Admin "Agents" page (WS-077): a client of `/api/v1/agents`. */
export function AgentsPage() {
  const router = useRouter();
  const { language, t } = useInterfaceLanguage();
  const list = usePagedList<Agent>();
  const { items: agents, nextCursor, loadingMore, show } = list;
  const [phase, setPhase] = useState<Phase>("loading");
  const [message, setMessage] = useState("");

  function showFirstPage(page: AgentPage) {
    show(page);
    setPhase("ready");
  }

  useEffect(() => {
    let cancelled = false;
    listAgents().then(
      (page) => {
        if (cancelled) return;
        show(page);
        setPhase("ready");
      },
      () => {
        if (!cancelled) setPhase("error");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [show]);

  function retry() {
    setPhase("loading");
    listAgents().then(showFirstPage, () => {
      setPhase("error");
    });
  }

  async function loadMore() {
    try {
      await list.loadMore((cursor) => listAgents(cursor));
    } catch {
      setMessage(t("agents.list.loadMoreFailed"));
    }
  }

  // The next step after creating an agent is its first token, on its own page (question 1).
  function created(agent: Agent) {
    router.push(`/agents/${agent.id}`);
  }

  return (
    <Page kind="list" className="gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t("agents.title")}</h1>
        {phase === "ready" && agents.length > 0 && (
          <AgentFormDialog mode={{ kind: "create" }} onSaved={created} />
        )}
      </div>

      <div role="status" className="min-h-5 text-sm text-muted-foreground">
        {message}
      </div>

      {phase === "loading" && (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t("agents.list.loading")}</p>
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      )}

      {phase === "error" && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            {t("agents.list.loadFailed")}
          </p>
          <Button variant="outline" size="sm" onClick={retry}>
            {t("agents.retry")}
          </Button>
        </div>
      )}

      {phase === "ready" && agents.length === 0 && (
        <EmptyState
          icon={BotIcon}
          action={<AgentFormDialog mode={{ kind: "create" }} onSaved={created} />}
        >
          {t("agents.list.empty", { product: PRODUCT_NAME })}
        </EmptyState>
      )}

      {phase === "ready" && agents.length > 0 && (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("agents.list.name")}</TableHead>
                <TableHead>{t("agents.list.role")}</TableHead>
                <TableHead>{t("agents.list.status")}</TableHead>
                <TableHead>{t("agents.list.lastSeen")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {agents.map((agent) => (
                <TableRow key={agent.id}>
                  <TableCell>
                    <Link
                      href={`/agents/${agent.id}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {agent.name}
                    </Link>
                  </TableCell>
                  <TableCell>{t(AGENT_ROLE_KEY[agent.role])}</TableCell>
                  <TableCell>
                    {agent.status === "active" ? (
                      t("agents.status.active")
                    ) : (
                      <Badge variant="secondary">{t("agents.status.disabled")}</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {formatTimestampOrNever(language, agent.lastSeenAt, t("agents.never"))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {nextCursor !== null && (
            <div>
              <Button variant="outline" disabled={loadingMore} onClick={() => void loadMore()}>
                {t("agents.loadMore")}
              </Button>
            </div>
          )}
        </>
      )}
    </Page>
  );
}
