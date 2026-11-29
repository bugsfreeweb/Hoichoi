-- Outbound Facebook selection.
--
-- Sharing every published story to our Page was the wrong default: the desks
-- publish dozens of routine items a day and a Page that mirrors all of them
-- reads as a firehose, including stories the editorial policy would rather not
-- amplify. An editor now marks a story for the Page, and the pipeline shares
-- only what was marked.
--
--   none     — not selected (the default; nothing is shared)
--   queued   — an editor asked for this story to be shared
--   shared   — the pipeline posted it (facebook_post_id/facebook_shared_at set)
--   failed   — the Graph call failed; the note says why, and it stays retryable
--   blocked  — the share guard refused it (sensitive desk / critical flag)
--
-- The column is separate from `status` on purpose: publishing a story and
-- choosing it for a social channel are different decisions made by different
-- triggers, and one must never imply the other.

ALTER TABLE posts ADD COLUMN facebook_share TEXT NOT NULL DEFAULT 'none';
ALTER TABLE posts ADD COLUMN facebook_post_id TEXT;
ALTER TABLE posts ADD COLUMN facebook_shared_at TEXT;
ALTER TABLE posts ADD COLUMN facebook_share_note TEXT;

CREATE INDEX IF NOT EXISTS idx_posts_facebook_share
  ON posts(facebook_share, status, published_at);
