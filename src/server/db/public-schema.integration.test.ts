import { readFileSync } from "node:fs";
import path from "node:path";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getEnv } from "@/server/env";

import { getDb } from "./client";
import { MIGRATIONS_FOLDER, runMigrations } from "./migrate";
import * as schema from "./schema";
import { assertTestDatabaseUrl, runtimeTestUrl } from "./testing";

/**
 * `CREATE` on schema `public` (WS-246, B13): whatever PostgreSQL granted `PUBLIC` before the
 * migrations, the runtime role cannot create there afterwards, and the migrating role can.
 * A scratch database stands in for an install on PostgreSQL before 15, where `PUBLIC` holds
 * `CREATE` on `public`.
 */
const REVOKE_MIGRATION = path.join(MIGRATIONS_FOLDER, "0035_revoke_create_on_public.sql");

function withDatabase(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

const workerUrl = getEnv().DATABASE_URL;
const scratchName = `${new URL(workerUrl).pathname.slice(1, -"_test".length)}_public_test`;
const scratchUrl = withDatabase(workerUrl, scratchName);

let server: postgres.Sql;
let owner: postgres.Sql;
let app: postgres.Sql;

async function codeOf(statement: Promise<unknown>): Promise<string | undefined> {
  try {
    await statement;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

async function publicAcl(sql: postgres.Sql): Promise<string | null> {
  const [row] = await sql<{ acl: string | null }[]>`
    select nspacl::text as acl from pg_namespace where nspname = 'public'`;
  return row?.acl ?? null;
}

beforeAll(async () => {
  assertTestDatabaseUrl(scratchUrl);
  server = postgres(withDatabase(workerUrl, "postgres"), { onnotice: () => undefined, max: 1 });
  await server`drop database if exists ${server(scratchName)}`;
  await server`create database ${server(scratchName)}`;

  owner = postgres(scratchUrl, { onnotice: () => undefined, max: 1 });
  // PostgreSQL before 15: every role may create in `public`.
  await owner`grant create on schema public to public`;
  await runMigrations(drizzle({ client: owner, schema }));

  app = postgres(runtimeTestUrl(scratchUrl), { onnotice: () => undefined, max: 1 });
}, 120_000);

afterAll(async () => {
  await app.end();
  await owner.end();
  await server`drop database if exists ${server(scratchName)}`;
  await server.end();
});

describe("CREATE on public after migrating, where PUBLIC held it before (WS-246)", () => {
  it("is refused to the runtime role", async () => {
    expect(await codeOf(app`create table smuggled (id integer)`)).toBe("42501");
  });

  it("stays with the migrating role, which creates and alters a table", async () => {
    await owner`create table owner_made (id integer)`;
    await owner`alter table owner_made add column name text`;
    await owner`drop table owner_made`;
  });
});

describe("the revoking migration run again (WS-246)", () => {
  it("changes nothing where CREATE is not granted", async () => {
    const statement = readFileSync(REVOKE_MIGRATION, "utf8");
    const before = await publicAcl(getDb().$client);

    await getDb().$client.unsafe(statement);

    expect(await publicAcl(getDb().$client)).toBe(before);
    expect(before).not.toMatch(/(^|[{,])=[A-Za-z]*C/);
  });
});
