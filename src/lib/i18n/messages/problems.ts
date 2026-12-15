// The Problem sentence of every Problem code (WS-204): what a page shows when the API
// refuses, unless the page names its own sentence for that code. Each sentence is complete
// on its own: no `{value}` places. A code added to the Problem catalogue fails typecheck
// until it has its sentence here, in both languages.
import type { ProblemCode } from "@/lib/schemas/problem";

type ProblemSentences = Readonly<Record<`problems.${ProblemCode}`, string>>;

const en = {
  "problems.invalid_request": "The request is not valid. Check the fields and try again.",
  "problems.unauthenticated": "Your session has ended. Sign in again.",
  "problems.forbidden": "You are not allowed to do this.",
  "problems.invalid_setup_token": "The setup token is not correct.",
  "problems.setup_token_not_configured":
    "This server needs a setup token in its configuration before it can be set up.",
  "problems.not_found": "This no longer exists. It may have been deleted.",
  "problems.invalid_link": "This link is no longer valid. Ask an administrator for a new one.",
  "problems.conflict": "This conflicts with a change made meanwhile. Reload and try again.",
  "problems.last_admin":
    "This is the only active administrator, so they cannot be demoted or deactivated.",
  "problems.team_name_taken": "Another team has this name.",
  "problems.account_inactive": "This person is deactivated and cannot be assigned.",
  "problems.version_conflict": "Someone changed this meanwhile. Reload to see their change.",
  "problems.project_key_taken": "Another project has this key.",
  "problems.project_archived": "The project is archived.",
  "problems.work_item_reserved": "Another session holds this work-item reservation.",
  "problems.work_item_reservation_lost": "This session no longer holds the work-item reservation.",
  "problems.attachment_quota_exceeded": "This file exceeds the remaining project storage.",
  "problems.last_done_column": "A project needs at least one Done column.",
  "problems.team_in_use":
    "Tasks are assigned to this team. Assign them elsewhere before deleting it.",
  "problems.column_not_empty": "This column holds tasks. Move or delete them first.",
  "problems.agent_name_taken": "Another agent already has this name.",
  "problems.too_many_tokens": "This agent already has 10 usable tokens. Revoke one first.",
  "problems.agent_disabled": "This agent is disabled. Re-enable it first.",
  "problems.label_name_taken": "Another label has this name.",
  "problems.too_many_labels": "This project already has 200 labels.",
  "problems.link_exists": "That link exists already.",
  "problems.too_many_links": "One of the tasks already has 100 links.",
  "problems.has_subtasks": "This task has sub-tasks. Delete or detach them first.",
  "problems.too_many_subtasks": "That task already has 100 sub-tasks.",
  "problems.sprints_disabled": "This project does not use sprints.",
  "problems.sprint_active": "Complete the active sprint first.",
  "problems.sprint_not_planned": "This sprint has already started.",
  "problems.sprint_completed": "This task belongs to a completed sprint's record.",
  "problems.sprint_not_active": "This sprint is no longer active.",
  "problems.no_active_sprint":
    "No sprint is active. Start one from the backlog to put tasks on the board.",
  "problems.subtask_follows_parent":
    "A sub-task stays where its parent is. Move the parent instead.",
  "problems.payload_too_large": "This is too large to save. Shorten it and try again.",
  "problems.unsupported_media_type":
    "The server could not read this request. Reload the page and try again.",
  "problems.rate_limited": "Too many requests. Wait a moment and try again.",
  "problems.too_many_streams": "Too many live pages are open. Close one, or try again later.",
  "problems.server_busy": "The server is busy. Try again in a moment.",
  "problems.internal_error": "Something went wrong on the server. Try again.",
} as const satisfies ProblemSentences;

const ptPT = {
  "problems.invalid_request": "O pedido não é válido. Verifique os campos e tente novamente.",
  "problems.unauthenticated": "A sua sessão terminou. Inicie sessão novamente.",
  "problems.forbidden": "Não tem permissão para fazer isto.",
  "problems.invalid_setup_token": "O token de configuração não está correto.",
  "problems.setup_token_not_configured":
    "Este servidor precisa de um token de configuração definido antes de poder ser configurado.",
  "problems.not_found": "Isto já não existe. Pode ter sido eliminado.",
  "problems.invalid_link": "Esta ligação já não é válida. Peça uma nova a um administrador.",
  "problems.conflict":
    "Isto entra em conflito com uma alteração feita entretanto. Recarregue e tente novamente.",
  "problems.last_admin":
    "Este é o único administrador ativo, por isso não pode ser despromovido nem desativado.",
  "problems.team_name_taken": "Já existe uma equipa com este nome.",
  "problems.account_inactive": "Esta pessoa está desativada e não pode ser atribuída.",
  "problems.version_conflict":
    "Outra pessoa alterou isto entretanto. Recarregue para ver a alteração.",
  "problems.project_key_taken": "Outro projeto já tem esta chave.",
  "problems.project_archived": "O projeto está arquivado.",
  "problems.work_item_reserved": "Outra sessão tem a reserva deste work-item.",
  "problems.work_item_reservation_lost": "Esta sessão já não tem a reserva deste work-item.",
  "problems.attachment_quota_exceeded": "Este ficheiro excede o espaço livre do projeto.",
  "problems.last_done_column":
    "Um projeto precisa de pelo menos uma coluna da categoria Concluído.",
  "problems.team_in_use":
    "Há tarefas atribuídas a esta equipa. Atribua-as a outra antes de a eliminar.",
  "problems.column_not_empty": "Esta coluna tem tarefas. Mova-as ou elimine-as primeiro.",
  "problems.agent_name_taken": "Já existe um agente com este nome.",
  "problems.too_many_tokens": "Este agente já tem 10 tokens utilizáveis. Revogue um primeiro.",
  "problems.agent_disabled": "Este agente está desativado. Reative-o primeiro.",
  "problems.label_name_taken": "Outra etiqueta já tem este nome.",
  "problems.too_many_labels": "Este projeto já tem 200 etiquetas.",
  "problems.link_exists": "Essa ligação já existe.",
  "problems.too_many_links": "Uma das tarefas já tem 100 ligações.",
  "problems.has_subtasks": "Esta tarefa tem subtarefas. Elimine-as ou desligue-as primeiro.",
  "problems.too_many_subtasks": "Essa tarefa já tem 100 subtarefas.",
  "problems.sprints_disabled": "Este projeto não usa sprints.",
  "problems.sprint_active": "Conclua primeiro o sprint ativo.",
  "problems.sprint_not_planned": "Este sprint já foi iniciado.",
  "problems.sprint_completed": "Esta tarefa pertence ao registo de um sprint concluído.",
  "problems.sprint_not_active": "Este sprint já não está ativo.",
  "problems.no_active_sprint":
    "Nenhum sprint está ativo. Inicie um a partir do backlog para pôr tarefas no quadro.",
  "problems.subtask_follows_parent":
    "Uma subtarefa fica onde está a tarefa-mãe. Mova antes a tarefa-mãe.",
  "problems.payload_too_large":
    "Isto é demasiado grande para guardar. Encurte-o e tente novamente.",
  "problems.unsupported_media_type":
    "O servidor não conseguiu ler este pedido. Recarregue a página e tente novamente.",
  "problems.rate_limited": "Demasiados pedidos. Aguarde um momento e tente novamente.",
  "problems.too_many_streams":
    "Há demasiadas páginas em direto abertas. Feche uma ou tente mais tarde.",
  "problems.server_busy": "O servidor está ocupado. Tente novamente dentro de momentos.",
  "problems.internal_error": "Ocorreu um erro no servidor. Tente novamente.",
} as const satisfies ProblemSentences;

export const problems = { en, "pt-PT": ptPT } as const;
