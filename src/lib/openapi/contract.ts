import type { z } from "zod";

import type { Permission } from "@/lib/schemas/permissions";
import type { ProblemCode } from "@/lib/schemas/problem";

export function mediaTypeOf(headers: Headers): string | undefined {
  return headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase();
}

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

/** A response with a JSON body. */
export interface JsonResponseContract {
  description: string;
  /** JSON body of the response. */
  schema: z.ZodType;
}

/**
 * An error response: problem details, as `application/problem+json` (doc 0004). Its prose
 * may name one **Problem code**; a response with more lists them instead
 * (`ProblemCodesResponseContract`, WS-165).
 */
export interface ProblemResponseContract {
  description: string;
  problem: true;
}

/** A successful response with no body, e.g. `204`. */
export interface NoContentResponseContract {
  description: string;
  noContent: true;
}

/**
 * An error response that lists its **Problem codes** (WT-19, WS-165): every response that
 * can answer more than one code under its status does. It has no hand-written description:
 * the OpenAPI document describes each code from its **Problem catalogue** entry, in this
 * order. Each code's catalogue status must be the status it is listed under.
 */
export interface ProblemCodesResponseContract {
  problems: readonly [ProblemCode, ...ProblemCode[]];
}

/**
 * `409 version_conflict` for an entity (WS-027): a problem body whose `current` is the
 * entity. Write it with `versionConflictResponse(entitySchema, otherCodes)`. The entity
 * schema needs a `meta({ id })`, which names the conflict schema `<id>VersionConflict`.
 * `otherCodes` are the other `409`s the operation can answer (WS-083), plain problems; the
 * document then offers both schemas. Like a code-listed response, it is described from the
 * catalogue: `version_conflict`, then each other code (WS-165).
 */
export interface VersionConflictResponseContract {
  conflictOf: z.ZodType;
  otherCodes: readonly ProblemCode[];
}

/**
 * A Server-Sent Events stream (WS-047): `text/event-stream`, each event's `data` one value
 * of `eventStream`.
 */
export interface EventStreamResponseContract {
  description: string;
  eventStream: z.ZodType;
}

export interface BinaryResponseContract {
  description: string;
  binary: z.ZodEnum<Record<string, string>>;
}

export type ResponseContract =
  | BinaryResponseContract
  | JsonResponseContract
  | EventStreamResponseContract
  | ProblemResponseContract
  | ProblemCodesResponseContract
  | NoContentResponseContract
  | VersionConflictResponseContract;

/**
 * What the operation accepts. Each part is a strict Zod schema; `route()` validates the
 * request with them and hands the handler the parsed result (WS-158).
 */
export type RequestContract = {
  /** Path parameters, e.g. `z.strictObject({ taskId: z.uuid() })`. */
  params?: z.ZodObject;
  /** Query string parameters. */
  query?: z.ZodObject;
} & (
  | { body?: z.ZodType; binary?: never }
  | {
      body?: never;
      binary: { mediaType: z.ZodEnum<Record<string, string>>; defaultMaxBytes: number };
    }
);

/**
 * Who may call an operation (AGENTS.md hard rule 6, canonical doc 0004 section 7). The
 * `route()` wrapper enforces it before the handler runs (WS-025).
 */
export type Access =
  /** Anyone. Only for operations a work-spec explicitly declares public. */
  | { kind: "public" }
  /** Any signed-in account; for operations on the caller's own session or account only. */
  | { kind: "authenticated" }
  /**
   * A person's own signed-in session: an API token is refused with `403` (WS-072). For the
   * operations on the caller's own profile, password or session.
   */
  | { kind: "session" }
  /** A signed-in account holding this permission, with a session when required. */
  | { kind: "permission"; permission: Permission; sessionOnly?: true };

export function requiresSession(access: Access): boolean {
  return access.kind === "session" || (access.kind === "permission" && access.sessionOnly === true);
}

/**
 * The single description of one API operation. The OpenAPI document is generated from
 * these, and a test checks that each one has a matching route handler.
 */
export interface EndpointContract {
  method: HttpMethod;
  /** Full path as OpenAPI writes it, e.g. `/api/v1/tasks/{taskId}`. */
  path: `/api/v1/${string}`;
  summary: string;
  description?: string;
  /** Who may call it. Enforced by `route()`, documented in OpenAPI, checked by a test. */
  access: Access;
  request?: RequestContract;
  /**
   * Keyed by HTTP status code. `401` and `403` are added to every non-public operation
   * automatically, and `429 rate_limited` to every operation a token may call (WS-083);
   * list them only to give a more specific description. An operation's own `429` keeps
   * its description, and the token's sentence is added to it.
   *
   * The request's shape gives the rest (WS-158): a `400` on every operation, described
   * from its parts, and `413` and `415` on every operation with a body. List a `400` only
   * when the operation answers one for another reason too; never list `413` or `415`.
   */
  responses: Readonly<Record<number, ResponseContract>> & {
    readonly 413?: never;
    readonly 415?: never;
  };
}
