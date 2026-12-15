import {
  inviteAccountContract,
  listAccountsContract,
  resetLinkContract,
  revokeInvitationContract,
  updateAccountContract,
} from "@/lib/schemas/accounts";
import { listActivityContract } from "@/lib/schemas/activity";
import {
  createAgentContract,
  createApiTokenContract,
  getAgentContract,
  listAgentsContract,
  listApiTokensContract,
  revokeApiTokenContract,
  updateAgentContract,
} from "@/lib/schemas/agents";
import {
  downloadAttachmentContract,
  listAttachmentsContract,
  removeAttachmentContract,
  uploadAttachmentContract,
} from "@/lib/schemas/attachments";
import {
  acceptLinkContract,
  changePasswordContract,
  meContract,
  setupContract,
  signInContract,
  signOutContract,
  updateMeContract,
} from "@/lib/schemas/auth";
import { submitBugReportContract } from "@/lib/schemas/bug-reports";
import {
  createColumnContract,
  deleteColumnContract,
  listColumnsContract,
  moveColumnContract,
  updateColumnContract,
} from "@/lib/schemas/columns";
import { createCommentContract, listCommentsContract } from "@/lib/schemas/comments";
import {
  createEpicContract,
  getEpicContract,
  listEpicsContract,
  updateEpicContract,
} from "@/lib/schemas/epics";
import { projectEventsContract } from "@/lib/schemas/events";
import { healthContract } from "@/lib/schemas/health";
import {
  getHiddenColumnsContract,
  replaceHiddenColumnsContract,
} from "@/lib/schemas/hidden-columns";
import {
  createLabelContract,
  deleteLabelContract,
  listLabelsContract,
  updateLabelContract,
} from "@/lib/schemas/labels";
import { openApiContract } from "@/lib/schemas/openapi";
import { listPeopleContract } from "@/lib/schemas/people";
import {
  getProjectAccessContract,
  grantProjectAccessContract,
  grantProjectTeamAccessContract,
  listProjectTeamGrantsContract,
  revokeProjectAccessContract,
  revokeProjectTeamAccessContract,
} from "@/lib/schemas/project-access";
import {
  listRecoverableProjectsContract,
  recoverProjectAccessContract,
} from "@/lib/schemas/project-access-recovery";
import { exportProjectContract } from "@/lib/schemas/project-export";
import {
  confirmProjectImportContract,
  previewProjectImportContract,
} from "@/lib/schemas/project-import";
import {
  archiveProjectContract,
  createProjectContract,
  getProjectContract,
  listProjectsContract,
  unarchiveProjectContract,
  updateProjectContract,
} from "@/lib/schemas/projects";
import {
  completeSprintContract,
  createSprintContract,
  deleteSprintContract,
  getSprintContract,
  listSprintsContract,
  startSprintContract,
  updateSprintContract,
} from "@/lib/schemas/sprints";
import { listBugReportsContract } from "@/lib/schemas/task-bug-reports";
import { addTaskLinkContract, removeTaskLinkContract } from "@/lib/schemas/task-links";
import {
  createTaskContract,
  deleteTaskContract,
  getTaskContract,
  listAllTasksContract,
  listBacklogContract,
  listTasksContract,
  moveTaskContract,
  restoreTaskContract,
  updateTaskContract,
} from "@/lib/schemas/tasks";
import {
  addTeamMemberContract,
  createTeamContract,
  deleteTeamContract,
  getTeamContract,
  listTeamsContract,
  removeTeamMemberContract,
  updateTeamContract,
} from "@/lib/schemas/teams";
import { getTriageContract, updateTriageContract } from "@/lib/schemas/triage";
import {
  acquireWorkItemContract,
  inspectWorkItemContract,
  releaseWorkItemContract,
  renewWorkItemContract,
} from "@/lib/schemas/work-item-reservations";

import type { EndpointContract } from "./contract";

/** Every operation of the API. Add a contract here when adding a route handler. */
export const contracts: readonly EndpointContract[] = [
  healthContract,
  openApiContract,
  signInContract,
  signOutContract,
  meContract,
  updateMeContract,
  changePasswordContract,
  setupContract,
  acceptLinkContract,
  listAccountsContract,
  inviteAccountContract,
  updateAccountContract,
  resetLinkContract,
  revokeInvitationContract,
  listPeopleContract,
  listTeamsContract,
  createTeamContract,
  getTeamContract,
  updateTeamContract,
  deleteTeamContract,
  addTeamMemberContract,
  removeTeamMemberContract,
  listProjectsContract,
  createProjectContract,
  getProjectContract,
  getProjectAccessContract,
  listRecoverableProjectsContract,
  recoverProjectAccessContract,
  listProjectTeamGrantsContract,
  grantProjectTeamAccessContract,
  revokeProjectTeamAccessContract,
  grantProjectAccessContract,
  revokeProjectAccessContract,
  updateProjectContract,
  archiveProjectContract,
  unarchiveProjectContract,
  exportProjectContract,
  previewProjectImportContract,
  confirmProjectImportContract,
  getTriageContract,
  updateTriageContract,
  submitBugReportContract,
  listBugReportsContract,
  listColumnsContract,
  createColumnContract,
  updateColumnContract,
  moveColumnContract,
  deleteColumnContract,
  getHiddenColumnsContract,
  replaceHiddenColumnsContract,
  listLabelsContract,
  createLabelContract,
  updateLabelContract,
  deleteLabelContract,
  listTasksContract,
  listAllTasksContract,
  listBacklogContract,
  createTaskContract,
  acquireWorkItemContract,
  inspectWorkItemContract,
  renewWorkItemContract,
  releaseWorkItemContract,
  getTaskContract,
  updateTaskContract,
  moveTaskContract,
  deleteTaskContract,
  restoreTaskContract,
  addTaskLinkContract,
  removeTaskLinkContract,
  listEpicsContract,
  createEpicContract,
  getEpicContract,
  updateEpicContract,
  listSprintsContract,
  createSprintContract,
  getSprintContract,
  updateSprintContract,
  deleteSprintContract,
  startSprintContract,
  completeSprintContract,
  listCommentsContract,
  listAttachmentsContract,
  removeAttachmentContract,
  uploadAttachmentContract,
  downloadAttachmentContract,
  createCommentContract,
  listActivityContract,
  projectEventsContract,
  listAgentsContract,
  createAgentContract,
  getAgentContract,
  updateAgentContract,
  listApiTokensContract,
  createApiTokenContract,
  revokeApiTokenContract,
];
