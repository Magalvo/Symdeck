import type { InterfaceLanguage } from "../languages";
import type { Catalogs, Message } from "../translator";
import { accountName } from "./account-name";
import { activity } from "./activity";
import { agents } from "./agents";
import { backlog } from "./backlog";
import { board } from "./board";
import type { CatalogArea } from "./catalog-problems";
import { categories } from "./categories";
import { dueDate } from "./due-date";
import { epics } from "./epics";
import { fieldHelp } from "./field-help";
import { filters } from "./filters";
import { home } from "./home";
import { labelChips } from "./label-chips";
import { labelColours } from "./label-colours";
import { markdownEditor } from "./markdown-editor";
import { page } from "./page";
import { people } from "./people";
import { problems } from "./problems";
import { profile } from "./profile";
import { projects } from "./projects";
import { roles } from "./roles";
import { shell } from "./shell";
import { signedOut } from "./signed-out";
import { sprints } from "./sprints";
import { taskList } from "./task-list";
import { taskMeta } from "./task-meta";
import { taskPage } from "./task-page";
import { teams } from "./teams";
import { time } from "./time";

// One area per screen (WS-179): a later item adds its area file and its line in the list.
// Each area is registered once (WS-233); `catalog-problems.test.ts` refuses a key repeated
// across areas.
export const areas = [
  { name: "accountName", messages: accountName },
  { name: "activity", messages: activity },
  { name: "agents", messages: agents },
  { name: "backlog", messages: backlog },
  { name: "board", messages: board },
  { name: "categories", messages: categories },
  { name: "dueDate", messages: dueDate },
  { name: "epics", messages: epics },
  { name: "fieldHelp", messages: fieldHelp },
  { name: "filters", messages: filters },
  { name: "home", messages: home },
  { name: "labelChips", messages: labelChips },
  { name: "labelColours", messages: labelColours },
  { name: "markdownEditor", messages: markdownEditor },
  { name: "page", messages: page },
  { name: "people", messages: people },
  { name: "problems", messages: problems },
  { name: "profile", messages: profile },
  { name: "projects", messages: projects },
  { name: "roles", messages: roles },
  { name: "shell", messages: shell },
  { name: "signedOut", messages: signedOut },
  { name: "sprints", messages: sprints },
  { name: "taskList", messages: taskList },
  { name: "taskMeta", messages: taskMeta },
  { name: "taskPage", messages: taskPage },
  { name: "teams", messages: teams },
  { name: "time", messages: time },
] as const satisfies readonly CatalogArea[];

/** The English keys of each area, as one union (a conditional type distributes over areas). */
type EnglishKeys<Area> = Area extends { messages: { en: infer English } } ? keyof English : never;

export type MessageKey = EnglishKeys<(typeof areas)[number]>;

function merge(language: InterfaceLanguage): Readonly<Record<string, Message>> {
  return Object.fromEntries(areas.flatMap((area) => Object.entries(area.messages[language])));
}

/**
 * The two catalogs of the interface (canonical doc 0010 decision 19). The one assertion
 * holds: `en` merges every `en` key of every area, which is `MessageKey` by its
 * definition, and `pt-PT` only keys the areas define; the merge's type cannot say so.
 */
export const catalogs = { en: merge("en"), "pt-PT": merge("pt-PT") } as Catalogs<MessageKey>;
