"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";

import { AccountName } from "@/components/account-name";
import { useInterfaceLanguage } from "@/components/interface-language";
import { Markdown } from "@/components/markdown";
import { MarkdownEditor } from "@/components/markdown-editor";
import { useProjectEventListener } from "@/components/projects/project-events";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useNewestRead } from "@/hooks/use-newest-read";
import { usePagedList } from "@/hooks/use-paged-list";
import { callApi } from "@/lib/api-client";
import { formatTimestamp, type MessageKey } from "@/lib/i18n";
import { PRODUCT_NAME } from "@/lib/product-name";
import type { ActivityItem, ActivityPage } from "@/lib/schemas/activity";
import { commentBodySchema, createCommentContract } from "@/lib/schemas/comments";

import { ActivityLine } from "./activity-text";
import { listActivity } from "./api";

/** An activity item with the id the paged list keys it by. */
interface Shown {
  id: string;
  item: ActivityItem;
}

function shown(item: ActivityItem): Shown {
  return {
    id: item.kind === "comment" ? `comment:${item.comment.id}` : `event:${item.id}`,
    item,
  };
}

function toShown(page: ActivityPage) {
  return { items: page.items.map(shown), nextCursor: page.nextCursor };
}

/** The events of a task's own changes, which bring new activity (WS-119 section 5). */
const TASK_EVENTS = new Set([
  "task.updated",
  "task.moved",
  "task.deleted",
  "task.restored",
  "comment.created",
]);

/**
 * A task's activity: its comments and its changes, oldest first, and the form to add a
 * comment (WS-119, replacing the comments list of WS-038).
 */
export function ActivitySection({
  taskKey,
  taskId,
  attachmentRevision = 0,
  initial,
  canComment,
  busy,
  setBusy,
  onAdded,
  onFailure,
}: Readonly<{
  taskKey: string;
  taskId: string;
  attachmentRevision?: number;
  initial: ActivityPage;
  canComment: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onAdded: () => void;
  onFailure: (failure: unknown, fallback: MessageKey) => void;
}>) {
  const id = useId();
  const { language, t } = useInterfaceLanguage();
  const list = usePagedList<Shown>(toShown(initial));
  const { items, nextCursor: cursor, loadingMore } = list;
  const [body, setBody] = useState("");
  // A key, not a sentence, so an error already shown follows a switch of language.
  const [error, setError] = useState<MessageKey | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [commentsOnly, setCommentsOnly] = useState(false);
  const now = new Date();

  // Only the newest read's answer is shown, and one's own comment is newer than any read that
  // began before it (WS-241 section 2, WT-34 decision 1).
  const reads = useNewestRead();
  // The cursor that read the last page shown, `undefined` for the first: the activity is
  // oldest first and a cursor is a position, so reading from it brings that page and what is
  // newer (WS-241 section 2).
  const lastPageCursor = useRef<string | undefined>(undefined);
  // The read running, started again when one's own comment makes it stale.
  const running = useRef<"newest" | "shown" | null>(null);

  /** Reads the last page shown again, with anything newer, and merges it into what is shown. */
  async function readNewest() {
    const isNewest = reads.start();
    running.current = "newest";
    try {
      const page = await listActivity(taskKey, lastPageCursor.current);
      if (!isNewest()) return;
      list.merge(toShown(page));
      setLoadError(false);
    } catch {
      if (isNewest()) setLoadError(true);
    } finally {
      if (isNewest()) running.current = null;
    }
  }

  /** Reads the activity again from the start, until `count` items or the end (WS-049). */
  async function reloadShown(count: number) {
    const isNewest = reads.start();
    running.current = "shown";
    const read: Shown[] = [];
    let next: string | null = null;
    let last: string | undefined;
    try {
      do {
        last = next ?? undefined;
        const page = await listActivity(taskKey, last);
        read.push(...page.items.map(shown));
        next = page.nextCursor;
      } while (next !== null && read.length < count);
      if (!isNewest()) return;
      list.show({ items: read, nextCursor: next });
      lastPageCursor.current = last;
      setLoadError(false);
    } catch {
      if (isNewest()) setLoadError(true);
    } finally {
      if (isNewest()) running.current = null;
    }
  }

  // New activity appears once every page is shown; until then it comes with "Load more".
  // One's own comment is already shown, so its event reads nothing again. An event reads
  // the last page only (WT-34 decision 2); a reconnect reads what is shown again.
  useProjectEventListener({
    onEvent: (event) => {
      if (!TASK_EVENTS.has(event.type)) return;
      const own =
        event.type === "comment.created" ? event.taskId === taskId : event.entityId === taskId;
      if (!own || cursor !== null) return;
      if (
        event.type === "comment.created" &&
        items.some((entry) => entry.id === `comment:${event.entityId}`)
      ) {
        return;
      }
      void readNewest();
    },
    onReconnect: () => void reloadShown(items.length),
  });

  const attachmentUploaded = useEffectEvent(() => {
    if (cursor === null) void readNewest();
  });
  useEffect(() => {
    if (attachmentRevision === 0) return;
    let active = true;
    queueMicrotask(() => {
      if (active) attachmentUploaded();
    });
    return () => {
      active = false;
    };
  }, [attachmentRevision]);

  async function loadMore() {
    try {
      await list.loadMore(async (next) => {
        const page = await listActivity(taskKey, next);
        lastPageCursor.current = next;
        return toShown(page);
      });
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = commentBodySchema.safeParse(body);
    if (!parsed.success) {
      setError(body.trim() === "" ? "activity.comment.empty" : "activity.comment.tooLong");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const added = await callApi(createCommentContract, {
        params: { taskId: taskKey },
        body: { body: parsed.data },
      });
      // A read that began before the comment existed would remove it: it is dropped, and
      // started again so the change it was reading still shows (WS-241 section 2).
      const stale = running.current;
      reads.invalidate();
      running.current = null;
      // Its event may have brought it in already (WS-049). If "Load more" returns it later,
      // it moves to its place there, once (WS-080).
      list.add(shown({ kind: "comment", comment: added }));
      if (stale === "newest") void readNewest();
      else if (stale === "shown") void reloadShown(items.length + 1);
      setBody("");
      onAdded();
    } catch (failure) {
      onFailure(failure, "activity.addFailed");
    } finally {
      setBusy(false);
    }
  }

  const visible = commentsOnly ? items.filter((entry) => entry.item.kind === "comment") : items;

  return (
    <section aria-labelledby={`${id}-heading`} className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${id}-heading`} className="font-semibold">
          {t("activity.heading")}
        </h3>
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={commentsOnly}
            onCheckedChange={setCommentsOnly}
            aria-label={t("activity.commentsOnly")}
          />
          {t("activity.commentsOnly")}
        </label>
      </div>
      {/* Nothing to say until every page is read: one left may hold comments (WT-34 decision 3). */}
      {visible.length === 0 ? (
        cursor === null && (
          <p className="text-sm text-muted-foreground">
            {t(commentsOnly ? "activity.noComments" : "activity.empty")}
          </p>
        )
      ) : (
        <ol className="grid gap-3">
          {visible.map(({ id: key, item }) => (
            <li key={key} className="min-w-0">
              {item.kind === "comment" ? (
                <article className="grid min-w-0 gap-1 rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {item.comment.author === null ? (
                        PRODUCT_NAME
                      ) : (
                        <AccountName account={item.comment.author} />
                      )}
                    </span>{" "}
                    · {formatTimestamp(language, item.comment.createdAt)}
                  </p>
                  <Markdown>{item.comment.body}</Markdown>
                </article>
              ) : (
                <ActivityLine event={item} now={now} />
              )}
            </li>
          ))}
        </ol>
      )}
      {loadError && (
        <p role="alert" className="text-sm text-destructive">
          {t("activity.loadMoreFailed")}
        </p>
      )}
      {cursor !== null && (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loadingMore}
            onClick={() => void loadMore()}
          >
            {t("activity.loadMore")}
          </Button>
        </div>
      )}
      {canComment && (
        <form onSubmit={(event) => void submit(event)} className="grid gap-2" noValidate>
          <MarkdownEditor
            label={t("activity.newComment")}
            value={body}
            error={error === null ? null : t(error)}
            rows={4}
            onChange={setBody}
          />
          <div>
            <Button type="submit" disabled={busy}>
              {t("activity.addComment")}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
