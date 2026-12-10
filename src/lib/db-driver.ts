import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { Pool } from "pg";

/**
 * Driver factory behind db.ts. Call sites consume the Neon `Sql` interface
 * (tagged templates, `sql(text, params)`, and `sql.transaction([...])`), so
 * both backends are shaped to it:
 *
 * - "neon": the existing @neondatabase/serverless HTTP client, unchanged.
 * - "pg": node-postgres against a plain PostgreSQL server (an Oracle Cloud VM
 *   running PgBouncer in transaction mode). Queries are issued as unnamed
 *   `pool.query(text, params)` calls, so no server-side prepared statements
 *   are ever created and transaction pooling stays safe.
 *
 * Selection: DB_DRIVER ("neon" | "pg") wins when set; otherwise a URL whose
 * host is neon.tech (or a subdomain) uses Neon and anything else uses pg.
 * Unparseable URLs keep the historical Neon behavior.
 */

export type Sql = NeonQueryFunction<false, false>;
export type DatabaseDriver = "neon" | "pg";

export function databaseDriverFor(url: string): DatabaseDriver {
  const forced = process.env.DB_DRIVER?.trim().toLowerCase();
  if (forced === "neon" || forced === "pg") return forced;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === "neon.tech" || host.endsWith(".neon.tech")) return "neon";
  } catch {
    return "neon";
  }
  return "pg";
}

// TLS for the pg driver. An explicit DB_SSL always wins over the URL:
// "0"/"false"/"disable" forces plaintext, "no-verify" encrypts without
// certificate verification, any other value requires TLS with verification.
// Without DB_SSL, sslmode=require / verify-ca / verify-full in the URL asks
// for verified TLS; other modes stay plaintext.
function pgSsl(url: string): { rejectUnauthorized: boolean } | undefined {
  const env = process.env.DB_SSL?.trim().toLowerCase();
  if (env) {
    if (env === "0" || env === "false" || env === "disable" || env === "off") return undefined;
    if (env === "no-verify") return { rejectUnauthorized: false };
    return { rejectUnauthorized: true };
  }
  try {
    const mode = new URL(url).searchParams.get("sslmode")?.toLowerCase();
    if (mode === "require" || mode === "verify-ca" || mode === "verify-full") {
      return { rejectUnauthorized: true };
    }
  } catch {
    // Fall through with no TLS opinion.
  }
  return undefined;
}

// pg applies its own (different) sslmode semantics when the parameter is left
// in the connection string, so strip it and let the explicit `ssl` option
// computed above be the only TLS input.
function pgConnectionString(url: string): string {
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has("sslmode")) return url;
    parsed.searchParams.delete("sslmode");
    return parsed.toString();
  } catch {
    return url;
  }
}

type Statement = { text: string; params: unknown[] };

// Mirrors the two call shapes call sites use: a tagged template, whose
// interpolated values become $1..$n in order, or a prepared statement string
// whose params arrive as the single array argument. A nested query object
// interpolated into a template is inlined with its parameters renumbered,
// matching Neon's fragment composition.
function toStatement(input: TemplateStringsArray | string, values: unknown[]): Statement {
  if (typeof input === "string") return { text: input, params: (values[0] ?? []) as unknown[] };
  let text = input[0] ?? "";
  const params: unknown[] = [];
  values.forEach((value, index) => {
    if (value instanceof PgQuery) {
      const offset = params.length;
      text += value.text.replace(/\$(\d+)/g, (_match, n) => `$${Number(n) + offset}`);
      params.push(...value.params);
    } else {
      params.push(value);
      text += `$${params.length}`;
    }
    text += input[index + 1] ?? "";
  });
  return { text, params };
}

function statementOf(query: unknown): Statement {
  if (query instanceof PgQuery) return { text: query.text, params: query.params };
  const candidate = query as Partial<Statement> | null;
  if (candidate && typeof candidate.text === "string" && Array.isArray(candidate.params)) {
    return { text: candidate.text, params: candidate.params };
  }
  throw new Error("sql.transaction received a query it cannot read");
}

/**
 * A lazy query in Neon's shape: building it runs nothing. The first await
 * executes it once through the standalone executor and caches the result;
 * sql.transaction reads text/params off it and runs it inside the
 * transaction instead.
 */
class PgQuery {
  readonly text: string;
  readonly params: unknown[];
  #execute: (statement: Statement) => Promise<unknown[]>;
  #result: Promise<unknown[]> | undefined;

  constructor(statement: Statement, execute: (statement: Statement) => Promise<unknown[]>) {
    this.text = statement.text;
    this.params = statement.params;
    this.#execute = execute;
  }

  #run(): Promise<unknown[]> {
    this.#result ??= this.#execute({ text: this.text, params: this.params });
    return this.#result;
  }

  then<TResult1 = unknown[], TResult2 = never>(
    onFulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
    onRejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.#run().then(onFulfilled, onRejected);
  }

  catch<TResult = never>(
    onRejected?: ((reason: unknown) => TResult | PromiseLike<TResult>) | null,
  ): Promise<unknown[] | TResult> {
    return this.#run().catch(onRejected);
  }

  finally(onFinally?: (() => void) | null): Promise<unknown[]> {
    return this.#run().finally(onFinally);
  }
}

function abortRejection(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    const fail = () => reject(signal.reason ?? new Error("The operation was aborted"));
    if (signal.aborted) fail();
    else signal.addEventListener("abort", fail, { once: true });
  });
}

function createPgSql(getPool: () => Promise<Pool>, signal?: AbortSignal): Sql {
  const executeStandalone = async (statement: Statement): Promise<unknown[]> => {
    const pool = await getPool();
    const run = pool.query(statement.text, statement.params).then(result => result.rows as unknown[]);
    // The readiness probe bounds its wait with an AbortSignal; pg has no
    // per-query signal, so race it. The probe categorizes by signal.aborted,
    // and its throwaway pool is closed right after, which ends the query.
    return signal ? Promise.race([run, abortRejection(signal)]) : run;
  };

  const sql = (input: TemplateStringsArray | string, ...values: unknown[]) =>
    new PgQuery(toStatement(input, values), executeStandalone);

  sql.transaction = async (
    queries:
      | PgQuery[]
      | ((client: typeof sql) => PgQuery[]),
  ): Promise<unknown[][]> => {
    const statements = (typeof queries === "function" ? queries(sql) : queries).map(statementOf);
    const pool = await getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const results: unknown[][] = [];
      for (const statement of statements) {
        results.push((await client.query(statement.text, statement.params)).rows as unknown[]);
      }
      await client.query("COMMIT");
      return results;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  };

  return sql as unknown as Sql;
}

export type DatabaseClient = { sql: Sql; close: () => Promise<void> };

/**
 * Build a client for one database URL. `signal` only bounds the readiness
 * probe: Neon receives it as fetch options (the exact call the probe has
 * always made) and pg races standalone queries against it. The pg Pool is
 * created lazily on first use and shared by every query from this client;
 * close() ends it (a no-op for Neon, whose client is stateless HTTP).
 */
export function createDatabaseClient(url: string, options?: { signal?: AbortSignal }): DatabaseClient {
  if (databaseDriverFor(url) === "neon") {
    const sql = options?.signal
      ? neon(url, { fetchOptions: { signal: options.signal, cache: "no-store" } })
      : neon(url);
    return { sql, close: async () => undefined };
  }

  let poolPromise: Promise<Pool> | undefined;
  const getPool = () =>
    (poolPromise ??= (async () => {
      const { Pool: PoolCtor } = await import("pg");
      const pool = new PoolCtor({
        connectionString: pgConnectionString(url),
        max: 5,
        connectionTimeoutMillis: 10_000,
        ssl: pgSsl(url),
      });
      // An idle client error must not take the process down as an unhandled
      // EventEmitter error; the next query surfaces real failures itself.
      pool.on("error", () => console.warn("Database pool client error"));
      return pool;
    })());

  return {
    sql: createPgSql(getPool, options?.signal),
    close: async () => {
      if (poolPromise) await (await poolPromise).end().catch(() => undefined);
    },
  };
}
