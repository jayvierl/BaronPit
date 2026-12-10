import { profilePhotoSchema } from "./profile-photo-schema";
import { submissionSchema } from "./submission-schema";
import { communityObjectiveSchema } from "./community-objective-schema";
import { DAILY_CALL_LAUNCH_KEY, dailyCallSchema } from "./daily-call-schema";
import { APP_NAME } from "./brand";
import { PATCH_PUBLISHER } from "./patch-notes";
import { spotlightSchema } from "./spotlight-schema";
import { decisionSchema } from "./decision-schema";
import { moderationDecisionsSchema } from "./moderation-decisions-schema";
import { quoteSchema } from "./quote-schema";
import { librarySchema } from "./discussion-library-schema";
import { reviewHourSchema } from "./review-hour-schema";
import { duoFitSchema } from "./duo-fit-schema";
import { pilotSchema } from "./pilot-schema";
import { duoExtraSchema } from "./duo-extra-schema";
import { ownershipSchema } from "./riot-ownership-schema";
import { authSchemaSql } from "./auth-schema";
import { caseSchema } from "./case-schema";
import { duoSchema } from "./duo-schema";
import { createDatabaseClient, type Sql } from "./db-driver";

/**
 * Data layer for Postgres with lazy schema initialization. The driver
 * factory in db-driver.ts serves the Neon-shaped Sql interface from either
 * Neon or a plain PostgreSQL server, chosen per database URL.
 * Each player has one replaceable cache of up to 100 recent matches. Durable
 * rank history holds only daily queue observations from successful refreshes.
 */
// Keep the deployed pre-generation bundle from replaying old DDL during a rolling release.
const LEGACY_SCHEMA_REVISION = "baron-profile-avatar-20261126-1";
const SCHEMA_GENERATION = 13;
let client: Sql | undefined;
let ready: Promise<void> | undefined;

const READINESS_INTERVAL_MS = 15_000;
const COMMUNITY_READ_TABLES = [
  "wp_users", "wp_rooms", "wp_posts", "wp_comments", "wp_decisions", "wp_review_hour_hosts", "wp_daily_calls",
  "wp_blocks", "wp_mutes", "wp_links", "wp_players", "wp_quote_posts", "wp_reactions", "wp_poll_votes", "wp_guest_poll_votes",
];
const READINESS_SQL_STATES = {
  "22P02": "schema", "3F000": "schema", "42P01": "schema", "42703": "schema", "42883": "schema",
  "28000": "access", "28P01": "access", "42501": "access",
  "08000": "connectivity", "08001": "connectivity", "08003": "connectivity", "08004": "connectivity",
  "08006": "connectivity", "57P01": "connectivity", "57P03": "connectivity", "57014": "connectivity",
  "53300": "rate_limit", "53400": "quota",
} as const;
let readiness: { url: string; expiresAt: number; result: Promise<boolean> } | undefined;

// The production database must never be migrated from a review deployment.
function databaseUrl() {
  return process.env.VERCEL_ENV === "preview" ? process.env.WARD_PREVIEW_DATABASE_URL : process.env.DATABASE_URL;
}
export function dbAvailable(): boolean {
  return Boolean(databaseUrl());
}

function readinessFailure(error: unknown, timedOut: boolean) {
  if (timedOut) return { category: "connectivity", reason: "timeout" };
  if (error instanceof Error) {
    const { code, sourceError } = error as Error & { code?: unknown; sourceError?: unknown };
    const sqlState = typeof code === "string" && Object.hasOwn(READINESS_SQL_STATES, code)
      ? code as keyof typeof READINESS_SQL_STATES : null;
    // Neon 0.x puts non-400 HTTP statuses into this SDK-owned prefix. Never log the message or provider body.
    const status = error.name === "NeonDbError" && /^Server error \(HTTP status (401|402|403|408|423|429|500|502|503|504)\):/.exec(error.message)?.[1];
    if (error.name === "NeonDbError" && /\b(?:exceeded (?:the )?data transfer quota|data transfer quota (?:has been )?exceeded)\b/i.test(error.message)) {
      return { category: "quota", reason: "data_transfer", ...(sqlState && { sqlState }), ...(status && { httpStatus: Number(status) }) };
    }
    if (sqlState) return { category: READINESS_SQL_STATES[sqlState], sqlState };
    if (sourceError) return { category: "connectivity" };
    if (status) {
      const categories = { "401": "access", "402": "billing_or_quota", "403": "access", "423": "provider_locked", "429": "rate_limit" };
      const category = categories[status as keyof typeof categories] ?? "connectivity";
      return { category, httpStatus: Number(status) };
    }
  }
  return { category: "unknown" };
}

async function probeCommunityStorage(url: string): Promise<boolean> {
  const signal = AbortSignal.timeout(4_000);
  // Call the raw SQL client so a probe can never migrate or seed the database.
  const probe = createDatabaseClient(url, { signal });
  const sql = probe.sql;
  try {
    const [result] = await sql`WITH dependencies AS (
      SELECT pg_catalog.to_regclass(name) AS relation FROM unnest(${COMMUNITY_READ_TABLES}::text[]) AS names(name)
    ) SELECT (SELECT value::bigint >= ${SCHEMA_GENERATION} FROM wp_meta WHERE key='schema_generation') IS TRUE AS current,
      bool_and(relation IS NOT NULL) AS complete,
      bool_and(pg_catalog.has_table_privilege(relation,'SELECT')) AS readable FROM dependencies`;
    if (result?.current === true && result.complete === true && result.readable === true) return true;
    console.warn("Community database readiness unavailable", { category: result?.current && result.complete ? "access" : "schema" });
  } catch (error) {
    console.warn("Community database readiness unavailable", readinessFailure(error, signal.aborted));
  } finally {
    // A pg probe holds a throwaway pool; ending it also stops a query the
    // abort race already gave up on. Neon's client is stateless, so this is
    // a no-op there. Never let cleanup delay or fail the probe's answer.
    void probe.close().catch(() => undefined);
  }
  return false;
}

/** Read-only readiness. Each warm instance shares one bounded database check. */
export function dbReady(): Promise<boolean> {
  const url = databaseUrl();
  if (!url) return Promise.resolve(false);
  const now = Date.now();
  if (!readiness || readiness.url !== url || readiness.expiresAt <= now) {
    readiness = { url, expiresAt: now + READINESS_INTERVAL_MS, result: probeCommunityStorage(url) };
  }
  return readiness.result;
}

export async function getSql(): Promise<Sql> {
  const url = databaseUrl();
  if (!url) throw new Error("Community storage is unavailable");
  client ??= createDatabaseClient(url).sql;
  ready ??= initialize(client).catch(error => { ready = undefined; throw error; });
  await ready;
  return client;
}

function readSchemaGeneration(sql: Sql) {
  return sql`SELECT g.value::bigint AS generation, EXISTS (
    SELECT 1 FROM wp_meta WHERE key=${DAILY_CALL_LAUNCH_KEY}
  ) AS daily_call_launched FROM wp_meta g WHERE g.key='schema_generation'`;
}

async function maybeSeedDailyCall(sql: Sql, generation: number, launched = false) {
  if (generation !== SCHEMA_GENERATION || launched || process.env.VERCEL_ENV !== "production") return;
  try {
    const { seedFirstDailyCall } = await import("./daily-call");
    await seedFirstDailyCall(sql, generation);
  } catch {
    console.warn("Daily Call launch publication did not finish. The scheduled job will retry.");
  }
}

async function initialize(sql: Sql) {
  try {
    const [schema] = await readSchemaGeneration(sql);
    const generation = Number(schema?.generation);
    if (generation >= SCHEMA_GENERATION) {
      await maybeSeedDailyCall(sql, generation, schema.daily_call_launched === true);
      return;
    }
  } catch (error) {
    // An empty database has no metadata table. Other errors require a retry.
    if ((error as {code?: string}).code !== "42P01") throw error;
  }
  try {
    await sql.transaction(schemaStatements(sql, true));
  } catch (error) {
    // Another cold start finished while this request waited for the migration lock.
    if ((error as {code?: string}).code !== "BP001") throw error;
    if (process.env.VERCEL_ENV === "production") {
      const [schema] = await readSchemaGeneration(sql);
      await maybeSeedDailyCall(sql, Number(schema?.generation), schema?.daily_call_launched === true);
    }
    return;
  }
  await maybeSeedDailyCall(sql, SCHEMA_GENERATION);
}

export async function q(
  strings: TemplateStringsArray,
  ...values: unknown[]
): Promise<Record<string, unknown>[]> {
  const sql = await getSql();
  return (await sql(strings, ...values)) as Record<string, unknown>[];
}

/** Use for prepared SQL assembled exclusively from source-controlled query fragments. */
export async function queryRows(statement: string, values: unknown[]): Promise<Record<string, unknown>[]> {
  const sql = await getSql();
  return (await sql(statement, values)) as Record<string, unknown>[];
}

// One ordered transaction keeps foreign-key dependencies and concurrent cold starts safe.
export function schemaStatements(sql: Sql, checkAfterLock = false) {
  return [
    sql`SELECT pg_advisory_xact_lock(hashtext('wp_schema_init'))`,
    sql`CREATE TABLE IF NOT EXISTS wp_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    )`,
    // Neon's HTTP transaction is submitted as a batch. End it before any DDL if
    // another worker is already at this generation or a newer one.
    ...(checkAfterLock ? [sql(`DO $guard$ BEGIN
      IF EXISTS (SELECT 1 FROM wp_meta WHERE key='schema_generation' AND value::bigint >= ${SCHEMA_GENERATION}) THEN
        RAISE EXCEPTION 'Schema already applied' USING ERRCODE='BP001';
      END IF;
    END $guard$`, [])] : []),
    sql`CREATE TABLE IF NOT EXISTS wp_users (
    id SERIAL PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    avatar_hue INT NOT NULL DEFAULT 140,
    bio TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    banned_until TIMESTAMPTZ,
    strike_count INT NOT NULL DEFAULT 0
  )`,
    sql`ALTER TABLE wp_users ADD COLUMN IF NOT EXISTS avatar_ref jsonb,
      ADD COLUMN IF NOT EXISTS profile_version integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS profile_link text`,
    sql`CREATE INDEX IF NOT EXISTS wp_users_display_prefix_idx ON wp_users (lower(display_name) text_pattern_ops)`,
    sql`CREATE TABLE IF NOT EXISTS wp_magic_links (
    id SERIAL PRIMARY KEY,
    email TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_sessions (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  // Replaceable recent-form cache.
    sql`CREATE TABLE IF NOT EXISTS wp_players (
    puuid TEXT PRIMARY KEY,
    platform TEXT NOT NULL,
    game_name TEXT NOT NULL,
    tag_line TEXT NOT NULL,
    summoner_level INT NOT NULL DEFAULT 0,
    profile_icon INT NOT NULL DEFAULT 0,
    rank_tier TEXT, rank_div TEXT, rank_lp INT,
    rank_wins INT, rank_losses INT,
    snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
    sql`CREATE INDEX IF NOT EXISTS wp_players_name_idx ON wp_players (lower(game_name), lower(tag_line), platform)`,
    sql`CREATE INDEX IF NOT EXISTS wp_players_name_prefix_idx ON wp_players (lower(game_name) text_pattern_ops)`,
    sql`CREATE INDEX IF NOT EXISTS wp_players_fetched_at_idx ON wp_players (fetched_at)`,
    sql`CREATE TABLE IF NOT EXISTS wp_rank_history (
      puuid TEXT NOT NULL REFERENCES wp_players(puuid) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      queue TEXT NOT NULL CHECK (queue IN ('RANKED_SOLO_5x5', 'RANKED_FLEX_SR')),
      observed_day DATE NOT NULL,
      tier TEXT NOT NULL CHECK (tier IN ('IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER')),
      division TEXT NOT NULL CHECK (division IN ('I', 'II', 'III', 'IV')),
      lp BIGINT NOT NULL,
      wins BIGINT NOT NULL CHECK (wins >= 0),
      losses BIGINT NOT NULL CHECK (losses >= 0),
      captured_at TIMESTAMPTZ NOT NULL,
      PRIMARY KEY (puuid, queue, observed_day),
      CHECK (observed_day = (captured_at AT TIME ZONE 'UTC')::date)
    )`,
  // Account <-> Riot player links. verified flips on proven ownership (icon challenge or RSO).
    sql`CREATE TABLE IF NOT EXISTS wp_links (
    user_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    puuid TEXT NOT NULL REFERENCES wp_players(puuid) ON DELETE CASCADE,
    is_primary BOOLEAN NOT NULL DEFAULT false,
    verified BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, puuid)
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_follows (
    follower_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    followee_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (follower_id, followee_id)
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_posts (
    id SERIAL PRIMARY KEY,
    author_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'text',
    body TEXT NOT NULL DEFAULT '',
    room_id INT,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'visible',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
    sql`CREATE INDEX IF NOT EXISTS wp_posts_feed_idx ON wp_posts (status, created_at DESC)`,
    sql`CREATE INDEX IF NOT EXISTS wp_posts_room_idx ON wp_posts (room_id, status, created_at DESC)`,
    sql`CREATE TABLE IF NOT EXISTS wp_comments (
    id SERIAL PRIMARY KEY,
    post_id INT NOT NULL REFERENCES wp_posts(id) ON DELETE CASCADE,
    author_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    parent_id INT REFERENCES wp_comments(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'visible',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
    sql`CREATE INDEX IF NOT EXISTS wp_comments_post_idx ON wp_comments (post_id, created_at)`,
    sql`CREATE TABLE IF NOT EXISTS wp_reactions (
    user_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    target_kind TEXT NOT NULL,
    target_id INT NOT NULL,
    emoji TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, target_kind, target_id, emoji)
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_poll_votes (
    post_id INT NOT NULL REFERENCES wp_posts(id) ON DELETE CASCADE,
    user_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    option_idx INT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (post_id, user_id)
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_guest_poll_votes (
    post_id INT NOT NULL REFERENCES wp_posts(id) ON DELETE CASCADE,
    guest_key TEXT NOT NULL,
    option_idx INT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (post_id, guest_key)
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_rooms (
    id SERIAL PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'general',
    champion_id TEXT,
    description TEXT NOT NULL DEFAULT '',
    created_by INT REFERENCES wp_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_room_members (
    room_id INT NOT NULL REFERENCES wp_rooms(id) ON DELETE CASCADE,
    user_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (room_id, user_id)
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_reports (
    id SERIAL PRIMARY KEY,
    reporter_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    target_kind TEXT NOT NULL,
    target_id INT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    resolution TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_blocks (
    blocker_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    blocked_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (blocker_id, blocked_id)
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_mutes (
    muter_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    muted_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (muter_id, muted_id)
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_mod_log (
    id SERIAL PRIMARY KEY,
    target_kind TEXT NOT NULL,
    target_id INT,
    author_id INT,
    score INT NOT NULL,
    action TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_endorsements (
    id SERIAL PRIMARY KEY,
    from_user INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    to_user INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (from_user, to_user, kind)
  )`,
    sql`CREATE TABLE IF NOT EXISTS wp_lfg (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
    puuid TEXT NOT NULL,
    roles TEXT[] NOT NULL DEFAULT '{}',
    champs TEXT[] NOT NULL DEFAULT '{}',
    play_times TEXT NOT NULL DEFAULT '',
    voice BOOLEAN NOT NULL DEFAULT false,
    vibe TEXT NOT NULL DEFAULT 'both',
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '4 hours'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
    sql`CREATE INDEX IF NOT EXISTS wp_reactions_target_idx ON wp_reactions (target_kind, target_id)`,
    sql`CREATE INDEX IF NOT EXISTS wp_links_puuid_idx ON wp_links (puuid)`,
    sql`CREATE INDEX IF NOT EXISTS wp_reports_target_idx ON wp_reports (target_kind, target_id, status)`,
    sql`CREATE INDEX IF NOT EXISTS wp_mod_log_author_idx ON wp_mod_log (author_id)`,
    sql`ALTER TABLE wp_lfg ADD COLUMN IF NOT EXISTS blocks TEXT[] NOT NULL DEFAULT '{}'`,
    sql`ALTER TABLE wp_comments ADD COLUMN IF NOT EXISTS match_ref TEXT`,
    sql`ALTER TABLE wp_comments ADD COLUMN IF NOT EXISTS one_fix BOOLEAN NOT NULL DEFAULT false`,
    sql`CREATE TABLE IF NOT EXISTS wp_rate_events (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL,
    action TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
    sql`CREATE INDEX IF NOT EXISTS wp_rate_idx ON wp_rate_events (user_id, action, created_at)`,
    sql`CREATE INDEX IF NOT EXISTS wp_recent_visible_comments ON wp_comments(created_at DESC,post_id) WHERE status='visible'`,
    sql`CREATE INDEX IF NOT EXISTS wp_posts_author_feed_idx ON wp_posts(author_id,created_at DESC,id DESC) WHERE status='visible'`,
    sql`ALTER TABLE wp_posts ADD COLUMN IF NOT EXISTS card_validated boolean NOT NULL DEFAULT false`,
    ...authSchemaSql.map(text => sql(text, [])),
    ...caseSchema(sql),
    ...submissionSchema(sql),
    sql`UPDATE wp_users SET display_name=${APP_NAME},avatar_hue=265
      WHERE email=${PATCH_PUBLISHER} AND safety_status='visible'
        AND (display_name,avatar_hue) IS DISTINCT FROM (${APP_NAME},265)`,
    ...duoSchema(sql),
    sql`CREATE TABLE IF NOT EXISTS wp_duo_shortlist (
      owner_id integer NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
      player_id integer NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
      pinned_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (owner_id, player_id), CHECK (owner_id <> player_id)
    )`,
    sql`CREATE INDEX IF NOT EXISTS wp_duo_shortlist_player_idx ON wp_duo_shortlist(player_id)`,
  // Season ranked aggregates folded incrementally at snapshot refresh.
  // counted_matches is the dedupe ledger: a stored match folds exactly once.
    sql`CREATE TABLE IF NOT EXISTS wp_player_champ_season (
      puuid TEXT NOT NULL REFERENCES wp_players(puuid) ON DELETE CASCADE,
      season INT NOT NULL,
      champion TEXT NOT NULL,
      wins INT NOT NULL DEFAULT 0,
      losses INT NOT NULL DEFAULT 0,
      PRIMARY KEY (puuid, season, champion)
    )`,
    sql`CREATE TABLE IF NOT EXISTS wp_player_counted_matches (
      puuid TEXT NOT NULL REFERENCES wp_players(puuid) ON DELETE CASCADE,
      match_id TEXT NOT NULL,
      PRIMARY KEY (puuid, match_id)
    )`,
  // Distilled match timelines (Wave 2): one row per match, written once at
  // first entitled read. The summary is viewer-independent (gold diff is
  // stored relative to team 100); raw Riot timelines are never stored.
    sql`CREATE TABLE IF NOT EXISTS wp_match_timelines (
      match_id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      summary JSONB NOT NULL,
      fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`,
    sql`ALTER TABLE wp_posts ADD COLUMN IF NOT EXISTS replies_closed boolean NOT NULL DEFAULT false`,
    ...[...ownershipSchema, ...decisionSchema, ...moderationDecisionsSchema, ...librarySchema, ...pilotSchema, ...duoExtraSchema, ...duoFitSchema, ...reviewHourSchema, ...communityObjectiveSchema, ...spotlightSchema, ...dailyCallSchema, ...quoteSchema].map(text => sql(text, [])),
    sql`CREATE TABLE IF NOT EXISTS wp_safety_page_delivery (receipt uuid PRIMARY KEY, opened_at timestamptz NOT NULL,
      attempts integer NOT NULL DEFAULT 0, next_attempt timestamptz NOT NULL DEFAULT now(), lease_id uuid, delivered_at timestamptz)`,
    sql`CREATE TABLE IF NOT EXISTS wp_build_trials (
      id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES wp_users(id) ON DELETE CASCADE,
      champion TEXT NOT NULL, slug TEXT NOT NULL, edition TEXT NOT NULL, guide JSONB NOT NULL,
      saved_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(user_id,champion,slug,edition))`,
    sql`CREATE INDEX IF NOT EXISTS wp_build_trials_recent ON wp_build_trials(user_id,id DESC)`,
    sql`CREATE TABLE IF NOT EXISTS wp_build_reflections (
      id SERIAL PRIMARY KEY, trial_id INTEGER NOT NULL REFERENCES wp_build_trials(id) ON DELETE CASCADE,
      submission UUID NOT NULL, verdict TEXT NOT NULL CHECK (verdict IN ('again','change','note')),
      note TEXT NOT NULL CHECK (length(note)<=500), match_id TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(trial_id,submission))`,
    sql`CREATE INDEX IF NOT EXISTS wp_build_reflections_recent ON wp_build_reflections(trial_id,id DESC)`,
    ...profilePhotoSchema(sql),
    sql`INSERT INTO wp_meta(key,value) VALUES ('schema_revision',${LEGACY_SCHEMA_REVISION})
      ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE wp_meta.value IS DISTINCT FROM excluded.value`,
    sql`INSERT INTO wp_meta(key,value) VALUES ('schema_generation',${String(SCHEMA_GENERATION)})
      ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE wp_meta.value::bigint < excluded.value::bigint`,
  ];
}
