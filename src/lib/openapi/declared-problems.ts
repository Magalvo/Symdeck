import { PROBLEM_CATALOGUE, type ProblemCode } from "@/lib/schemas/problem";

import {
  type EndpointContract,
  type RequestContract,
  requiresSession,
  type ResponseContract,
} from "./contract";

// The problem codes an operation declares (WS-232): read from the same responses the OpenAPI
// document is built from, so the document and `route()`'s check cannot disagree.

/** Each status's base code (canonical doc 0004 section 4): what prose naming no code means. */
const BASE_CODES: Readonly<Partial<Record<number, ProblemCode>>> = {
  400: "invalid_request",
  401: "unauthenticated",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  413: "payload_too_large",
  415: "unsupported_media_type",
  429: "rate_limited",
  500: "internal_error",
};

/** Matches a word in backticks, which names a **Problem code** when the catalogue has it. */
const BACKTICKED = /`([a-z_]+)`/g;

export function isProblemCode(word: string): word is ProblemCode {
  return Object.hasOwn(PROBLEM_CATALOGUE, word);
}

/** The **Problem codes** a piece of prose names in backticks, each once, in order. */
export function codesNamedIn(prose: string): ProblemCode[] {
  const named = new Set<ProblemCode>();
  for (const [, word = ""] of prose.matchAll(BACKTICKED)) {
    if (isProblemCode(word)) named.add(word);
  }
  return [...named];
}

/** An operation as logs and errors name it: `GET /api/v1/tasks/{taskId}`. */
export function operationName(contract: EndpointContract): string {
  return `${contract.method.toUpperCase()} ${contract.path}`;
}

/** Added to every operation that needs credentials (canonical doc 0004, section 7). */
const CREDENTIAL_RESPONSES: Readonly<Record<number, ResponseContract>> = {
  401: { description: "No valid credentials were sent.", problem: true },
  403: { description: "The actor lacks the permission or scope.", problem: true },
};

/**
 * The `403` of a public operation that changes state: `route()` refuses one sent from another
 * origin before the handler (WS-025), derived (WS-232).
 */
const CROSS_ORIGIN: Readonly<Record<number, ResponseContract>> = {
  403: { description: "The request does not come from the app's own origin.", problem: true },
};

const STATE_CHANGING_METHODS: ReadonlySet<string> = new Set(["post", "put", "patch", "delete"]);

/** True for a method that changes state, which `route()` checks the origin of (WS-025). */
export function changesState(method: string): boolean {
  return STATE_CHANGING_METHODS.has(method.toLowerCase());
}

/** The `413` of every operation that takes a JSON body (WS-044), derived (WS-158). */
const PAYLOAD_TOO_LARGE: ResponseContract = {
  description: "The request body is larger than 512 KiB (code `payload_too_large`).",
  problem: true,
};

/** The `415` of every operation that takes a JSON body, derived (WS-158). */
const UNSUPPORTED_MEDIA_TYPE: ResponseContract = {
  description: "The body is not JSON.",
  problem: true,
};

/**
 * The `500` every operation may answer (doc 0004 section 4), documented on each (WS-232,
 * owner, 2026-12-11).
 */
const INTERNAL_ERROR: ResponseContract = {
  description: "An unexpected error on the server. Nothing of it is in the response.",
  problem: true,
};

/** What `route()` refuses when an operation declares no query (WS-083). */
const UNKNOWN_QUERY = "the query string names a parameter this operation does not take";

/**
 * The per-token rate limit, which `route()` applies before any other check to every
 * operation a token may call (WS-072, documented by WS-083).
 */
const TOKEN_RATE_LIMITED = "The API token made too many requests (code `rate_limited`).";

/** "the path", "the path or the body", "the path, the query string or the body". */
function listOf(parts: readonly string[]): string {
  const last = parts.at(-1) ?? "";
  return parts.length < 2 ? last : `${parts.slice(0, -1).join(", ")} or ${last}`;
}

function sentence(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/**
 * The `400` that `route()` answers for the request's shape (WS-158): each part it validates
 * may be invalid, and an operation that declares no query refuses any.
 */
function invalidRequestResponse({
  params,
  query,
  body,
  binary,
}: RequestContract): ResponseContract {
  const parts: string[] = [];
  if (params !== undefined) parts.push("the path");
  if (query !== undefined) parts.push("the query string");
  if (body !== undefined || binary !== undefined) parts.push("the body");

  const invalid = `${listOf(parts)} is not valid`;
  let description: string;
  if (query !== undefined) description = sentence(invalid);
  else if (parts.length === 0) description = sentence(UNKNOWN_QUERY);
  else description = sentence(`${invalid}, or ${UNKNOWN_QUERY}`);
  return { description, problem: true };
}

/**
 * The responses that follow from the request's shape (WS-158): `400` for every operation,
 * and `413` and `415` for one with a body. A contract may list its own `400`, whose
 * description wins, because services answer `400` for domain reasons too; never `413` or
 * `415`.
 */
function derivedRequestResponses(contract: EndpointContract): Record<number, ResponseContract> {
  for (const status of [413, 415]) {
    if (status in contract.responses) {
      throw new Error(
        `${operationName(contract)} lists ${String(status)}: ` +
          `${String(status)} is derived from the request (WS-158); remove it from the contract.`,
      );
    }
  }
  const request = contract.request ?? {};
  return {
    400: invalidRequestResponse(request),
    ...(request.binary !== undefined
      ? {
          413: { description: "The file exceeds the configured per-file limit.", problem: true },
          415: {
            description: "The media type is unsupported or does not match the file.",
            problem: true,
          },
        }
      : request.body === undefined
        ? {}
        : { 413: PAYLOAD_TOO_LARGE, 415: UNSUPPORTED_MEDIA_TYPE }),
  };
}

/**
 * The token's `429`, joined to an operation's own `429` when it has one: `rate_limited`
 * added to its codes (WS-165). An own `429` in prose would then name two codes, so it is
 * refused.
 */
function withTokenLimit(own: ResponseContract | undefined, where: string): ResponseContract {
  if (own === undefined) return { description: TOKEN_RATE_LIMITED, problem: true };
  if (!("problems" in own)) {
    throw new Error(
      `${where} lists its own 429 in prose: list its \`problems\`, which the token's ` +
        "`rate_limited` joins (WS-165).",
    );
  }
  return own.problems.includes("rate_limited")
    ? own
    : { problems: [...own.problems, "rate_limited"] };
}

/** True when an API token may call the operation (WS-072): not public, not session-only. */
export function tokenMayCall(contract: EndpointContract): boolean {
  return contract.access.kind !== "public" && !requiresSession(contract.access);
}

/** The responses of the caller's credentials and origin, which `route()` checks first. */
function accessResponses(contract: EndpointContract): Readonly<Record<number, ResponseContract>> {
  if (contract.access.kind !== "public") return CREDENTIAL_RESPONSES;
  return changesState(contract.method) ? CROSS_ORIGIN : {};
}

/**
 * Every response of an operation, as the OpenAPI document gives it: `401` and `403` on a
 * non-public one, the same-origin `403` on a public one that changes state, the responses of
 * the request's shape (WS-158), the `500` (WS-232), the contract's own (which win), and the
 * token's `429` (WS-083).
 */
export function operationResponses(contract: EndpointContract): Record<number, ResponseContract> {
  const all: Record<number, ResponseContract> = {
    ...accessResponses(contract),
    ...derivedRequestResponses(contract),
    500: INTERNAL_ERROR,
    ...contract.responses,
  };
  if (tokenMayCall(contract)) {
    all[429] = withTokenLimit(contract.responses[429], operationName(contract));
  }
  return all;
}

/**
 * The codes one response declares: a listed response its list, a version conflict
 * `version_conflict` and its other codes, prose the one code it names or else its status's
 * base code (doc 0004 section 4). A JSON, empty or event-stream response declares none.
 */
function codesOf(response: ResponseContract, status: number, where: string): ProblemCode[] {
  if ("problems" in response) return [...response.problems];
  if ("conflictOf" in response) return ["version_conflict", ...response.otherCodes];
  if (!("problem" in response)) return [];

  const [named] = codesNamedIn(response.description);
  const code = named ?? BASE_CODES[status];
  if (code === undefined) {
    throw new Error(
      `${where} ${String(status)} names no Problem code in prose, and ${String(status)} ` +
        "has no base code (doc 0004 section 4): name or list its code.",
    );
  }
  return [code];
}

/**
 * The **Problem codes** an operation declares (WS-232): those of every response the OpenAPI
 * document gives it, `internal_error` among them. `route()` checks each problem it sends
 * against them.
 */
export function declaredProblemCodes(contract: EndpointContract): ReadonlySet<ProblemCode> {
  const where = operationName(contract);
  const declared = new Set<ProblemCode>();
  for (const [status, response] of Object.entries(operationResponses(contract))) {
    for (const code of codesOf(response, Number(status), where)) declared.add(code);
  }
  return declared;
}
