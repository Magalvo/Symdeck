"use client";

import { useState } from "react";

import { useInterfaceLanguage } from "@/components/interface-language";
import { Button } from "@/components/ui/button";
import { callApi } from "@/lib/api-client";
import { problemSentence } from "@/lib/i18n/problem-sentence";
import { exportProjectContract } from "@/lib/schemas/project-export";

/** Downloads the portable copy of a project the person may manage (WS-211). */
export function ExportProjectButton({
  projectId,
  projectKey,
  announce,
}: Readonly<{
  projectId: string;
  projectKey: string;
  announce: (message: string) => void;
}>) {
  const { t } = useInterfaceLanguage();
  const [exporting, setExporting] = useState(false);

  async function download(): Promise<void> {
    setExporting(true);
    try {
      const document = await callApi(exportProjectContract, { params: { projectId } });
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(document)], { type: "application/json" }),
      );
      const link = window.document.createElement("a");
      link.href = url;
      link.download = `${projectKey}.symdeck-project.json`;
      link.click();
      URL.revokeObjectURL(url);
      announce(t("projects.settings.export.done", { key: projectKey }));
    } catch (error) {
      announce(problemSentence(error, t, { fallback: "projects.settings.export.failed" }));
    } finally {
      setExporting(false);
    }
  }

  return (
    <Button type="button" variant="outline" disabled={exporting} onClick={() => void download()}>
      {t("projects.settings.export.open")}
    </Button>
  );
}
