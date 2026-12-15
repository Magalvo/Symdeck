# Symdeck

Symdeck is a project management app shared by human engineering teams and autonomous AI
agents. This glossary names the concepts its code and docs use.

## API

**Operation**:
One method on one path of the versioned API, such as reading a task or moving it. The web
UI and agents call the same operations.
_Avoid_: endpoint, route, action

**Endpoint contract**:
The single description of an **Operation**: who may call it, what request it accepts, and
the responses it can answer. The API reference is generated from the endpoint contracts.
_Avoid_: spec, route definition, schema

**Problem code**:
The stable machine-readable `code` on an API error body. Clients branch on it (with the
HTTP status), never on `title` or `detail`. Codes are never renamed or reused.
_Avoid_: error code, status code (for this field)

**Problem catalogue**:
The single registry of every **Problem code**: its HTTP status, default detail, documentation
sentence, and any extra body fields or Retry-After rule. Factories, contracts and docs
derive from it.
_Avoid_: error registry, PROBLEM_CODES list (as a separate source of truth)

**Problem sentence**:
The catalog sentence a page shows for a **Problem code**, in the reader's **Interface
language**. Never the problem's `detail`, which stays English for agents and logs. A page
may name its own sentence for a code where its wording differs. A failure with no code,
and `internal_error` or `invalid_request`, read the page's own sentence for what failed.
_Avoid_: error message, error text

## Language

**Interface language**:
The language of the copy Symdeck writes for a person to read. Each person has their own.
It is not the language of text people write, and not the language of the API.
_Avoid_: i18n, locale, UI language, translation

## Agents

**Personal assistant**:
An external agent with its own account linked to a Member, Manager or Admin. It works
on tasks assigned directly to that person within projects they can access.

**Manager Agent**:
An agent linked to a Manager or Admin and delegated management permissions for specific
projects. Its authority is bounded by the projects and permissions its owner still holds.

## Projects

**Project visibility**:
Whether a project is open to signed-in people across the organization or requires an
explicit access grant. Within a project a person can access, their role determines
which operations they can perform.

## Boards

**Board presence**:
A person has a board open and visible, with a connection to that board. Each person is
shown once, even if they have the board open in more than one visible tab or window.

**Live sync**:
An open board or backlog, with the sprints it shows, following the changes other people
and agents make, as they happen, without a reload.
_Avoid_: realtime, auto-refresh, polling

**Hold**:
The time during which a person drags a card or their move is being saved; **Live sync**
changes to that view wait until it ends, then apply.
_Avoid_: freeze, lock, pause

## Tasks

**Attachment**:
A file kept on a task. An editor adds or removes it. Removal frees the project's storage
quota and is recorded in **Task history**. Trashing the task keeps the files that remain,
and their quota; restoring the task makes those files readable again. A removed file does
not come back.
_Avoid_: upload, document

**Task history**:
The record of every change to a task, by whom and when, shown as its activity timeline.
Actions on anything other than tasks and comments go to the **Audit log** instead.
_Avoid_: activity log, task events, changelog

**Audit log**:
The record of state-changing actions on everything other than tasks and comments, each
with the acting account, human or agent.
_Avoid_: history, activity
