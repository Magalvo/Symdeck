// The browser's client for `/api/v1`: the browser adapter of the contract client (WT-17,
// WS-159). Every answer is parsed with its contract's schemas, and every failure becomes an
// `ApiFailure`. The web UI calls the API only through it (WS-160).
import {
  answerOf,
  type ConflictOf,
  type ContractInput,
  everyPageOf,
  type Failure,
  type InputArgument,
  type ItemOf,
  type Outcome,
  requestOf,
  type SuccessOf,
} from "@/lib/contract-client/core";
import type { EndpointContract } from "@/lib/openapi/contract";
import type { FieldError, ProblemCode } from "@/lib/schemas/problem";

/** What an `ApiFailure` is built from: its status, and what else the answer carried. */
export interface ApiFailureFields {
  status: number;
  /** The problem's code; `null` when the answer is not a problem, or its code is unknown. */
  code?: ProblemCode | null;
  errors?: readonly FieldError[];
  /** The whole problem body, for answers that carry more. */
  body?: unknown;
  /** A version conflict's `current`, parsed with the contract's entity schema (WS-159). */
  current?: unknown;
  /** The contract of the call that failed. */
  contract?: EndpointContract | null;
  /** The answer's `Retry-After` header, as sent (WS-160). */
  retryAfter?: string | null;
}

/** A non-2xx answer of the API, reduced to what the screen needs. */
export class ApiFailure extends Error {
  readonly status: number;
  readonly code: ProblemCode | null;
  readonly errors: readonly FieldError[];
  readonly body: unknown;
  readonly current: unknown;
  readonly contract: EndpointContract | null;
  readonly retryAfter: string | null;

  constructor(fields: ApiFailureFields) {
    super(`The API answered ${String(fields.status)}.`);
    this.name = "ApiFailure";
    this.status = fields.status;
    this.code = fields.code ?? null;
    this.errors = fields.errors ?? [];
    this.body = fields.body ?? null;
    this.current = fields.current;
    this.contract = fields.contract ?? null;
    this.retryAfter = fields.retryAfter ?? null;
  }
}

function thrownFailure(
  contract: EndpointContract,
  failure: Failure,
  body: unknown,
  retryAfter: string | null,
): ApiFailure {
  const shared = { status: failure.status, body, contract, retryAfter };
  if (failure.kind === "unexpected_response") return new ApiFailure(shared);
  const known = failure.kind === "problem";
  return new ApiFailure({
    ...shared,
    code: known ? failure.code : null,
    errors: failure.errors ?? [],
    current: known ? failure.current : undefined,
  });
}

/** One call, its failure kept as an `ApiFailure`. */
async function attempt<Contract extends EndpointContract>(
  contract: Contract,
  input: ContractInput<Contract> | undefined,
): Promise<Outcome<SuccessOf<Contract>, ApiFailure>> {
  const { method, path, body, binary } = requestOf(contract, input);
  const response = await fetch(
    path,
    binary !== undefined
      ? { method, headers: { "Content-Type": binary.mediaType }, body: binary.body }
      : body === undefined
        ? { method }
        : { method, headers: { "Content-Type": "application/json" }, body },
  );
  const answer = await answerOf(contract, response);
  return answer.outcome.ok
    ? answer.outcome
    : {
        ok: false,
        error: thrownFailure(
          contract,
          answer.outcome.error,
          answer.body,
          response.headers.get("Retry-After"),
        ),
      };
}

/**
 * Calls the operation `contract` describes with `input`, and answers its parsed success.
 * Throws `ApiFailure` for any other answer; a network error is thrown as `fetch` throws it.
 */
export async function callApi<Contract extends EndpointContract>(
  contract: Contract,
  ...[input]: InputArgument<Contract>
): Promise<SuccessOf<Contract>> {
  const answered = await attempt(contract, input);
  if (!answered.ok) throw answered.error;
  return answered.value;
}

/**
 * Every item of the paged list `contract` describes: each page at the largest size, from
 * the first to the last. Throws the first failure, as `callApi` does.
 */
export async function everyPage<Contract extends EndpointContract>(
  contract: Contract,
  ...[input]: InputArgument<Contract>
): Promise<ItemOf<Contract>[]> {
  const answered = await everyPageOf(contract, input, (paged) => attempt(contract, paged));
  if (!answered.ok) throw answered.error;
  return answered.value;
}

/**
 * The `current` of `failure` when it is a version conflict of a call of `contract` whose
 * entity matched the contract's schema; otherwise `null`.
 */
export function conflictCurrent<Contract extends EndpointContract>(
  contract: Contract,
  failure: unknown,
): ConflictOf<Contract> | null {
  if (
    !(failure instanceof ApiFailure) ||
    failure.contract !== contract ||
    failure.code !== "version_conflict" ||
    failure.current === undefined
  ) {
    return null;
  }
  // `answerOf` parsed it with this contract's entity schema.
  return failure.current as ConflictOf<Contract>;
}
