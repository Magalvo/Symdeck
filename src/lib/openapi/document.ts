import { z } from "zod";
import { createDocument } from "zod-openapi";

import { PRODUCT_NAME } from "@/lib/product-name";
import {
  PROBLEM_CATALOGUE,
  PROBLEM_CONTENT_TYPE,
  type ProblemCatalogueEntry,
  problemSchema,
} from "@/lib/schemas/problem";
import { SESSION_COOKIE_NAMES } from "@/lib/session-cookie";
import { OPANEL_VERSION } from "@/lib/version";

import { type EndpointContract, requiresSession, type ResponseContract } from "./contract";
import { contracts } from "./contracts";
import {
  codesNamedIn,
  isProblemCode,
  operationName,
  operationResponses,
  tokenMayCall,
} from "./declared-problems";

type OpenApiDocument = ReturnType<typeof createDocument>;
type Paths = NonNullable<Parameters<typeof createDocument>[0]["paths"]>;
type PathItem = NonNullable<Paths[string]>;
type Operation = NonNullable<PathItem["get"]>;

type Responses = NonNullable<Operation["responses"]>;
type StatusCode = `${1 | 2 | 3 | 4 | 5}${string}`;

/** Every `429` says how long to wait (WS-083). */
const RETRY_AFTER = z.object({
  "Retry-After": z.int().min(1).meta({ description: "Whole seconds to wait before trying again." }),
});

/**
 * How a person's browser authenticates (canonical doc 0004, section 7), and how an agent
 * does: its API token, as a bearer token (WS-072, declared by WS-075).
 */
const SESSION_COOKIE_SCHEME = "sessionCookie";
const BEARER_SCHEME = "bearerAuth";
const [SESSION_COOKIE, SECURE_SESSION_COOKIE] = SESSION_COOKIE_NAMES;

/** One conflict schema per entity schema, so each is registered under its name only once. */
const conflictSchemas = new WeakMap<z.ZodType, z.ZodType>();

/** `Problem` with `code: "version_conflict"` and the entity as `current` (WS-027). */
function versionConflictSchema(entity: z.ZodType): z.ZodType {
  const known = conflictSchemas.get(entity);
  if (known) return known;

  const id = entity.meta()?.id;
  if (id === undefined) {
    throw new Error("A version conflict needs an entity schema with an id: add .meta({ id }).");
  }
  const schema = problemSchema
    .extend({ code: z.literal("version_conflict"), current: entity })
    .meta({ id: `${id}VersionConflict` });
  conflictSchemas.set(entity, schema);
  return schema;
}

/**
 * A listed response's description: one line per **Problem code**, its catalogue
 * documentation (WT-19 decision 3). Refuses a code the catalogue lacks, one whose catalogue
 * status is not the status it is listed under, and a code listed twice.
 */
function describeCodes(codes: readonly string[], where: string, status: string): string {
  const seen = new Set<string>();
  const lines = codes.map((code) => {
    if (!isProblemCode(code)) {
      throw new Error(`${where} lists \`${code}\`, which is not in the Problem catalogue.`);
    }
    const entry: ProblemCatalogueEntry = PROBLEM_CATALOGUE[code];
    if (String(entry.status) !== status) {
      throw new Error(
        `${where} lists \`${code}\` under ${status}, ` +
          `but its catalogue status is ${String(entry.status)}.`,
      );
    }
    if (seen.has(code)) throw new Error(`${where} ${status} lists \`${code}\` twice.`);
    seen.add(code);
    return `- \`${code}\`: ${entry.documentation}`;
  });
  return lines.join("\n");
}

/** A prose problem response may name one code; more must be listed (WS-165). */
function checkProse(description: string, where: string, status: string): void {
  const named = codesNamedIn(description);
  if (named.length > 1) {
    const codes = named.map((code) => `\`${code}\``).join(", ");
    throw new Error(
      `${where} ${status} names ${codes} in prose: list them as \`problems\` (WS-165).`,
    );
  }
}

/**
 * A response's description: a code-listed one and a version conflict (`version_conflict`
 * first) are built from the catalogue (WS-165); the others keep their prose.
 */
function descriptionOf(response: ResponseContract, where: string, status: string): string {
  if ("problems" in response) return describeCodes(response.problems, where, status);
  if ("conflictOf" in response) {
    if (response.otherCodes.includes("version_conflict")) {
      throw new Error(
        `${where} ${status} lists \`version_conflict\` among its other codes: ` +
          "a version conflict always answers it.",
      );
    }
    return describeCodes(["version_conflict", ...response.otherCodes], where, status);
  }
  if ("problem" in response) checkProse(response.description, where, status);
  return response.description;
}

function toResponse(
  response: ResponseContract,
  where: string,
  status: string,
): Responses[StatusCode] {
  const documented = toBody(response, descriptionOf(response, where, status));
  return status === "429" ? { ...documented, headers: RETRY_AFTER } : documented;
}

function binaryContent(types: readonly string[]) {
  return Object.fromEntries(
    types.map((type) => [type, { schema: z.string().meta({ format: "binary" }) }]),
  );
}

function toBody(response: ResponseContract, description: string): Responses[StatusCode] {
  if ("noContent" in response) {
    return { description };
  }
  if ("binary" in response) return { description, content: binaryContent(response.binary.options) };
  if ("eventStream" in response) {
    return { description, content: { "text/event-stream": { schema: response.eventStream } } };
  }
  if ("conflictOf" in response) {
    const conflict = versionConflictSchema(response.conflictOf);
    // anyOf, not oneOf: a version conflict is a Problem too (WS-083).
    return {
      description,
      content: {
        [PROBLEM_CONTENT_TYPE]: {
          schema: response.otherCodes.length === 0 ? conflict : z.union([conflict, problemSchema]),
        },
      },
    };
  }
  return {
    description,
    content:
      "schema" in response
        ? { "application/json": { schema: response.schema } }
        : { [PROBLEM_CONTENT_TYPE]: { schema: problemSchema } },
  };
}

function toOperation(contract: EndpointContract): Operation {
  const isPublic = contract.access.kind === "public";
  const sessionOnly = requiresSession(contract.access);
  const byToken = tokenMayCall(contract);
  const operation = operationName(contract);
  const responses: Responses = {};
  // The same responses `route()` checks problems against (WS-232).
  for (const [status, response] of Object.entries(operationResponses(contract))) {
    responses[status as StatusCode] = toResponse(response, operation, status);
  }

  const { params, query, body, binary } = contract.request ?? {};
  const permission = contract.access.kind === "permission" ? contract.access.permission : undefined;
  const description = [
    contract.description,
    permission === undefined ? undefined : `Requires the \`${permission}\` permission.`,
    sessionOnly ? "Not available to API tokens." : undefined,
  ]
    .filter((part) => part !== undefined)
    .join("\n\n");

  return {
    summary: contract.summary,
    ...(description === "" ? {} : { description }),
    // Agent authors (WT-05) need to know which permission or scope an operation needs.
    ...(permission === undefined ? {} : { "x-opanel-permission": permission }),
    // An empty list means "no credentials required" for this operation.
    // Either credential, except on operations that require a human session.
    security: isPublic
      ? []
      : byToken
        ? [{ [SESSION_COOKIE_SCHEME]: [] }, { [BEARER_SCHEME]: [] }]
        : [{ [SESSION_COOKIE_SCHEME]: [] }],
    ...(params === undefined && query === undefined
      ? {}
      : {
          requestParams: {
            ...(params === undefined ? {} : { path: params }),
            ...(query === undefined ? {} : { query }),
          },
        }),
    ...(binary !== undefined
      ? { requestBody: { required: true, content: binaryContent(binary.mediaType.options) } }
      : body === undefined
        ? {}
        : { requestBody: { required: true, content: { "application/json": { schema: body } } } }),
    responses,
  };
}

/** Builds the OpenAPI 3.1 description of the API from the endpoint contracts. */
export function buildOpenApiDocument(
  endpoints: readonly EndpointContract[] = contracts,
): OpenApiDocument {
  const paths: Paths = {};
  for (const contract of endpoints) {
    const item: PathItem = paths[contract.path] ?? {};
    item[contract.method] = toOperation(contract);
    paths[contract.path] = item;
  }

  return createDocument({
    openapi: "3.1.0",
    info: {
      title: `${PRODUCT_NAME} API`,
      version: OPANEL_VERSION,
      description:
        `${PRODUCT_NAME} is an open-source project management tool for human teams and AI agents. ` +
        "Agent authors: see docs/agents.md in the repository.",
      license: { name: "MIT", identifier: "MIT" },
    },
    servers: [{ url: "/" }],
    paths,
    components: {
      securitySchemes: {
        [SESSION_COOKIE_SCHEME]: {
          type: "apiKey",
          in: "cookie",
          name: SESSION_COOKIE,
          description:
            `The session cookie set by \`POST /api/v1/auth/sign-in\`. When ${PRODUCT_NAME} is served ` +
            `over https the cookie is named \`${SECURE_SESSION_COOKIE}\`.`,
        },
        [BEARER_SCHEME]: {
          type: "http",
          scheme: "bearer",
          description:
            "An agent's API token, `opk_…`, created by an Admin (canonical doc 0001 section 4). " +
            "It reaches what the agent's scopes and projects allow.",
        },
      },
    },
  });
}
