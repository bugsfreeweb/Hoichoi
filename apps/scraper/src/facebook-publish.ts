import type { CategorySlug, VerificationStatus } from "@hoichoi/shared-types";

/**
 * Outbound publishing: share our own published stories on our Facebook Page.
 *
 * Collection (facebook.ts) reads Facebook. This module writes to Facebook, and
 * the two are deliberately separate: a collector failure must never stop a
 * story reaching the site, and a page-post failure must never fail a pipeline
 * run. Every function here therefore reports instead of throwing at the caller.
 *
 * Credentials are operator-supplied deployment secrets and are never defaulted:
 *   FACEBOOK_PAGE_ID     — the numeric Page id (not the /slug vanity name)
 *   FACEBOOK_PAGE_TOKEN  — a Page token with `pages_manage_posts`
 *
 * A user token, or a token without that permission, fails at the Graph call
 * with a clear message rather than silently posting as a person.
 */

export interface FacebookPublishConfig {
  pageId: string;
  pageToken: string;
  /** Public site origin used to build the story link. No trailing slash. */
  siteUrl: string;
  /** Graph API version, e.g. `v21.0`. */
  graphVersion: string;
  /** Hard cap per run so one busy scrape cannot flood the Page. */
  maxPerRun: number;
  /** Pause between successive Graph calls, in milliseconds. */
  delayMs: number;
  /** Minimum verification grade a story needs before it is shared. */
  minVerification: VerificationStatus;
}

export type FacebookConfigResult =
  | { enabled: true; config: FacebookPublishConfig }
  | { enabled: false; reason: string };

export interface FacebookCandidate {
  /** The `posts.id` this candidate came from, so the outcome can be written back. */
  id?: string;
  slug: string;
  titleBn: string;
  summaryBn?: string | null;
  category?: CategorySlug | string | null;
  categoryNameBn?: string | null;
  verificationStatus?: VerificationStatus | null;
  /** Safety flags from the rewrite step; `critical` blocks sharing. */
  safetyFlags?: string[] | null;
}

export interface FacebookPublishResult {
  posted: number;
  failed: number;
  skipped: number;
  /** Public Facebook post ids, in the order they were created. */
  postIds: string[];
  /** Short, token-free reasons for anything that did not post. */
  errors: string[];
  /**
   * One row per candidate that was considered, so the caller can persist the
   * outcome per post: posted, refused by the guard, or failed.
   */
  outcomes: FacebookOutcome[];
}

export interface FacebookOutcome {
  id?: string;
  slug: string;
  ok: boolean;
  /** Set when this candidate was never attempted, and why. */
  blockedReason?: string;
  facebookPostId?: string;
  error?: string;
}

/**
 * Desks whose stories are never auto-shared to our Page.
 *
 * These are the desks where a story names a victim, a child, or a private
 * relationship. Sharing them on our own Page amplifies the harm the editorial
 * policy exists to limit, and the source post is often a claim rather than
 * verified reporting.
 */
export const NEVER_SHARE_CATEGORIES: ReadonlySet<string> = new Set([
  "child-sexual-abuse",
  "extramarital-crime",
  "missing-children",
  "politics",
]);

const VERIFICATION_RANK: Record<VerificationStatus, number> = {
  retracted: 0,
  disputed: 1,
  unverified: 2,
  source_claimed: 3,
  // Legacy vocabulary kept for old rows; ranked with its modern equivalent.
  single_source: 3,
  multi_source: 3,
  partially_verified: 4,
  corrected: 4,
  verified: 5,
  human_verified: 5,
};

function envValue(
  env: Record<string, string | undefined>,
  name: string,
): string {
  return (env[name] ?? "").trim();
}

function positiveInt(value: string, fallback: number): number {
  if (!/^\d+$/.test(value)) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function nonNegativeInt(value: string, fallback: number): number {
  if (!/^\d+$/.test(value)) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * Drop trailing slashes without a backtracking regex.
 *
 * `/\/+$/` on attacker-controlled input is a polynomial-ReDoS candidate for
 * CodeQL even though it is linear here; a loop is unambiguous and free.
 */
function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === "/") end -= 1;
  return value.slice(0, end);
}

/** Normalise an origin, keeping an optional base path but no trailing slash. */
export function normaliseSiteUrl(raw: string): string | null {
  const trimmed = stripTrailingSlashes(raw.trim());
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return `${url.origin}${stripTrailingSlashes(url.pathname)}`;
  } catch {
    return null;
  }
}

/**
 * Read the outbound credentials from the environment.
 *
 * Deliberately not cached: the desktop daemon applies a per-request env block,
 * so a cached "disabled" answer from a run before the operator added the secret
 * would keep outbound posting off forever.
 */
export function facebookPublishConfig(
  env: Record<string, string | undefined> = process.env,
): FacebookConfigResult {
  const pageId = envValue(env, "FACEBOOK_PAGE_ID");
  const pageToken = envValue(env, "FACEBOOK_PAGE_TOKEN");
  const missing: string[] = [];
  if (!pageId) missing.push("FACEBOOK_PAGE_ID");
  if (!pageToken) missing.push("FACEBOOK_PAGE_TOKEN");
  if (missing.length > 0) {
    return {
      enabled: false,
      reason: `outbound Facebook posting is off: ${missing.join(" and ")} not set`,
    };
  }
  if (!/^\d{5,25}$/.test(pageId)) {
    return {
      enabled: false,
      reason:
        "outbound Facebook posting is off: FACEBOOK_PAGE_ID must be the numeric Page id",
    };
  }

  const siteUrl = normaliseSiteUrl(
    envValue(env, "SITE_URL") ||
      envValue(env, "NEXT_PUBLIC_SITE_URL") ||
      "https://hoichoifeed.vercel.app",
  );
  if (!siteUrl) {
    return {
      enabled: false,
      reason:
        "outbound Facebook posting is off: SITE_URL is not a valid http(s) origin",
    };
  }

  const versionRaw = envValue(env, "FACEBOOK_GRAPH_VERSION");
  const graphVersion = /^v\d+\.\d+$/.test(versionRaw) ? versionRaw : "v21.0";

  // Default: share what the site itself already published. Sensitive desks and
  // critical safety flags are filtered separately in `shareBlockReason`, so this
  // is about grade alone. Raise it to `verified` once human verification is
  // staffed and only backed stories should reach the Page.
  const minRaw = envValue(env, "FACEBOOK_SHARE_MIN_VERIFICATION");
  const minVerification: VerificationStatus =
    Object.hasOwn(VERIFICATION_RANK, minRaw)
      ? (minRaw as VerificationStatus)
      : "unverified";

  return {
    enabled: true,
    config: {
      pageId,
      pageToken,
      siteUrl,
      graphVersion,
      // Five per run is about one new story every 90 minutes at the current
      // eight-hourly cadence, which reads as a Page rather than a firehose.
      maxPerRun: positiveInt(envValue(env, "FACEBOOK_MAX_POSTS_PER_RUN"), 5),
      delayMs: nonNegativeInt(envValue(env, "FACEBOOK_POST_DELAY_MS"), 5_000),
      minVerification,
    },
  };
}

/** Public link for a published story. */
export function storyUrl(siteUrl: string, slug: string): string {
  return `${stripTrailingSlashes(siteUrl)}/post/${encodeURIComponent(slug)}`;
}

/** Truncate on grapheme boundaries so a Bangla conjunct is never split. */
export function truncateGraphemes(text: string, limit: number): string {
  const segmenter =
    typeof Intl !== "undefined" && "Segmenter" in Intl
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : null;
  const units = segmenter
    ? Array.from(segmenter.segment(text), (part) => part.segment)
    : Array.from(text);
  if (units.length <= limit) return text;
  // Keep `limit` whole graphemes and mark the cut. Slicing to `limit - 1` would
  // return a bare "…" for a limit of 1, which is worse than one unit over.
  return units.slice(0, Math.max(1, limit)).join("").trimEnd() + "…";
}

/**
 * Message body for the Page post.
 *
 * The headline leads, the summary explains, the link is last so Facebook
 * unfurls a preview from the story's own Open Graph tags. Nothing here invents
 * a fact, a quote or a claim about verification: the copy is the story we
 * already published.
 */
export function composeFacebookMessage(
  candidate: FacebookCandidate,
  link: string,
  limit = 1_200,
): string {
  const title = candidate.titleBn.trim();
  const summary = (candidate.summaryBn ?? "").trim();
  const reserved = title.length + link.length + 8;
  const summaryBudget = Math.max(0, limit - reserved);
  const shortSummary =
    summary && summaryBudget > 40
      ? truncateGraphemes(summary, summaryBudget)
      : "";
  return [title, shortSummary, link].filter((part) => part.length > 0).join("\n\n");
}

/** Why a candidate must not be shared, or null when it may be. */
export function shareBlockReason(
  candidate: FacebookCandidate,
  config?: Pick<FacebookPublishConfig, "minVerification">,
): string | null {
  const category = (candidate.category ?? "").toString();
  if (NEVER_SHARE_CATEGORIES.has(category)) {
    return `sensitive desk (${category}) is never auto-shared`;
  }
  if ((candidate.safetyFlags ?? []).includes("critical")) {
    return "story carries a critical safety flag";
  }
  const grade = candidate.verificationStatus ?? "unverified";
  const minimum = config?.minVerification ?? "unverified";
  if (VERIFICATION_RANK[grade] < VERIFICATION_RANK[minimum]) {
    return `verification grade ${grade} is below ${minimum}`;
  }
  return null;
}

interface PublishDeps {
  fetchImpl?: typeof fetch;
  log?: (message: string) => void;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Post the candidates to the Page, one at a time, honouring the run cap.
 *
 * Every failure is contained: a revoked token, a rate limit or a network drop
 * is recorded in `errors` and the run continues. The token itself is never
 * included in a log line or an error string.
 */
export async function publishToFacebookPage(
  candidates: FacebookCandidate[],
  config: FacebookPublishConfig,
  deps: PublishDeps = {},
): Promise<FacebookPublishResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const log = deps.log ?? (() => undefined);
  const sleep = deps.sleep ?? defaultSleep;
  const result: FacebookPublishResult = {
    posted: 0,
    failed: 0,
    skipped: 0,
    postIds: [],
    errors: [],
    outcomes: [],
  };
  if (candidates.length === 0) return result;

  const eligible: FacebookCandidate[] = [];
  for (const candidate of candidates) {
    const reason = shareBlockReason(candidate, config);
    if (reason) {
      result.skipped++;
      result.outcomes.push({
        id: candidate.id,
        slug: candidate.slug,
        ok: false,
        blockedReason: reason,
      });
      log(`[facebook:out] skip ${candidate.slug}: ${reason}`);
      continue;
    }
    eligible.push(candidate);
  }

  const batch = eligible.slice(0, config.maxPerRun);
  const overflow = eligible.length - batch.length;
  if (overflow > 0) {
    // Left in the queue on purpose: the console still shows them as selected and
    // the next run picks them up, so a busy day never silently loses stories.
    log(
      `[facebook:out] run cap ${config.maxPerRun}; ${overflow} story/stories left queued for a later run`,
    );
  }

  for (let i = 0; i < batch.length; i++) {
    const candidate = batch[i]!;
    const link = storyUrl(config.siteUrl, candidate.slug);
    const message = composeFacebookMessage(candidate, link);
    const url = `https://graph.facebook.com/${config.graphVersion}/${config.pageId}/feed`;
    try {
      const response = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          message,
          link,
          access_token: config.pageToken,
        }).toString(),
        signal:
          typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
            ? AbortSignal.timeout(20_000)
            : undefined,
      });
      const payload = (await response.json().catch(() => null)) as
        | { id?: string; error?: { message?: string; code?: number } }
        | null;
      if (!response.ok || !payload?.id) {
        const detail = payload?.error?.message ?? `HTTP ${response.status}`;
        throw new Error(redactToken(detail, config.pageToken));
      }
      result.posted++;
      result.postIds.push(payload.id);
      result.outcomes.push({
        id: candidate.id,
        slug: candidate.slug,
        ok: true,
        facebookPostId: payload.id,
      });
      log(`[facebook:out] posted ${candidate.slug} → ${payload.id}`);
    } catch (err) {
      result.failed++;
      const messageText = redactToken(
        (err as Error).message ?? "unknown error",
        config.pageToken,
      );
      result.errors.push(`${candidate.slug}: ${messageText}`);
      result.outcomes.push({
        id: candidate.id,
        slug: candidate.slug,
        ok: false,
        error: messageText,
      });
      log(`[facebook:out] failed ${candidate.slug}: ${messageText}`);
    }
    if (i < batch.length - 1 && config.delayMs > 0) await sleep(config.delayMs);
  }
  return result;
}

/** Remove a pasted token from any string that may reach a log or the dashboard. */
export function redactToken(text: string, token: string): string {
  if (!token) return text;
  return text.split(token).join("[redacted]");
}
