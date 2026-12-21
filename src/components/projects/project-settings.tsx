"use client";

import { useState } from "react";

import { useInterfaceLanguage } from "@/components/interface-language";
import { Page } from "@/components/page";

import { ColumnsSection } from "./columns-section";
import { DeletedTasksSection } from "./deleted-tasks-section";
import { DetailsSection } from "./details-section";
import { LabelsSection } from "./labels-section";
import { ProjectAccessSection } from "./project-access-section";
import { useProject } from "./project-frame";
import { SettingsForm } from "./settings-form";
import { SprintsSection } from "./sprints-section";
import { TriageSection } from "./triage-section";

/**
 * A project's settings (WS-036): details, columns, sprints (WS-144), labels (WS-108), triage
 * (WS-092) and deleted tasks, for managers. Details and triage save with the one Save in
 * the bar under the sections (WS-199); the lists save through their own dialogs.
 */
export function ProjectSettings({
  canRestoreTasks,
  canManageTriage,
  canManageSprints = false,
}: Readonly<{ canRestoreTasks: boolean; canManageTriage: boolean; canManageSprints?: boolean }>) {
  const { project } = useProject();
  const { t } = useInterfaceLanguage();
  const [message, setMessage] = useState("");
  const archived = project.archivedAt !== null;

  return (
    <Page kind="form" className="gap-8">
      <SettingsForm
        projectVersion={project.version}
        canSave={!archived}
        message={message}
        announce={setMessage}
      >
        {archived && <p className="text-sm">{t("projects.settings.readOnly")}</p>}
        <DetailsSection announce={setMessage}>
          <ProjectAccessSection key={project.id} announce={setMessage} />
          <ColumnsSection announce={setMessage} readOnly={archived} />
          <SprintsSection announce={setMessage} readOnly={archived || !canManageSprints} />
          <LabelsSection announce={setMessage} readOnly={archived} />
          <TriageSection announce={setMessage} readOnly={archived || !canManageTriage} />
          {canRestoreTasks && <DeletedTasksSection announce={setMessage} readOnly={archived} />}
        </DetailsSection>
      </SettingsForm>
    </Page>
  );
}
