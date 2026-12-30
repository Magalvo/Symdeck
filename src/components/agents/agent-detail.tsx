"use client";

import { KeyRoundIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { AccountName } from "@/components/account-name";
import { DangerZone } from "@/components/danger-zone";
import { EmptyState } from "@/components/empty-state";
import { useInterfaceLanguage } from "@/components/interface-language";
import { Page } from "@/components/page";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { ApiFailure, callApi } from "@/lib/api-client";
import type { MessageKey, T } from "@/lib/i18n";
import { problemSentence, problemSentenceKey } from "@/lib/i18n/problem-sentence";
import {
  type Agent,
  type ApiToken,
  getAgentContract,
  listApiTokensContract,
  revokeApiTokenContract,
  updateAgentContract,
} from "@/lib/schemas/agents";

import { AgentFormDialog } from "./agent-form";
import { listAllProjects, type ProjectChoice } from "./api";
import { AGENT_ROLE_KEY, formatTimestampOrNever, SCOPE_KEY, TOKEN_STATUS_KEY } from "./labels";
import { TokenDialog } from "./token-dialog";

type Confirmation =
  { kind: "disable" } | { kind: "reenable" } | { kind: "revoke"; token: ApiToken };

function confirmationText(t: T, asking: Confirmation, agent: Agent) {
  switch (asking.kind) {
    case "disable":
      return {
        title: t("agents.detail.disableTitle", { name: agent.name }),
        description: t("agents.detail.disableDescription"),
        action: t("agents.detail.disableAction"),
        destructive: true,
      };
    case "reenable":
      return {
        title: t("agents.detail.reenableTitle", { name: agent.name }),
        description: t("agents.detail.reenableDescription"),
        action: t("agents.detail.reenableAction"),
        destructive: false,
      };
    case "revoke":
      return {
        title: t("agents.tokens.revokeTitle", { name: asking.token.name }),
        description: t("agents.tokens.revokeDescription"),
        action: t("agents.tokens.revoke"),
        destructive: true,
      };
  }
}

/** One agent and its tokens (WS-077 section 5). */
export function AgentDetail({ agentId }: Readonly<{ agentId: string }>) {
  const { language, t } = useInterfaceLanguage();
  const [agent, setAgent] = useState<Agent | null>(null);
  const [tokens, setTokens] = useState<ApiToken[] | null>(null);
  const [projects, setProjects] = useState<ProjectChoice[] | null>(null);
  // What a failed read of the agent says, as a key so it follows a switch of language.
  const [failed, setFailed] = useState<MessageKey | null>(null);
  const [message, setMessage] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  /** The button that asked the open question, which gets the focus back. */
  const asker = useRef<HTMLButtonElement>(null);

  const reloadTokens = useCallback(() => {
    callApi(listApiTokensContract, { params: { agentId } }).then(
      (list) => {
        setTokens(list.items);
      },
      (failure: unknown) => {
        setMessage(problemSentence(failure, t, { fallback: "agents.detail.tokensFailed" }));
      },
    );
  }, [agentId, t]);

  useEffect(() => {
    let cancelled = false;
    callApi(getAgentContract, { params: { agentId } }).then(
      (loaded) => {
        if (!cancelled) setAgent(loaded);
      },
      (failure: unknown) => {
        if (!cancelled) {
          setFailed(problemSentenceKey(failure, { fallback: "agents.detail.loadFailed" }));
        }
      },
    );
    reloadTokens();
    return () => {
      cancelled = true;
    };
  }, [agentId, reloadTokens]);

  // Names for a restricted agent's projects.
  const listed = agent?.projectIds ?? null;
  useEffect(() => {
    if (listed === null || listed.length === 0 || projects !== null) return;
    listAllProjects().then(setProjects, () => undefined);
  }, [listed, projects]);

  async function setActive(active: boolean) {
    if (agent === null) return;
    try {
      setAgent(
        await callApi(updateAgentContract, { params: { agentId: agent.id }, body: { active } }),
      );
      setMessage(
        active
          ? t("agents.detail.reenabled", { name: agent.name })
          : t("agents.detail.disabled", { name: agent.name }),
      );
    } catch (failure) {
      setMessage(
        problemSentence(failure, t, {
          fallback: active ? "agents.detail.reenableFailed" : "agents.detail.disableFailed",
        }),
      );
    }
  }

  async function revoke(token: ApiToken) {
    try {
      await callApi(revokeApiTokenContract, { params: { agentId, tokenId: token.id } });
      setMessage(t("agents.tokens.revoked", { name: token.name }));
      reloadTokens();
    } catch (error) {
      setMessage(
        error instanceof ApiFailure && error.status === 404
          ? t("agents.tokens.missing")
          : problemSentence(error, t, { fallback: "agents.tokens.revokeFailed" }),
      );
    }
  }

  function confirmed() {
    const current = confirmation;
    setConfirmation(null);
    if (current?.kind === "disable") void setActive(false);
    if (current?.kind === "reenable") void setActive(true);
    if (current?.kind === "revoke") void revoke(current.token);
  }

  if (failed !== null) {
    return (
      <Page kind="detail" className="gap-2">
        <p role="alert" className="text-sm text-destructive">
          {t(failed)}
        </p>
        <Link href="/agents" className="text-sm underline underline-offset-4">
          {t("agents.detail.backFailed")}
        </Link>
      </Page>
    );
  }

  if (agent === null) {
    return (
      <Page kind="detail" className="gap-2">
        <p className="text-sm text-muted-foreground">{t("agents.detail.loading")}</p>
        <Skeleton className="h-9 w-64" />
      </Page>
    );
  }

  const active = agent.status === "active";
  const text = confirmation === null ? null : confirmationText(t, confirmation, agent);
  const projectNames =
    agent.projectIds === null
      ? t("agents.projects.all")
      : agent.projectIds.length === 0
        ? t("agents.projects.none")
        : agent.projectIds
            .map(
              (id) =>
                projects?.find((project) => project.id === id)?.name ??
                t("agents.detail.unknownProject"),
            )
            .join(", ");

  return (
    <Page kind="detail" className="gap-6">
      <div className="grid gap-1">
        <Link
          href="/agents"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          {t("agents.detail.back")}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <AccountName account={{ name: agent.name, kind: "agent" }} />
            {!active && <Badge variant="secondary">{t("agents.status.disabled")}</Badge>}
          </h1>
          <AgentFormDialog
            mode={{ kind: "edit", agent }}
            onSaved={(saved) => {
              setAgent(saved);
              setMessage(t("agents.detail.saved"));
            }}
          />
        </div>
      </div>

      <div role="status" className="min-h-5 text-sm text-muted-foreground">
        {message}
      </div>

      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_1fr]">
        <dt className="font-medium">{t("agents.detail.role")}</dt>
        <dd>{t(AGENT_ROLE_KEY[agent.role])}</dd>
        <dt className="font-medium">{t("agents.detail.description")}</dt>
        <dd>
          {agent.description ?? <span className="text-muted-foreground">{t("agents.none")}</span>}
        </dd>
        <dt className="font-medium">{t("agents.detail.scopes")}</dt>
        <dd>
          {agent.scopes.length === 0 ? (
            <span className="text-muted-foreground">{t("agents.scopesNone")}</span>
          ) : (
            <ul className="grid gap-0.5">
              {agent.scopes.map((scope) => (
                <li key={scope}>
                  {t(SCOPE_KEY[scope])}{" "}
                  <code className="text-xs text-muted-foreground">{scope}</code>
                </li>
              ))}
            </ul>
          )}
        </dd>
        <dt className="font-medium">{t("agents.detail.projects")}</dt>
        <dd>{projectNames}</dd>
        <dt className="font-medium">{t("agents.detail.created")}</dt>
        <dd>{formatTimestampOrNever(language, agent.createdAt, t("agents.never"))}</dd>
        <dt className="font-medium">{t("agents.detail.lastSeen")}</dt>
        <dd>{formatTimestampOrNever(language, agent.lastSeenAt, t("agents.never"))}</dd>
      </dl>

      <section className="grid gap-3" aria-labelledby="tokens-heading">
        <div className="flex items-center justify-between gap-2">
          <h2 id="tokens-heading" className="text-lg font-semibold">
            {t("agents.tokens.heading")}
          </h2>
          <TokenDialog agentId={agent.id} disabled={!active} onCreated={reloadTokens} />
        </div>
        {!active && <p className="text-sm text-muted-foreground">{t("agents.tokens.disabled")}</p>}
        {tokens === null && <Skeleton className="h-9 w-full" />}
        {tokens?.length === 0 && (
          <EmptyState icon={KeyRoundIcon}>{t("agents.tokens.empty")}</EmptyState>
        )}
        {tokens !== null && tokens.length > 0 && (
          <Table aria-label={t("agents.tokens.table")}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("agents.tokens.name")}</TableHead>
                <TableHead>{t("agents.tokens.created")}</TableHead>
                <TableHead>{t("agents.tokens.expires")}</TableHead>
                <TableHead>{t("agents.tokens.lastUsed")}</TableHead>
                <TableHead>{t("agents.tokens.status")}</TableHead>
                <TableHead>
                  <span className="sr-only">{t("agents.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tokens.map((token) => (
                <TableRow key={token.id}>
                  <TableCell className="font-medium">{token.name}</TableCell>
                  <TableCell>
                    {formatTimestampOrNever(language, token.createdAt, t("agents.never"))}
                  </TableCell>
                  <TableCell>
                    {formatTimestampOrNever(language, token.expiresAt, t("agents.never"))}
                  </TableCell>
                  <TableCell>
                    {formatTimestampOrNever(language, token.lastUsedAt, t("agents.never"))}
                  </TableCell>
                  <TableCell>
                    {token.status === "active" ? (
                      t(TOKEN_STATUS_KEY.active)
                    ) : (
                      <Badge variant="secondary">{t(TOKEN_STATUS_KEY[token.status])}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {token.status === "active" && (
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={t("agents.tokens.revokeName", { name: token.name })}
                        onClick={(event) => {
                          asker.current = event.currentTarget;
                          setConfirmation({ kind: "revoke", token });
                        }}
                      >
                        {t("agents.tokens.revoke")}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      {/* One button in one place, so it keeps the focus when it changes. */}
      <DangerZone
        description={t(
          active ? "agents.detail.disableDescription" : "agents.detail.reenableDescription",
        )}
      >
        <Button
          variant={active ? "destructive" : "outline"}
          onClick={(event) => {
            asker.current = event.currentTarget;
            setConfirmation({ kind: active ? "disable" : "reenable" });
          }}
        >
          {active ? t("agents.detail.disable") : t("agents.detail.reenable")}
        </Button>
      </DangerZone>

      <AlertDialog
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
      >
        {text !== null && (
          <AlertDialogContent
            onCloseAutoFocus={(event) => {
              // Opened without a trigger, so the dialog cannot find the button by itself.
              event.preventDefault();
              asker.current?.focus();
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>{text.title}</AlertDialogTitle>
              <AlertDialogDescription>{text.description}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("agents.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                variant={text.destructive ? "destructive" : "default"}
                onClick={confirmed}
              >
                {text.action}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </Page>
  );
}
