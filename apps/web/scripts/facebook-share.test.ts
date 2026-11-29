/**
 * The Facebook Page share is an editor's choice, not a side effect of
 * publishing.
 *
 * These checks pin the rule across the four places it has to hold: the API
 * vocabulary, the web control, the desktop control and the pipeline. A change
 * that starts sharing everything again — or a control that posts without an
 * explicit selection — fails here instead of on the Page.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../../..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

let passed = 0;
function check(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${(err as Error).message}`);
    process.exitCode = 1;
  }
}

const route = read("apps/web/src/app/api/posts/[id]/route.ts");
const panel = read("apps/web/src/components/admin/FacebookSharePanel.tsx");
const editor = read("apps/web/src/components/admin/PostEditor.tsx");
const pipeline = read("apps/scraper/src/pipeline.ts");
const publisher = read("apps/scraper/src/facebook-publish.ts");
const deskQueue = read("apps/desktop/src/screens/Queue.tsx");
const deskLib = read("apps/desktop/src/lib/tauri.ts");
const cli = read("apps/scraper/src/cli.ts");
const db = read("packages/db/src/index.ts");

check("the API accepts only the two directions an editor owns", () => {
  assert.match(route, /body\.facebook_share !== "queued" && body\.facebook_share !== "none"/);
  assert.match(route, /facebook_share must be queued or none/);
});

check("an unpublished story cannot be queued", () => {
  assert.match(route, /body\.facebook_share === "queued" && post\.status !== "published"/);
  assert.match(route, /only a published story can be queued for Facebook/);
});

check("an archived story is refused: its page is gone", () => {
  // An archived row keeps status 'published' but 404s, so sharing it would post
  // a dead link.
  assert.match(route, /an archived story has no public page to share/);
  assert.match(cli, /an archived story has no public page to share/);
  assert.match(
    db,
    /facebook_share = 'queued' AND status = 'published'[\s\S]{0,80}AND archived_at IS NULL/,
  );
});

check("the decision is audited with the same PATCH", () => {
  assert.match(route, /applied\.push\("facebook_share"\)/);
  assert.match(route, /"post\.update"/);
});

check("the web control sends the decision through the post route", () => {
  assert.match(panel, /`\/api\/posts\/\$\{postId\}`/);
  assert.match(panel, /facebook_share: next/);
  // The panel must not claim a share happened before the pipeline said so.
  assert.match(panel, /state === "shared"/);
});

check("the post editor renders the control", () => {
  assert.match(editor, /<FacebookSharePanel/);
  assert.match(editor, /initial=\{post\.facebook_share \?\? "none"\}/);
});

check("the pipeline shares the queue, never every published story", () => {
  assert.match(pipeline, /listFacebookQueue\(/);
  assert.match(pipeline, /facebook_share = 'queued'/);
  assert.doesNotMatch(pipeline, /shareQueue\.push/);
  // A published story must not be added to a share list as a side effect.
  assert.doesNotMatch(pipeline, /if \(status === "published"\) \{\s*stats\.published\+\+;\s*shareQueue/);
});

check("the outcome of every attempt is written back to the post", () => {
  assert.match(pipeline, /markFacebookShare\(outcomeItem\.id, "shared"/);
  assert.match(pipeline, /markFacebookShare\(outcomeItem\.id, "blocked"/);
  assert.match(pipeline, /markFacebookShare\(outcomeItem\.id, "failed"/);
});

check("a guard refusal and a failed call are reported separately", () => {
  assert.match(publisher, /blockedReason/);
  assert.match(publisher, /outcomes\.push/);
  // Leftovers past the run cap stay queued rather than being marked failed.
  assert.match(publisher, /left queued for a later run/);
});

check("the desktop toggle uses the runner, not a direct DB write", () => {
  assert.match(deskQueue, /deskQueueFacebook\(/);
  assert.match(deskLib, /\["queue", "facebook", id, "--share", share\]/);
  assert.match(cli, /action === "facebook"/);
  assert.match(cli, /only a published story can be queued for Facebook/);
});

check("the share guard still refuses sensitive desks and critical flags", () => {
  assert.match(publisher, /NEVER_SHARE_CATEGORIES/);
  assert.match(publisher, /"child-sexual-abuse"/);
  assert.match(publisher, /safetyFlags \?\? \[\]\)\.includes\("critical"\)/);
});

console.log(`\nfacebook share: ${passed} checks passed.`);
