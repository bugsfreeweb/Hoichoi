import assert from "node:assert/strict";
import {
  composeFacebookMessage,
  facebookPublishConfig,
  normaliseSiteUrl,
  publishToFacebookPage,
  redactToken,
  shareBlockReason,
  storyUrl,
  truncateGraphemes,
  type FacebookCandidate,
  type FacebookPublishConfig,
} from "../facebook-publish";

const baseConfig: FacebookPublishConfig = {
  pageId: "123456789012345",
  pageToken: "EAAG-page-token",
  siteUrl: "https://hoichoifeed.vercel.app",
  graphVersion: "v21.0",
  maxPerRun: 5,
  delayMs: 0,
  minVerification: "unverified",
};

// --- configuration -----------------------------------------------------------
const off = facebookPublishConfig({});
assert.equal(off.enabled, false);
assert.match(off.enabled === false ? off.reason : "", /FACEBOOK_PAGE_ID and FACEBOOK_PAGE_TOKEN/);

const onlyId = facebookPublishConfig({
  FACEBOOK_PAGE_ID: "123456789012345",
} as Record<string, string>);
assert.equal(onlyId.enabled, false);
assert.match(onlyId.enabled === false ? onlyId.reason : "", /FACEBOOK_PAGE_TOKEN/);

const vanity = facebookPublishConfig({
  FACEBOOK_PAGE_ID: "hoichoifeed",
  FACEBOOK_PAGE_TOKEN: "tok",
} as Record<string, string>);
assert.equal(vanity.enabled, false);
assert.match(vanity.enabled === false ? vanity.reason : "", /numeric Page id/);

const on = facebookPublishConfig({
  FACEBOOK_PAGE_ID: "123456789012345",
  FACEBOOK_PAGE_TOKEN: "tok",
  SITE_URL: "https://hoichoifeed.vercel.app/",
  FACEBOOK_MAX_POSTS_PER_RUN: "3",
  FACEBOOK_POST_DELAY_MS: "0",
  FACEBOOK_GRAPH_VERSION: "v22.0",
} as Record<string, string>);
assert.equal(on.enabled, true);
if (on.enabled) {
  const c = on.config;
  assert.equal(c.pageId, "123456789012345");
  assert.equal(c.siteUrl, "https://hoichoifeed.vercel.app");
  assert.equal(c.maxPerRun, 3);
  assert.equal(c.delayMs, 0);
  assert.equal(c.graphVersion, "v22.0");
  // Default is deliberately "share what the site already published".
  assert.equal(c.minVerification, "unverified");
  assert.equal(storyUrl(c.siteUrl, "abc"), "https://hoichoifeed.vercel.app/post/abc");
}

const badSite = facebookPublishConfig({
  FACEBOOK_PAGE_ID: "123456789012345",
  FACEBOOK_PAGE_TOKEN: "tok",
  SITE_URL: "not a url",
} as Record<string, string>);
assert.equal(badSite.enabled, false);

const badVersion = facebookPublishConfig({
  FACEBOOK_PAGE_ID: "123456789012345",
  FACEBOOK_PAGE_TOKEN: "tok",
  FACEBOOK_GRAPH_VERSION: "latest",
} as Record<string, string>);
assert.equal(badVersion.enabled, true);
if (badVersion.enabled) assert.equal(badVersion.config.graphVersion, "v21.0");

const badCap = facebookPublishConfig({
  FACEBOOK_PAGE_ID: "123456789012345",
  FACEBOOK_PAGE_TOKEN: "tok",
  FACEBOOK_MAX_POSTS_PER_RUN: "0",
} as Record<string, string>);
assert.equal(badCap.enabled, true);
if (badCap.enabled) assert.equal(badCap.config.maxPerRun, 5);

const graded = facebookPublishConfig({
  FACEBOOK_PAGE_ID: "123456789012345",
  FACEBOOK_PAGE_TOKEN: "tok",
  FACEBOOK_SHARE_MIN_VERIFICATION: "partially_verified",
} as Record<string, string>);
assert.equal(graded.enabled, true);
if (graded.enabled) assert.equal(graded.config.minVerification, "partially_verified");

// Prototype names must not be accepted as a grade.
const protoGrade = facebookPublishConfig({
  FACEBOOK_PAGE_ID: "123456789012345",
  FACEBOOK_PAGE_TOKEN: "tok",
  FACEBOOK_SHARE_MIN_VERIFICATION: "toString",
} as Record<string, string>);
assert.equal(protoGrade.enabled, true);
if (protoGrade.enabled) assert.equal(protoGrade.config.minVerification, "unverified");

assert.equal(normaliseSiteUrl("https://a.example/"), "https://a.example");
assert.equal(normaliseSiteUrl("ftp://a.example"), null);

// --- message composition -----------------------------------------------------
const candidate: FacebookCandidate = {
  slug: "shonar-golpo",
  titleBn: "সংসদে নতুন বিল পাস",
  summaryBn: "আজ সংসদে বিলটি পাস হয়েছে বলে জানানো হয়েছে।",
};

const link = "https://hoichoifeed.vercel.app/post/shonar-golpo";
const message = composeFacebookMessage(candidate, link);
assert.match(message, /^সংসদে নতুন বিল পাস/);
assert.ok(message.includes("আজ সংসদে বিলটি পাস হয়েছে"));
assert.ok(message.trimEnd().endsWith(link));

// Summary is trimmed before the link, never instead of it.
const long = composeFacebookMessage(
  { ...candidate, summaryBn: "ক".repeat(3_000) },
  link,
  400,
);
assert.ok(long.endsWith(link));
assert.ok(Array.from(long).length < 3_000);

// Graphemes: a Bangla conjunct counts as one unit and is never split.
// "ক্ষ্মণ" segments as ["ক্ষ্ম", "ণ"].
assert.equal(truncateGraphemes("ক্ষ্মণ", 2), "ক্ষ্মণ");
assert.equal(truncateGraphemes("ক্ষ্মণ", 1), "ক্ষ্ম…");
assert.equal(truncateGraphemes("আমার", 2), "আমা…");
assert.equal(truncateGraphemes("ab", 5), "ab");

// --- share guard -------------------------------------------------------------
assert.equal(shareBlockReason(candidate, baseConfig), null);
assert.match(
  shareBlockReason({ ...candidate, category: "missing-children" }, baseConfig) ?? "",
  /sensitive desk/,
);
assert.match(
  shareBlockReason({ ...candidate, safetyFlags: ["critical"] }, baseConfig) ?? "",
  /critical safety flag/,
);
assert.match(
  shareBlockReason(
    { ...candidate, verificationStatus: "unverified" },
    { minVerification: "verified" },
  ) ?? "",
  /below verified/,
);

// --- publishing --------------------------------------------------------------
const calls: Array<{ url: string; body: URLSearchParams }> = [];
const okFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  calls.push({
    url: String(input),
    body: new URLSearchParams(String(init?.body ?? "")),
  });
  return new Response(JSON.stringify({ id: `post_${calls.length}` }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}) as typeof fetch;

const outcome = await publishToFacebookPage(
  [
    candidate,
    { ...candidate, slug: "sensitive", category: "child-sexual-abuse" },
    { ...candidate, slug: "second", titleBn: "দ্বিতীয় সংবাদ" },
  ],
  { ...baseConfig, maxPerRun: 2 },
  { fetchImpl: okFetch },
);
assert.equal(outcome.posted, 2);
assert.equal(outcome.failed, 0);
assert.equal(outcome.skipped, 1);
assert.deepEqual(outcome.postIds, ["post_1", "post_2"]);
// One outcome per considered candidate, so the caller can write the result back
// per post: posted, refused by the guard, or failed.
assert.equal(outcome.outcomes.length, 3);
// Guard refusals are recorded first (they never reach the network), then the
// posted ones in send order.
const blockedOutcome = outcome.outcomes.find((o) => o.slug === "sensitive")!;
assert.equal(blockedOutcome.ok, false);
assert.match(blockedOutcome.blockedReason ?? "", /sensitive desk/);
const sentOutcomes = outcome.outcomes.filter((o) => o.slug !== "sensitive");
assert.deepEqual(
  sentOutcomes.map((o) => [o.slug, o.ok, o.facebookPostId]),
  [
    ["shonar-golpo", true, "post_1"],
    ["second", true, "post_2"],
  ],
);
assert.equal(calls.length, 2);
assert.equal(calls[0]!.url, "https://graph.facebook.com/v21.0/123456789012345/feed");
assert.equal(calls[0]!.body.get("access_token"), "EAAG-page-token");
// Exact equality rather than a substring check: the message is composed by
// `composeFacebookMessage`, so asserting the whole string also catches a link
// appended twice or a headline dropped.
assert.equal(calls[0]!.body.get("message"), message);
assert.equal(calls[0]!.body.get("link"), link);

// The run cap leaves the rest queued for a later run instead of flooding the
// Page, so they are NOT reported as skipped or failed — they stay selected.
const capped = await publishToFacebookPage(
  [
    candidate,
    { ...candidate, slug: "b" },
    { ...candidate, slug: "c" },
  ],
  { ...baseConfig, maxPerRun: 1 },
  { fetchImpl: okFetch },
);
assert.equal(capped.posted, 1);
assert.equal(capped.skipped, 0);
assert.equal(capped.outcomes.length, 1);

// A Graph error is contained, named, and never leaks the token.
const failFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
  const body = new URLSearchParams(String(init?.body ?? ""));
  return new Response(
    JSON.stringify({
      error: {
        message: `Invalid token ${body.get("access_token")} (code 190)`,
        code: 190,
      },
    }),
    { status: 400, headers: { "content-type": "application/json" } },
  );
}) as typeof fetch;

const failed = await publishToFacebookPage(
  [candidate, { ...candidate, slug: "b" }],
  baseConfig,
  { fetchImpl: failFetch },
);
assert.equal(failed.posted, 0);
assert.equal(failed.failed, 2);
assert.equal(failed.errors.length, 2);
assert.equal(failed.outcomes.length, 2);
assert.ok(failed.outcomes.every((o) => o.ok === false && Boolean(o.error)));
assert.ok(!failed.errors.join(" ").includes("EAAG-page-token"));
assert.ok(failed.errors.join(" ").includes("[redacted]"));

// A thrown fetch (DNS failure) is not fatal either.
const throwingFetch = (async () => {
  throw new Error("getaddrinfo ENOTFOUND graph.facebook.com");
}) as typeof fetch;
const threw = await publishToFacebookPage([candidate], baseConfig, {
  fetchImpl: throwingFetch,
});
assert.equal(threw.failed, 1);
assert.equal(threw.posted, 0);

// No candidates → no network call, no error.
const empty = await publishToFacebookPage([], baseConfig, { fetchImpl: okFetch });
assert.equal(empty.posted, 0);
assert.equal(empty.failed, 0);

assert.equal(redactToken("a SECRET b", "SECRET"), "a [redacted] b");
assert.equal(redactToken("nothing", ""), "nothing");

console.log("[scraper] outbound facebook checks pass");
