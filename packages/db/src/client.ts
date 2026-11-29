import { createClient, type Client, type Config } from "@libsql/client";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { seedDefaults } from "./seed";
import { CATEGORY_SEED, GENERAL_CATEGORY_SEED, pickCategoryDot } from "./rows";
import { baseSchemaSql } from "./migrations";

let cached: Client | null = null;
let cachedUrl: string | null = null;

/**
 * Local projects often keep credentials in the repo-root `.env`, but plain Node
 * scripts do not auto-load it. This bootstrap keeps the desktop scraper and web
 * runner on the same config as the shell, without overriding any value already
 * declared in the runtime environment.
 */
export function loadLocalDotEnv(): void {
  const seen = new Set<string>();
  const candidates = [
    path.join(findRepoRoot(), ".env"),
    path.join(process.cwd(), ".env"),
    path.resolve(".env"),
  ];
  for (const file of candidates) {
    if (seen.has(file)) continue;
    seen.add(file);
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if (!key || process.env[key] !== undefined) continue;
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      process.env[key] = value.replace(/\\n/g, "\n");
    }
  }
}

loadLocalDotEnv();

/**
 * Repo root finder: walk up from cwd until pnpm-workspace.yaml is found,
 * so local `file:` databases land at `<repo>/data/hoichoi.db` regardless of
 * where a script runs (apps/web, packages/db, apps/scraper).
 */
export function findRepoRoot(start = process.cwd()): string {
  let dir = start;
  for (let i = 0; i < 10; i++) {
    if (fs.existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return start;
}

export function resolveDatabaseUrl(): string {
  const fromEnv = process.env.TURSO_DATABASE_URL || process.env.DATABASE_URL;
  if (fromEnv) {
    if (fromEnv.startsWith("file:")) {
      const p = fromEnv.slice("file:".length);
      // Absolute POSIX (`file:/...`), absolute Windows (`file:C:\...`,
      // `file:\\server\share`) or a URL the libsql client can handle itself.
      const isAbsolute =
        p.startsWith("/") ||
        p.startsWith("\\") ||
        /^[A-Za-z]:[\\/]/.test(p);
      if (isAbsolute) {
        // fileURLToPath() would read `file:C:/...` as a host name, so normalise
        // absolute Windows paths explicitly before handing them to the client.
        return pathToFileURL(path.resolve(p)).href;
      }
      // Relative `file:./data/ci-hoichoi.db` must resolve against the repo
      // root — fileURLToPath() would otherwise read it from the filesystem root.
      return pathToFileURL(path.join(findRepoRoot(), p)).href;
    }
    return fromEnv;
  }
  return pathToFileURL(path.join(findRepoRoot(), "data", "hoichoi.db")).href;
}

export function databaseUrl(): string {
  return resolveDatabaseUrl();
}

/** True for a cloud-backed database URL (Turso/libsql or any HTTP remote DB). */
export function isRemoteDatabaseUrl(url?: string | null): boolean {
  const raw = url?.trim();
  if (!raw) return false;
  return /^libsql:\/\//i.test(raw) || /^https?:\/\//i.test(raw) || /^wss?:\/\//i.test(raw);
}

/**
 * Test hook: replace the shared client with an in-memory database.
 *
 * Used by the suites that exercise a function whose only input is the ambient
 * client (reconciliation, health counters). Production always resolves the URL.
 */
let testClient: Client | null = null;
export function __useClientForTests(client: Client | null): void {
  testClient = client;
}

export function getClient(): Client {
  if (testClient) return testClient;
  const url = resolveDatabaseUrl();
  if (cached && cachedUrl === url) return cached;
  if (url.startsWith("file:")) {
    const dbPath = fileURLToPath(url);
    const parent = path.dirname(dbPath);
    // Windows drive roots can't be mkdir'd; skip when parent == itself.
    if (parent !== dbPath) fs.mkdirSync(parent, { recursive: true });
  }
  const config: Config = { url };
  const token = process.env.TURSO_AUTH_TOKEN;
  if (url.startsWith("libsql://") && token) config.authToken = token;
  cached = withDbRetry(createClient(config));
  cachedUrl = url;
  return cached;
}

/**
 * Errors libSQL/Turso throws that are worth another attempt.
 *
 * The hosted database (Turso) occasionally answers a statement with a
 * server-side hiccup — most commonly `SQLITE_IOERR: disk I/O error` when the
 * node is under pressure or the database is at a soft limit — and the HTTP
 * driver surfaces network blips (`fetch failed`, resets, 5xx) the same way.
 * None of these mean the statement was applied; SQLite statements are atomic,
 * so a failed write left the row untouched and re-running it is safe.
 *
 * The one honest caveat: if a write *did* commit but the response was lost, a
 * retry can repeat it. The pipeline's dedup (canonical URL → pHash → embedding)
 * is the backstop, so an occasional repeat is rejected on the next pass rather
 * than published twice.
 */
const TRANSIENT_DB_ERROR_RE =
  /SQLITE_IOERR|SQLITE_BUSY|SQLITE_LOCKED|SQLITE_PROTOCOL|SQLITE_INTERRUPT|SQLITE_BUSY_SNAPSHOT|disk i\/o error|database is locked|database table is locked|database is busy|fetch failed|ECONNRESET|ECONNREFUSED|ECONNABORTED|ETIMEDOUT|EPIPE|UND_ERR|socket hang up|network error|timed out|too many requests|\b(?:429|500|502|503|504)\b/i;

/** True when an error from the DB layer is worth retrying. */
export function isTransientDbError(err: unknown): boolean {
  const e = err as
    | { code?: unknown; message?: unknown; cause?: { message?: unknown; code?: unknown } }
    | null
    | undefined;
  if (!e) return false;
  const parts = [
    typeof e.code === "string" ? e.code : "",
    typeof e.code === "number" ? String(e.code) : "",
    typeof e.message === "string" ? e.message : "",
    e.cause && typeof e.cause.message === "string" ? e.cause.message : "",
    e.cause && typeof e.cause.code === "string" ? e.cause.code : "",
  ];
  return TRANSIENT_DB_ERROR_RE.test(parts.join(" "));
}

/** Clamp an env-provided integer (falling back when absent or nonsense). */
function intEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(raw)));
}

export interface DbRetryOptions {
  /** Maximum attempts (1 disables retrying). Defaults to `HOICHOI_DB_RETRIES` or 4. */
  attempts?: number;
  /** First backoff step in ms. Defaults to `HOICHOI_DB_RETRY_MS` or 600. */
  baseDelayMs?: number;
  /** Sink for retry notices (defaults to `console.warn`). */
  log?: (message: string) => void;
}

/**
 * Run a database call, retrying transient failures with exponential backoff
 * (plus a little jitter so parallel serverless invocations do not synchronise).
 * Non-transient errors are rethrown immediately.
 */
export async function retryDbCall<T>(
  fn: () => Promise<T>,
  opts: DbRetryOptions = {},
): Promise<T> {
  const attempts = Math.max(1, opts.attempts ?? intEnv("HOICHOI_DB_RETRIES", 4, 1, 10));
  const baseDelayMs = Math.max(0, opts.baseDelayMs ?? intEnv("HOICHOI_DB_RETRY_MS", 600, 0, 30_000));
  const log = opts.log ?? ((m: string) => console.warn(m));

  let lastErr: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt >= attempts || !isTransientDbError(err)) throw err;
      const step = Math.min(baseDelayMs * 2 ** (attempt - 1), 30_000);
      const delay = step + Math.floor(Math.random() * 250);
      log(
        `[db] transient error (attempt ${attempt}/${attempts}): ` +
          `${(err as Error).message} — retrying in ${delay}ms`,
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastErr;
}

/**
 * Wrap a libSQL client so every statement-issuing method gets the retry
 * treatment above. Any other method is bound to the raw client so class-private
 * state stays reachable; `transaction()` deliberately returns an unwrapped
 * `Transaction` — its statements are already covered when issued through the
 * wrapping client (`withTx` does exactly that).
 */
export function withDbRetry(client: Client): Client {
  const retried = new Set<string>(["execute", "executeMultiple", "batch"]);
  return new Proxy(client, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver) as unknown;
      if (typeof value !== "function") return value;
      const fn = value as (...args: unknown[]) => unknown;
      if (typeof prop === "string" && retried.has(prop)) {
        return (...args: unknown[]) => retryDbCall(() => Promise.resolve(fn.apply(target, args)));
      }
      return fn.bind(target);
    },
  }) as Client;
}

/**
 * Transactional helper for multi-statement writes.
 *
 * libsql local (file://) connections honour real BEGIN/COMMIT/ROLLBACK
 * transactions, but the HTTP driver (Turso / Vercel edge) executes each
 * statement independently, so `COMMIT`/`ROLLBACK` after a failed run throw
 * `cannot rollback - no transaction is active`. Those bookkeeping statements
 * are best-effort — every write inside `fn` has already been applied — so the
 * end/abort calls swallow the no-transaction error while still surfacing the
 * real cause raised inside `fn`.
 */
export async function withTx<T>(fn: (tx: Client) => Promise<T>): Promise<T> {
  const client = getClient();
  await client.execute("BEGIN").catch(() => {});
  try {
    const out = await fn(client);
    await client.execute("COMMIT").catch(() => {});
    return out;
  } catch (err) {
    await client.execute("ROLLBACK").catch(() => {});
    throw err;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Run a migration SQL file and record it in _migrations so it only runs once.
 */
/**
 * Split a migration into statements without breaking on a `;` inside a quoted
 * string (taxonomy seeds contain prose with punctuation) or inside a comment
 * (migration headers warn about things like "additive; never rewritten").
 */
function splitStatements(sqlText: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quote: string | null = null;
  const withoutComments = sqlText
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  for (let i = 0; i < withoutComments.length; i++) {
    const ch = withoutComments[i];
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === ";") {
      if (cur.trim()) out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

export async function applyMigration(
  client: Client,
  name: string,
  sqlText: string,
): Promise<boolean> {
  await client.execute(
    "CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const existing = await client.execute({
    sql: "SELECT 1 FROM _migrations WHERE name = ?",
    args: [name],
  });
  if (existing.rows.length > 0) return false;
  try {
    await client.executeMultiple(sqlText);
  } catch (err) {
    // An `ALTER TABLE … ADD COLUMN` whose column already exists is a no-op, not
    // a failure: the runtime `ensure*` helpers add the same columns on a
    // database that booted the app before the migration ran. Re-run the file
    // statement by statement, skipping only those, and fail on anything else.
    if (!/duplicate column name/i.test(String((err as Error)?.message ?? err))) throw err;
    for (const statement of splitStatements(sqlText)) {
      try {
        await client.execute(statement);
      } catch (inner) {
        if (/duplicate column name/i.test(String((inner as Error)?.message ?? inner))) continue;
        throw inner;
      }
    }
  }
  await client.execute({
    sql: "INSERT INTO _migrations (name, applied_at) VALUES (?, ?)",
    args: [name, new Date().toISOString()],
  });
  return true;
}

/** Branding columns added in the centralized-settings pass; idempotent on existing DBs. */
const BRANDING_COLUMNS: Array<[name: string, ddl: string]> = [
  ["slogan_bn", "TEXT NOT NULL DEFAULT 'ভাইরাল বাংলা, সপ্তাহখানেক'"],
  ["tagline", "TEXT NOT NULL DEFAULT 'ফেসবুকের হৈচৈ — এখন বাংলায়, সাত দিন পর গায়েব'"],
  ["logo_url", "TEXT"],
  ["favicon_url", "TEXT"],
  ["accent_color", "TEXT NOT NULL DEFAULT '#d64541'"],
];

/**
 * Upgrade helper: adds the branding columns to an already-existing `settings`
 * table (SQLite auto-backfills rows with the column DEFAULTs). Safe on fresh
 * databases where CREATE TABLE already includes them.
 */
export async function ensureBrandingColumns(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(settings)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  for (const [name, ddl] of BRANDING_COLUMNS) {
    if (!existing.has(name)) {
      await client.execute(`ALTER TABLE settings ADD COLUMN ${name} ${ddl}`);
    }
  }
}

/** One-time admin login codes (desktop-issued, no-password web login). */
export async function ensureAdminLoginCodesTable(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS admin_login_codes (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  label TEXT,
  code_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_admin_codes_email ON admin_login_codes (email);
  `);
}

/**
 * Section variant engine (scaffold). `sections` holds the per-section variant
 * choice for the public site; the shipped design is always `variant = 'default'`,
 * and the field is reserved for the optional mockup variants. `settings.default_variant`
 * records the site-wide default. Purely additive — nothing reads it unless the
 * admin switches a section away from `default`.
 */
export async function ensureSectionsTable(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS sections (
  key TEXT PRIMARY KEY,
  variant TEXT NOT NULL DEFAULT 'default',
  enabled INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  config_json TEXT,
  updated_at TEXT
);
  `);
}

/** Upgrade helper: adds `settings.default_variant` on existing databases. */
export async function ensureDefaultVariantColumn(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(settings)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!existing.has("default_variant")) {
    await client.execute("ALTER TABLE settings ADD COLUMN default_variant TEXT NOT NULL DEFAULT 'default'");
  }
}

/**
 * AI provenance + the collection stop switch (migration 034's columns).
 *
 * These live here, not in the migration, because SQLite has no
 * `ADD COLUMN IF NOT EXISTS`: a migration that runs an ALTER twice fails the
 * second time, and a half-applied migration cannot be retried. A PRAGMA-guarded
 * helper is idempotent, which is what an upgrade path needs.
 */
export async function ensureAiProvenanceColumns(client: Client): Promise<void> {  const settingsInfo = await client.execute("PRAGMA table_info(settings)");
  const settingsCols = new Set(settingsInfo.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!settingsCols.has("collection_paused")) {
    await client.execute("ALTER TABLE settings ADD COLUMN collection_paused INTEGER NOT NULL DEFAULT 0");
  }
  if (!settingsCols.has("collection_paused_reason")) {
    await client.execute("ALTER TABLE settings ADD COLUMN collection_paused_reason TEXT");
  }

  const postInfo = await client.execute("PRAGMA table_info(posts)");
  const postCols = new Set(postInfo.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!postCols.has("ai_assisted")) {
    await client.execute("ALTER TABLE posts ADD COLUMN ai_assisted INTEGER NOT NULL DEFAULT 0");
  }
  if (!postCols.has("ai_prompt_version")) {
    await client.execute("ALTER TABLE posts ADD COLUMN ai_prompt_version TEXT");
  }
}

/**
 * Outbound Facebook selection columns (see `049_facebook_share.sql`).
 *
 * `facebook_share` is an editor decision, not a side effect of publishing:
 *   none | queued | shared | failed | blocked
 * The pipeline shares only `queued` rows and writes the outcome back, so the
 * console can show what was posted, what failed and why.
 */
export async function ensureFacebookShareColumns(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(posts)");
  const cols = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  const add: Array<[string, string]> = [
    ["facebook_share", "TEXT NOT NULL DEFAULT 'none'"],
    ["facebook_post_id", "TEXT"],
    ["facebook_shared_at", "TEXT"],
    ["facebook_share_note", "TEXT"],
  ];
  for (const [name, ddl] of add) {
    if (!cols.has(name)) {
      await client.execute(`ALTER TABLE posts ADD COLUMN ${name} ${ddl}`);
    }
  }
  if (cols.has("facebook_share")) return;
  await client
    .execute(
      "CREATE INDEX IF NOT EXISTS idx_posts_facebook_share ON posts(facebook_share, status, published_at)",
    )
    .catch(() => undefined);
}

/** Desk/console watchlist columns added to `sources` for the desktop UI. */
const DESK_SOURCE_COLUMNS: Array<[name: string, ddl: string]> = [
  ["kind", "TEXT NOT NULL DEFAULT 'page'"],
  ["fb_id", "TEXT"],
  ["topics", "TEXT NOT NULL DEFAULT '[]'"],
  ["health", "INTEGER NOT NULL DEFAULT 100"],
  // Source platform: facebook | x | news | magazine | social | other. Pages and
  // groups keep `kind`; everything non-Facebook is fetched by URL/feed.
  ["platform", "TEXT NOT NULL DEFAULT 'facebook'"],
];

/** Advertisement-slot columns added to `settings` (nullable raw ad HTML). */
const AD_SLOT_COLUMNS: Array<[name: string, ddl: string]> = [
  ["ad_leaderboard_html", "TEXT"],
  ["ad_rect_html", "TEXT"],
  ["ad_infeed_html", "TEXT"],
  ["ad_strip_html", "TEXT"],
];

/**
 * Upgrade helper: adds the `ad_*` columns to an existing `settings` table so the
 * admin can paste ad-network HTML for each slot. Idempotent — safe on fresh DBs.
 */
export async function ensureAdSlotColumns(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(settings)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  for (const [name, ddl] of AD_SLOT_COLUMNS) {
    if (!existing.has(name)) {
      await client.execute(`ALTER TABLE settings ADD COLUMN ${name} ${ddl}`);
    }
  }
}

/**
 * Platform ad-slot inventory.
 *
 * Every key here is rendered somewhere on the public site. A rendered key with
 * no `ad_slots` row cannot be booked, priced or reported on, so the row has to
 * exist even on a deployment that skipped the migration step. Seeded at runtime
 * for the same reason the image providers are: the placement must never be a
 * dead end. `INSERT OR IGNORE` keeps operator edits (rate, enabled, mode).
 *
 * New keys default to `delivery_mode='platform'` — a projection of the
 * ad-management mockup's inventory that only renders a real booking, never an
 * empty house box on every article.
 */
const AD_SLOT_INVENTORY: Array<[key: string, name: string, description: string, rate: number, mode: string]> = [
  ["home_leaderboard", "হোমপেজ ব্যানার", "হোমপেজের প্রধান কনটেন্টের আগে platform-sponsored banner.", 3000, "both"],
  ["home_strip", "হোমপেজ স্ট্রিপ", "হোমপেজের কনটেন্ট ফিডে platform-sponsored strip.", 1800, "both"],
  ["article_leaderboard", "আর্টিকেল ব্যানার", "আর্টিকেল কনটেন্টের আগে platform-sponsored banner.", 2500, "both"],
  ["article_rect", "আর্টিকেল সাইডকার্ড", "আর্টিকেল পৃষ্ঠার অতিরিক্ত platform-sponsored card.", 1500, "both"],
  ["home_infeed", "হোমপেজ ইন-ফিড", "হোমপেজের সংবাদ গ্রিডে পর্যায়ক্রমিক HTML/Google অথবা platform ad placement.", 1600, "both"],
  ["home_lead_sponsor", "হোম লিড স্পনসর", "হোমপেজের প্রধান সংবাদের ঠিক নিচে নেটিভ স্পনসর সারি।", 3200, "platform"],
  ["home_feed_1", "হোম ফিড · প্রথম", "হোমপেজের সাম্প্রতিক গ্রিডে প্রথম ইন-ফিড বিজ্ঞাপন।", 2000, "platform"],
  ["home_feed_2", "হোম ফিড · দ্বিতীয়", "হোমপেজের সাম্প্রতিক গ্রিডে দ্বিতীয় ইন-ফিড বিজ্ঞাপন।", 1800, "platform"],
  ["post_inarticle", "আর্টিকেল ইন-বডি", "প্রতিবেদনের অনুচ্ছেদের মাঝে ইন-বডি ইউনিট।", 2600, "platform"],
  ["post_endcap", "আর্টিকেল এন্ডক্যাপ", "প্রতিবেদন শেষে, মন্তব্যের আগে বিলবোর্ড ইউনিট।", 2400, "platform"],
  ["post_related_infeed", "সম্পর্কিত · ইন-ফিড", "“একই বিভাগে আরও” গ্রিডের ভেতরে ইন-ফিড ইউনিট।", 1400, "platform"],
  ["post_sidebar_sticky", "আর্টিকেল স্টিকি সাইড", "আর্টিকেল সাইডবারে স্ক্রলজুড়ে থাকা হাফ-পেজ ইউনিট।", 2600, "platform"],
  ["category_top_leaderboard", "বিভাগ · টপ ব্যানার", "বিভাগ পেজের শিরোনামের নিচে লিডারবোর্ড।", 1800, "platform"],
  ["category_infeed", "বিভাগ · ইন-ফিড", "বিভাগ পেজের গ্রিডে ইন-ফিড ইউনিট।", 1500, "platform"],
  ["global_footer_strip", "গ্লোবাল ফুটার স্ট্রিপ", "প্রতিটি পেজের ফুটারের উপরে ব্র্যান্ডেড স্ট্রিপ।", 800, "platform"],
  ["global_mobile_anchor", "মোবাইল অ্যাঙ্কর", "মোবাইলে নিচে আটকে থাকা ইউনিট (শুধু ছোট স্ক্রিনে)।", 1200, "platform"],
];

/** English labels for the ad inventory (mirrors `050_ad_slot_names_en.sql`). */
const AD_SLOT_EN: Record<string, [name: string, description: string]> = {
  home_leaderboard: ["Home banner", "Platform-sponsored banner before the main content on the homepage."],
  home_strip: ["Home strip", "Platform-sponsored strip inside the homepage content feed."],
  article_leaderboard: ["Article banner", "Platform-sponsored banner before the article content."],
  article_rect: ["Article side card", "An extra platform-sponsored card on the article page."],
  home_infeed: ["Home in-feed", "Rotating HTML/Google or platform ad placement inside the homepage news grid."],
  home_lead_sponsor: ["Home lead sponsor", "Native sponsor row directly below the homepage lead story."],
  home_feed_1: ["Home feed · first", "First in-feed ad in the homepage recent grid."],
  home_feed_2: ["Home feed · second", "Second in-feed ad in the homepage recent grid."],
  post_inarticle: ["Article in-body", "In-body unit between the paragraphs of a report."],
  post_endcap: ["Article end cap", "Billboard unit at the end of a report, before the comments."],
  post_related_infeed: ["Related · in-feed", "In-feed unit inside the “more from this desk” grid."],
  post_sidebar_sticky: ["Article sticky side", "Half-page unit that stays alongside the article sidebar while you scroll."],
  category_top_leaderboard: ["Desk · top banner", "Leaderboard below the heading of a desk page."],
  category_infeed: ["Desk · in-feed", "In-feed unit in a desk page grid."],
  global_footer_strip: ["Global footer strip", "Branded strip above the footer on every page."],
  global_mobile_anchor: ["Mobile anchor", "Unit pinned to the bottom of the screen on mobile (small screens only)."],
};

export async function ensureAdSlotInventory(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS ad_slots (
  slot_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  day_rate_bdt INTEGER NOT NULL DEFAULT 1000,
  house_html_enabled INTEGER NOT NULL DEFAULT 1,
  delivery_mode TEXT NOT NULL DEFAULT 'both',
  updated_at TEXT NOT NULL
);
  `);
  const info = await client.execute("PRAGMA table_info(ad_slots)");
  const cols = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!cols.has("delivery_mode")) {
    await client.execute("ALTER TABLE ad_slots ADD COLUMN delivery_mode TEXT NOT NULL DEFAULT 'both'");
  }
  // English labels for the same inventory (migration 050). The Bangla columns
  // stay authoritative for `name`/`description`; an English reader gets these
  // and falls back to Bangla where a slot has no label yet.
  if (!cols.has("name_en")) {
    await client.execute("ALTER TABLE ad_slots ADD COLUMN name_en TEXT");
  }
  if (!cols.has("description_en")) {
    await client.execute("ALTER TABLE ad_slots ADD COLUMN description_en TEXT");
  }
  const now = nowIso();
  for (const [key, name, description, rate, mode] of AD_SLOT_INVENTORY) {
    const args: Array<string | number> = [key, name, description, rate, mode, now];
    await client.execute({
      sql: `INSERT OR IGNORE INTO ad_slots
              (slot_key, name, description, enabled, day_rate_bdt, house_html_enabled, delivery_mode, updated_at)
            VALUES (?, ?, ?, 1, ?, 0, ?, ?)`,
      args,
    });
  }
  // Existing databases get the English labels here, not from migration 050:
  // migrations only run on an empty database, so an already-seeded inventory
  // would otherwise keep a null name_en and fall back to Bangla forever.
  for (const [key, [nameEn, descriptionEn]] of Object.entries(AD_SLOT_EN)) {
    await client.execute({
      sql: "UPDATE ad_slots SET name_en = COALESCE(name_en, ?), description_en = COALESCE(description_en, ?) WHERE slot_key = ?",
      args: [nameEn, descriptionEn, key],
    });
  }
}

/** settings.app_config_json — web-app visibility knobs (quiet JSON blob). */
export async function ensureAppConfigColumn(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(settings)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!existing.has("app_config_json")) {
    await client.execute("ALTER TABLE settings ADD COLUMN app_config_json TEXT");
  }
}

/** Announcements/notifications shown to web visitors (bell + pinned banner). */
export async function ensureNoticesTable(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS notices (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT,
  tone TEXT NOT NULL DEFAULT 'info',
  url TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT,
  created_by TEXT NOT NULL DEFAULT 'web',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notices_active ON notices (is_active, pinned, updated_at DESC);
  `);
}

/**
 * Upgrade helper: adds the desk-watchlist columns (`kind`, `fb_id`, `topics`,
 * `health`) to an existing `sources` table. Idempotent — safe on fresh DBs
 * where the CREATE TABLE may or may not already include them.
 */
export async function ensureDeskColumns(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(sources)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  for (const [name, ddl] of DESK_SOURCE_COLUMNS) {
    if (!existing.has(name)) {
      await client.execute(`ALTER TABLE sources ADD COLUMN ${name} ${ddl}`);
    }
  }
}

/**
 * Idempotently seed the general editorial categories.
 *
 * `seedDefaults` only writes category rows on a FRESH database, so existing
 * (production, synced, or desktop) databases would never gain the general
 * categories — and without them the classifier has no target slugs for the
 * helping/inspiration/etc. posts it keeps detecting. `INSERT OR IGNORE` keeps
 * this safe to run on every `ensureSchema`/startup/deploy.
 */
export async function ensureGeneralCategories(client: Client): Promise<void> {
  const now = new Date().toISOString();
  for (const cat of GENERAL_CATEGORY_SEED) {
    await client.execute({
      sql: `INSERT OR IGNORE INTO category_configs
        (slug, display_name_bn, display_name_en, description_bn, description_en,
         is_active, sort_order, dot, config, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
      args: [
        cat.slug,
        cat.displayNameBn,
        cat.displayNameEn,
        cat.descriptionBn,
        cat.descriptionEn,
        cat.sortOrder,
        `#${cat.dot}`,
        JSON.stringify({
          requires_double_approval: false,
          show_content_warning: false,
          auto_pending_review: false,
          redaction_strict: "standard",
          allow_identifying_details: true,
          use_allegation_language: false,
          keywords: cat.keywords,
        }),
        now,
        now,
      ],
    });
  }
}

/** Seed dot colors for the three built-in categories (#hex, CSS-ready). */
const CATEGORY_DOT_DEFAULTS: Record<string, string> = {
  "child-sexual-abuse": "#2563eb",
  "extramarital-crime": "#d2202c",
  "missing-children": "#0d9488",
};

/**
 * Keyword seed defaults for the three built-in categories. These mirror
 * `CATEGORY_SEED.config.keywords` for FRESH databases created through (001
 * migrations run in `ensureSchema` on empty DBs).
 *
 * Holder for the upgrade backfill: the classifier reads keywords ONLY from
 * `category_configs.config.keywords`, and both the web admin and the desktop
 * desk edit that field, so a hard-coded profile in the runner could never be
 * tuned without a deploy. Existing databases stored configs without the field,
 * so the seed list must be written into the row ONCE; afterwards operator edits
 * win and this never runs again for a filled list.
 */
export async function ensureCategoryKeywords(client: Client): Promise<void> {
  const now = new Date().toISOString();
  const defaults = new Map<string, string[]>();
  for (const c of CATEGORY_SEED) {
    const kw = (c.config as { keywords?: string[] }).keywords;
    if (kw && kw.length) defaults.set(c.slug, kw);
  }
  for (const c of GENERAL_CATEGORY_SEED) {
    if (c.keywords && c.keywords.length) defaults.set(c.slug, c.keywords);
  }
  const rows = await client.execute("SELECT slug, config FROM category_configs");
  for (const row of rows.rows) {
    const slug = String(row.slug);
    const kw = defaults.get(slug);
    if (!kw || kw.length === 0) continue;
    let cfg: Record<string, unknown> = {};
    try {
      cfg = JSON.parse(String((row as Record<string, unknown>).config ?? "{}")) as Record<string, unknown>;
    } catch {
      cfg = {};
    }
    const existing = Array.isArray(cfg.keywords) ? (cfg.keywords as unknown[]) : [];
    if (existing.some((k) => typeof k === "string" && (k as string).trim())) continue;
    cfg.keywords = kw;
    await client.execute({
      sql: "UPDATE category_configs SET config = ?, updated_at = ? WHERE slug = ?",
      args: [JSON.stringify(cfg), now, slug],
    });
  }
}

/**
 * Upgrade helper: adds `category_configs.dot` (category accent color). The
 * column was missing from 001_init.sql, yet every create/update path sends it,
 * so category edits on the desk AND web admin failed with "no such column:
 * dot". Idempotent — safe on databases where 005_category_dot.sql already
 * ran. Backfills seed colors and normalizes any unprefixed hex (e.g. the old
 * "2563eb" seed fallback) to CSS-ready `#hex`.
 */
export async function ensureCategoryDotColumn(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(category_configs)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!existing.has("dot")) {
    await client.execute("ALTER TABLE category_configs ADD COLUMN dot TEXT");
  }
  for (const [slug, hex] of Object.entries(CATEGORY_DOT_DEFAULTS)) {
    await client.execute({
      sql: "UPDATE category_configs SET dot = ? WHERE slug = ? AND (dot IS NULL OR dot = '' OR substr(dot, 1, 1) != '#')",
      args: [hex, slug],
    });
  }
  // Admin-created categories from before the color era have no `dot`. Give each
  // a deterministic palette pick (least-used first) so no section renders with
  // a dead dark chip. Idempotent: empty dots only, operator colors untouched.
  const colorlessRes = await client.execute("SELECT slug FROM category_configs WHERE dot IS NULL OR dot = ''");
  const colorless = colorlessRes.rows.map((r) => String(r.slug));
  if (colorless.length > 0) {
    const takenRes = await client.execute("SELECT dot FROM category_configs WHERE dot IS NOT NULL AND dot <> ''");
    const taken = takenRes.rows.map((r) => String(r.dot));
    for (const [i, slug] of colorless.entries()) {
      await client.execute({
        sql: "UPDATE category_configs SET dot = ? WHERE slug = ?",
        args: [pickCategoryDot([...taken, ...colorless.slice(0, i)]), slug],
      });
    }
  }
  await client.execute(
    "UPDATE category_configs SET dot = '#' || dot WHERE dot IS NOT NULL AND dot != '' AND substr(dot, 1, 1) != '#'",
  );
}

/**
 * Upgrade helper: creates the `source_categories` junction (multi-category
 * sources). Only `db:migrate` applied it before, so fresh DBs created through
 * `ensureSchema` (desktop local file DB, first sync to a Turso DB) missed it.
 * Idempotent — safe on databases that already ran migration 003.
 */
export async function ensureSourceCategoriesTable(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS source_categories (
  source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  category_slug TEXT NOT NULL REFERENCES category_configs(slug) ON DELETE CASCADE,
  PRIMARY KEY (source_id, category_slug)
);
CREATE INDEX IF NOT EXISTS idx_source_categories_source ON source_categories (source_id);
CREATE INDEX IF NOT EXISTS idx_source_categories_category ON source_categories (category_slug);
  `);
}

/**
 * Upgrade helper: adds `settings.footer_about_bn` (editable footer about text)
 * and `category_configs.show_in_footer` (per-category footer visibility).
 * Both are idempotent — safe on databases that already ran migration 009.
 */
export async function ensureFooterColumns(client: Client): Promise<void> {
  const hasCol = async (table: string, col: string): Promise<boolean> => {
    const info = await client.execute(`PRAGMA table_info(${table})`);
    return new Set(info.rows.map((r) => String((r as Record<string, unknown>).name))).has(col);
  };
  if (!(await hasCol("settings", "footer_about_bn"))) {
    await client.execute("ALTER TABLE settings ADD COLUMN footer_about_bn TEXT");
  }
  if (!(await hasCol("category_configs", "show_in_footer"))) {
    await client.execute("ALTER TABLE category_configs ADD COLUMN show_in_footer INTEGER NOT NULL DEFAULT 1");
  }
}

/** Admin login attempts (web + desktop), kept for the admin login-log console. */
export async function ensureLoginLogTable(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS admin_login_log (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  ok INTEGER NOT NULL DEFAULT 0,
  ip TEXT,
  user_agent TEXT,
  message TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_log_created ON admin_login_log (created_at DESC);
  `);
}

/** Scrape/upload failures per source — the error-inbox backing table. */
export async function ensureSourceErrorsTable(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS source_errors (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  err_kind TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  count INTEGER NOT NULL DEFAULT 1,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_source_errors_status ON source_errors (status, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_source_errors_source ON source_errors (source_id);
  `);
}

/** Settings column holding the serialized media-storage policy (JSON). */
export async function ensureMediaStorageColumn(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(settings)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!existing.has("media_storage_json")) {
    await client.execute("ALTER TABLE settings ADD COLUMN media_storage_json TEXT");
  }
}

/**
 * Remote media object registry — one row per uploaded blob so the monthly
 * retention job can delete old objects even after their `posts` row is gone.
 * `bytes` is the exact uploaded size (older rows may be NULL) and `adapter`
 * carries a per-repo tag (e.g. `github:owner/name`) so the admin can show
 * per-repository analytics.
 */
export async function ensureMediaObjectsTable(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS media_objects (
  id TEXT PRIMARY KEY,
  adapter TEXT NOT NULL,
  key TEXT NOT NULL,
  url TEXT NOT NULL,
  post_id TEXT,
  bytes INTEGER,
  mime TEXT,
  width INTEGER,
  height INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_objects_adapter ON media_objects (adapter, created_at);
CREATE INDEX IF NOT EXISTS idx_media_objects_url ON media_objects (url);
  `);
  // Backfill the size column on databases created before per-repo analytics.
  const info = await client.execute("PRAGMA table_info(media_objects)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!existing.has("bytes")) {
    await client.execute("ALTER TABLE media_objects ADD COLUMN bytes INTEGER");
  }
  // What the blob actually is. `mime`/`width`/`height` are written from the
  // file's own header when it is mirrored; rows recorded before this column
  // carry NULL and every reader says "unknown" rather than guessing.
  for (const [column, type] of [
    ["mime", "TEXT"],
    ["width", "INTEGER"],
    ["height", "INTEGER"],
  ] as const) {
    if (!existing.has(column)) {
      await client.execute(`ALTER TABLE media_objects ADD COLUMN ${column} ${type}`);
    }
  }
}

/**
 * Post gallery images — extra images attached to a post beyond its primary
 * `media_path`. Populated by the collector (all mirrorable source images) and by
 * operators in the web/desktop editors. See `post-images.ts`.
 */
export async function ensurePostImagesTable(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS post_images (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'image',
  position INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_post_images_post ON post_images (post_id, position);
  `);
}

/**
 * Per-image approval records (migration 038). Created here as well so a database
 * that predates the migration can still record a decision — a review that cannot
 * be written is a review that did not happen.
 */
export async function ensureImageReviewsTable(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS image_reviews (
  id TEXT PRIMARY KEY,
  post_id TEXT REFERENCES posts(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  verdict TEXT NOT NULL,
  reason TEXT,
  reviewed_by TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_image_reviews_post ON image_reviews (post_id, reviewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_image_reviews_path ON image_reviews (path);
  `);
}

/**
 * First-party, cookie-less traffic telemetry: one row per page view plus ad
 * slot view/click rows. No raw IP is ever stored — the route hashes IP+UA+day
 * into `visitor_id` before insert, and `session_id` is a per-tab random id.
 * Aggregated by `trafficSnapshot` for the admin analytics groups.
 */
export async function ensureTrafficTables(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS page_views (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  post_id TEXT,
  post_slug TEXT,
  session_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  country TEXT,
  country_code TEXT,
  region TEXT,
  city TEXT,
  os TEXT,
  browser TEXT,
  device TEXT,
  referrer TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_page_views_created ON page_views (created_at);
CREATE INDEX IF NOT EXISTS idx_page_views_post ON page_views (post_id);
CREATE INDEX IF NOT EXISTS idx_page_views_session ON page_views (session_id);
CREATE INDEX IF NOT EXISTS idx_page_views_visitor ON page_views (visitor_id);

CREATE TABLE IF NOT EXISTS ad_events (
  id TEXT PRIMARY KEY,
  slot TEXT NOT NULL,
  event TEXT NOT NULL DEFAULT 'view' CHECK (event IN ('view','click')),
  post_id TEXT,
  path TEXT,
  session_id TEXT,
  visitor_id TEXT,
  country TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_events_created ON ad_events (created_at);
CREATE INDEX IF NOT EXISTS idx_ad_events_slot ON ad_events (slot);
CREATE INDEX IF NOT EXISTS idx_ad_events_post ON ad_events (post_id);
  `);
}

let lastSchemaSig: string | null = null;

/**
 * Ensure schema exists, then seed base config on a fresh database.
 *
 * Memoized: the full migration set is only re-run when the target database
 * (URL) or the migrations directory changes. The desktop keeps ONE runner
 * process alive and calls this before every desk action, so skipping the
 * idempotent PRAGMA/ALTER/INSERT storm (many HTTP round-trips over libsql)
 * turns the hot path from ~100s of network calls into a single local compare.
 *
 * `externalUrl` lets callers vouch for a DIFFERENT database than the one
 * `process.env` currently points at (e.g. the `sync` target client); without
 * it the signature would be computed from the live env and wrongly skip/fire
 * against the local database.
 *
 * The base schema comes from `./migrations`, which inlines the SQL. Reading
 * `001_init.sql` off disk was the reason "add provider" in the hosted admin
 * died with `ENOENT .../packages/db/migrations/001_init.sql`: a Vercel
 * function bundle does not contain the monorepo's source files.
 */
export async function ensureSchema(client: Client, externalUrl?: string): Promise<void> {
  const override = process.env.HOICHOI_MIGRATIONS_DIR;
  const sig = `${externalUrl ?? resolveDatabaseUrl()}::${override ?? ""}`;
  if (lastSchemaSig === sig) return;
  await applyMigration(client, "001_init", baseSchemaSql());
  await ensureBrandingColumns(client);
  await ensureAdSlotColumns(client);
  await ensureAdSlotInventory(client);
  await ensureAppConfigColumn(client);
  await ensureNoticesTable(client);
  await ensureCommentsTable(client);
  await ensureCommentsEmailColumn(client);
  await ensureCommentsDislikesColumn(client);
  await ensureProviderApiKeyColumn(client);
  await ensureProviderPurposeColumn(client);
  await ensureProviderMultiKey(client);
  await ensureProviderHealthColumns(client);
  await ensureDynamicProviderKeys(client);
  await ensureRuntimeProviders(client);
  await ensureReaderReportsTable(client);
  await ensureMaintenanceTables(client);
  await ensureAdminLoginCodesTable(client);
  await ensureDeskColumns(client);
  await ensureSourceCategoriesTable(client);
  await ensureCategoryDotColumn(client);
  await ensureNoStaticCategoryChecks(client);
  await ensureFooterColumns(client);
  await ensureLoginLogTable(client);
  await ensureSourceErrorsTable(client);
  await ensureMediaStorageColumn(client);
  await ensureMediaObjectsTable(client);
  await ensurePostImagesTable(client);
  await ensureImageReviewsTable(client);
  await ensureTrafficTables(client);
  await ensureSectionsTable(client);
  await ensureDefaultVariantColumn(client);
  await ensureLiveEventTables(client);
  await ensureAiProvenanceColumns(client);
  await ensureFacebookShareColumns(client);
  await seedDefaults(client, nowIso());
  await ensureGeneralCategories(client);
  await ensureCategoryKeywords(client);
  lastSchemaSig = sig;
}

export async function ensureLiveEventTables(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS live_events (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  kicker TEXT NOT NULL DEFAULT 'লাইভ',
  summary TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'জাতীয়',
  category_color TEXT NOT NULL DEFAULT '#d2202c',
  location TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','live','ended')),
  stream_type TEXT NOT NULL DEFAULT 'youtube',
  stream_url TEXT NOT NULL DEFAULT '',
  streams_json TEXT NOT NULL DEFAULT '[]',
  cover_image TEXT NOT NULL DEFAULT '',
  template TEXT NOT NULL DEFAULT 'auto',
  scoreboard_json TEXT,
  key_points_json TEXT NOT NULL DEFAULT '[]',
  featured INTEGER NOT NULL DEFAULT 0,
  comments_enabled INTEGER NOT NULL DEFAULT 1,
  reactions_enabled INTEGER NOT NULL DEFAULT 1,
  polls_enabled INTEGER NOT NULL DEFAULT 1,
  qa_enabled INTEGER NOT NULL DEFAULT 1,
  show_viewer_count INTEGER NOT NULL DEFAULT 1,
  moderation TEXT NOT NULL DEFAULT 'post' CHECK (moderation IN ('pre','post')),
  slow_mode INTEGER NOT NULL DEFAULT 0,
  starts_at TEXT NOT NULL,
  ended_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_events_status ON live_events (status, featured, starts_at DESC);
CREATE TABLE IF NOT EXISTS live_updates (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES live_events(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'update' CHECK (kind IN ('update','key','breaking','quote','stat')),
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT 'হৈচৈ ডেস্ক',
  media_url TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_updates_event ON live_updates (event_id, created_at DESC);
CREATE TABLE IF NOT EXISTS live_comments (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES live_events(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('approved','pending','rejected')),
  flagged INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_comments_event ON live_comments (event_id, status, created_at DESC);
CREATE TABLE IF NOT EXISTS live_reactions (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES live_events(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (event_id, session_id, kind)
);
CREATE TABLE IF NOT EXISTS live_polls (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES live_events(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  options_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_polls_event ON live_polls (event_id, created_at DESC);
CREATE TABLE IF NOT EXISTS live_poll_votes (
  id TEXT PRIMARY KEY,
  poll_id TEXT NOT NULL REFERENCES live_polls(id) ON DELETE CASCADE,
  option_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (poll_id, session_id)
);
CREATE TABLE IF NOT EXISTS live_questions (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES live_events(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','answered','hidden')),
  answer TEXT NOT NULL DEFAULT '',
  upvotes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_questions_event ON live_questions (event_id, status, created_at DESC);
CREATE TABLE IF NOT EXISTS live_engagement_votes (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('comment','question')),
  target_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (target_type, target_id, session_id)
);
CREATE TABLE IF NOT EXISTS live_viewers (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES live_events(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  UNIQUE (event_id, session_id)
);
CREATE INDEX IF NOT EXISTS idx_live_viewers_seen ON live_viewers (event_id, last_seen);
CREATE TABLE IF NOT EXISTS live_event_activity (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES live_events(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('share','play')),
  label TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_activity_event ON live_event_activity (event_id, kind, created_at);
`);
}

/**
 * Drops the leftover `CHECK (category IN (...))` constraints from `sources`,
 * `posts` and `submitted_pages`. Migration 003 intended to remove them ("category
 * is now dynamic") but SQLite cannot drop column constraints, so NEW categories
 * created in the admin could never be assigned to a source/post. The rebuild
 * copies the exact original schema (PRAGMA table_info) minus the category CHECK,
 * keeping every other constraint/default/index/view intact. Idempotent.
 *
 * The rebuild intentionally does NOT use `PRAGMA foreign_keys` or an explicit
 * BEGIN/COMMIT/ROLLBACK: over the libsql HTTP protocol (Turso / Vercel) those
 * are unreliable and the rollback can mask the real error. Each statement
 * auto-commits, and any child rows that ON DELETE CASCADE/SET NULL removes when
 * the parent is dropped are saved to shadow tables first and restored afterwards
 * (`INSERT OR IGNORE`, so the set of rows is correct whether or not foreign keys
 * are actually enabled on the server).
 */
export async function ensureNoStaticCategoryChecks(client: Client): Promise<void> {
  const viewRes = await client.execute("SELECT name, sql FROM sqlite_master WHERE type = 'view'");
  const views = (viewRes.rows as unknown as Array<{ name: string; sql: string }>).filter((v) => v.sql);

  // Direct FK children of each rebuild target (from 001_init.sql) — their rows
  // are saved/restored so the drop never loses data.
  const cascadeChildren: Record<string, string[]> = {
    sources: ["raw_posts", "source_categories", "posts"],
    posts: ["comments", "reader_reports"],
    submitted_pages: [],
  };
  const TARGETS = ["sources", "posts", "submitted_pages"] as const;

  const colListOf = async (t: string): Promise<string> => {
    const info = await client.execute(`PRAGMA table_info(${t})`);
    const cols = info.rows as unknown as Array<{ name: string }>;
    return cols.map((r) => `"${r.name}"`).join(", ");
  };
  const shadow = async (t: string): Promise<void> => {
    const cols = await colListOf(t);
    await client.execute(`DROP TABLE IF EXISTS "__r_${t}"`);
    await client.execute(`CREATE TABLE "__r_${t}" AS SELECT ${cols} FROM ${t}`);
  };
  const unshadow = async (t: string): Promise<void> => {
    await client.execute(`DROP TABLE IF EXISTS "__r_${t}"`);
  };

  try {
    for (const table of ["sources", "posts", "submitted_pages"] as const) {
      const got = await client.execute({
        sql: "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?",
        args: [table],
      });
      const sql = String(got.rows[0]?.sql ?? "");
      if (!/CHECK\s*\(\s*category\s+IN\s*\(/i.test(sql)) continue;

      const info = await client.execute(`PRAGMA table_info(${table})`);
      const rows = info.rows as unknown as Array<{
        name: string;
        type: string;
        notnull: number;
        dflt_value: string | null;
        pk: number;
      }>;
      const pkCols = rows
        .filter((r) => r.pk > 0)
        .sort((a, b) => a.pk - b.pk)
        .map((r) => `"${r.name}"`);
      const colDefs = rows.map((r) => {
        const parts = [`"${r.name}"`, r.type];
        if (r.notnull) parts.push("NOT NULL");
        if (r.dflt_value !== null) parts.push(`DEFAULT ${r.dflt_value}`);
        if (r.pk > 0 && pkCols.length === 1) parts.push("PRIMARY KEY");
        return parts.join(" ");
      });
      const colList = rows.map((r) => `"${r.name}"`).join(", ");
      const createSql = `CREATE TABLE "${table}" (${colDefs.join(", ")}${
        pkCols.length > 1 ? `, PRIMARY KEY (${pkCols.join(", ")})` : ""
      })`;

      const children = cascadeChildren[table] ?? [];
      // 1) snapshot the target and every FK child that could lose rows.
      await shadow(table);
      for (const c of children) {
        try {
          await shadow(c);
        } catch {
          /* child table may not exist on this schema */
        }
      }
      // 2) drop the constrained table (child rows cascade/null — restored below).
      await client.execute(`DROP TABLE ${table}`);
      // 3) re-create it without the category CHECK.
      await client.execute(createSql);
      // 4) restore row-for-row from the shadow.
      await client.execute(
        `INSERT INTO ${table} (${colList}) SELECT ${colList} FROM "__r_${table}"`,
      );
      // 5) restore CASCADE-deleted children (IGNORE keeps untouched rows intact).
      for (const c of children) {
        const childCols = await colListOf(c);
        await client.execute(
          `INSERT OR IGNORE INTO ${c} (${childCols}) SELECT ${childCols} FROM "__r_${c}"`,
        );
      }
      // A SET NULL child survives the drop but its reference column is nulled;
      // repair it from the shadow where NULL (only `posts.source_id` uses SET NULL).
      if (table === "sources" && (await hasTable(client, "posts"))) {
        await client.execute(
          `UPDATE posts SET source_id = COALESCE(
             (SELECT "__r_posts".source_id FROM "__r_posts" WHERE "__r_posts".id = posts.id),
             posts.source_id
           ) WHERE posts.source_id IS NULL AND EXISTS (
             SELECT 1 FROM "__r_posts" WHERE "__r_posts".id = posts.id
           )`,
        );
      }
      // 6) rebuild the target's indexes (child indexes were never dropped).
      if (table === "sources") {
        await client.execute("CREATE INDEX IF NOT EXISTS idx_sources_active ON sources (is_active, category)");
      } else if (table === "posts") {
        await client.execute("CREATE INDEX IF NOT EXISTS idx_posts_window ON posts (status, archived_at, published_at)");
        await client.execute("CREATE INDEX IF NOT EXISTS idx_posts_category ON posts (category, status, published_at)");
        await client.execute("CREATE INDEX IF NOT EXISTS idx_posts_slug ON posts (slug)");
      } else if (table === "submitted_pages") {
        await client.execute("CREATE INDEX IF NOT EXISTS idx_submitted_status ON submitted_pages (status, created_at)");
      }
      // 7) drop the shadows — data has been fully restored.
      await unshadow(table);
      for (const c of children) await unshadow(c);
    }
  } finally {
    // Best-effort cleanup of any shadow left by an interrupted earlier run.
    for (const childList of Object.values(cascadeChildren)) {
      for (const t of ["sources", "posts", "submitted_pages", ...childList]) {
        try {
          await unshadow(t);
        } catch {
          /* ignore */
        }
      }
    }
  }

  // The rebuild above reconstructs column definitions from PRAGMA table_info,
  // which cannot express UNIQUE — so `sources.page_url` silently lost its
  // uniqueness and the same page could be added again under a new id, showing
  // up as a duplicate row in Settings > Source and in the Watchlist. Re-assert
  // it as a unique index (works on already-rebuilt tables too) and merge any
  // duplicates that slipped in before the index existed.
  await ensureUniqueSourceUrls(client);

  for (const v of views) {
    await client.execute(`DROP VIEW IF EXISTS "${v.name}"`);
    await client.execute((v.sql as string).replace(/^CREATE\s+VIEW\s+/i, "CREATE VIEW IF NOT EXISTS "));
  }
}

async function hasTable(client: Client, table: string): Promise<boolean> {
  const got = await client.execute({
    sql: "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
    args: [table],
  });
  return got.rows.length > 0;
}

/**
 * One row per Facebook page.
 *
 * `sources.page_url` used to be `UNIQUE`, but the legacy-schema rebuild in
 * `ensureNoStaticCategoryChecks` rebuilds the table from `PRAGMA table_info`
 * and cannot carry a UNIQUE clause, and the insert path had no existence check
 * either. The result was the same page stored 2-3 times under different ids —
 * visible as duplicate cards in Settings > Source and duplicate rows in the
 * Watchlist, and it fanned posts across several source records.
 *
 * This merges the extras into the oldest row (repointing children and folding
 * the multi-valued `source_categories` junction together) and then installs a
 * unique index so it cannot happen again.
 */
export async function ensureUniqueSourceUrls(client: Client): Promise<{ merged: number }> {
  if (!(await hasTable(client, "sources"))) return { merged: 0 };

  const dupes = await client.execute(
    `SELECT page_url FROM sources GROUP BY page_url HAVING COUNT(*) > 1`,
  );
  let merged = 0;

  for (const row of dupes.rows) {
    const pageUrl = String(row.page_url);
    // Keep the oldest row as the survivor so created_at ordering stays stable.
    const group = await client.execute({
      sql: `SELECT id, is_active, is_verified FROM sources
            WHERE page_url = ? ORDER BY created_at ASC, rowid ASC`,
      args: [pageUrl],
    });
    const ids = group.rows.map((r) => String(r.id));
    const keep = ids[0];
    if (!keep) continue;
    const drop = ids.slice(1);
    if (drop.length === 0) continue;

    const active = group.rows.some((r) => Number(r.is_active) === 1);
    const verified = group.rows.some((r) => Number(r.is_verified) === 1);
    await client.execute({
      sql: `UPDATE sources SET is_active = ?, is_verified = ? WHERE id = ?`,
      args: [active ? 1 : 0, verified ? 1 : 0, keep],
    });

    for (const dead of drop) {
      // source_categories is keyed (source_id, category_slug), so its rows
      // cannot simply be re-pointed: the survivor may already hold that slug
      // and the UPDATE would trip the PK. Fold them into the union first,
      // then drop what the duplicate owned.
      if (await hasTable(client, "source_categories")) {
        await client.execute({
          sql: `INSERT OR IGNORE INTO source_categories (source_id, category_slug)
                SELECT ?, category_slug FROM source_categories WHERE source_id = ?`,
          args: [keep, dead],
        });
        await client.execute({ sql: `DELETE FROM source_categories WHERE source_id = ?`, args: [dead] });
      }
      // Repoint the remaining children so no post/raw row is lost.
      for (const child of ["raw_posts", "posts", "source_errors"] as const) {
        if (!(await hasTable(client, child))) continue;
        try {
          await client.execute({ sql: `UPDATE ${child} SET source_id = ? WHERE source_id = ?`, args: [keep, dead] });
        } catch {
          /* child without a source_id column */
        }
      }
      await client.execute({ sql: `DELETE FROM sources WHERE id = ?`, args: [dead] });
      merged += 1;
    }
  }

  await client.execute(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_sources_page_url ON sources (page_url)",
  );
  return { merged };
}

/**
 * Upgrade helper: creates the `comments` table on databases that were
 * created before the comments-moderation feature. Idempotent — safe on fresh
 * databases where `001_init.sql` already includes the table.
 */
export async function ensureCommentsTable(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  likes INTEGER NOT NULL DEFAULT 0,
  dislikes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','blocked')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id);
CREATE INDEX IF NOT EXISTS idx_comments_status ON comments(status);
  `);
}

/** Adds comments.email (public form) to older databases. Idempotent. */
export async function ensureCommentsEmailColumn(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(comments)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!existing.has("email")) {
    await client.execute("ALTER TABLE comments ADD COLUMN email TEXT");
  }
}

/** Adds comments.dislikes (reader vote) to older databases. Idempotent. */
export async function ensureCommentsDislikesColumn(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(comments)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!existing.has("dislikes")) {
    await client.execute("ALTER TABLE comments ADD COLUMN dislikes INTEGER NOT NULL DEFAULT 0");
  }
}

/** Adds llm_providers.api_key (admin-entered override). Idempotent. */
export async function ensureProviderApiKeyColumn(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(llm_providers)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!existing.has("api_key")) {
    await client.execute("ALTER TABLE llm_providers ADD COLUMN api_key TEXT");
  }
}

/** Adds llm_providers.purpose (text | image). Idempotent. */
export async function ensureProviderPurposeColumn(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(llm_providers)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!existing.has("purpose")) {
    await client.execute("ALTER TABLE llm_providers ADD COLUMN purpose TEXT NOT NULL DEFAULT 'text'");
  }
}

/** Adds llm_providers runtime health columns + the provider_key uniqueness
 *  guard. The resolver persists last ok/error timestamps here so a dead
 *  provider (retired model, bad key) is skipped on the next run instead of
 *  burning the whole fallback chain. Idempotent. */
/**
 * Adds `posts.media_origin` on databases created before migration 023, and
 * backfills it by path shape so the content manager can label every existing
 * image (external URL vs. mirrored from the source).
 */
export async function ensurePostMediaOriginColumn(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(posts)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!existing.has("media_origin")) {
    await client.execute("ALTER TABLE posts ADD COLUMN media_origin TEXT");
    await client.execute("UPDATE posts SET media_origin = 'external' WHERE media_path LIKE 'http%'");
    await client.execute(
      "UPDATE posts SET media_origin = 'collector' WHERE media_path IS NOT NULL AND media_origin IS NULL",
    );
  }
}

export async function ensureProviderHealthColumns(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(llm_providers)");
  const existing = new Set(info.rows.map((r) => String((r as Record<string, unknown>).name)));
  if (!existing.has("last_ok_at")) await client.execute("ALTER TABLE llm_providers ADD COLUMN last_ok_at TEXT");
  if (!existing.has("last_error_at")) await client.execute("ALTER TABLE llm_providers ADD COLUMN last_error_at TEXT");
  if (!existing.has("error_count")) {
    await client.execute("ALTER TABLE llm_providers ADD COLUMN error_count INTEGER NOT NULL DEFAULT 0");
  }
}

/**
 * Drops the legacy `provider_key IN (...)` CHECK from llm_providers so the
 * admin can register any OpenAI-compatible provider key. Mirrors the proven
 * ensureNoStaticCategoryChecks rebuild: shadow → drop → recreate → restore,
 * keeping every column/default/index intact. No table references llm_providers,
 * so no child rows to conserve.
 */
export async function ensureDynamicProviderKeys(client: Client): Promise<void> {
  const got = await client.execute(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'llm_providers'",
  );
  const sql = String(got.rows[0]?.sql ?? "");
  if (!/CHECK\s*\(\s*provider_key\s+IN\s*\(/i.test(sql)) return;

  const info = await client.execute("PRAGMA table_info(llm_providers)");
  const rows = info.rows as unknown as Array<{
    name: string;
    type: string;
    notnull: number;
    dflt_value: string | null;
    pk: number;
  }>;
  const pkCols = rows
    .filter((r) => r.pk > 0)
    .sort((a, b) => a.pk - b.pk)
    .map((r) => `"${r.name}"`);
  const colDefs = rows.map((r) => {
    const parts = [`"${r.name}"`, r.type];
    if (r.notnull) parts.push("NOT NULL");
    if (r.dflt_value !== null) parts.push(`DEFAULT ${r.dflt_value}`);
    if (r.pk > 0 && pkCols.length === 1) parts.push("PRIMARY KEY");
    return parts.join(" ");
  });
  const colList = rows.map((r) => `"${r.name}"`).join(", ");
  const createSql = `CREATE TABLE "llm_providers" (${colDefs.join(", ")}${
    pkCols.length > 1 ? `, PRIMARY KEY (${pkCols.join(", ")})` : ""
  })`;

  await client.execute('DROP TABLE IF EXISTS "__r_llm_providers"');
  await client.execute('CREATE TABLE "__r_llm_providers" AS SELECT * FROM llm_providers');
  try {
    await client.execute("DROP TABLE llm_providers");
    await client.execute(createSql);
    await client.execute(
      `INSERT INTO llm_providers (${colList}) SELECT ${colList} FROM "__r_llm_providers"`,
    );
  } finally {
    await client.execute('DROP TABLE IF EXISTS "__r_llm_providers"');
  }
  await client.execute("CREATE INDEX IF NOT EXISTS idx_providers_active ON llm_providers (is_active, priority)");
}

/** Drop unique constraint on provider_key to allow multiple keys per provider_key (multi-key mode). */
export async function ensureProviderMultiKey(client: Client): Promise<void> {
  await client.execute("DROP INDEX IF EXISTS idx_llm_providers_provider_key");
  await client.execute(
    "CREATE INDEX IF NOT EXISTS idx_llm_providers_provider_key_purpose ON llm_providers (provider_key, purpose)",
  );
}

/**
 * Extends the free-first fallback chain on existing databases (seedDefaults only
 * inserts on fresh DBs). INSERT OR IGNORE is idempotent via the provider_key
 * unique index; the manifest repair only touches an obviously-broken custom row.
 *
 * Also seeds the IMAGE-purpose chain (`purpose = 'image'`). Without these rows
 * every image feature was dead on arrival: the manual generator and the
 * pipeline's automatic AI hero both filter on `purpose = 'image'`, so a
 * database with the full set of text providers and every API key in
 * Secrets/GitHub still answered "কোনো সক্রিয় ছবি-প্রোভাইডার নেই".
 *
 * Order is free-first, and the default is Cloudflare Workers AI:
 *   1. Cloudflare Workers AI FLUX.1 schnell (priority 1) — watermark-free, free
 *      daily Neuron allowance, and the operator can add more rows (one per
 *      Cloudflare account) to multiply that allowance without touching code.
 *   2. Google Gemini 2.5 Flash Image (`GOOGLE_API_KEY`, free tier)
 *   3. OpenAI GPT Image 1 (`OPENAI_API_KEY`)
 * The keyless Pollinations host that used to sit in this chain is gone: it
 * stamped its own logo on every render, ignored the brief, and was the reason
 * every story's picture looked the same.
 * A provider that fails falls through to the next one, so a missing/revoked key
 * never blocks the remaining chain.
 */
export async function ensureRuntimeProviders(client: Client): Promise<void> {
  await client.executeMultiple(`
INSERT OR IGNORE INTO llm_providers
  (id, provider_key, display_name, base_url, model_name, api_key_env_var,
   priority, is_active, is_free_tier, supports_rewrite, supports_embeddings,
   created_at, updated_at)
VALUES
  ('prov-github-copilot', 'github', 'GitHub Copilot',
   'https://api.githubcopilot.com', 'gpt-4o-mini',
   'GITHUB_COPILOT_TOKEN', 4, 1, 1, 1, 0,
   strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('prov-github-models', 'github-models', 'GitHub Models',
   'https://models.github.ai/v1', 'gpt-4o-mini',
   'GITHUB_COPILOT_TOKEN', 5, 1, 1, 1, 0,
   strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('prov-openai-mini', 'openai', 'OpenAI GPT-4o mini',
   NULL, 'gpt-4o-mini',
   'OPENAI_API_KEY', 6, 1, 0, 1, 0,
   strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('prov-mistral-small', 'mistral', 'Mistral Small',
   NULL, 'mistral-small-latest',
   'MISTRAL_API_KEY', 7, 1, 1, 1, 0,
   strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('prov-manifest-ai', 'custom', 'Manifest AI',
   'https://app.manifest.build/v1', 'manifest/auto',
   'MANIFEST_API_KEY', 8, 1, 0, 1, 0,
   strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('prov-google-image', 'google', 'Google Gemini Image',
   NULL, 'gemini-2.5-flash-image',
   'GOOGLE_API_KEY', 2, 1, 1, 0, 0,
   strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('prov-openai-image', 'openai', 'OpenAI GPT Image',
   'https://api.openai.com/v1', 'gpt-image-1',
   'OPENAI_API_KEY', 3, 1, 0, 0, 0,
   strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  -- The default image provider. Watermark-free, and the free allowance (10,000
  -- Neurons a day; a 4-step FLUX.1 schnell render is roughly 40, so ~250
  -- editorial images a day per Cloudflare account) is enough for a newsroom.
  -- The account id is filled from CLOUDFLARE_ACCOUNT_ID or by the row editor, so
  -- the placeholder never has to be hand-edited into a URL.
  ('prov-cloudflare-image', 'cloudflare', 'Cloudflare Workers AI — FLUX.1 schnell (default)',
   'https://api.cloudflare.com/client/v4/accounts/ACCOUNT_ID/ai/run/@cf/black-forest-labs/flux-1-schnell',
   '@cf/black-forest-labs/flux-1-schnell',
   'CLOUDFLARE_API_TOKEN', 1, 1, 1, 0, 0,
   strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'));
`);
  // Image rows are seeded with purpose = 'image'. A DB created before the
  // purpose column existed defaults every row to 'text', and INSERT OR IGNORE
  // would leave an already-present image row mislabelled, so normalise by id.
  await client.execute(`
    UPDATE llm_providers
      SET purpose = 'image',
          supports_rewrite = 0,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id IN ('prov-google-image', 'prov-openai-image', 'prov-cloudflare-image')
  `);
  /**
   * Retire the keyless host that used to be seeded.
   *
   * A database created before this change still carries the row, and deleting a
   * provider quietly would be a surprise in the console — but leaving it active
   * would keep stamping a third party's logo on stories. So it is switched off
   * and renamed, which is visible in the providers page and reversible by the
   * operator, while the chain no longer reaches it.
   */
  await client.execute(`
    UPDATE llm_providers
      SET is_active = 0,
          display_name = 'Pollinations — removed default (inactive)',
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id = 'prov-pollinations-image'
  `);
  /**
   * Cloudflare is the default now, and a database seeded by an earlier version
   * still has that row switched off at priority 10. Promote it only while it
   * still looks exactly as it was seeded: once an operator has changed the rank
   * or paused the row, that decision is theirs and must not be undone by a
   * restart.
   */
  await client.execute(`
    UPDATE llm_providers
      SET purpose = 'image',
          is_active = 1,
          priority = 1,
          supports_rewrite = 0,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id = 'prov-cloudflare-image'
        AND priority = 10
        AND is_active = 0
  `);
  await client.execute(`
    UPDATE llm_providers
      SET base_url = COALESCE(NULLIF(base_url, ''), 'https://app.manifest.build/v1'),
          display_name = 'Manifest AI',
          model_name = 'manifest/auto',
          api_key_env_var = 'MANIFEST_API_KEY',
          is_free_tier = 0,
          priority = 8,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE provider_key = 'custom'
        AND purpose = 'text'
        AND model_name LIKE 'manifest%'
  `);
}

/** Reader report queue (public form → admin). Idempotent. */
export async function ensureReaderReportsTable(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS reader_reports (
  id TEXT PRIMARY KEY,
  post_id TEXT REFERENCES posts(id) ON DELETE CASCADE,
  reporter_name TEXT NOT NULL,
  reporter_email TEXT,
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewed','dismissed')),
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_reader_reports_status ON reader_reports (status, created_at);
CREATE INDEX IF NOT EXISTS idx_reader_reports_post ON reader_reports (post_id);
  `);
}

/**
 * Maintenance-screen inbox: `maintenance_subscribers` (newsletter drops) and
 * `maintenance_messages` (contact submits while the press is down). Idempotent.
 */
export async function ensureMaintenanceTables(client: Client): Promise<void> {
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS maintenance_subscribers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT,
  locale TEXT NOT NULL DEFAULT 'bn',
  via TEXT NOT NULL DEFAULT 'maintenance',
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_maintenance_subscribers_email
  ON maintenance_subscribers (email);

CREATE TABLE IF NOT EXISTS maintenance_messages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  topic TEXT,
  body TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'bn',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewed','archived')),
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_maintenance_messages_status ON maintenance_messages (status, created_at);
  `);
}