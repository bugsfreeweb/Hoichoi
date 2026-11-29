-- English names for the ad inventory.
--
-- The advertise page is bilingual, but slot names and descriptions live only in
-- the database. An English reader therefore saw "আর্টিকেল ইন-বডি" and a Bangla
-- one-line description inside otherwise English copy.
--
-- `name`/`description` keep meaning "the Bangla label" so every existing reader
-- and the admin console behave exactly as before; the new columns are additive
-- and fall back to the Bangla text when a slot has no English label yet.

ALTER TABLE ad_slots ADD COLUMN name_en TEXT;
ALTER TABLE ad_slots ADD COLUMN description_en TEXT;

UPDATE ad_slots SET name_en = 'Home banner',
  description_en = 'Platform-sponsored banner before the main content on the homepage.'
  WHERE slot_key = 'home_leaderboard';
UPDATE ad_slots SET name_en = 'Home strip',
  description_en = 'Platform-sponsored strip inside the homepage content feed.'
  WHERE slot_key = 'home_strip';
UPDATE ad_slots SET name_en = 'Article banner',
  description_en = 'Platform-sponsored banner before the article content.'
  WHERE slot_key = 'article_leaderboard';
UPDATE ad_slots SET name_en = 'Article side card',
  description_en = 'An extra platform-sponsored card on the article page.'
  WHERE slot_key = 'article_rect';
UPDATE ad_slots SET name_en = 'Home in-feed',
  description_en = 'Rotating HTML/Google or platform ad placement inside the homepage news grid.'
  WHERE slot_key = 'home_infeed';
UPDATE ad_slots SET name_en = 'Home lead sponsor',
  description_en = 'Native sponsor row directly below the homepage lead story.'
  WHERE slot_key = 'home_lead_sponsor';
UPDATE ad_slots SET name_en = 'Home feed · first',
  description_en = 'First in-feed ad in the homepage recent grid.'
  WHERE slot_key = 'home_feed_1';
UPDATE ad_slots SET name_en = 'Home feed · second',
  description_en = 'Second in-feed ad in the homepage recent grid.'
  WHERE slot_key = 'home_feed_2';
UPDATE ad_slots SET name_en = 'Article in-body',
  description_en = 'In-body unit between the paragraphs of a report.'
  WHERE slot_key = 'post_inarticle';
UPDATE ad_slots SET name_en = 'Article end cap',
  description_en = 'Billboard unit at the end of a report, before the comments.'
  WHERE slot_key = 'post_endcap';
UPDATE ad_slots SET name_en = 'Related · in-feed',
  description_en = 'In-feed unit inside the “more from this desk” grid.'
  WHERE slot_key = 'post_related_infeed';
UPDATE ad_slots SET name_en = 'Article sticky side',
  description_en = 'Half-page unit that stays alongside the article sidebar while you scroll.'
  WHERE slot_key = 'post_sidebar_sticky';
UPDATE ad_slots SET name_en = 'Desk · top banner',
  description_en = 'Leaderboard below the heading of a desk page.'
  WHERE slot_key = 'category_top_leaderboard';
UPDATE ad_slots SET name_en = 'Desk · in-feed',
  description_en = 'In-feed unit in a desk page grid.'
  WHERE slot_key = 'category_infeed';
UPDATE ad_slots SET name_en = 'Global footer strip',
  description_en = 'Branded strip above the footer on every page.'
  WHERE slot_key = 'global_footer_strip';
UPDATE ad_slots SET name_en = 'Mobile anchor',
  description_en = 'Unit pinned to the bottom of the screen on mobile (small screens only).'
  WHERE slot_key = 'global_mobile_anchor';
