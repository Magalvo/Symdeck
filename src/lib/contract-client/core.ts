import { z } from "zod";

import { type EndpointContract, mediaTypeOf, type ResponseContract } from "@/lib/openapi/contract";
import { MAX_PAGE_LIMIT } from "@/lib/schemas/pagination";
import {
  type FieldError,
  PROBLEM_CODES,
  type ProblemCode,
  problemSchema,
} from "@/lib/schemas/problem";

// The core of the contract client (WT-17, WS-159): from an endpoint contract and its typed
// input to a request, and from a response to a typed outcome. It has no transport of its
// own; the browser adapter (`@/lib/api-client`) and the MCP adapter (`mcp/src/api.ts`) send.

type Simplify<T> = { [Key in keyof T]: T[Key] } & {};

type RequestOf<Contract> = Contract extends { request: infer Request } ? Request : unknown;

/**
 * What a call of `Contract` takes, as `route()` receives it: `params`, `query` and `body`,
 * each the input of its schema and present only when the contract declares it. `query` may
 * always be left out.
 */
export type ContractInput<Contract extends EndpointContract> = Simplify<
  (RequestOf<Contract> extends { params: infer Params extends z.ZodType }
    ? { params: z.input<Params> }
    : unknown) &
    (RequestOf<Contract> extends { query: infer Query extends z.ZodType }
      ? { query?: z.input<Query> }
      : unknown) &
    (RequestOf<Contract> extends { body: infer Body extends z.ZodType }
      ? { body: z.input<Body> }
      : unknown) &
    (RequestOf<Contract> extends { binary: { mediaType: infer Media extends z.ZodType } }
      ? { binary: { body: Blob; mediaType: z.input<Media> } }
      : unknown)
>;

/** The input as a call's last argument: optional when nothing in it is required. */
export type InputArgument<Contract extends EndpointContract> =
  object extends ContractInput<Contract>
    ? [input?: ContractInput<Contract>]
    : [input: ContractInput<Contract>];

type SuccessStatus = 200 | 201 | 202 | 203 | 204 | 205 | 206;

type SuccessEntry<Contract extends EndpointContract> = Contract["responses"][Extract<
  keyof Contract["responses"],
  SuccessStatus
>];

/**
 * What a success of `Contract` answers: for each `2xx` entry, its schema's output, or `null`
 * for a `204`; a union when the operation has more than one (WT-17 decision 3).
 */
export type SuccessOf<Contract extends EndpointContract> = SuccessValue<SuccessEntry<Contract>>;

type SuccessValue<Entry> = Entry extends { schema: infer Schema extends z.ZodType }
  ? z.output<Schema>
  : Entry extends { noContent: true }
    ? null
    : Entry extends { binary: z.ZodEnum }
      ? Blob
      : never;

/** The entity of a version conflict of `Contract`, or `never` when it answers none. */
export type ConflictOf<Contract extends EndpointContract> = EntityOf<
  Extract<Contract["responses"][keyof Contract["responses"]], { conflictOf: z.ZodType }>
>;

type EntityOf<Entry> = [Entry] extends [never]
  ? never
  : Entry extends { conflictOf: infer Entity extends z.ZodType }
    ? z.output<Entity>
    : never;

/** An item of a paged success of `Contract`. */
export type ItemOf<Contract extends EndpointContract> =
  SuccessOf<Contract> extends { items: readonly (infer Item)[] } ? Item : never;

/** What every problem answered carries (canonical doc 0004 section 6), but its code. */
interface ProblemFields {
  status: number;
  title: string;
  detail: string;
  errors?: FieldError[];
  requestId: string;
}

/** Why a request did not give the expected answer. Never holds a response body. */
export type Failure<Current = unknown> =
  | (ProblemFields & {
      kind: "problem";
      code: ProblemCode;
      /** Only with `version_conflict`: the entity as it is now, when it matches its schema. */
      current?: Current;
    })
  /** A problem whose code this client does not know, as from a newer server. */
  | (ProblemFields & { kind: "unknown_problem"; code: string })
  | { kind: "unexpected_response"; status: number; requestId: string | null };

export type Outcome<Value, Error> = { ok: true; value: Value } | { ok: false; error: Error };

/** A request of an operation, ready for a transport: the path is relative to the origin. */
export interface ContractRequest {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  /** JSON text, when the contract declares a body. */
  body?: string;
  binary?: { body: Blob; mediaType: string };
}

/**
 * The contract's success responses, by status. Throws when it has none. A guard test checks
 * that every contract's are JSON or no content, or all an event stream (WT-17 decision 3).
 */
export function successResponses(
  contract: EndpointContract,
): Readonly<Record<number, ResponseContract>> {
  const entries = Object.entries(contract.responses).filter(
    ([status]) => Number(status) >= 200 && Number(status) < 300,
  );
  if (entries.length === 0) {
    throw new Error(`${contract.method.toUpperCase()} ${contract.path} has no success response.`);
  }
  return Object.fromEntries(entries);
}

/** The contract's path with each `{name}` replaced by its parameter, encoded. */
export function pathOf(contract: EndpointContract, params: object = {}): string {
  const values = params as Readonly<Record<string, unknown>>;
  return contract.path.replace(/\{([^}]+)\}/g, (_, name: string) => {
    const value = values[name];
    if (typeof value !== "string" && typeof value !== "number") {
      throw new Error(`${contract.path} needs the path parameter ${name}.`);
    }
    return encodeURIComponent(String(value));
  });
}

/**
 * The query string, `?` included, in the input's order; a list value is repeated. Each name
 * and value is encoded with `encodeURIComponent` (a space is `%20`), as the web UI did.
 */
function queryOf(query: object | undefined): string {
  const pairs: string[] = [];
  for (const [name, value] of Object.entries(query ?? {})) {
    for (const each of Array.isArray(value) ? (value as unknown[]) : [value]) {
      if (each !== undefined) {
        pairs.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(each))}`);
      }
    }
  }
  return pairs.length === 0 ? "" : `?${pairs.join("&")}`;
}

/** The request of one call of `contract` with `input`. */
export function requestOf<Contract extends EndpointContract>(
  contract: Contract,
  input: ContractInput<Contract> | undefined,
): ContractRequest {
  const parts = (input ?? {}) as {
    params?: object;
    query?: object;
    body?: unknown;
    binary?: ContractRequest["binary"];
  };
  const method = contract.method.toUpperCase() as ContractRequest["method"];
  const path = pathOf(contract, parts.params) + queryOf(parts.query);
  if (contract.request?.binary !== undefined && parts.binary !== undefined)
    return { method, path, binary: parts.binary };
  return contract.request?.body === undefined
    ? { method, path }
    : { method, path, body: JSON.stringify(parts.body) };
}

/** A problem as answered: its code is any text, since a newer server may add codes. */
const answeredProblemSchema = problemSchema.extend({ code: z.string() });

const KNOWN_CODES: ReadonlySet<string> = new Set(PROBLEM_CODES);

function isProblemCode(code: string): code is ProblemCode {
  return KNOWN_CODES.has(code);
}

async function readJson(response: Response): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try {
    return { ok: true, value: await response.json() };
  } catch {
    return { ok: false };
  }
}

/** The conflict entity's schema of the contract's response for `status`, if it has one. */
function conflictSchemaOf(contract: EndpointContract, status: number): z.ZodType | undefined {
  const entry: ResponseContract | undefined = contract.responses[status];
  return entry !== undefined && "conflictOf" in entry ? entry.conflictOf : undefined;
}

/** An answer read: the outcome, and the body as JSON (`null` when there is none). */
export interface Answer<Contract extends EndpointContract> {
  outcome: Outcome<SuccessOf<Contract>, Failure<ConflictOf<Contract>>>;
  body: unknown;
}

/** Reads `response` to a call of `contract`. */
export async function answerOf<Contract extends EndpointContract>(
  contract: Contract,
  response: Response,
): Promise<Answer<Contract>> {
  const success: ResponseContract | undefined = response.ok
    ? successResponses(contract)[response.status]
    : undefined;
  if (success !== undefined && "noContent" in success) {
    return { outcome: { ok: true, value: null as SuccessOf<Contract> }, body: null };
  }

  if (success !== undefined && "binary" in success) {
    const media = mediaTypeOf(response.headers);
    if (success.binary.safeParse(media).success) {
      return {
        outcome: { ok: true, value: (await response.blob()) as SuccessOf<Contract> },
        body: null,
      };
    }
    return {
      outcome: {
        ok: false,
        error: {
          kind: "unexpected_response",
          status: response.status,
          requestId: response.headers.get("X-Request-Id"),
        },
      },
      body: null,
    };
  }
  const read = await readJson(response);
  const body = read.ok ? read.value : null;
  const unexpected: Failure = {
    kind: "unexpected_response",
    status: response.status,
    requestId: read.ok ? response.headers.get("X-Request-Id") : null,
  };

  if (response.ok) {
    // A `2xx` the contract does not list is as unexpected as a body that does not match.
    if (success === undefined) return { outcome: { ok: false, error: unexpected }, body };
    if (!("schema" in success)) {
      throw new Error(`${contract.path} answers a stream, which the contract client cannot read.`);
    }
    const parsed = read.ok ? success.schema.safeParse(read.value) : null;
    return parsed?.success === true
      ? { outcome: { ok: true, value: parsed.data as SuccessOf<Contract> }, body }
      : { outcome: { ok: false, error: unexpected }, body };
  }

  const problem = read.ok ? answeredProblemSchema.safeParse(read.value) : null;
  if (problem?.success !== true) return { outcome: { ok: false, error: unexpected }, body };
  const { status, code, title, detail, errors, requestId, current } = problem.data;
  const shared = { status, title, detail, ...(errors === undefined ? {} : { errors }), requestId };
  if (!isProblemCode(code)) {
    return { outcome: { ok: false, error: { kind: "unknown_problem", code, ...shared } }, body };
  }
  const entity = code === "version_conflict" ? conflictSchemaOf(contract, status) : undefined;
  const parsedCurrent = entity === undefined ? undefined : entity.safeParse(current);
  return {
    outcome: {
      ok: false,
      error: {
        kind: "problem",
        code,
        ...shared,
        ...(parsedCurrent?.success === true
          ? { current: parsedCurrent.data as ConflictOf<Contract> }
          : {}),
      },
    },
    body,
  };
}

/** A page of a cursor-paged list (canonical doc 0004 section 5). */
export interface Page<Item> {
  items: readonly Item[];
  nextCursor: string | null;
}

/**
 * Every item of a paged list: asks `page` for each cursor, from none, until `nextCursor` is
 * `null`, and answers every item, or the first failure.
 */
export async function collectPages<Item, Error>(
  page: (cursor: string | undefined) => Promise<Outcome<Page<Item>, Error>>,
): Promise<Outcome<Item[], Error>> {
  const items: Item[] = [];
  let cursor: string | undefined;
  do {
    const answered = await page(cursor);
    if (!answered.ok) return answered;
    items.push(...answered.value.items);
    cursor = answered.value.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return { ok: true, value: items };
}

/**
 * Every item of the paged list `contract` describes, each page sent with `send`: the largest
 * page first, then the caller's query, then the cursor (canonical doc 0004 section 5).
 */
export function everyPageOf<Contract extends EndpointContract, Error>(
  contract: Contract,
  input: ContractInput<Contract> | undefined,
  send: (input: ContractInput<Contract>) => Promise<Outcome<SuccessOf<Contract>, Error>>,
): Promise<Outcome<ItemOf<Contract>[], Error>> {
  return collectPages(
    (cursor) =>
      // A paged list's success is a page of its items.
      send(pageInput<Contract>(input, MAX_PAGE_LIMIT, cursor)) as Promise<
        Outcome<Page<ItemOf<Contract>>, Error>
      >,
  );
}

/**
 * The input of one page of an every-page load: the largest page first, then the caller's
 * query, then the cursor.
 */
function pageInput<Contract extends EndpointContract>(
  input: ContractInput<Contract> | undefined,
  limit: number,
  cursor: string | undefined,
): ContractInput<Contract> {
  const { query, ...rest } = (input ?? {}) as { query?: object };
  const pagedQuery: Record<string, unknown> = { limit, ...query, cursor };
  // The largest page whatever the caller asked; set again, `limit` keeps its first place.
  pagedQuery.limit = limit;
  const paged: object = { ...rest, query: pagedQuery };
  // The caller's input with its query widened by `limit` and `cursor`, which every paged
  // list's query accepts (canonical doc 0004 section 5).
  return paged as ContractInput<Contract>;
}
