import type { z } from "zod";

import { type EndpointContract, mediaTypeOf, requiresSession } from "@/lib/openapi/contract";
import { changesState, declaredProblemCodes, operationName } from "@/lib/openapi/declared-problems";
import {
  type FieldError,
  type Problem,
  PROBLEM_CONTENT_TYPE,
  type ProblemCode,
} from "@/lib/schemas/problem";
import { strictTransportSecurity } from "@/lib/security-headers";
import { requirePermission } from "@/server/auth/actor";
import {
  authenticate,
  type Authenticated,
  type SessionAuthenticated,
} from "@/server/auth/authenticate";
import {
  failedTokenKey,
  type FailedTokenLimiter,
  getFailedTokenLimiter,
} from "@/server/auth/failed-token-limit";
import { assertSameOrigin } from "@/server/auth/origin";
import { getTokenRateLimiter, type TokenRateLimiter } from "@/server/auth/token-rate-limit";
import { getEnv, getNodeEnv } from "@/server/env";

import {
  ApiError,
  forbidden,
  internalError,
  invalidRequest,
  payloadTooLarge,
  rateLimited,
  unsupportedMediaType,
} from "./errors";
import { describeError } from "./safe-error";

export type RouteHandler<Context> = (
  request: Request,
  context: Context,
) => Response | Promise<Response>;

/** What a handler is given about the caller: nothing for a public operation. */
export type AuthFor<Contract extends EndpointContract> = Contract["access"] extends {
  kind: "public";
}
  ? undefined
  : Contract["access"] extends { kind: "session" }
    ? SessionAuthenticated
    : Authenticated;

/** The output of one part of a contract's request, or no key when the contract lacks it. */
type PartOf<
  Contract extends EndpointContract,
  Part extends "params" | "query" | "body",
> = Contract extends { request: Record<Part, infer Schema extends z.ZodType> }
  ? Record<Part, z.output<Schema>>
  : unknown;

/**
 * What a handler is given about the request (WS-158): the path parameters, query and body,
 * each parsed with its contract's schema and present only when the contract declares it,
 * and the request itself, for its headers.
 */
export type RouteInput<Contract extends EndpointContract> = Simplify<
  { request: Request } & PartOf<Contract, "params"> &
    PartOf<Contract, "query"> &
    PartOf<Contract, "body"> &
    (Contract extends { request: { binary: { mediaType: infer Schema extends z.ZodType } } }
      ? { binary: { mediaType: z.output<Schema>; bytes: Uint8Array<ArrayBuffer> } }
      : unknown)
>;

type Simplify<T> = { [Key in keyof T]: T[Key] } & {};

export type ContractHandler<Contract extends EndpointContract> = (
  input: RouteInput<Contract>,
  auth: AuthFor<Contract>,
) => Response | Promise<Response>;

/** What Next.js passes a route handler besides the request: the path parameters, awaited. */
export interface RouteContext {
  params?: Promise<unknown>;
}

/** A wrapped handler, carrying the contract it enforces (read by the guard-rail test). */
export interface ContractRoute {
  (request: Request, context?: RouteContext): Promise<Response>;
  readonly contract: EndpointContract;
}

export interface RouteOptions {
  binaryBodyLimit?: () => number;
  /** Counts requests per API token (WS-072). Defaults to the process's limiter. */
  tokenRateLimiter?: TokenRateLimiter;
  /** Counts failed token attempts per client address (WS-125). Defaults to the process's. */
  failedTokenLimiter?: FailedTokenLimiter;
  /**
   * The header holding the client address; `null` when none is trusted. Defaults to
   * `CLIENT_IP_HEADER`, read per request.
   */
  clientIpHeader?: string | null;
  /** Receives a description of an unexpected failure. Never part of the response. */
  logError?: (message: string) => void;
  /** The app's own origin, for the same-origin check. Defaults to `APP_URL`, read per request. */
  appUrl?: string;
  /**
   * What a problem whose code the contract does not declare does (WS-232): `fail` answers
   * `internal_error` and logs the operation, status and code, so the test that provoked it
   * fails; `warn` answers it as it is and logs a warning. Defaults to `warn` in production
   * and `fail` elsewhere, from `NODE_ENV`, read when it happens.
   */
  undeclaredProblems?: UndeclaredProblemMode;
  /** Receives the warning of an undeclared problem in `warn` mode. */
  logWarning?: (message: string) => void;
}

/** What an undeclared problem does: fail outside production, warn in it (WS-232). */
export type UndeclaredProblemMode = "fail" | "warn";

/** What `route()` checks thrown problems against: absent on the catch-all, which has none. */
interface DeclaredProblems {
  operation: string;
  codes: () => ReadonlySet<ProblemCode>;
  mode: UndeclaredProblemMode | undefined;
  logWarning: (message: string) => void;
}

function problemResponse(error: ApiError, requestId: string): Response {
  const problem: Problem = {
    type: "about:blank",
    title: error.title,
    status: error.status,
    code: error.code,
    detail: error.detail,
    requestId,
    ...(error.errors === undefined ? {} : { errors: [...error.errors] }),
    ...(error.current === undefined ? {} : { current: error.current }),
  };
  const headers = new Headers({ "Content-Type": PROBLEM_CONTENT_TYPE });
  if (error.retryAfterSeconds !== undefined) {
    headers.set("Retry-After", String(error.retryAfterSeconds));
  }
  return new Response(JSON.stringify(problem), { status: error.status, headers });
}

/**
 * The behaviour every API response shares (canonical doc 0004): a request id,
 * `Cache-Control: no-store`, and the conversion of thrown errors into problem-details
 * responses. An `ApiError` is sent as it is, once checked against the problems the
 * operation declares (WS-232); anything else is logged and answered with `internal_error`,
 * with none of its content.
 */
function withSharedBehaviour<Context>(
  handler: RouteHandler<Context>,
  logError: (message: string) => void,
  appUrl: string | undefined,
  declared?: DeclaredProblems,
): (request: Request, context: Context) => Promise<Response> {
  return async (request, context) => {
    // Always generated here: an id supplied by the client would let it write into logs.
    const requestId = crypto.randomUUID();

    let response: Response;
    try {
      response = await handler(request, context);
    } catch (error) {
      if (error instanceof ApiError) {
        response = problemResponse(problemToSend(error, declared, requestId, logError), requestId);
      } else {
        // Never the message: a failed query's message holds its parameters (WS-042).
        logError(`Request ${requestId} failed: ${describeError(error)}`);
        response = problemResponse(internalError(), requestId);
      }
    }

    // Copied because the headers of a response created elsewhere may be immutable.
    const headers = new Headers(response.headers);
    // A handler may add directives to no-store (the event stream adds no-transform, WS-047),
    // never weaken it.
    if (!/(?:^|,)\s*no-store\s*(?:,|$)/.test(headers.get("Cache-Control") ?? "")) {
      headers.set("Cache-Control", "no-store");
    }
    headers.set("X-Request-Id", requestId);
    // Only on an install served over HTTPS (WS-067).
    const hsts = strictTransportSecurity(appUrl ?? getEnv().APP_URL);
    if (hsts !== null) headers.set("Strict-Transport-Security", hsts);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };
}

/**
 * The problem to send for a thrown one (WS-232): itself when the operation declares its code.
 * An undeclared one, outside production, is replaced by `internal_error`, and the operation,
 * status and code are logged, so the test that provoked it fails; in production it is sent
 * as it is, with a warning. Neither log line holds anything of the request or the problem's
 * detail.
 */
function problemToSend(
  error: ApiError,
  declared: DeclaredProblems | undefined,
  requestId: string,
  logError: (message: string) => void,
): ApiError {
  if (declared === undefined || declared.codes().has(error.code)) return error;

  const what =
    `${declared.operation} answered ${String(error.status)} ${error.code}, ` +
    "which its contract does not declare (WS-232)";
  const mode = declared.mode ?? (getNodeEnv() === "production" ? "warn" : "fail");
  if (mode === "warn") {
    declared.logWarning(`${what}.`);
    return error;
  }
  logError(`Request ${requestId} failed: ${what}: declare the code in the contract.`);
  return internalError();
}

/**
 * Wraps the handler of one API operation (WS-025). Before the handler runs, and in this
 * order: a state-changing request must come from the app's own origin (`403`); unless the
 * contract is public, the caller is authenticated (`401`); if the contract names a
 * permission, the caller must hold it (`403`); then the request is validated from the
 * contract (WS-158), the first failure answering: an operation that declares no query
 * refuses any query parameter (`400`, WS-083), then the path parameters (`400`), the
 * declared query (`400`) and the body (`415`, `413`, then `400`, WS-044). The handler then
 * receives the parsed input and the authenticated caller, or `undefined` for a public
 * operation. Object-level rules stay in the services.
 *
 * When authentication produced `Set-Cookie` headers (an extended session), they are added
 * to the handler's response, unless the handler set cookies of its own.
 */
export function route<const Contract extends EndpointContract>(
  contract: Contract,
  handler: ContractHandler<Contract>,
  {
    logError = console.error,
    appUrl,
    tokenRateLimiter,
    failedTokenLimiter,
    clientIpHeader,
    undeclaredProblems,
    logWarning = console.warn,
    binaryBodyLimit,
  }: RouteOptions = {},
): ContractRoute {
  let declaredCodes: ReadonlySet<ProblemCode> | undefined;
  const declared: DeclaredProblems = {
    operation: operationName(contract),
    // Read once, when first needed: a module of routes loads without building them.
    codes: () => (declaredCodes ??= declaredProblemCodes(contract)),
    mode: undeclaredProblems,
    logWarning,
  };
  const wrapped = withSharedBehaviour<RouteContext | undefined>(
    async (request, context) => {
      if (changesState(request.method)) {
        assertSameOrigin(request, appUrl ?? getEnv().APP_URL);
      }

      if (contract.access.kind === "public") {
        const input = await readInput(contract, request, context, binaryBodyLimit);
        // AuthFor<Contract> is undefined exactly when the access is public.
        return handler(input, undefined as AuthFor<Contract>);
      }

      const auth = await authenticateLimited(request, {
        limiter: failedTokenLimiter ?? getFailedTokenLimiter(),
        headerName: clientIpHeader === undefined ? getEnv().CLIENT_IP_HEADER : clientIpHeader,
        logError,
      });
      if (auth.via === "token") {
        // Per token, after authentication (WT-05 decision 8, WS-072 question 3).
        const decision = (tokenRateLimiter ?? getTokenRateLimiter()).hit(auth.tokenId);
        if (!decision.allowed) throw rateLimited(decision.retryAfterSeconds);
        if (requiresSession(contract.access)) throw forbidden();
      }
      if (contract.access.kind === "permission") {
        requirePermission(auth.actor, contract.access.permission);
      }
      const input = await readInput(contract, request, context, binaryBodyLimit);

      const response = await handler(input, auth as AuthFor<Contract>);
      if (response.headers.getSetCookie().length > 0) {
        return response;
      }
      return withCookies(new Response(response.body, response), auth.headers);
    },
    logError,
    appUrl,
    declared,
  );

  return Object.assign(wrapped, { contract });
}

/**
 * `authenticate()`, with failed token attempts limited per trusted client address (WS-125):
 * past the limit, a token request is refused with `429` before its token is looked up. Only
 * a `401` stays counted. Session requests are not counted, nor are the event stream's
 * heartbeat checks, which call `authenticate()` directly.
 */
async function authenticateLimited(
  request: Request,
  {
    limiter,
    headerName,
    logError,
  }: {
    limiter: FailedTokenLimiter;
    headerName: string | null | undefined;
    logError: (message: string) => void;
  },
): Promise<Authenticated> {
  const key = request.headers.has("Authorization")
    ? failedTokenKey(request, headerName ?? undefined)
    : null;
  if (key === null) return authenticate(request);

  const decision = limiter.begin(key);
  if (!decision.allowed) {
    if (decision.firstRefusal) {
      const source = key.startsWith("ip") ? key.slice(key.indexOf(":") + 1) : `"${key}"`;
      logError(
        `Failed API token attempts from ${source} reached the limit; refusing them for ` +
          `${String(decision.retryAfterSeconds)} s.`,
      );
    }
    throw rateLimited(decision.retryAfterSeconds);
  }
  try {
    const auth = await authenticate(request);
    decision.succeeded();
    return auth;
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) decision.succeeded();
    throw error;
  }
}

/**
 * The handler's input, validated from the contract (WS-158), first failure wins: an
 * undeclared query, then the path, the declared query and the body. A part the contract
 * does not declare is not read.
 */
async function readInput<Contract extends EndpointContract>(
  contract: Contract,
  request: Request,
  context: RouteContext | undefined,
  binaryBodyLimit: (() => number) | undefined,
): Promise<RouteInput<Contract>> {
  refuseUndeclaredQuery(contract, request);
  const { params, query, body, binary } = contract.request ?? {};
  const input: Record<string, unknown> = { request };
  if (params !== undefined) input.params = await readParams(context?.params, params);
  if (query !== undefined) input.query = readQuery(request, query);
  if (body !== undefined) input.body = await readJson(request, body);
  if (binary !== undefined) {
    const parsed = binary.mediaType.safeParse(mediaTypeOf(request.headers));
    if (!parsed.success) throw unsupportedMediaType("The attachment media type is unsupported.");
    input.binary = {
      mediaType: parsed.data,
      bytes: await readBounded(request, binaryBodyLimit?.() ?? binary.defaultMaxBytes),
    };
  }
  // Each key above is set exactly when the contract declares its part, as RouteInput says.
  return input as RouteInput<Contract>;
}

/**
 * An operation that declares no query takes none (canonical doc 0004 section 3, WS-083):
 * any parameter is a `400` naming it. A declared query is validated by its own schema.
 */
function refuseUndeclaredQuery(contract: EndpointContract, request: Request): void {
  if (contract.request?.query !== undefined) return;
  const names = [...new Set(new URL(request.url).searchParams.keys())];
  if (names.length === 0) return;
  throw invalidRequest(
    names.map((name) => ({ path: name, message: "Unknown field" })),
    "The query string is not valid.",
  );
}

/**
 * For the catch-all of unknown API paths only (WS-011), which is not an operation and has
 * no contract: the shared headers and error conversion, no checks.
 */
export function unknownPathRoute<Context = unknown>(
  handler: RouteHandler<Context>,
  { logError = console.error, appUrl }: RouteOptions = {},
): (request: Request, context: Context) => Promise<Response> {
  return withSharedBehaviour(handler, logError, appUrl);
}

/** Copies only the `Set-Cookie` headers of `source` onto `response`, which must be mutable. */
function withCookies(response: Response, source: Headers | undefined): Response {
  for (const cookie of source?.getSetCookie() ?? []) {
    response.headers.append("Set-Cookie", cookie);
  }
  return response;
}

/**
 * A JSON success response. `cookies` is a set of headers (for example from Better Auth)
 * whose `Set-Cookie` entries are added to the response; nothing else is copied.
 */
export function json(body: unknown, status = 200, cookies?: Headers): Response {
  return withCookies(Response.json(body, { status }), cookies);
}

/** A `204 No Content` response, with the `Set-Cookie` entries of `cookies` if given. */
export function noContent(cookies?: Headers): Response {
  return withCookies(new Response(null, { status: 204 }), cookies);
}

function dotted(path: readonly PropertyKey[]): string {
  return path.map(String).join(".");
}

/**
 * One entry per failing field. Messages are Zod's own, which describe the expectation
 * and never repeat the value that was sent.
 */
function fieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.flatMap((issue): FieldError[] => {
    if (issue.code === "unrecognized_keys") {
      return issue.keys.map((key) => ({
        path: dotted([...issue.path, key]),
        message: "Unknown field",
      }));
    }
    return [{ path: dotted(issue.path), message: issue.message }];
  });
}

function validate<Schema extends z.ZodType>(
  input: unknown,
  schema: Schema,
  detail: string,
): z.output<Schema> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw invalidRequest(fieldErrors(result.error), detail);
  }
  return result.data;
}

/**
 * The most bytes a JSON request body may have (WS-044): 512 KiB, which covers the largest
 * field today (a 50 000-character description is at most 300 000 bytes as JSON) with room.
 */
export const MAX_JSON_BODY_BYTES = 512 * 1024;

/** A `Content-Length` that is a plain non-negative integer, or `null` for anything else. */
function declaredLength(request: Request): number | null {
  const value = request.headers.get("Content-Length")?.trim() ?? "";
  return /^\d+$/.test(value) ? Number(value) : null;
}

/**
 * The body's bytes, counted as they arrive: `413` as soon as they pass the budget, whatever
 * `Content-Length` says; `400` if the body breaks off.
 */
async function readBounded(
  request: Request,
  maxBytes = MAX_JSON_BODY_BYTES,
): Promise<Uint8Array<ArrayBuffer>> {
  const declared = declaredLength(request);
  if (declared !== null && declared > maxBytes) {
    await request.body?.cancel().catch(() => undefined);
    throw payloadTooLarge();
  }
  if (request.body === null) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    let result: ReadableStreamReadResult<Uint8Array>;
    try {
      result = await reader.read();
    } catch {
      throw invalidRequest(undefined, "The request body could not be read.");
    }
    if (result.done) break;
    total += result.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw payloadTooLarge();
    }
    chunks.push(result.value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Reads and validates a JSON request body, within the budget of WS-044. Throws `415`, `413`
 * or `400` (`ApiError`), in that order of checks.
 */
async function readJson<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.output<Schema>> {
  if (mediaTypeOf(request.headers) !== "application/json") {
    throw unsupportedMediaType();
  }

  const bytes = await readBounded(request);
  let body: unknown;
  try {
    // TextDecoder drops a byte order mark, as request.json() does.
    body = JSON.parse(new TextDecoder("utf-8").decode(bytes));
  } catch {
    throw invalidRequest(undefined, "The request body is not valid JSON.");
  }
  return validate(body, schema, "The request body is not valid.");
}

/**
 * Validates the query string. A parameter given once is a string, a repeated one is a
 * list of strings; the schema coerces from there. Throws `400` (`ApiError`).
 */
function readQuery<Schema extends z.ZodType>(request: Request, schema: Schema): z.output<Schema> {
  const { searchParams } = new URL(request.url);
  const query: Record<string, string | string[]> = {};
  for (const name of new Set(searchParams.keys())) {
    const values = searchParams.getAll(name);
    query[name] = values.length === 1 ? (values[0] ?? "") : values;
  }
  return validate(query, schema, "The query string is not valid.");
}

/**
 * Validates the path parameters Next.js passes to a route handler; none at all are treated
 * as an empty set, which the schema refuses. Throws `400`.
 */
async function readParams<Schema extends z.ZodType>(
  params: Promise<unknown> | undefined,
  schema: Schema,
): Promise<z.output<Schema>> {
  return validate((await params) ?? {}, schema, "The request path is not valid.");
}
