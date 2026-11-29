import {
  getClient,
  mapCategory,
  mapSource,
  nowIso,
  parseAppConfig,
  withTx,
  recordSourceError,
  clearSourceErrors,
  replaceCollectorImages,
  reapStalePipelineRuns,
  listFacebookQueue,
  markFacebookShare,
} from "@hoichoi/db";
import { gatewayProviderFromEnv, newResolver } from "@hoichoi/llm";
import type {
  CategorySlug,
  LLMProviderRow,
  PostStatus,
  Source,
} from "@hoichoi/shared-types";
import { normalizePlatform } from "@hoichoi/shared-types";
import { buildProvider } from "@hoichoi/llm";
import { checkAndArchive } from "./archive";
import { checkDedup } from "./dedup";
import { canonicalPostUrl, isExactDuplicate } from "./dedup";
import { scrapePage, type ScrapedPost } from "./facebook";
import {
  facebookPublishConfig,
  publishToFacebookPage,
  type FacebookCandidate,
} from "./facebook-publish";
import { imagePhash } from "./hash";
import { isVideoUrl, mediaRoot, processImage, randomMediaName } from "./media";
import { mirrorMediaFile } from "./media-backfill";
import { processVideo } from "./video";
import { makeSlug, rewritePost } from "./rewrite";
import {
  canonicalDesk,
  guardCategory,
  NEVER_AUTO_DESKS,
  needsHumanReview,
  rewriteQuality,
  sourceTypeFromUrl,
} from "./taxonomy";
import { checkRepublication } from "./source-overlap";
import { captureScreenshot } from "./screenshot";
import { classifyContent, sourceCategoryCandidates } from "./classify";
import { uploadRemote } from "./storage";
import { aiHeroEligible, generateAIHero, hasAIImageProvider } from "./ai-image";
import { composeStoryPlate } from "./plate";
import { POSTER_FRAME } from "@hoichoi/poster";
import { fetchRssPosts, isFeedPlatform } from "./rss";

/** Shared fetch options for CDN media: some providers 403 on the bare Node
 *  user-agent, so present a normal browser UA + image accept header. */
/**
 * Per-request init for origin media fetches.
 *
 * This is a factory, not a shared constant, because `AbortSignal.timeout()`
 * starts counting the moment the signal object is created. Held as a
 * module-level `const`, the single signal was built at import time and had
 * already expired by the time the pipeline reached its first image — every
 * media and pHash fetch then failed instantly with "The operation was aborted
 * due to timeout", and because both call sites swallow the error, posts were
 * published with `media_kind = 'none'` and no image, silently.
 *
 * A fresh signal per call restores the actual 20s budget.
 */
function mediaFetchInit(timeoutMs = 20_000): RequestInit {
  return {
    headers: {
      "user-agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
      accept:
        "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
    },
    signal: AbortSignal.timeout(timeoutMs),
  };
}

export function sourceSkipReason(row: Record<string, unknown>): string | null {
  const id = typeof row.id === "string" ? row.id.trim() : "";
  const name = typeof row.page_name === "string" ? row.page_name.trim() : "";
  const pageUrl = typeof row.page_url === "string" ? row.page_url.trim() : "";
  if (!id) return "missing source id";
  if (!name) return "missing source name";
  if (
    !pageUrl ||
    pageUrl.toLowerCase() === "null" ||
    pageUrl.toLowerCase() === "undefined"
  ) {
    return "missing source URL";
  }

  const platform = normalizePlatform(
    typeof row.platform === "string" ? row.platform : null,
  );
  if (
    platform !== "facebook" &&
    platform !== "news" &&
    platform !== "magazine"
  ) {
    return `unsupported platform (${platform})`;
  }
  try {
    const url = new URL(pageUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:")
      return "source URL must use http or https";
  } catch {
    return "invalid source URL";
  }
  return null;
}

export interface PipelineOptions {
  mock?: boolean;
  maxSources?: number;
  maxPosts?: number;
  evidence?: boolean;
  log?: (msg: string) => void;
}

export function parsePipelineLimit(
  value: string | undefined,
  name: string,
): number | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive whole number`);
  }
  return parsed;
}

export interface PipelineStats {
  status: "running" | "completed" | "failed";
  sources: number;
  sourcesSkipped: number;
  scraped: number;
  rawInserted: number;
  rewritten: number;
  duplicatesBlocked: number;
  /** Posts rejected because the rewrite was unusable (no title, no body, …). */
  skipped: number;
  /**
   * Posts held because the rewrite copied too much of the source.
   *
   * Aggregation is legal when we summarise and quote briefly; republishing the
   * article is not. A model that lifts sentences still produces fluent Bangla, so
   * the copy is invisible in review without this counter.
   */
  copiedText: number;
  /**
   * Posts with no scraped caption.
   *
   * This used to be a bare `continue` with no counter, which made a run where
   * every post had empty text look identical to a run that had nothing to do:
   * `rewritten: 0`, `skipped: 0`, no errors. The post was already inserted into
   * `raw_posts`, so the row count grew while the site published nothing and
   * nothing in the run explained why.
   *
   * Caption-less posts that carry an image are now saved and held for review,
   * so this counter means "posted to the desk without a caption"; anything
   * counted here with no image was discarded entirely.
   */
  emptyText: number;
  published: number;
  pendingReview: number;
  /** Posts held because the classifier's confidence fell under the fact-gate. */
  lowConfidence: number;
  /** Posts that received an AI-generated fallback hero image. */
  aiHero: number;
  /**
   * Sources whose scrape step threw (feed 404, blocked page, network error).
   *
   * A single dead feed used to mark the whole run `failed`, even when every
   * other source collected and published normally — the dashboard then showed
   * a red "last run failed" next to real new posts. A run is only failed when
   * every source fails; individual failures are counted here and kept in
   * `errors`.
   */
  sourcesFailed: number;
  /**
   * Stories shared on our own Facebook Page this run.
   *
   * Outbound posting is best-effort: it needs operator-supplied
   * `FACEBOOK_PAGE_ID`/`FACEBOOK_PAGE_TOKEN` and a failure there never fails
   * the run, so these two counters are the only place a silent Graph error
   * would otherwise hide.
   */
  facebookPosted: number;
  facebookFailed: number;
  providerUsed: string[] | null;
  errors: string[];
}

export function pipelineFinalStatus(
  stats: Pick<
    PipelineStats,
    "sources" | "sourcesFailed" | "sourcesSkipped" | "rewritten" | "errors"
  >,
): "completed" | "failed" {
  if (
    (stats.sources > 0 && stats.sourcesFailed >= stats.sources) ||
    (stats.sources === 0 && stats.sourcesSkipped > 0) ||
    (stats.rewritten === 0 &&
      stats.errors.some((error) => error.startsWith("[rewrite]")))
  ) {
    return "failed";
  }
  return "completed";
}

/**
 * Titles that a model emits when it could not write one. Stored as literal
 * headlines they look like real content while carrying no information.
 */
const PLACEHOLDER_TITLES = new Set([
  "শিরোনাম ছাড়া",
  "শিরোনাম নেই",
  "শিরোনাম",
  "শিরোনামহীন",
  "শিরোনাম দেওয়া হয়নি",
  "শিরোনাম পাওয়া যায়নি",
  "untitled",
  "no title",
  "n/a",
  "na",
  "-",
  "—",
  "…",
]);

/**
 * Reject rewrite output that must not reach the database.
 *
 * Returns a short reason for the log, or null when the post is publishable.
 * The checks are deliberately cheap and string-based: an empty or placeholder
 * title is a hard reject, and a body too short to be an article is a reject
 * too, because such a post can only ever be noise in the queue.
 */
export function unusableReason(rewritten: {
  title_bn: string;
  body_bn: string;
  summary_bn?: string;
}): string | null {
  const title = (rewritten.title_bn ?? "").trim();
  const body = (rewritten.body_bn ?? "").trim();

  if (!title) return "no title";
  // Compare on a normalised form so "শিরোনাম ছাড়া" and "শিরোনাম   ছাড়া" both hit.
  const flat = title.replace(/[\s।।,.:!?"'“”‘’()\[\]-]+/g, "").toLowerCase();
  if (PLACEHOLDER_TITLES.has(flat) || flat.length < 4) {
    return `placeholder title (${JSON.stringify(title.slice(0, 40))})`;
  }
  // A title that is only punctuation/quotes carries no information.
  if (!/\p{L}/u.test(title)) return "title has no letters";

  if (!body) return "no body";
  // 40 Bangla/word characters is well under the shortest acceptable briefing,
  // and filters out the single-line echoes models return on a failed rewrite.
  const words = body.split(/\s+/).filter(Boolean);
  if (words.length < 25) return `body too short (${words.length} words)`;

  return null;
}

/**
 * Pick the category config used to rewrite a source's posts.
 * Prefers the source's primary category, then any of its multi-categories, then
 * any config available in the DB — so a source added against a category that is
 * not present in this database still produces content instead of erroring out.
 * The last-resort fallback skips `auto_pending_review` configs: a source whose
 * category is missing here then auto-publishes instead of silently parking
 * every post in the moderation queue.
 */
function resolveCategoryConfig(
  source: Pick<Source, "category" | "categories">,
  cats: Map<CategorySlug, ReturnType<typeof mapCategory>>,
): ReturnType<typeof mapCategory> | null {
  const primary = cats.get(source.category);
  if (primary) return primary;
  for (const slug of source.categories ?? []) {
    const c = cats.get(slug);
    if (c) return c;
  }
  for (const c of cats.values()) {
    if (!c.config.auto_pending_review) return c;
  }
  for (const c of cats.values()) return c;
  return null;
}

/**
 * Risk tier for a rewritten post.
 *
 * The previous rule was all-or-nothing: any category with `auto_pending_review`
 * or `requires_double_approval` sent every post to the queue, so a page
 * publishing hundreds of routine notices a day created hundreds of manual
 * reviews while the genuinely dangerous material got no extra scrutiny beyond
 * sitting in the same queue as everything else.
 *
 * Tiers, highest first:
 *   critical     two-person approval required, never auto-published
 *   sensitive    manual review before publishing
 *   routine      publishes on its own
 *
 * A critical or sensitive tier always overrides the category defaults, so
 * loosening a category's config can never let a minor-involved post through
 * unattended.
 */
export type RiskTier = "critical" | "sensitive" | "routine";

const CRITICAL_FLAGS = new Set([
  "minor_involved",
  "graphic_content",
  "needs_double_approval",
]);

const SENSITIVE_FLAGS = new Set(["unverified_claim"]);

export function assessRisk(
  config: { auto_pending_review: boolean; requires_double_approval: boolean },
  flags: readonly string[],
): { tier: RiskTier; status: PostStatus } {
  if (flags.some((f) => CRITICAL_FLAGS.has(f))) {
    return { tier: "critical", status: "pending_review" };
  }
  if (flags.some((f) => SENSITIVE_FLAGS.has(f))) {
    return { tier: "sensitive", status: "pending_review" };
  }
  if (config.requires_double_approval) {
    return { tier: "critical", status: "pending_review" };
  }
  if (config.auto_pending_review) {
    return { tier: "sensitive", status: "pending_review" };
  }
  return { tier: "routine", status: "published" };
}

export async function runPipeline(
  opts: PipelineOptions = {},
): Promise<PipelineStats> {
  const log = opts.log ?? ((s: string) => console.log(s));
  const client = getClient();
  // A runner holding a device token has no provider keys: rewrites go to the
  // server's gateway instead (see packages/llm/src/gateway.ts).
  const resolver = newResolver({
    gateway: gatewayProviderFromEnv() ?? undefined,
  });
  const runId = crypto.randomUUID();
  const started = nowIso();
  const stats: PipelineStats = {
    status: "running",
    sources: 0,
    sourcesSkipped: 0,
    scraped: 0,
    rawInserted: 0,
    rewritten: 0,
    duplicatesBlocked: 0,
    skipped: 0,
    copiedText: 0,
    emptyText: 0,
    published: 0,
    pendingReview: 0,
    lowConfidence: 0,
    aiHero: 0,
    sourcesFailed: 0,
    facebookPosted: 0,
    facebookFailed: 0,
    providerUsed: [],
    errors: [],
  };

  // A shared story is only shared when an editor selected it: `shareQueue` is
  // filled from `posts.facebook_share = 'queued'` in step 6.5, not from the
  // stories this run happened to publish.

  // Run log. Before opening a new run, close out any earlier run this database
  // still believes is in flight: a worker killed mid-run (or a Turso hiccup that
  // swallowed the final UPDATE) leaves `status = 'running'` forever, and that
  // zombie becomes the "latest run" the dashboard and setup guide read. Reaping
  // is best-effort and only touches rows older than the safety window, so a live
  // run elsewhere is never affected.
  await reapStalePipelineRuns().catch(() => undefined);
  await client.execute({
    sql: "INSERT INTO pipeline_runs (id, started_at, status) VALUES (?, ?, 'running')",
    args: [runId, started],
  });

  // Emergency stop, checked before any work: one switch an operator can reach at
  // 3 a.m. without disabling sources one by one or editing a workflow. The run is
  // recorded and closed as failed so the dashboard shows why nothing happened,
  // rather than showing a green run that collected nothing.
  const pauseRes = await client
    .execute(
      "SELECT collection_paused, collection_paused_reason FROM settings WHERE id = 1",
    )
    .catch(() => null);
  const pauseRow = (pauseRes?.rows[0] ?? {}) as Record<string, unknown>;
  if (Number(pauseRow.collection_paused ?? 0) === 1) {
    const reason = pauseRow.collection_paused_reason
      ? String(pauseRow.collection_paused_reason)
      : "সংগ্রহ সাময়িকভাবে বন্ধ";
    log(JSON.stringify({ event: "pipeline.paused", reason }));
    await client
      .execute({
        sql: "UPDATE pipeline_runs SET status = 'failed', finished_at = ?, error = ? WHERE id = ?",
        args: [nowIso(), `কলেকশন বিরতিতে: ${reason}`, runId],
      })
      .catch(() => undefined);
    stats.status = "failed";
    stats.errors.push(`collection paused: ${reason}`);
    return stats;
  }

  // Settings
  const catRes = await client.execute(
    "SELECT * FROM category_configs ORDER BY sort_order",
  );
  const cats = new Map<CategorySlug, ReturnType<typeof mapCategory>>();
  for (const r of catRes.rows) {
    const c = mapCategory(r as Record<string, unknown>);
    cats.set(c.slug, c);
  }
  const setRes = await client.execute("SELECT * FROM settings WHERE id = 1");
  const setRow = (setRes.rows[0] ?? {}) as Record<string, unknown>;
  // Clamp before use so a hand-edited or absent column degrades to the
  // historical 0.3 instead of failing every rewrite.
  const rewriteTemperature = Math.min(
    1,
    Math.max(0, Number(setRow.llm_temperature ?? 0.3)),
  );
  // Fact-gate threshold as a whole percent, defaulting to the historical 90.
  const factGate = Math.min(100, Math.max(0, Number(setRow.fact_gate ?? 90)));
  // AI fallback hero images: enabled unless the operator turned them off.
  const appCfg = parseAppConfig(String(setRow.app_config_json ?? ""));
  const aiHeroEnabled = appCfg.ai_hero_images !== false;
  let aiHeroProviderAvailable = false;
  if (aiHeroEnabled) {
    try {
      aiHeroProviderAvailable = await hasAIImageProvider();
      if (!aiHeroProviderAvailable) {
        log(
          "[ai-img] automatic image generation is on, but no active image provider with a key is configured",
        );
      }
    } catch (err) {
      const message = `[ai-img] provider lookup failed: ${(err as Error).message}`;
      stats.errors.push(message);
      log(message);
    }
  }

  const sessionCookie = process.env.FB_SESSION_COOKIE?.trim() || null;
  const configuredRequestDelay = Number(process.env.SCRAPE_REQUEST_DELAY_MS);
  const requestDelayMs = Number.isSafeInteger(configuredRequestDelay)
    ? Math.max(500, Math.min(10_000, configuredRequestDelay))
    : 1_000;

  // Sources
  const srcRes = await client.execute(
    "SELECT * FROM sources WHERE is_active = 1 ORDER BY last_scraped_at IS NULL DESC, last_scraped_at ASC",
  );
  const eligibleSources: Source[] = [];
  for (const raw of srcRes.rows) {
    const row = raw as Record<string, unknown>;
    const reason = sourceSkipReason(row);
    if (reason) {
      stats.sourcesSkipped++;
      const sourceName =
        typeof row.page_name === "string" && row.page_name.trim()
          ? row.page_name.trim()
          : String(row.id ?? "unknown");
      const message = `[source] skipped ${sourceName}: ${reason}`;
      stats.errors.push(message);
      log(message);
      continue;
    }
    eligibleSources.push(mapSource(row));
  }
  const sources =
    opts.maxSources === undefined
      ? eligibleSources
      : eligibleSources.slice(0, opts.maxSources);
  const deferredSources = eligibleSources.length - sources.length;
  if (deferredSources > 0) {
    log(
      `[source] ${deferredSources} eligible sources deferred by the max-sources limit`,
    );
  }

  // Multi-category membership (source_categories) — feeds the config fallback
  // and keeps the source's own category list accurate for the rewrite step.
  try {
    const scRes = await client.execute(
      "SELECT source_id, category_slug FROM source_categories",
    );
    const scMap = new Map<string, CategorySlug[]>();
    for (const r of scRes.rows) {
      const row = r as Record<string, unknown>;
      const sid = String(row.source_id);
      const list = scMap.get(sid) ?? [];
      list.push(String(row.category_slug));
      scMap.set(sid, list);
    }
    for (const s of sources) s.categories = scMap.get(s.id) ?? [s.category];
  } catch {
    for (const s of sources) s.categories = [s.category];
  }

  for (const source of sources) {
    stats.sources++;
    log(`\n[scrape] ${source.page_name} (${source.category})`);
    let scraped: ScrapedPost[];
    try {
      if (isFeedPlatform(source.platform)) {
        scraped = await fetchRssPosts(source.page_url, {
          feedName: source.page_name,
          maxPosts: opts.maxPosts ?? 200,
          log,
        });
      } else {
        if (!sessionCookie) {
          log(
            `[facebook] trying public content without a session cookie · ${source.page_name}`,
          );
        }
        scraped = await scrapePage(source, {
          sessionCookie,
          maxPosts: opts.maxPosts ?? 50,
          mock: opts.mock,
          requestDelayMs,
          log,
        });
      }
    } catch (err) {
      const msg = `[scrape] ${source.page_name}: ${(err as Error).message}`;
      log(msg);
      stats.errors.push(msg);
      stats.sourcesFailed++;
      await recordSourceError(
        source.id,
        "scrape",
        (err as Error).message,
      ).catch(() => undefined);
      continue;
    }

    // Facebook hands the crawler the same story under several URL shapes -
    // the plain permalink and the same post with `?comment_id=` appended -
    // so one post came back twice, and the second copy renders without a
    // body. Recorded as a separate post it became a caption-less, image-less
    // post that was counted, logged and thrown away, quietly doubling the
    // empty count while the real copy was handled correctly. Collapse them
    // to their canonical identity before anything counts them.
    const seenUrls = new Set<string>();
    const uniqueScraped: ScrapedPost[] = [];
    for (const sp of scraped) {
      const key = canonicalPostUrl(sp.fbPostUrl) || sp.fbPostUrl;
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      uniqueScraped.push(sp);
    }
    scraped = uniqueScraped;

    // A run that scrapes seven posts and stores none looks identical to a run
    // that works, because nothing above reports what was actually received.
    // Log the yield at the source so a text or media regression is visible
    // the moment it starts.
    const withText = scraped.filter(
      (p) => (p.rawText ?? "").trim().length > 0,
    ).length;
    const withMedia = scraped.filter(
      (p) => (p.mediaUrls?.length ?? 0) > 0,
    ).length;
    log(
      `[scrape] ${source.page_name}: ${withText}/${scraped.length} with text, ` +
        `${withMedia}/${scraped.length} with media`,
    );

    for (const sp of scraped) {
      stats.scraped++;
      // STEP 1: raw insert attempt (URL-level dedup first).
      if (await isExactDuplicate(sp.fbPostUrl, sp.fbPostId)) {
        log(`[dedup] already published ${sp.fbPostUrl}`);
        stats.duplicatesBlocked++;
        continue;
      }
      let rawId: string = crypto.randomUUID();
      const mediaUrls = JSON.stringify(sp.mediaUrls ?? []);
      try {
        const ins = await client.execute({
          sql: `
            INSERT INTO raw_posts (id, source_id, fb_post_id, fb_post_url, raw_text, media_urls, scraped_at, raw_meta)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (source_id, fb_post_id) DO NOTHING
          `,
          args: [
            rawId,
            source.id,
            sp.fbPostId,
            sp.fbPostUrl,
            sp.rawText,
            mediaUrls,
            nowIso(),
            JSON.stringify({
              video: sp.fbMediaIsVideo,
              author_name: sp.authorName ?? null,
              author_url: sp.authorProfileUrl ?? null,
            }),
          ],
        });
        // `ON CONFLICT DO NOTHING` reports success while writing nothing, so a
        // previously-collected post that Facebook serves under a different URL
        // shape left `rawId` pointing at a row that was never created. Every
        // later step that trusted it silently no-op'd: the pHash was computed,
        // thrown away instead of stored, and `rawInserted` counted rows that did
        // not exist. That is why runs looked busy while publishing nothing. Bind
        // `rawId` to the row that is really there and count only real inserts.
        if (!ins.rowsAffected) {
          const existing = await client.execute({
            sql: "SELECT id FROM raw_posts WHERE source_id = ? AND fb_post_id = ?",
            args: [source.id, sp.fbPostId],
          });
          const found = existing.rows[0] as Record<string, unknown> | undefined;
          if (!found) continue; // another run won the race
          rawId = String(found.id);
          // The raw row surviving from an earlier run says nothing about
          // whether it has already been *published*, and no other guard asked:
          // captions longer than 40 chars skip the image check, and until the
          // embedding model was repaired no post carried a vector, so SEM-1 had
          // nothing to compare. The same Facebook post was therefore rewritten
          // and published again on every run under a freshly written title.
          const made = await client.execute({
            sql: "SELECT id, status FROM posts WHERE raw_post_id = ?",
            args: [rawId],
          });
          const prior = made.rows[0] as Record<string, unknown> | undefined;
          if (prior) {
            log(
              `[dedup] already published as ${String(prior.id)} (${String(prior.status)})`,
            );
            stats.duplicatesBlocked++;
            continue;
          }
        } else {
          stats.rawInserted++;
        }
      } catch {
        continue; // UNIQUE conflict from concurrent run
      }

      // STEP 2: media handling (best-effort, never fatal). Tries every candidate
      // URL scraped from the post — the video first for a video post, then any
      // photos — so a failed video or 403'd image falls through to the next one.
      const media: {
        kind: "image" | "video" | "none";
        path: string | null;
        /** Provenance written to `posts.media_origin` (see migration 023). */
        origin?: "collector" | "ai" | "plate";
      } = { kind: "none", path: null };
      // Record why each candidate was rejected. Without this a post with
      // media that quietly fails to mirror arrives at the text check with no
      // picture and no explanation, and is reported as if it never had one.
      const mediaProblems: string[] = [];
      // Every image/video we manage to mirror from the source post so the detail
      // page can show a gallery. The first entry becomes the primary image;
      // capped so a pathological post can't fan out into hundreds of fetches.
      const collected: Array<{ path: string; kind: "image" | "video" }> = [];
      // Gallery cap. Env-tunable so an operator can dial media pressure down
      // (fewer downloads, mirrors and `post_images` rows per run) without a code
      // change — HOICHOI_GALLERY_MAX=0 disables all but the primary image.
      const MAX_GALLERY = (() => {
        const raw = Number(process.env.HOICHOI_GALLERY_MAX);
        if (!Number.isFinite(raw)) return 8;
        return Math.min(24, Math.max(0, Math.trunc(raw)));
      })();
      try {
        const candidates = sp.mediaUrls ?? [];
        for (const mUrl of candidates) {
          try {
            if (isVideoUrl(mUrl)) {
              const result = await processVideo({
                inputUrl: mUrl,
                stampText: new Date().toLocaleString("bn-BD", {
                  hour: "2-digit",
                  minute: "2-digit",
                }),
                log,
              });
              if (result) {
                media.kind = "video";
                media.path = result.rel;
                collected.push({ path: result.rel, kind: "video" });
                await client.execute({
                  sql: "UPDATE raw_posts SET raw_meta = json_set(COALESCE(raw_meta,'{}'), '$.media_path', ?) WHERE id = ?",
                  args: [result.rel, rawId],
                });
                break;
              }
              mediaProblems.push("video: no output");
            } else {
              if (collected.length >= MAX_GALLERY) break;
              const rel = randomMediaName("img", "webp");
              const bufRes = await fetch(mUrl, mediaFetchInit());
              if (!bufRes.ok) {
                mediaProblems.push(`image: HTTP ${bufRes.status}`);
                continue;
              }
              if (bufRes.headers.get("content-length") === "0") {
                mediaProblems.push("image: empty body");
                continue;
              }
              const buf = Buffer.from(await bufRes.arrayBuffer());
              if (buf.length < 1024) {
                mediaProblems.push(`image: too small (${buf.length}b)`);
                continue;
              }
              await processImage(buf, rel, { maxWidthPx: 1280 });
              collected.push({ path: rel, kind: "image" });
              if (!media.path) {
                media.kind = "image";
                media.path = rel;
                await client.execute({
                  sql: "UPDATE raw_posts SET raw_meta = json_set(COALESCE(raw_meta,'{}'), '$.media_path', ?) WHERE id = ?",
                  args: [rel, rawId],
                });
              }
            }
          } catch (err) {
            mediaProblems.push((err as Error).message);
          }
        }
        if (candidates.length > 0 && collected.length === 0) {
          log(
            `[media] ${source.page_name}: ${candidates.length} candidate(s) rejected - ` +
              (mediaProblems.join("; ") || "no reason recorded"),
          );
        }
        // Push every collected image to remote storage when configured so the
        // deployed web app can serve the whole gallery (serverless can't reach
        // this machine's disk). With no adapter, mirror each into the web app's
        // public folder, which is what the deployed site serves.
        for (const item of collected) {
          if (/^https?:\/\//.test(item.path)) continue;
          let pub: string | null = null;
          try {
            pub = await uploadRemote(item.path);
          } catch (err) {
            log(
              `[media] remote upload failed for ${item.path}: ${(err as Error).message}`,
            );
          }
          if (pub) {
            item.path = pub;
            log(`[media] uploaded → ${pub}`);
          } else {
            const mirrored = mirrorMediaFile(item.path);
            if (mirrored.length > 0) log(`[media] mirrored → ${mirrored[0]}`);
          }
        }
        // Keep the assignment order stable: the first collected item is primary.
        if (collected.length > 0) {
          media.kind = collected[0]!.kind;
          media.path = collected[0]!.path;
          media.origin = "collector";
        }
      } catch (err) {
        log(`[media] skip: ${(err as Error).message}`);
      }

      // STEP 3: screenshot evidence (optional, one browser per post — slow).
      if (opts.evidence) {
        const rel = randomMediaName("shot", "png");
        const shot = await captureScreenshot({
          url: sp.fbPostUrl,
          outPath: `${mediaRoot()}/${rel}`,
          log,
        });
        if (shot) {
          await client.execute({
            sql: "UPDATE raw_posts SET screenshot_path = ? WHERE id = ?",
            args: [rel, rawId],
          });
        }
      }

      // STEP 4: pHash (IMG-1) — historical + current.
      let phash: string | null = null;
      try {
        const firstMedia = sp.mediaUrls?.[0];
        if (firstMedia && !isVideoUrl(firstMedia)) {
          const bufRes = await fetch(firstMedia, mediaFetchInit());
          if (bufRes.ok) {
            phash = await imagePhash(Buffer.from(await bufRes.arrayBuffer()));
            if (phash) {
              await client.execute({
                sql: "UPDATE raw_posts SET phash = ? WHERE id = ?",
                args: [phash, rawId],
              });
            }
          }
        }
      } catch (err) {
        log(`[hash] skip: ${(err as Error).message}`);
      }

      // STEP 5: rewrite + embedding (only when we have text).
      // Facebook serves image- and link-only posts with no body text. Dropping
      // them threw the picture away even though STEP 3 had already mirrored it,
      // and the run still reported success — a source that starts returning
      // caption-less posts silently published nothing.
      //
      // A caption-less post is still saved, with its image, and held for review:
      // the media is real and should not be lost, but nothing may be invented
      // for the words. The desk operator writes the caption and releases it.
      // With neither text nor media there is genuinely nothing to keep.
      if (!sp.rawText) {
        if (!media.path) {
          stats.emptyText++;
          log(`[skip] no post text and no media — ${sp.fbPostUrl}`);
          continue;
        }
        const slug = makeSlug(`${source.page_name} photo ${sp.fbPostId}`);
        const now = nowIso();
        const photoPostId = crypto.randomUUID();
        await client.execute({
          sql: `
            INSERT INTO posts (
              id, raw_post_id, source_id, category, title_bn, body_bn, summary_bn,
              media_path, media_kind, media_origin, source_url, source_name, slug, status,
              safety_flags, embedding, case_status, original_author_name,
              published_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `,
          args: [
            photoPostId,
            rawId,
            source.id,
            source.category,
            `${source.page_name} — ছবি পোস্ট`,
            "",
            "",
            media.path,
            media.kind,
            media.kind === "none"
              ? null
              : ((media as { origin?: string }).origin ?? "collector"),
            sp.fbPostUrl,
            source.page_name,
            slug,
            "pending_review",
            "[]",
            null,
            null,
            sp.authorName ?? null,
            null,
            now,
            now,
          ],
        });
        await replaceCollectorImages(photoPostId, collected).catch(
          () => undefined,
        );
        stats.emptyText++;
        stats.pendingReview++;
        log(`[photo] held for review (no caption) · ${slug} · ${media.path}`);
        continue;
      }
      try {
        // Content-based re-detection: a source pinned to one category (e.g. the
        // CLI default "missing-children") may receive posts that clearly belong
        // elsewhere. Only override when the text strongly matches another slug.
        // The keyword pool is a pure DB read — each category's configured
        // `keywords` list from `category_configs.config.keywords`, editable in
        // the web admin AND the desktop desk. There is intentionally no
        // hard-coded table in classify.ts: a code-level profile could not be
        // corrected without a deploy, and the operator owns these terms.
        const kwProfiles: Record<string, string[]> = {};
        for (const c of cats.values()) {
          const kw = c.config.keywords;
          if (kw && kw.length) kwProfiles[c.slug] = kw;
        }
        const detected = classifyContent(
          sp.rawText,
          sourceCategoryCandidates(
            [...cats.keys()],
            [source.category, ...(source.categories ?? [])],
          ),
          source.category,
          kwProfiles,
        );
        const detectedCategory: CategorySlug =
          detected && typeof detected.slug === "string"
            ? (detected.slug as CategorySlug)
            : source.category;
        // Deterministic veto: tech/AI/startup/business cannot become দুর্নীতি
        // without explicit corruption evidence, whatever the source was pinned to.
        const guard = guardCategory(
          sp.rawText,
          detectedCategory,
          source.page_name,
        );
        // Every stored category must be a fixed desk. A legacy descriptor or a
        // detected slug outside the list is normalised here so new rows cannot
        // reintroduce the old active/inactive split.
        const guardedSlug: string =
          guard && cats.has(guard.slug) ? guard.slug : detectedCategory;
        const postCategory: CategorySlug =
          canonicalDesk(guardedSlug) ??
          (NEVER_AUTO_DESKS.has(guardedSlug)
            ? (guardedSlug as CategorySlug)
            : "misc");
        if (postCategory !== source.category) {
          log(
            `[classify] "${source.page_name}" → ${postCategory} (${detected?.confidence ?? 0}% · ${detected?.matches.length ?? 0} hits)`,
          );
        }
        if (guard) {
          log(
            `[classify:guard] ${detectedCategory} → ${postCategory} — ${guard.reason}`,
          );
        }
        // Resolve a category config for the source. A freshly added source may use
        // a category that does not exist in THIS database yet (e.g. a custom web
        // category on a desktop-local DB). Falling back keeps the source producing
        // content instead of silently failing every post with "no category config".
        const resolved = resolveCategoryConfig(source, cats);
        if (!resolved)
          throw new Error(`no category config — category_configs is empty`);
        // Prefer the detected post's own category config when it exists here;
        // otherwise the source's best-effort config (see resolveCategoryConfig).
        const config = (cats.get(postCategory) ?? resolved).config;

        // Fact-gate: a weak keyword match means the category assignment is a
        // guess. The desk has always exposed a threshold slider for exactly this,
        // and routing those posts to the moderation queue is what makes an
        // operator raising it see anything. The source's own category is treated
        // as authoritative, so an unrecognised post is not punished for the
        // source's configuration.
        const gateApplies =
          detected !== null &&
          detected.slug &&
          postCategory !== source.category;
        const lowConfidenceThisPost =
          gateApplies && detected.confidence < factGate;
        if (lowConfidenceThisPost) {
          log(
            `[gate] "${source.page_name}" → ${postCategory} @ ${detected.confidence}% below ${factGate}% — held for review`,
          );
          stats.lowConfidence++;
        }
        // A post the classifier does not recognize at all falls back to its
        // source category; that category is the source of record and is trusted.
        // BUT when a source is pinned to a category that no longer exists in
        // THIS database, there is no category of record — "which category is
        // this?" is genuinely unknown. Per the "no more special categories"
        // rule, an unclassifiable post goes to the moderation queue instead of
        // being auto-published under a guess. The raw text (not an LLM draft
        // framed by an unrelated prompt) is what lands on the desk.
        const categoryMissingHere =
          !cats.has(source.category) &&
          !(source.categories ?? []).some((s) => cats.has(s as CategorySlug));
        const confusedThisPost = detected === null && categoryMissingHere;
        if (confusedThisPost) {
          const slug = makeSlug(`${source.page_name} ${sp.fbPostId}`);
          const now = nowIso();
          const confusedPostId = crypto.randomUUID();
          await client.execute({
            sql: `
              INSERT INTO posts (
                id, raw_post_id, source_id, category, title_bn, body_bn, summary_bn,
                media_path, media_kind, media_origin, source_url, source_name, slug, status,
                safety_flags, embedding, case_status, original_author_name,
                published_at, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `,
            args: [
              confusedPostId,
              rawId,
              source.id,
              source.category,
              "ক্যাটাগরি নির্ধারণ করা হয়নি",
              sp.rawText,
              "",
              media.path,
              media.kind,
              media.kind === "none"
                ? null
                : ((media as { origin?: string }).origin ?? "collector"),
              sp.fbPostUrl,
              source.page_name,
              slug,
              "pending_review",
              "[]",
              null,
              null,
              sp.authorName ?? null,
              null,
              now,
              now,
            ],
          });
          await replaceCollectorImages(confusedPostId, collected).catch(
            () => undefined,
          );
          stats.lowConfidence++;
          stats.pendingReview++;
          log(
            `[gate] "${source.page_name}" — no confident category and "${source.category}" is not in this DB — held for review · ${slug}`,
          );
          continue;
        }
        const outcome = await rewritePost({
          rawText: sp.rawText,
          sourceName: source.id,
          sourcePageName: source.page_name,
          category: postCategory,
          categoryConfig: config,
          categoryNameBn: cats.get(postCategory)?.displayNameBn,
          categoryDescriptionBn: cats.get(postCategory)?.descriptionBn,
          originalAuthorName: sp.authorName ?? null,
          policeHelpline: String(setRow.police_helpline ?? "999"),
          childHelpline: String(setRow.child_helpline ?? "109"),
          temperature: rewriteTemperature,
          resolver,
          log,
        });

        // STEP 6: semantic + image dedup within this run's post set.
        const dup = await checkDedup({
          fbPostUrl: sp.fbPostUrl,
          rawText: sp.rawText,
          phash,
          vector: outcome.embedding,
          skipExact: true, // the exact URL was just inserted as raw_post
          excludeRawId: rawId, // STEP 4 stored this post's own pHash on this row
        });
        if (dup.duplicate) {
          log(
            `[dedup] blocked ${dup.reason} → ${dup.matchedPostId ?? dup.matchedRawId ?? "?"}`,
          );
          stats.duplicatesBlocked++;
          continue;
        }

        // Reject unusable output BEFORE it reaches the database. A post with no
        // real title, a placeholder title, or an empty body is worse than no
        // post at all: it shows up in the queue and on the site as "শিরোনাম ছাড়া"
        // and costs a human to clean up.
        const unusable = unusableReason(outcome.rewritten);
        if (unusable) {
          log(`[skip] ${unusable} — ${sp.fbPostUrl}`);
          stats.skipped++;
          continue;
        }

        // STEP 5.5: the picture, now that the story is in Bangla.
        //
        // These steps used to run before the rewrite, so the only text available
        // was the source's — an English RSS lede or a Facebook caption. The result
        // was a poster captioned in English, made from a prompt about the wrong
        // language, on a site that publishes Bangla. Both the AI brief and the
        // plate now read the rewritten headline, standfirst and body, which is the
        // story a reader will actually meet: the render follows the article, and
        // the lettering is the article's own.
        //
        // STEP 5.5a: AI fallback hero image. Only when a post truly has no media
        // (nothing re-downloadable), the operator left the feature on, and there
        // is enough text to draw a subject from. Sensitive categories are always
        // skipped; the prompt itself bans text, logos, real people and children.
        if (
          media.kind === "none" &&
          aiHeroEnabled &&
          aiHeroProviderAvailable &&
          aiHeroEligible(source.category) &&
          (outcome.rewritten.title_bn ?? "").trim().length >= 8
        ) {
          try {
            const aiRel = await generateAIHero({
              title: outcome.rewritten.title_bn,
              // The brief reads the rewritten story, so the render is about the
              // article a reader will meet — not about the source's English lede.
              summary: [outcome.rewritten.summary_bn, outcome.rewritten.body_bn]
                .filter(Boolean)
                .join(" ")
                .slice(0, 1200),
              category: postCategory,
              source: source.page_name,
              log,
            });
            if (!aiRel) log("[ai-img] fallback complete — no image");
            if (aiRel) {
              media.kind = "image";
              media.path = aiRel;
              media.origin = "ai";
              let pub: string | null = null;
              try {
                pub = await uploadRemote(aiRel);
              } catch (err) {
                log(
                  `[media] AI hero remote upload failed: ${(err as Error).message}`,
                );
              }
              if (pub) {
                media.path = pub;
                log(`[media] AI hero uploaded → ${pub}`);
              } else {
                const mirrored = mirrorMediaFile(aiRel);
                if (mirrored.length > 0)
                  log(`[media] AI hero mirrored → ${mirrored[0]}`);
              }
              stats.aiHero++;
              collected.push({ path: media.path, kind: "image" });
            }
          } catch (err) {
            log(`[media] AI hero failed: ${(err as Error).message}`);
          }
        }

        /**
         * STEP 5.5b: the plate. A published story always has a picture.
         *
         * Everything above can fail: the source's media is 403'd, AI generation is
         * off, the provider is rate-limited or unconfigured. The old code then
         * published with `media_kind = "none"` and the card fell back to a gradient
         * — a story on a news site with no picture. This step draws the branded
         * 16:9 plate (wordmark, desk, headline, date) over a deterministic backdrop
         * derived from the story itself, so "no image" is no longer a publishable
         * state. It needs no network and no key.
         */
        if (media.kind === "none") {
          try {
            const plateTitle =
              (outcome.rewritten.title_bn ?? "").trim() || source.page_name;
            const plate = await composeStoryPlate({
              background: null,
              title: plateTitle,
              // The standfirst and the desk are what make the plate about *this*
              // story rather than a headline over a generic wash.
              summary: outcome.rewritten.summary_bn ?? null,
              category: postCategory,
              source: source.page_name,
              seed: `${source.id}:${plateTitle}:${postCategory}`,
            });
            const rel = randomMediaName("img", "webp");
            await processImage(plate, rel, { maxWidthPx: POSTER_FRAME.width });
            media.kind = "image";
            media.path = rel;
            media.origin = "plate";
            let pub: string | null = null;
            try {
              pub = await uploadRemote(rel);
            } catch (err) {
              log(`[plate] remote upload failed: ${(err as Error).message}`);
            }
            if (pub) {
              media.path = pub;
              log(`[plate] uploaded → ${pub}`);
            } else {
              const mirrored = mirrorMediaFile(rel);
              if (mirrored.length > 0) log(`[plate] mirrored → ${mirrored[0]}`);
            }
          } catch (err) {
            log(`[plate] failed: ${(err as Error).message}`);
          }
        }

        // Publisher gate: summarise and quote briefly, never republish. Checked
        // against the raw text, because a fluent copy reads exactly like our own
        // writing and a human reviewer cannot spot it from the queue alone.
        const overlap = checkRepublication(
          sp.rawText,
          `${outcome.rewritten.title_bn}
${outcome.rewritten.body_bn}`,
        );
        if (overlap.exceedsLimit) {
          stats.copiedText++;
          log(
            `[copy] ${overlap.longestRun} consecutive words copied from the source (limit ${overlap.limit}) — held for review · "${overlap.sample}"`,
          );
        }

        const decision = assessRisk(config, outcome.flags);
        const sourceType = sourceTypeFromUrl(sp.fbPostUrl);
        // Hard editorial gate: sensitive desks, political social posts, named
        // allegations, election/casualty/health claims always need a person.
        const humanGate = needsHumanReview({
          category: postCategory,
          sourceCategory: source.category,
          text: `${sp.rawText}
${outcome.rewritten.title_bn}
${outcome.rewritten.body_bn}`,
          sourceType,
          flags: outcome.flags,
        });
        if (humanGate.review) {
          log(`[review] ${humanGate.reason} — held · ${sp.fbPostUrl}`);
        }
        // A weak category match escalates regardless of what the category or the
        // safety flags say: the content may be fine, but its placement on the
        // site is a guess, and a human should confirm it.
        const status: PostStatus =
          lowConfidenceThisPost || overlap.exceedsLimit || humanGate.review
            ? "pending_review"
            : decision.status;
        // Facebook posts are a claim from a page, not our reporting. News copy
        // starts unverified until a human backs it with evidence.
        const verificationStatus =
          sourceType === "facebook" ? "source_claimed" : "unverified";
        const aiQuality = rewriteQuality({
          title_bn: outcome.rewritten.title_bn,
          body_bn: outcome.rewritten.body_bn,
          summary_bn: outcome.rewritten.summary_bn ?? "",
          flags: outcome.flags,
        });
        // Never auto-feature a social post, a sensitive desk, or anything that
        // went to human review. A human must approve the lead slot explicitly.
        const featureEligible =
          status === "published" &&
          !humanGate.review &&
          sourceType !== "facebook" &&
          ![
            "child-sexual-abuse",
            "extramarital-crime",
            "missing-children",
            "politics",
          ].includes(postCategory);
        const slug = makeSlug(outcome.rewritten.title_bn);
        const now = nowIso();
        const newPostId = crypto.randomUUID();
        await withTx(async (tx) => {
          const embeddingJson = outcome.embedding
            ? JSON.stringify(outcome.embedding)
            : null;
          await tx.execute({
            sql: `
              INSERT INTO posts (
                id, raw_post_id, source_id, category, title_bn, body_bn, summary_bn,
                media_path, media_kind, media_origin, source_url, source_name, slug, status,
                safety_flags, embedding, case_status, original_author_name,
                published_at, created_at, updated_at,
                verification_status, source_type, ai_rewrite_quality_score, is_feature_eligible
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `,
            args: [
              newPostId,
              rawId,
              source.id,
              postCategory,
              outcome.rewritten.title_bn,
              outcome.rewritten.body_bn,
              outcome.rewritten.summary_bn,
              media.path,
              media.kind,
              media.kind === "none"
                ? null
                : ((media as { origin?: string }).origin ?? "collector"),
              sp.fbPostUrl,
              source.page_name,
              slug,
              status,
              JSON.stringify(outcome.flags),
              embeddingJson,
              outcome.rewritten.case_status ?? null,
              sp.authorName ?? null,
              status === "published" ? now : null,
              now,
              now,
              verificationStatus,
              sourceType,
              aiQuality,
              featureEligible ? 1 : 0,
            ],
          });
          // vec0 row (invisible for local DBs when the extension is missing → ignore).
          if (outcome.embedding) {
            await tx
              .execute({
                sql: "INSERT INTO posts_vec (post_id, embedding) VALUES (?, ?)",
                args: [slug, JSON.stringify(outcome.embedding)],
              })
              .catch(() => {});
          }
        });
        await replaceCollectorImages(newPostId, collected).catch(
          () => undefined,
        );
        if (status === "published") stats.published++;
        else stats.pendingReview++;
        stats.rewritten++;
        const prov = outcome.provider;
        if (!stats.providerUsed!.includes(prov)) stats.providerUsed!.push(prov);
        log(`[post] ${status} · ${slug} · ${outcome.provider}`);
      } catch (err) {
        const msg = `[rewrite] ${source.page_name}: ${(err as Error).message}`;
        log(msg);
        stats.errors.push(msg);
      }
    }

    // Mark source scraped (successful pass clears its error inbox).
    await client.execute({
      sql: "UPDATE sources SET last_scraped_at = ? WHERE id = ?",
      args: [nowIso(), source.id],
    });
    await clearSourceErrors(source.id).catch(() => undefined);
  }

  // STEP 6.5: share the stories an editor selected for our Facebook Page.
  //
  // Nothing is shared automatically. The console sets `facebook_share =
  // 'queued'` on a published story; this step takes that queue, sends what the
  // guard allows, and writes the outcome back (`shared` / `failed` / `blocked`)
  // so the console can show exactly what went out and what did not. Disabled
  // unless both credentials exist; every failure here is non-fatal.
  const outbound = facebookPublishConfig();
  const queued = await listFacebookQueue(
    (outbound.enabled ? outbound.config.maxPerRun : 5) + 5,
  ).catch(() => []);
  if (queued.length === 0) {
    // Nothing selected: stay quiet. A run that shares nothing is normal.
  } else if (!outbound.enabled) {
    log(`[facebook:out] ${outbound.reason} — ${queued.length} story/stories waiting`);
  } else {
    const candidates: FacebookCandidate[] = queued.map((post) => ({
      id: post.id,
      slug: post.slug,
      titleBn: post.title_bn,
      summaryBn: post.summary_bn,
      category: post.category,
      verificationStatus: post.verification_status,
      safetyFlags: (post.safety_flags ?? []).map(String),
    }));
    const shared = await publishToFacebookPage(candidates, outbound.config, { log });
    stats.facebookPosted = shared.posted;
    stats.facebookFailed = shared.failed;
    if (shared.errors.length > 0) {
      stats.errors.push(...shared.errors.map((e) => `[facebook:out] ${e}`));
    }
    for (const outcomeItem of shared.outcomes) {
      if (!outcomeItem.id) continue;
      if (outcomeItem.ok) {
        await markFacebookShare(outcomeItem.id, "shared", {
          postId: outcomeItem.facebookPostId ?? null,
        }).catch(() => undefined);
      } else if (outcomeItem.blockedReason) {
        await markFacebookShare(outcomeItem.id, "blocked", {
          note: outcomeItem.blockedReason,
        }).catch(() => undefined);
      } else {
        // Stays retryable: the console shows "failed" with the reason and one
        // click re-queues it, instead of a silent drop.
        await markFacebookShare(outcomeItem.id, "failed", {
          note: outcomeItem.error ?? "unknown error",
        }).catch(() => undefined);
      }
    }
    log(
      `[facebook:out] posted=${shared.posted} failed=${shared.failed} skipped=${shared.skipped}`,
    );
  }

  // STEP 7: archive lifecycle (auto_rollover).
  try {
    await checkAndArchive(log);
  } catch (err) {
    log(`[archive] ${(err as Error).message}`);
  }

  const finished = nowIso();
  // One dead feed must not paint the whole run red. The run fails only when
  // every attempted source failed to scrape; per-source failures are still
  // counted in `sourcesFailed` and kept in `error`.
  const finalStatus = pipelineFinalStatus(stats);
  stats.status = finalStatus;
  await client.execute({
    sql: `
      UPDATE pipeline_runs
      SET finished_at = ?, status = ?, stats = ?, provider_used = ?, error = ?
      WHERE id = ?
    `,
    args: [
      finished,
      finalStatus,
      JSON.stringify({
        sources: stats.sources,
        sourcesSkipped: stats.sourcesSkipped,
        sourcesFailed: stats.sourcesFailed,
        errors: stats.errors.length,
        scraped: stats.scraped,
        rawInserted: stats.rawInserted,
        rewritten: stats.rewritten,
        duplicatesBlocked: stats.duplicatesBlocked,
        skipped: stats.skipped,
        emptyText: stats.emptyText,
        published: stats.published,
        pendingReview: stats.pendingReview,
        aiHero: stats.aiHero,
        facebookPosted: stats.facebookPosted,
        facebookFailed: stats.facebookFailed,
      }),
      stats.providerUsed!.join(","),
      stats.errors.slice(0, 5).join(" | "),
      runId,
    ],
  });

  const durationSeconds = Math.max(
    0,
    Math.round((Date.parse(finished) - Date.parse(started)) / 1000),
  );
  log(
    `[done] ${finalStatus} · sources=${stats.sources} skipped=${stats.sourcesSkipped} failed=${stats.sourcesFailed} ` +
      `scraped=${stats.scraped} rewritten=${stats.rewritten} published=${stats.published} ` +
      `review=${stats.pendingReview} duplicates=${stats.duplicatesBlocked} errors=${stats.errors.length} duration=${durationSeconds}s`,
  );
  log(`[done] details: ${JSON.stringify(stats)}`);
  return stats;
}

export { buildProvider, type LLMProviderRow };
