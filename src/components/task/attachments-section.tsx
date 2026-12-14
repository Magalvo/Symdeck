"use client";

import { XIcon } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";

import { useInterfaceLanguage } from "@/components/interface-language";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useNewestRead } from "@/hooks/use-newest-read";
import { callApi } from "@/lib/api-client";
import type { MessageKey } from "@/lib/i18n";
import { problemSentenceKey } from "@/lib/i18n/problem-sentence";
import {
  type Attachment,
  type AttachmentMediaType,
  attachmentMediaType,
  type AttachmentPage,
  downloadAttachmentContract,
  listAttachmentsContract,
  removeAttachmentContract,
  uploadAttachmentContract,
} from "@/lib/schemas/attachments";

const BY_EXTENSION: Readonly<Record<string, AttachmentMediaType>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
};

interface Props {
  taskId: string;
  editable: boolean;
  onChanged: () => void;
}

export function AttachmentsSection({ taskId, editable, onChanged }: Readonly<Props>) {
  const { language, t } = useInterfaceLanguage();
  const id = useId();
  const reads = useNewestRead();
  const [page, setPage] = useState<AttachmentPage>();
  const [error, setError] = useState<MessageKey>();
  const [busy, setBusy] = useState(false);

  const read = useCallback(
    async (cursor?: string) => {
      const isNewest = reads.start();
      try {
        const result = await callApi(listAttachmentsContract, {
          params: { taskId },
          ...(cursor === undefined ? {} : { query: { cursor } }),
        });
        if (isNewest())
          setPage((previous) =>
            cursor === undefined || previous === undefined
              ? result
              : { ...result, items: [...previous.items, ...result.items] },
          );
        return true;
      } catch (failure) {
        if (isNewest())
          setError(problemSentenceKey(failure, { fallback: "taskPage.attachments.listFailed" }));
        return false;
      }
    },
    [reads, taskId],
  );

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void read();
    });
    return () => {
      active = false;
      reads.invalidate();
    };
  }, [read, reads]);

  async function upload(file: File) {
    const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
    const type = attachmentMediaType.safeParse(BY_EXTENSION[extension] ?? file.type);
    if (!type.success) {
      setError("taskPage.attachments.unsupported");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await callApi(uploadAttachmentContract, {
        params: { taskId },
        query: { filename: file.name },
        binary: { mediaType: type.data, body: file },
      });
      onChanged();
      await read();
    } catch (failure) {
      const key = problemSentenceKey(failure, {
        fallback: "taskPage.attachments.uploadFailed",
        overrides: {
          unsupported_media_type: "taskPage.attachments.unsupported",
          payload_too_large: "taskPage.attachments.fileTooLarge",
        },
      });
      await read();
      setError(key);
    } finally {
      setBusy(false);
    }
  }

  async function remove(file: Attachment) {
    setBusy(true);
    setError(undefined);
    try {
      await callApi(removeAttachmentContract, { params: { taskId, fileId: file.id } });
      setPage((previous) =>
        previous === undefined
          ? previous
          : {
              ...previous,
              items: previous.items.filter((item) => item.id !== file.id),
              quota: {
                ...previous.quota,
                usedBytes: Math.max(0, previous.quota.usedBytes - file.sizeBytes),
              },
            },
      );
      onChanged();
      await read();
    } catch (failure) {
      const message = problemSentenceKey(failure, {
        fallback: "taskPage.attachments.removeFailed",
      });
      await read();
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  async function download(file: Attachment) {
    setError(undefined);
    try {
      const contents = await callApi(downloadAttachmentContract, {
        params: { taskId, fileId: file.id },
      });
      const url = URL.createObjectURL(contents);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.filename;
      link.click();
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
    } catch (failure) {
      setError(problemSentenceKey(failure, { fallback: "taskPage.attachments.downloadFailed" }));
    }
  }

  const bytes = new Intl.NumberFormat(language, { style: "unit", unit: "byte" });
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h3 id={id} className="text-sm font-semibold">
        {t("taskPage.attachments.title")}
      </h3>
      {page !== undefined && (
        <>
          {editable && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {t("taskPage.attachments.quota", {
                  remaining: bytes.format(
                    Math.max(0, page.quota.limitBytes - page.quota.usedBytes),
                  ),
                  limit: bytes.format(page.quota.limitBytes),
                  perFile: bytes.format(page.quota.fileLimitBytes),
                })}
              </p>
              <label className="block text-sm" htmlFor={`${id}-file`}>
                {t("taskPage.attachments.upload")}
              </label>
              <input
                id={`${id}-file`}
                type="file"
                accept={attachmentMediaType.options.join(",")}
                disabled={busy}
                className="block max-w-full text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file !== undefined) void upload(file);
                }}
              />
            </div>
          )}
          {page.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("taskPage.attachments.empty")}</p>
          ) : (
            <ul className="space-y-1">
              {page.items.map((file) => (
                <li key={file.id} className="flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="link"
                    className="min-w-0 px-0"
                    onClick={() => void download(file)}
                  >
                    <span className="truncate">{file.filename}</span>
                  </Button>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {bytes.format(file.sizeBytes)}
                  </span>
                  {editable && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t("taskPage.attachments.remove", { filename: file.filename })}
                          disabled={busy}
                        >
                          <XIcon aria-hidden="true" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            {t("taskPage.attachments.removeTitle", { filename: file.filename })}
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            {t("taskPage.attachments.removeDescription")}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>{t("taskPage.delete.cancel")}</AlertDialogCancel>
                          <AlertDialogAction
                            variant="destructive"
                            onClick={() => void remove(file)}
                          >
                            {t("taskPage.attachments.removeConfirm")}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </li>
              ))}
            </ul>
          )}
          {page.nextCursor !== null && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void read(page.nextCursor ?? undefined).finally(() => {
                  setBusy(false);
                });
              }}
            >
              {t("taskPage.attachments.more")}
            </Button>
          )}
        </>
      )}
      {error !== undefined && (
        <div className="space-y-1">
          <p role="alert" className="text-sm text-destructive">
            {t(error)}
          </p>
          {page === undefined && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setError(undefined);
                void read();
              }}
            >
              {t("taskPage.retry")}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
