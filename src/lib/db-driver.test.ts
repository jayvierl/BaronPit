import { afterEach, beforeEach, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => {
  type Call = { text: string; params?: unknown[] };
  const state = { failOn: "", pools: [] as FakePool[] };

  class FakeClient {
    queries: Call[] = [];
    released = false;
    async query(text: string, params?: unknown[]) {
      this.queries.push({ text, params });
      if (text === state.failOn) throw Object.assign(new Error("fixture failure"), { code: "XX000" });
      return { rows: [{ text }] };
    }
    release() {
      this.released = true;
    }
  }

  class FakePool {
    config: Record<string, unknown>;
    queries: Call[] = [];
    clients: FakeClient[] = [];
    ended = false;
    constructor(config: Record<string, unknown>) {
      this.config = config;
      state.pools.push(this);
    }
    on() {
      return this;
    }
    async query(text: string, params?: unknown[]) {
      this.queries.push({ text, params });
      if (text === state.failOn) throw Object.assign(new Error("fixture failure"), { code: "XX000" });
      return { rows: [{ text }] };
    }
    async connect() {
      const client = new FakeClient();
      this.clients.push(client);
      return client;
    }
    async end() {
      this.ended = true;
    }
  }

  return { state, FakePool };
});
vi.mock("pg", () => ({ Pool: harness.FakePool }));

import { createDatabaseClient, databaseDriverFor } from "./db-driver";

const PG_URL = "postgresql://app:secret@db.example.com:6432/baronpit";

beforeEach(() => {
  harness.state.pools.length = 0;
  harness.state.failOn = "";
});
afterEach(() => {
  vi.unstubAllEnvs();
});

it("selects neon for neon.tech hosts, pg elsewhere, and honors DB_DRIVER", () => {
  expect(databaseDriverFor("postgresql://u:p@ep-cool-123.us-east-2.aws.neon.tech/db")).toBe("neon");
  expect(databaseDriverFor("postgresql://u:p@neon.tech/db")).toBe("neon");
  expect(databaseDriverFor(PG_URL)).toBe("pg");
  expect(databaseDriverFor("postgresql://u:p@localhost:5432/db")).toBe("pg");
  vi.stubEnv("DB_DRIVER", "pg");
  expect(databaseDriverFor("postgresql://u:p@ep-cool-123.us-east-2.aws.neon.tech/db")).toBe("pg");
  vi.stubEnv("DB_DRIVER", "neon");
  expect(databaseDriverFor(PG_URL)).toBe("neon");
});

it("builds the pool lazily with the PgBouncer-safe settings and verified TLS for sslmode=require", async () => {
  const { sql, close } = createDatabaseClient(`${PG_URL}?sslmode=require`);
  const pending = sql`SELECT ${1}`;
  expect(harness.state.pools).toHaveLength(0);
  await pending;
  expect(harness.state.pools).toHaveLength(1);
  const pool = harness.state.pools[0];
  expect(pool.config.max).toBe(5);
  expect(pool.config.connectionTimeoutMillis).toBe(10_000);
  expect(pool.config.ssl).toEqual({ rejectUnauthorized: true });
  expect(String(pool.config.connectionString)).not.toContain("sslmode");
  await close();
  expect(pool.ended).toBe(true);
});

it("converts templates to $n parameters and caches a query's single execution", async () => {
  const { sql } = createDatabaseClient(PG_URL);
  const query = sql`SELECT * FROM wp_posts WHERE id=${7} AND kind=${"text"}`;
  const first = await query;
  const second = await query;
  const pool = harness.state.pools[0];
  expect(pool.queries).toEqual([{ text: "SELECT * FROM wp_posts WHERE id=$1 AND kind=$2", params: [7, "text"] }]);
  expect(first).toEqual([{ text: "SELECT * FROM wp_posts WHERE id=$1 AND kind=$2" }]);
  expect(second).toBe(first);
});

it("passes prepared statement strings and their params through untouched", async () => {
  const { sql } = createDatabaseClient(PG_URL);
  await sql("SELECT * FROM wp_users WHERE email=$1", ["a@example.com"]);
  expect(harness.state.pools[0].queries).toEqual([
    { text: "SELECT * FROM wp_users WHERE email=$1", params: ["a@example.com"] },
  ]);
});

it("inlines a nested query fragment with renumbered parameters", async () => {
  const { sql } = createDatabaseClient(PG_URL);
  const fragment = sql`room_id=${3}`;
  await sql`SELECT * FROM wp_posts WHERE ${fragment} AND author_id=${9}`;
  expect(harness.state.pools[0].queries).toEqual([
    { text: "SELECT * FROM wp_posts WHERE room_id=$1 AND author_id=$2", params: [3, 9] },
  ]);
});

it("runs a transaction's statements in order on one client and returns rows per statement", async () => {
  const { sql } = createDatabaseClient(PG_URL);
  const results = await sql.transaction([sql`INSERT INTO a VALUES (${1})`, sql`SELECT ${2}`]);
  const pool = harness.state.pools[0];
  expect(pool.clients).toHaveLength(1);
  const client = pool.clients[0];
  expect(client.queries.map(call => call.text)).toEqual(["BEGIN", "INSERT INTO a VALUES ($1)", "SELECT $1", "COMMIT"]);
  expect(client.queries[1].params).toEqual([1]);
  expect(results).toEqual([[{ text: "INSERT INTO a VALUES ($1)" }], [{ text: "SELECT $1" }]]);
  expect(client.released).toBe(true);
  expect(pool.queries).toHaveLength(0);
});

it("rolls a failed transaction back and still releases the client", async () => {
  const { sql } = createDatabaseClient(PG_URL);
  harness.state.failOn = "SELECT $1";
  await expect(sql.transaction([sql`SELECT ${1}`, sql`SELECT ${2}`])).rejects.toMatchObject({ code: "XX000" });
  const client = harness.state.pools[0].clients[0];
  expect(client.queries.map(call => call.text)).toEqual(["BEGIN", "SELECT $1", "ROLLBACK"]);
  expect(client.released).toBe(true);
});

it("accepts the function form of transaction, handing it the same client", async () => {
  const { sql } = createDatabaseClient(PG_URL);
  const results = await sql.transaction(client => [client`SELECT ${5}`]);
  expect(results).toEqual([[{ text: "SELECT $1" }]]);
  expect(harness.state.pools[0].clients[0].queries.map(call => call.text)).toEqual(["BEGIN", "SELECT $1", "COMMIT"]);
});
