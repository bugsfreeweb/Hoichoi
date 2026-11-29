import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { StorageSnapshot, TrafficRange, TrafficSnapshot } from "@hoichoi/shared-types";

/** True when running inside the Tauri webview (not a plain browser tab). */
export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export { invoke, listen };

export async function repoRoot(): Promise<string> {
  return invoke<string>("repo_root");
}

/** Write the exported env blob straight to the user's Downloads folder; returns the written path. */
export async function saveEnvFile(content: string): Promise<string> {
  return invoke<string>("save_env_file", { content });
}

export async function startPipeline(env: Record<string, string>): Promise<void> {
  await invoke("run_pipeline", { env });
}

/** Abort the running collector pipeline from the desk UI. */
export async function stopPipeline(): Promise<void> {
  await invoke("stop_pipeline");
}

export async function openAdmin(url: string): Promise<void> {
  await invoke("open_admin", { url });
}

/** Read site settings through the bundled runner (branding + cadence). */
const settingsCache = new Map<string, { at: number; value: Record<string, unknown> }>();
const SETTINGS_TTL_MS = 2000;

export async function settingsGet(env: Record<string, string>) {
  const key = JSON.stringify(env);
  const cached = settingsCache.get(key);
  if (cached && Date.now() - cached.at < SETTINGS_TTL_MS) return cached.value;
  const raw = await invoke<string>("settings_get", { env });
  const parsed = JSON.parse(raw) as { settings?: Record<string, unknown> };
  const value = (parsed.settings ?? parsed) as Record<string, unknown>;
  settingsCache.set(key, { at: Date.now(), value });
  return value;
}

/** Update site settings through the bundled runner. */
export async function settingsSet(
  env: Record<string, string>,
  fields: Record<string, string | number>,
): Promise<void> {
  await invoke("settings_set", { env, fields });
  settingsCache.clear();
}

/** Encrypted full backup → returns the written backup file path. */
export async function backupExport(pass: string, env: Record<string, string>): Promise<string> {
  return await invoke<string>("backup_export", { pass, env });
}

/** Restore from a backup file path (omit path to use the latest backup). */
export async function backupImport(
  pass: string,
  env: Record<string, string>,
  path?: string,
): Promise<void> {
  await invoke("backup_import", { pass, env, path: path ?? null });
}

/** Wipe content + reset settings/config to defaults (admin account kept). */
export async function resetDb(env: Record<string, string>): Promise<void> {
  await invoke("reset_db", { env });
}

/** One-click local ↔ Turso sync; returns structured result. */
export async function syncDb(
  direction: "push" | "pull",
  env: Record<string, string>,
): Promise<SyncResult> {
  return await invoke<SyncResult>("sync_db", { direction, env });
}

export interface SyncResult {
  ok: true;
  direction: "push" | "pull";
  /** Content tables that were copied. */
  tablesSynced: number;
  /** Alias kept for older callers. */
  syncedTables: number;
  rowsAffected: number;
  conflicts: number;
  /** Per-table row counts as reported by the runner. */
  detail?: Record<string, number>;
}

export interface AdminLoginCode {
  id: string;
  email: string;
  label: string | null;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
}

export interface CreatedAdminLoginCode {
  ok: boolean;
  id: string;
  code: string;
  email: string;
  expires_at: string;
}

export interface AdminCodeList {
  ok: boolean;
  codes: AdminLoginCode[];
}

/** Create / list / revoke one-time admin login codes via the bundled runner.
 *  `logout-sessions` boots every active web-admin session + pending codes for
 *  `email` (desktop-controlled remote logout). */
export async function adminCodes(
  op: "create" | "list" | "revoke" | "logout-sessions",
  env: Record<string, string>,
  opts?: { email?: string; label?: string | null; id?: string | null },
): Promise<CreatedAdminLoginCode | AdminCodeList | { ok: boolean }> {
  const raw = await invoke<string>("admin_codes", {
    op,
    email: opts?.email ?? null,
    label: opts?.label ?? null,
    id: opts?.id ?? null,
    env,
  });
  return JSON.parse(raw);
}

/* ------------------------------------------------------------------ *
 * Desk console — watchlist / queue / moderation / stats (runner JSON) *
 * ------------------------------------------------------------------ */

export interface DeskSource {
  id: string;
  page_url: string;
  page_name: string;
  kind: "page" | "group";
  fb_id: string | null;
  topics: string[];
  category: string;
  /** Multi-category membership via source_categories (authoritative). */
  categories: string[];
  is_active: boolean;
  last_scraped_at: string | null;
  posts_today: number;
  health: number;
  created_at: string;
}

export interface DeskQueueRow {
  id: string;
  slug: string;
  title_bn: string;
  source_name: string;
  category: string;
  status: string;
  created_at: string;
  summary_bn: string | null;
  body_bn: string | null;
  media_kind: string;
  media_path: string;
  /** Present from the runner: sorted by this, matching the web admin's list. */
  updated_at?: string;
  /** The editor's Facebook decision: none | queued | shared | failed | blocked. */
  facebook_share?: string;
  /** Why a share failed or was blocked, when the runner reports it. */
  facebook_share_note?: string | null;
}

/** Collector-seen image URLs offered as one-click options in the desk editor. */
export interface DeskMediaCandidate {
  url: string;
  ok: boolean;
  status: number;
  contentType: string | null;
}

export interface DeskComment {
  id: string;
  post_id: string;
  author: string;
  body: string;
  likes: number;
  status: "pending" | "approved" | "blocked";
  created_at: string;
  postTitle: string | null;
  postCategory: string | null;
}

export interface DeskRunLite {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  stats: Record<string, unknown> | null;
  provider_used: string | null;
  error: string | null;
}

export interface DeskStats {
  stats: {
    collectedToday: number;
    duplicatesBlocked: number;
    dedupRate: number;
    lastRunStatus: "never" | "success" | "failed" | string;
    published: number;
    pendingReview: number;
    avgRunDurationSec: number;
    byCategory: Record<string, number>;
  };
  runs: DeskRunLite[];
}

/**
 * Thrown when a runner subcommand reports `ok: false`.
 *
 * The payload is retained because several commands are *partially* successful:
 * a bulk approve that skipped a deleted ID still updated every other row, and
 * losing the payload reduced that to an opaque "runner error" in the UI.
 */
export class DeskCallError extends Error {
  readonly payload: Record<string, unknown>;
  constructor(payload: Record<string, unknown>) {
    super(String(payload.error ?? "runner error"));
    this.name = "DeskCallError";
    this.payload = payload;
  }
}

/**
 * Run a desk-console runner subcommand and parse its JSON stdout. `args` are
 * the raw CLI tokens — e.g. ["sources", "list"] or ["queue", "list"].
 */
export async function deskCall(
  args: string[],
  env: Record<string, string>,
): Promise<Record<string, unknown>> {
  const raw = await invoke<string>("desk_call", { args, env });
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  if (parsed && typeof parsed === "object" && "ok" in parsed && parsed.ok === false) {
    throw new DeskCallError(parsed);
  }
  return parsed;
}

export async function deskSources(env: Record<string, string>): Promise<DeskSource[]> {
  const res = await deskCall(["sources", "list"], env);
  return (res.sources as DeskSource[]) ?? [];
}

export async function deskAddSource(
  env: Record<string, string>,
  input: { pageUrl: string; pageName: string; kind?: string; category?: string; categories?: string[]; topics?: string; fbId?: string | null },
): Promise<DeskSource> {
  const args = ["sources", "add", "--page-url", input.pageUrl, "--page-name", input.pageName];
  if (input.kind) args.push("--kind", input.kind);
  if (input.category) args.push("--category", input.category);
  if (input.categories && input.categories.length > 0) args.push("--categories", input.categories.join(","));
  if (input.topics) args.push("--topics", input.topics);
  if (input.fbId) args.push("--fb-id", input.fbId);
  const res = await deskCall(args, env);
  return res.source as DeskSource;
}

export async function deskToggleSource(env: Record<string, string>, id: string): Promise<void> {
  await deskCall(["sources", "toggle", "--id", id], env);
}

export async function deskUpdateSource(
  env: Record<string, string>,
  id: string,
  fields: {
    pageUrl?: string;
    pageName?: string;
    kind?: string;
    category?: string;
    categories?: string[];
    topics?: string;
    fbId?: string | null;
    isActive?: boolean;
  },
): Promise<DeskSource | null> {
  const args = ["sources", "update", "--id", id];
  if (fields.pageUrl !== undefined) args.push("--page-url", fields.pageUrl);
  if (fields.pageName !== undefined) args.push("--page-name", fields.pageName);
  if (fields.kind !== undefined) args.push("--kind", fields.kind);
  if (fields.category !== undefined) args.push("--category", fields.category);
  if (fields.categories !== undefined) args.push("--categories", fields.categories.join(","));
  if (fields.topics !== undefined) args.push("--topics", fields.topics);
  if (fields.fbId !== undefined) args.push("--fb-id", fields.fbId ?? "");
  if (fields.isActive !== undefined) args.push("--is-active", fields.isActive ? "true" : "false");
  const res = await deskCall(args, env);
  return (res.source as DeskSource | null) ?? null;
}

export async function deskRemoveSource(env: Record<string, string>, id: string): Promise<void> {
  await deskCall(["sources", "remove", "--id", id], env);
}

export interface DeskCategory {
  slug: string;
  displayNameBn: string;
  displayNameEn: string;
  descriptionBn: string;
  descriptionEn: string;
  dot: string;
  sortOrder: number;
  /** Whether this category appears in the public site footer nav. */
  showInFooter: boolean;
  /** Bangla keyword signals the classifier uses for this category (config.keywords). */
  keywords: string[];
}

export async function deskCategories(env: Record<string, string>): Promise<DeskCategory[]> {
  const res = await deskCall(["categories", "list"], env);
  return (res.categories as DeskCategory[]) ?? [];
}

export async function deskAddCategory(
  env: Record<string, string>,
  input: {
    slug: string;
    displayNameBn: string;
    displayNameEn: string;
    descriptionBn?: string;
    descriptionEn?: string;
    dot?: string;
    showInFooter?: boolean;
    keywords?: string[];
  },
): Promise<DeskCategory | null> {
  const args = [
    "categories", "add",
    "--slug", input.slug,
    "--name-bn", input.displayNameBn,
    "--name-en", input.displayNameEn,
  ];
  if (input.descriptionBn) args.push("--desc-bn", input.descriptionBn);
  if (input.descriptionEn) args.push("--desc-en", input.descriptionEn);
  if (input.dot) args.push("--dot", input.dot);
  if (input.showInFooter !== undefined) args.push("--footer", input.showInFooter ? "true" : "false");
  if (input.keywords !== undefined) args.push("--keywords", input.keywords.join(","));
  const res = await deskCall(args, env);
  return (res.category as DeskCategory | null) ?? null;
}

export async function deskUpdateCategory(
  env: Record<string, string>,
  slug: string,
  fields: {
    displayNameBn?: string;
    displayNameEn?: string;
    descriptionBn?: string;
    descriptionEn?: string;
    dot?: string;
    sortOrder?: number;
    showInFooter?: boolean;
    keywords?: string[];
  },
): Promise<DeskCategory | null> {
  const args = ["categories", "update", "--slug", slug];
  if (fields.displayNameBn !== undefined) args.push("--name-bn", fields.displayNameBn);
  if (fields.displayNameEn !== undefined) args.push("--name-en", fields.displayNameEn);
  if (fields.descriptionBn !== undefined) args.push("--desc-bn", fields.descriptionBn);
  if (fields.descriptionEn !== undefined) args.push("--desc-en", fields.descriptionEn);
  if (fields.dot !== undefined) args.push("--dot", fields.dot);
  if (fields.sortOrder !== undefined) args.push("--sort", String(fields.sortOrder));
  if (fields.showInFooter !== undefined) args.push("--footer", fields.showInFooter ? "true" : "false");
  if (fields.keywords !== undefined) args.push("--keywords", fields.keywords.join(","));
  const res = await deskCall(args, env);
  return (res.category as DeskCategory | null) ?? null;
}

export async function deskDeleteCategory(env: Record<string, string>, slug: string): Promise<void> {
  await deskCall(["categories", "delete", "--slug", slug], env);
}

export interface DeskBootstrap {
  settings: Record<string, unknown>;
  sources: DeskSource[];
  queue: DeskQueuePage;
  stats: { stats: DeskStats["stats"]; runs: DeskStats["runs"] } | null;
  radar: DeskRadarSnapshot | null;
  categories: DeskCategory[];
  providers: DeskProvider[];
}

/**
 * One runner spawn for the whole desk screen.
 *
 * `refresh()` used to fire six-plus separate runner invocations (each a fresh
 * `node.exe`), which is what made content loading feel slow. This returns the
 * same data from a single process.
 */
export async function deskBootstrap(
  env: Record<string, string>,
  opts: { page?: number; pageSize?: number } = {},
): Promise<DeskBootstrap> {
  const args = ["desk", "bootstrap", "--page", String(opts.page ?? 1), "--page-size", String(opts.pageSize ?? 20)];
  const res = await deskCall(args, env);
  return res as unknown as DeskBootstrap;
}

export interface DeskQueuePage {
  rows: DeskQueueRow[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * One page of the content queue.
 *
 * Mirrors the web admin's posts list (`updated_at DESC`, 20 per page) so the two
 * consoles show the same items in the same order. The old desk call used
 * `LIMIT 80 ORDER BY created_at DESC`, which is why an edited post could be
 * first on the web list and absent from the desk.
 */
export async function deskQueuePage(
  env: Record<string, string>,
  opts: { status?: string | null; page?: number; pageSize?: number } = {},
): Promise<DeskQueuePage> {
  const args = ["queue", "list", "--page", String(opts.page ?? 1), "--page-size", String(opts.pageSize ?? 20)];
  if (opts.status) args.push("--status", opts.status);
  const res = await deskCall(args, env);
  return {
    rows: (res.rows as DeskQueueRow[]) ?? [],
    total: Number(res.total ?? 0),
    page: Number(res.page ?? opts.page ?? 1),
    pageSize: Number(res.pageSize ?? opts.pageSize ?? 20),
  };
}

export async function deskQueue(env: Record<string, string>, status?: string | null): Promise<DeskQueueRow[]> {
  const res = await deskQueuePage(env, { status, page: 1 });
  return res.rows;
}

export async function deskQueueUpdate(
  env: Record<string, string>,
  id: string,
  fields: {
    title?: string;
    body?: string;
    summary?: string | null;
    category?: string;
    /** URL or `/uploads/…` path; null or "" clears the image. */
    media?: string | null;
  },
): Promise<void> {
  const args = ["queue", "update", id];
  if (fields.title !== undefined) args.push("--title", fields.title);
  if (fields.body !== undefined) args.push("--body", fields.body);
  if (fields.summary !== undefined) args.push("--summary", fields.summary === null ? "__CLEAR__" : fields.summary);
  if (fields.category !== undefined) args.push("--category", fields.category);
  // `__CLEAR__` is the sentinel the runner maps to a NULL media_path; a real
  // URL is passed through verbatim and validated server-side.
  if (fields.media !== undefined) {
    args.push("--media", fields.media === null || fields.media === "" ? "__CLEAR__" : fields.media);
  }
  await deskCall(args, env);
}

export async function deskQueueMediaCandidates(
  env: Record<string, string>,
  id: string,
): Promise<{ current: string | null; candidates: DeskMediaCandidate[] }> {
  const res = await deskCall(["queue", "media", id], env);
  return {
    current: typeof res.current === "string" ? res.current : null,
    candidates: (res.candidates as DeskMediaCandidate[] | undefined) ?? [],
  };
}

export interface DeskGalleryImage {
  id: string;
  path: string;
  kind: string;
  is_primary: number;
}

/** Extra (gallery) images attached to a post, in display order. */
export async function deskQueueImages(
  env: Record<string, string>,
  id: string,
): Promise<DeskGalleryImage[]> {
  const res = await deskCall(["queue", "images", "list", id], env);
  return (res.images as DeskGalleryImage[] | undefined) ?? [];
}

/** Attach an extra image to a post. */
export async function deskQueueImageAdd(
  env: Record<string, string>,
  id: string,
  url: string,
): Promise<DeskGalleryImage> {
  const res = await deskCall(["queue", "images", "add", id, url], env);
  return res.image as unknown as DeskGalleryImage;
}

/** Remove a gallery image by id. */
export async function deskQueueImageRemove(
  env: Record<string, string>,
  id: string,
  imageId: string,
): Promise<void> {
  await deskCall(["queue", "images", "remove", id, imageId], env);
}

/** Promote a gallery image to the post's primary image. */
export async function deskQueueImagePrimary(
  env: Record<string, string>,
  id: string,
  imageId: string,
): Promise<string> {
  const res = await deskCall(["queue", "images", "primary", id, imageId], env);
  return typeof res.media_path === "string" ? res.media_path : "";
}

export interface DeskImageGenInput {
  prompt?: string;
  providerId?: string;
  aspectRatio?: string;
  size?: string;
  style?: string;
  quality?: string;
  negativePrompt?: string;
  attach?: boolean;
}

export interface DeskImageGenResult {
  media_path: string;
  provider: string;
  model: string;
  contentType: string;
  bytes: number;
  attached: boolean;
  warning?: string;
}

/** Manually generate an image for a queued post via the bundled runner. */
export async function deskQueueGenerateImage(
  env: Record<string, string>,
  id: string,
  input: DeskImageGenInput,
): Promise<DeskImageGenResult> {
  const args = ["media", "generate", "--id", id];
  if (input.prompt) args.push("--prompt", input.prompt);
  if (input.providerId) args.push("--provider", input.providerId);
  if (input.aspectRatio) args.push("--ratio", input.aspectRatio);
  if (input.size) args.push("--size", input.size);
  if (input.style) args.push("--style", input.style);
  if (input.quality) args.push("--quality", input.quality);
  if (input.negativePrompt) args.push("--negative", input.negativePrompt);
  if (input.attach === false) args.push("--no-attach");
  const res = await deskCall(args, env);
  return res as unknown as DeskImageGenResult;
}

/** Image-purpose providers (for the manual generator's picker). */
export interface DeskImagePrompt {
  prompt: string;
  subject: string;
  scene: string;
  cues: string[];
}

/**
 * The content-derived image prompt for a post, built by the runner from the
 * headline, summary, body and category. The editor shows it so the operator can
 * see (and tweak) what will actually be drawn instead of an opaque default.
 */
export async function deskQueueImagePrompt(env: Record<string, string>, id: string): Promise<DeskImagePrompt> {
  const res = await deskCall(["media", "prompt", "--id", id], env);
  return {
    prompt: typeof res.prompt === "string" ? res.prompt : "",
    subject: typeof res.subject === "string" ? res.subject : "",
    scene: typeof res.scene === "string" ? res.scene : "",
    cues: Array.isArray(res.cues) ? (res.cues as string[]) : [],
  };
}

/** Image-purpose providers (for the manual generator's picker). */
export async function deskImageProviders(env: Record<string, string>): Promise<DeskProvider[]> {
  const all = await deskProviders(env);
  return all.filter((p) => (p.purpose ?? "text") === "image" && p.is_active);
}


export async function deskQueueRemove(env: Record<string, string>, id: string): Promise<void> {
  await deskCall(["queue", "remove", id], env);
}

export async function deskQueueSet(
  env: Record<string, string>,
  id: string,
  status: "approved" | "rejected" | "published",
): Promise<void> {
  await deskCall(["queue", "set", id, status], env);
}

/**
 * Queue (or withdraw) one story for our Facebook Page.
 *
 * Nothing is shared automatically — the pipeline posts only stories marked
 * `queued` here, so this is the desk's counterpart of the web console toggle.
 */
export async function deskQueueFacebook(
  env: Record<string, string>,
  id: string,
  share: "queued" | "none",
): Promise<void> {
  await deskCall(["queue", "facebook", id, "--share", share], env);
}

export interface DeskBulkResult {
  requested: number;
  updated: string[];
  missing: string[];
  /** Held at `approved` because the category requires a second approval. */
  needsSecondApproval: string[];
  published: string[];
  rejected: string[];
  removed: string[];
  deleted?: string[];
}

/**
 * Approve/reject/publish/delete a whole selection in ONE runner call.
 *
 * The per-row loop this replaces fired one daemon request per item, so a
 * 60-row bulk approve sat silent for a minute and any single failure aborted
 * the rest with the error swallowed — indistinguishable from "not working".
 */
export async function deskQueueBulk(
  env: Record<string, string>,
  ids: string[],
  target: "approved" | "rejected" | "published" | "remove",
): Promise<DeskBulkResult> {
  // A bulk run reports `ok: false` whenever *any* id is missing, even though
  // the rest were updated. Recover the payload so the UI can show exactly which
  // rows changed and which were skipped, instead of a blanket failure.
  let res: Record<string, unknown>;
  try {
    res = await deskCall(["queue", "bulk", target, "--ids", ids.join(",")], env);
  } catch (e) {
    if (e instanceof DeskCallError && Array.isArray(e.payload.updated)) {
      res = e.payload;
    } else {
      throw e;
    }
  }
  return {
    requested: Number(res.requested ?? ids.length),
    updated: (res.updated as string[]) ?? [],
    missing: (res.missing as string[]) ?? [],
    needsSecondApproval: (res.needsSecondApproval as string[]) ?? [],
    published: (res.published as string[]) ?? [],
    rejected: (res.rejected as string[]) ?? [],
    removed: (res.removed as string[]) ?? [],
    deleted: res.deleted as string[] | undefined,
  };
}

export async function deskStats(env: Record<string, string>): Promise<DeskStats> {
  const res = await deskCall(["stats"], env);
  return res as unknown as DeskStats;
}

export interface DeskRadarCategory {
  slug: string;
  name: string;
  dot: string;
}

export interface DeskRadarSnapshot {
  categories: DeskRadarCategory[];
  stages: {
    collected: Record<string, number>;
    queued: Record<string, number>;
    published: Record<string, number>;
    duplicate: Record<string, number>;
  };
  totals: { collected: number; queued: number; published: number; duplicate: number };
  generatedAt: string;
}

/** Per-category pipeline-stage snapshot feeding the Collector polar radar. */
export async function deskRadarStats(env: Record<string, string>): Promise<DeskRadarSnapshot> {
  const res = await deskCall(["radar"], env);
  return res as unknown as DeskRadarSnapshot;
}

/** First-party traffic analytics snapshot (the five admin groups). */
export async function deskTraffic(env: Record<string, string>, range: TrafficRange = "24h"): Promise<TrafficSnapshot> {
  const res = await deskCall(["traffic", range], env);
  return res as unknown as TrafficSnapshot;
}

export async function deskStorage(env: Record<string, string>): Promise<StorageSnapshot> {
  const res = await deskCall(["storage"], env);
  return res as unknown as StorageSnapshot;
}

export async function deskModeration(
  env: Record<string, string>,
  status?: string | null,
): Promise<DeskComment[]> {
  const args = ["moderation", "list"];
  if (status) args.push("--status", status);
  const res = await deskCall(args, env);
  return (res.comments as DeskComment[]) ?? [];
}

/** One admin session (a browser/device signed in to the web console). */
export interface DeskSessionRow {
  id: string;
  user_id: string;
  email: string;
  display_name: string | null;
  role: string;
  device_name: string | null;
  device_os: string | null;
  app_version: string | null;
  ip_hash: string | null;
  user_agent_hash: string | null;
  created_at: string;
  expires_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  revoked_by: string | null;
  revoked_reason: string | null;
}

/**
 * The admin sessions on the shared database — what the web console is signed in
 * from. The desk shows them so a lost laptop can be cut off without a browser,
 * which is the one time you cannot rely on a browser.
 */
export async function deskSessions(
  env: Record<string, string>,
  email?: string,
): Promise<DeskSessionRow[]> {
  const args = ["sessions:list", "--limit", "100"];
  if (email) args.push("--email", email);
  const res = await deskCall(args, env);
  return (res.sessions as DeskSessionRow[]) ?? [];
}

/** Cut off one session by its public id. Throws when the id is stale. */
export async function deskSessionRevoke(env: Record<string, string>, id: string): Promise<number> {
  const res = await deskCall(["sessions:revoke", "--id", id, "--by", "desk", "--reason", "desk revoke"], env);
  return Number(res.revoked ?? 0);
}

/** One archived row, as the runner reports it. */
export interface DeskArchiveRow {
  id: string;
  title_bn: string;
  slug: string;
  category: string;
  published_at: string | null;
  archived_at: string | null;
  archive_reason: string | null;
  legal_hold: number;
}

/** One row past the age line — archived or not. */
export interface DeskArchiveExpired {
  id: string;
  title_bn: string;
  slug: string;
  category: string;
  status: string;
  published_at: string | null;
  archived_at: string | null;
  age_days: number;
  legal_hold: number;
  is_active_case: number;
}

export interface DeskArchivePayload {
  rows: DeskArchiveRow[];
  total: number;
  page: number;
  pageSize: number;
  visibleDays: number;
  retentionDays: number;
  expiredCount: number;
  expired: DeskArchiveExpired[];
}

/** Archived posts + everything past the age line, in one call. */
export async function deskArchive(env: Record<string, string>, page = 1): Promise<DeskArchivePayload> {
  const res = await deskCall(["archive:list", "--page", String(page)], env);
  return {
    rows: (res.rows as DeskArchiveRow[]) ?? [],
    total: Number(res.total ?? 0),
    page: Number(res.page ?? page),
    pageSize: Number(res.pageSize ?? 50),
    visibleDays: Number(res.visibleDays ?? 7),
    retentionDays: Number(res.retentionDays ?? 30),
    expiredCount: Number(res.expiredCount ?? 0),
    expired: (res.expired as DeskArchiveExpired[]) ?? [],
  };
}

/** Permanently delete one archived post. Refused for a legal hold or a live row. */
export async function deskArchiveDelete(env: Record<string, string>, id: string): Promise<void> {
  await deskCall(["archive:delete", "--id", id, "--actor", "desk"], env);
}

/** Delete every post older than `days`, keeping legal holds and active cases. */
export async function deskArchivePurge(
  env: Record<string, string>,
  days: number,
): Promise<{ deleted: number; skippedLegalHold: number; skippedActiveCase: number }> {
  const res = await deskCall(["archive:purge", "--older-than", String(days), "--actor", "desk"], env);
  return {
    deleted: Number(res.deleted ?? 0),
    skippedLegalHold: Number(res.skippedLegalHold ?? 0),
    skippedActiveCase: Number(res.skippedActiveCase ?? 0),
  };
}

export async function deskModerationSet(
  env: Record<string, string>,
  id: string,
  status: "approved" | "blocked",
): Promise<void> {
  await deskCall(["moderation", "set", id, status], env);
}

/* ------------------------------------------------------------------ *
 * Remote media storage (adapter chain, retention cleanup)             *
 * ------------------------------------------------------------------ */

export interface DeskMediaStorage {
  config: MediaStorageConfig;
  registry: number;
  /** Per-repository / per-target upload analytics from the media registry. */
  stats: MediaObjectStat[];
}

export interface MediaObjectStat {
  adapter: string;
  files: number;
  bytes: number;
  todayFiles: number;
  todayBytes: number;
  lastUploadAt: string | null;
  byDay: { day: string; bytes: number; files: number }[];
}

export interface MediaStorageAdapterConfig {
  kind: "github" | "s3";
  enabled: boolean;
  label: string;
  provider?: "idrivee2" | "backblaze";
  endpoint?: string;
  bucket?: string;
  region?: string;
  prefix?: string;
  /** GitHub-only: the media repo as `owner/name` (enables multiple media repos). */
  repo?: string;
  /** GitHub-only: branch to push to (default `main`). */
  branch?: string;
  /** GitHub-only: repo path prefix (default `media/`). */
  mediaPath?: string;
  /** GitHub-only: CDN base URL override for this repo. */
  cdnBase?: string;
}

export interface MediaStorageConfig {
  adapters: MediaStorageAdapterConfig[];
  /** How files are distributed across adapters (default `failover`). */
  mode?: "failover" | "shard" | "mirror";
  purge_local_after_upload: boolean;
  retention_months: number;
  cleanup_enabled: boolean;
}

export async function deskMediaStorage(
  env: Record<string, string>,
  cfgJson?: string,
): Promise<DeskMediaStorage> {
  const args = ["media", "storage"];
  // Hand the policy over as an env var, never as an argv token: JSON contains
  // double quotes and every shell hop (cmd.exe + C runtime) on the dev path
  // used to strip them, which made the runner fail JSON.parse. The runner
  // still accepts the positional form for CLI users.
  const callEnv = cfgJson ? { ...env, HOICHOI_MEDIA_STORAGE_JSON: cfgJson } : env;
  const res = await deskCall(args, callEnv);
  return res as unknown as DeskMediaStorage;
}

export async function deskMediaCleanup(
  env: Record<string, string>,
  opts?: { dryRun?: boolean; months?: number },
): Promise<{ dryRun: boolean; considered: number; removed: number; skipped: number; cutoff: string }> {
  const args = ["media", "cleanup"];
  if (opts?.dryRun) args.push("--dry-run");
  if (opts?.months !== undefined) args.push("--months", String(opts.months));
  const res = await deskCall(args, env);
  return res as unknown as { dryRun: boolean; considered: number; removed: number; skipped: number; cutoff: string };
}

/* ------------------------------------------------------------------ *
 * Source error inbox (scrape health)                                  *
 * ------------------------------------------------------------------ */

export interface DeskSourceError {
  id: string;
  source_id: string;
  source_name: string | null;
  err_kind: string;
  message: string;
  status: "open" | "dismissed";
  count: number;
  first_seen_at: string;
  last_seen_at: string;
}

export async function deskSourceErrors(env: Record<string, string>): Promise<DeskSourceError[]> {
  const res = await deskCall(["sources", "errors", "list"], env);
  return (res.errors as DeskSourceError[]) ?? [];
}

export async function deskSourceErrorSet(
  env: Record<string, string>,
  id: string,
  status: "dismiss" | "reopen",
): Promise<void> {
  await deskCall(["sources", "errors", status, id], env);
}

/* ------------------------------------------------------------------ *
 * Backup: verify (dry-run) + auto (rotating folder)                   *
 * ------------------------------------------------------------------ */

export async function deskBackupVerify(
  pass: string,
  file: string,
  env: Record<string, string>,
): Promise<Record<string, unknown>> {
  return deskCall(["backup", "verify", file], { ...env, HOICHOI_BACKUP_PASS: pass });
}

export async function deskBackupAuto(
  pass: string,
  dir: string,
  keep: number,
  env: Record<string, string>,
): Promise<{ file: string; kept: number; pruned: number }> {
  const res = await deskCall(["backup", "auto", dir, "--keep", String(keep)], {
    ...env,
    HOICHOI_BACKUP_PASS: pass,
  });
  return res as unknown as { file: string; kept: number; pruned: number };
}

/* ------------------------------------------------------------------ *
 * LLM provider management (desktop → runner `providers`)              *
 * ------------------------------------------------------------------ */

export interface DeskProvider {
  id: string;
  provider_key: string;
  display_name: string;
  base_url: string | null;
  model_name: string;
  api_key_env_var: string;
  api_key: string | null;
  priority: number;
  is_active: boolean;
  is_free_tier: boolean;
  supports_rewrite: boolean;
  supports_embeddings: boolean;
  purpose?: "text" | "image";
  last_ok_at: string | null;
  last_error_at: string | null;
  error_count: number;
  created_at: string;
  updated_at: string;
}

export async function deskProviders(env: Record<string, string>): Promise<DeskProvider[]> {
  const res = await deskCall(["providers", "list"], env);
  return (res.providers as DeskProvider[]) ?? [];
}

export interface DeskProviderInput {
  id?: string;
  providerKey?: string;
  displayName?: string;
  baseUrl?: string;
  modelName?: string;
  envVar?: string;
  apiKey?: string;
  priority?: number;
  free?: boolean;
  rewrite?: boolean;
  embed?: boolean;
  purpose?: "text" | "image";
  isActive?: boolean;
}

export async function deskUpsertProvider(
  env: Record<string, string>,
  input: DeskProviderInput,
): Promise<DeskProvider> {
  const args = ["providers", "upsert"];
  if (input.id) args.push("--id", input.id);
  if (input.providerKey) args.push("--key", input.providerKey);
  if (input.displayName !== undefined) args.push("--name", input.displayName);
  if (input.baseUrl !== undefined) args.push("--base", input.baseUrl);
  if (input.modelName !== undefined) args.push("--model", input.modelName);
  if (input.envVar !== undefined) args.push("--env", input.envVar);
  if (input.apiKey !== undefined) args.push("--api-key", input.apiKey);
  if (input.priority !== undefined) args.push("--priority", String(input.priority));
  if (input.free !== undefined) args.push("--free", input.free ? "true" : "false");
  if (input.rewrite !== undefined) args.push("--rewrite", input.rewrite ? "true" : "false");
  if (input.embed !== undefined) args.push("--embed", input.embed ? "true" : "false");
  if (input.purpose !== undefined) args.push("--purpose", input.purpose);
  if (input.isActive !== undefined) args.push("--is-active", input.isActive ? "true" : "false");
  const res = await deskCall(args, env);
  return res.provider as DeskProvider;
}

export async function deskToggleProvider(env: Record<string, string>, id: string): Promise<void> {
  await deskCall(["providers", "toggle", "--id", id], env);
}

export async function deskRemoveProvider(env: Record<string, string>, id: string): Promise<void> {
  await deskCall(["providers", "remove", "--id", id], env);
}

export interface DeskProviderModel {
  id: string;
  label: string;
}

export async function deskProviderModels(
  env: Record<string, string>,
  input: { providerKey: string; baseUrl?: string; apiKey?: string },
): Promise<DeskProviderModel[]> {
  const args = ["providers", "models", "--key", input.providerKey];
  if (input.baseUrl) args.push("--base", input.baseUrl);
  if (input.apiKey) args.push("--api-key", input.apiKey);
  const res = await deskCall(args, env);
  return (res.models as DeskProviderModel[]) ?? [];
}

/* ------------------------------------------------------------------ *
 * Notices / announcements (desktop → runner `notice`)                 *
 * ------------------------------------------------------------------ */

export type DeskNoticeTone = "info" | "success" | "warn" | "alert";

export interface DeskNotice {
  id: string;
  title: string;
  body: string | null;
  tone: DeskNoticeTone;
  url: string | null;
  pinned: boolean;
  is_active: boolean;
  expires_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export async function deskNotices(
  env: Record<string, string>,
  activeOnly = false,
): Promise<DeskNotice[]> {
  const args = ["notice", "list"];
  if (activeOnly) args.push("--active-only");
  const res = await deskCall(args, env);
  return (res.notices as DeskNotice[]) ?? [];
}

export interface DeskNoticeInput {
  id?: string;
  title?: string;
  body?: string | null;
  tone?: DeskNoticeTone;
  url?: string | null;
  pinned?: boolean;
  active?: boolean;
  expiresAt?: string | null;
}

export async function deskAddNotice(
  env: Record<string, string>,
  input: DeskNoticeInput,
): Promise<DeskNotice> {
  const args = ["notice", "add", "--title", input.title ?? ""];
  if (input.body !== undefined) args.push("--body", input.body ?? "");
  if (input.tone) args.push("--tone", input.tone);
  if (input.url !== undefined) args.push("--url", input.url ?? "");
  if (input.pinned !== undefined) args.push("--pinned", input.pinned ? "true" : "false");
  if (input.active !== undefined) args.push("--active", input.active ? "true" : "false");
  if (input.expiresAt !== undefined) args.push("--expires-at", input.expiresAt ?? "");
  const res = await deskCall(args, env);
  return res.notice as DeskNotice;
}

export async function deskUpdateNotice(
  env: Record<string, string>,
  id: string,
  fields: DeskNoticeInput,
): Promise<DeskNotice | null> {
  const args = ["notice", "update", "--id", id];
  if (fields.title !== undefined) args.push("--title", fields.title);
  if (fields.body !== undefined) args.push("--body", fields.body ?? "");
  if (fields.tone !== undefined) args.push("--tone", fields.tone);
  if (fields.url !== undefined) args.push("--url", fields.url ?? "");
  if (fields.pinned !== undefined) args.push("--pinned", fields.pinned ? "true" : "false");
  if (fields.active !== undefined) args.push("--active", fields.active ? "true" : "false");
  if (fields.expiresAt !== undefined) args.push("--expires-at", fields.expiresAt ?? "");
  const res = await deskCall(args, env);
  return (res.notice as DeskNotice | null) ?? null;
}

export async function deskToggleNotice(env: Record<string, string>, id: string): Promise<DeskNotice | null> {
  const res = await deskCall(["notice", "toggle", "--id", id], env);
  return (res.notice as DeskNotice | null) ?? null;
}

export async function deskRemoveNotice(env: Record<string, string>, id: string): Promise<void> {
  await deskCall(["notice", "remove", "--id", id], env);
}

/* ------------------------------------------------------------------ *
 * Admin login log (desktop → runner `loginlog`)                       *
 * ------------------------------------------------------------------ */

export interface DeskLoginLogRow {
  id: string;
  email: string;
  ok: boolean;
  ip: string | null;
  user_agent: string | null;
  message: string | null;
  created_at: string;
}

export interface DeskLoginLogPage {
  rows: DeskLoginLogRow[];
  total: number;
  page: number;
  pages: number;
}

/** List admin sign-in attempts (newest first) through the bundled runner. */
export async function deskLoginLog(
  env: Record<string, string>,
  page = 1,
  perPage = 100,
): Promise<DeskLoginLogPage> {
  const args = ["loginlog", "list", "--page", String(page), "--per-page", String(perPage)];
  const res = await deskCall(args, env);
  return res as unknown as DeskLoginLogPage;
}

/** Delete one login-log entry. */
export async function deskLoginLogDelete(env: Record<string, string>, id: string): Promise<void> {
  await deskCall(["loginlog", "delete", "--id", id], env);
}

/** Clear the whole login log; returns the number of removed rows. */
export async function deskLoginLogClear(env: Record<string, string>): Promise<number> {
  const res = await deskCall(["loginlog", "clear"], env);
  return Number((res as { cleared?: unknown }).cleared ?? 0);
}