// WS-248: `node --run work-item -- <command>`, a session's side of a work-item reservation.
// A client of `/api/v1` through the contract client and of the Git remote `origin`; the
// session logic is in `work-item-session.ts`.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { z } from "zod";

import {
  answerOf,
  type ContractInput,
  everyPageOf,
  requestOf,
  type SuccessOf,
} from "@/lib/contract-client/core";
import type { EndpointContract } from "@/lib/openapi/contract";
import { repositoryIdSchema } from "@/lib/schemas/work-item-identity";

import {
  type ApiResult,
  EXIT,
  type GitResult,
  type PullRequestState,
  runWorkItem,
  type SessionApi,
  type SessionDeps,
} from "./work-item-session";

const TIMEOUT_MS = 30_000;

const httpUrl = z
  .url({ protocol: /^https?$/ })
  .refine((value) => {
    const url = new URL(value);
    return url.search === "" && url.hash === "" && url.username === "" && url.password === "";
  }, "has a query, fragment or credentials")
  .transform((value) => value.replace(/\/+$/, ""));

/** The command's environment (hard rule 4). Messages name a variable, never its value. */
const envSchema = z.object({
  OPANEL_URL: httpUrl,
  OPANEL_TOKEN: z
    .string()
    .trim()
    .regex(/^opk_[a-z2-7]{12}_[0-9a-f]{64}$/),
  OPANEL_WORK_ITEM_PROJECT: z.string().trim().min(1),
  OPANEL_WORK_ITEM_REPOSITORY: repositoryIdSchema,
});

export class ConfigError extends Error {}

function parseEnv(env: Readonly<Record<string, string | undefined>>) {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
    throw new ConfigError(`Set a valid ${names.join(", ")} (see docs/operations.md).`);
  }
  return parsed.data;
}

function createApi(baseUrl: string, token: string, fetcher: typeof fetch): SessionApi {
  async function call<Contract extends EndpointContract>(
    contract: Contract,
    input: ContractInput<Contract> | undefined,
  ): Promise<ApiResult<SuccessOf<Contract>>> {
    const sent = requestOf(contract, input);
    let response: Response;
    try {
      response = await fetcher(`${baseUrl}${sent.path}`, {
        method: sent.method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          ...(sent.body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(sent.body === undefined ? {} : { body: sent.body }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      // The error's message is not passed on: it can name a header or an internal address.
      return {
        ok: false,
        error: { kind: "unreachable", message: `Symdeck did not answer at ${baseUrl}.` },
      };
    }
    return (await answerOf(contract, response)).outcome;
  }
  return {
    call: (contract, ...[input]) => call(contract, input),
    everyPage: (contract, ...[input]) =>
      everyPageOf(contract, input, (paged) => call(contract, paged)),
  };
}

const pullRequestList = z.array(z.object({ number: z.number() }));

/** `gh pr list --json number`: a failure or any other text is `unknown` (WS-249). */
export function classifyPullRequestList(failed: boolean, stdout: string): PullRequestState {
  if (failed) return "unknown";
  try {
    const parsed = pullRequestList.safeParse(JSON.parse(stdout));
    if (!parsed.success) return "unknown";
    return parsed.data.length > 0 ? "open" : "none";
  } catch {
    return "unknown";
  }
}

function pullRequest(cwd: string, branch: string): Promise<PullRequestState> {
  return new Promise((resolve) => {
    execFile(
      "gh",
      ["pr", "list", "--head", branch, "--state", "open", "--json", "number"],
      { cwd, encoding: "utf8" },
      (error, stdout) => {
        resolve(classifyPullRequestList(error !== null, stdout));
      },
    );
  });
}

function runGit(cwd: string, args: string[]): Promise<GitResult> {
  return new Promise((resolve) => {
    execFile("git", args, { cwd, encoding: "utf8" }, (error, stdout, stderr) => {
      const code = error === null ? 0 : typeof error.code === "number" ? error.code : 1;
      resolve({ code, stdout, stderr });
    });
  });
}

/** The dependencies of a session in the worktree `cwd`. Throws `ConfigError` on bad input. */
export async function workItemDeps(options: {
  cwd: string;
  env: Readonly<Record<string, string | undefined>>;
  fetch: typeof fetch;
  out: (line: string) => void;
}): Promise<SessionDeps> {
  const env = parseEnv(options.env);
  const gitDir = await runGit(options.cwd, ["rev-parse", "--absolute-git-dir"]);
  if (gitDir.code !== 0) throw new ConfigError("Run the command inside a Git worktree.");
  return {
    api: createApi(env.OPANEL_URL, env.OPANEL_TOKEN, options.fetch),
    git: (args) => runGit(options.cwd, args),
    stateFile: join(gitDir.stdout.trim(), "symdeck-work-item.json"),
    pullRequest: (branch) => pullRequest(options.cwd, branch),
    config: { project: env.OPANEL_WORK_ITEM_PROJECT, repository: env.OPANEL_WORK_ITEM_REPOSITORY },
    out: options.out,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    randomUUID,
  };
}

async function main(): Promise<number> {
  try {
    const deps = await workItemDeps({
      cwd: process.cwd(),
      env: process.env,
      fetch,
      out: (line) => {
        process.stdout.write(`${line}\n`);
      },
    });
    return await runWorkItem(process.argv.slice(2), deps);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(`work-item: ${error.message}`);
    return EXIT.failed;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
