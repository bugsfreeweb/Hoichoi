"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  DEFAULT_APP_CONFIG,
  type SiteAppConfig,
  type SiteSettings,
  type SectionState,
} from "@hoichoi/shared-types";
import type { RecentPipelineRun } from "@hoichoi/db";
import {
  SettingsCtx,
  type AdsForm,
  type IdentityForm,
  type MaintenanceInbox,
} from "./state";
import { SiteSection } from "./SiteSection";
import { AdsSection } from "./AdsSection";
import { VisibilitySection } from "./VisibilitySection";
import { MaintenanceEditor } from "./MaintenanceEditor";
import { LiveEventsSettings } from "./LiveEventsSettings";
import { OperationsSection } from "./OperationsSection";
import { MailSection } from "./MailSection";
import { MediaStorageSection } from "./MediaStorageSection";
import { VariantSwitcher } from "@/components/admin/VariantSwitcher";
import { TypographySection } from "./TypographySection";
import { useBi } from "@/components/i18n/LocaleProvider";

type Tab =
  | "site"
  | "visibility"
  | "live-events"
  | "ads"
  | "design"
  | "fonts"
  | "media"
  | "mail"
  | "maintenance"
  | "operations";

const TABS: Array<{ key: Tab; emoji: string; bn: string; en: string }> = [
  { key: "site", emoji: "📰", bn: "সাইট", en: "Site" },
  { key: "visibility", emoji: "👁️", bn: "ভিজিবিলিটি", en: "Visibility" },
  { key: "live-events", emoji: "📡", bn: "লাইভ ইভেন্ট", en: "Live events" },
  { key: "ads", emoji: "📣", bn: "বিজ্ঞাপন", en: "Ads" },
  { key: "design", emoji: "🎨", bn: "ডিজাইন", en: "Design" },
  { key: "fonts", emoji: "🔤", bn: "ফন্ট স্টুডিও", en: "Fonts Studio" },
  { key: "media", emoji: "🖼️", bn: "মিডিয়া স্টোরেজ", en: "Media Storage" },
  { key: "mail", emoji: "✉️", bn: "মেইল", en: "Mail" },
  { key: "maintenance", emoji: "🛠️", bn: "রক্ষণাবেক্ষণ", en: "Maintenance" },
  { key: "operations", emoji: "⚙️", bn: "অপারেশন", en: "Operations" },
];

function toIdentity(s: SiteSettings): IdentityForm {
  return {
    site_name: s.site_name,
    slogan_bn: s.slogan_bn,
    tagline: s.tagline,
    logo_url: s.logo_url ?? "",
    favicon_url: s.favicon_url ?? "",
    accent_color: s.accent_color,
    footer_about_bn: s.footer_about_bn ?? "",
    contact_email: s.contact_email,
    police_helpline: s.police_helpline,
    child_helpline: s.child_helpline,
    pipeline_hours: s.pipeline_hours,
    archive_visible_days: s.archive_visible_days,
    archive_retention_days: s.archive_retention_days,
  };
}

function toAds(s: SiteSettings): AdsForm {
  return {
    ad_leaderboard_html: s.ad_leaderboard_html ?? "",
    ad_rect_html: s.ad_rect_html ?? "",
    ad_infeed_html: s.ad_infeed_html ?? "",
    ad_strip_html: s.ad_strip_html ?? "",
  };
}

/**
 * Tabbed settings console. One shared object for the whole console, saved with
 * a single "সংরক্ষণ করুন" — a nested maintenance subtree and the visibility
 * knobs both ride inside `app_config_json`, so the browser builds one faithful
 * SiteAppConfig and the server PATCH only whitelists known fields.
 */
export function SettingsConsole({
  initial,
  initialRuns,
  inbox,
  sections,
  siteVariant,
  initialTab,
  liveEventCount,
}: {
  initial: SiteSettings;
  initialRuns: RecentPipelineRun[];
  inbox: MaintenanceInbox | null;
  sections: SectionState[];
  siteVariant: string;
  initialTab?: string;
  liveEventCount: number;
}) {
  // The sidebar template and the hero's server-side defaults are read in a
  // server component; without this the console kept the old panel until the
  // page was reloaded by hand. `router.refresh()` re-renders the current route
  // in place, which is what "apply" has to mean.
  const router = useRouter();
  const b = useBi();
  const [tab, setTab] = useState<Tab>(() =>
    TABS.some((t) => t.key === initialTab) ? (initialTab as Tab) : "site",
  );
  const [identity, setIdentityRaw] = useState<IdentityForm>(() =>
    toIdentity(initial),
  );
  const [ads, setAdsRaw] = useState<AdsForm>(() => toAds(initial));
  const [cfg, setCfgRaw] = useState<SiteAppConfig>(() => {
    try {
      const parsed = initial.app_config_json
        ? (JSON.parse(initial.app_config_json) as Partial<SiteAppConfig>)
        : {};
      const base: SiteAppConfig = JSON.parse(
        JSON.stringify(DEFAULT_APP_CONFIG),
      );
      return {
        ...base,
        ...parsed,
        maintenance: { ...base.maintenance, ...(parsed.maintenance ?? {}) },
        live_events: { ...base.live_events, ...(parsed.live_events ?? {}) },
        typography: { ...base.typography, ...(parsed.typography ?? {}) },
      };
    } catch {
      return JSON.parse(JSON.stringify(DEFAULT_APP_CONFIG));
    }
  });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<null | "ok" | "err" | "denied">(null);

  const patchIdentity = (p: Partial<IdentityForm>) => {
    setIdentityRaw((prev) => ({ ...prev, ...p }));
    setDirty(true);
  };
  const patchAds = (p: Partial<AdsForm>) => {
    setAdsRaw((prev) => ({ ...prev, ...p }));
    setDirty(true);
  };
  const setCfg = (updater: (c: SiteAppConfig) => SiteAppConfig) => {
    setCfgRaw(updater);
    setDirty(true);
  };

  const ctx = {
    identity,
    setIdentity: patchIdentity,
    ads,
    setAds: patchAds,
    cfg,
    setCfg,
    dirty,
  };

  const save = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...identity,
          ...ads,
          app_config_json: JSON.stringify(cfg),
        }),
      });
      if (res.status === 401 || res.status === 403) return setStatus("denied");
      if (!res.ok) return setStatus("err");
      setDirty(false);
      setStatus("ok");
      router.refresh();
      setTimeout(() => setStatus(null), 4000);
    } catch {
      setStatus("err");
    } finally {
      setSaving(false);
    }
  };

  const resetDefaults = async () => {
    if (
      !window.confirm(
        b(
          "visibility ও maintenance কনফিগ সব ডিফল্টে ফিরে যাবে — নিশ্চিত?",
          "Visibility and maintenance configuration will return to their defaults — continue?",
        ),
      )
    )
      return;
    const base: SiteAppConfig = JSON.parse(JSON.stringify(DEFAULT_APP_CONFIG));
    setCfgRaw(base);
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ app_config_json: JSON.stringify(base) }),
      });
      if (res.status === 401 || res.status === 403) return setStatus("denied");
      if (!res.ok) return setStatus("err");
      setDirty(false);
      setStatus("ok");
      router.refresh();
      setTimeout(() => setStatus(null), 4000);
    } catch {
      setStatus("err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCtx.Provider value={ctx}>
      <div className="mt-6">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-ink/20 bg-paper-deep p-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-[13px] font-bold transition-all ${
                tab === t.key
                  ? "bg-ink text-paper"
                  : "text-ink-soft hover:bg-ink/8 hover:text-ink"
              }`}
            >
              <span>{t.emoji}</span>
              <span>{b(t.bn, t.en)}</span>
              {t.key === "maintenance" && cfg.maintenance_mode && (
                <span
                  className="h-1.5 w-1.5 rounded-full bg-alizarin"
                  title={b("মেইনটেন্যান্স চালু", "Maintenance mode on")}
                />
              )}
              {t.key === "visibility" && dirty && (
                <span
                  className="h-1.5 w-1.5 rounded-full bg-lime"
                  title={b("অসংরক্ষিত পরিবর্তন", "Unsaved changes")}
                />
              )}
            </button>
          ))}
        </div>

        <div className="mt-4">
          {tab === "site" && <SiteSection />}
          {tab === "visibility" && <VisibilitySection />}
          {tab === "live-events" && (
            <LiveEventsSettings eventCount={liveEventCount} />
          )}
          {tab === "ads" && <AdsSection />}
          {tab === "design" && (
            <div className="border border-ink/15 bg-paper-deep/40 p-2 sm:p-4">
              <div className="mb-4">
                <h3 className="font-sans-bn text-[17px] font-bold text-ink">
                  {b("নকশা ও ভ্যারিয়েন্ট", "Design and variants")}
                </h3>
                <p className="mt-1 max-w-4xl text-[12.5px] leading-relaxed text-ink-soft">
                  {b(
                    "পুরো সাইটের নকশা এখান থেকেই বাছুন, প্রয়োগের আগে লাইভ প্রিভিউ দেখুন এবং যেকোনো সময় ডিফল্টে ফিরে যান। এই ট্যাবের পরিবর্তনগুলো আলাদাভাবে সাথে সাথে সংরক্ষিত হয় — নিচের “সংরক্ষণ করুন” বোতাম এর জন্য প্রয়োজন নেই।",
                    "Choose the whole site's design here, preview it live before applying, and return to the default at any time. Changes on this tab are saved immediately on their own — the “Save” button below is not needed.",
                  )}
                </p>
              </div>
              <VariantSwitcher
                initialSections={sections}
                initialSiteVariant={siteVariant}
                accentColor={initial.accent_color}
                fullWidth
              />
            </div>
          )}
          {tab === "fonts" && (
            <div className="border border-ink/15 bg-paper-deep/40 p-2 sm:p-4">
              <div className="mb-4">
                <h3 className="font-sans-bn text-[17px] font-bold text-ink">
                  {b("ফন্ট স্টুডিও", "Font studio")}
                </h3>
                <p className="mt-1 max-w-4xl text-[12.5px] leading-relaxed text-ink-soft">
                  {b(
                    "পুরো সাইট, অ্যাডমিন কনসোল ও ডেস্কটপ অ্যাপের টাইপোগ্রাফি এখান থেকেই নিয়ন্ত্রণ হবে। এখন শিরোনাম, বডি ও ট্যাগ/বিভাগ আলাদা বেছে নেওয়া যায়; প্রতিটি সেকশনের নিজস্ব ফন্ট এই স্টুডিওতেই যোগ হবে। ফন্টের পরিবর্তন সঙ্গে সঙ্গে সংরক্ষিত হয় — নিচের “সংরক্ষণ করুন” বোতাম লাগবে না।",
                    "Typography for the whole site, the admin console and the desktop app is controlled from here. Headlines, body text and tags/desks can be chosen separately, and each section's own font is added in this same studio. Font changes save immediately — the “Save” button below is not needed.",
                  )}
                </p>
              </div>
              <TypographySection />
            </div>
          )}
          {tab === "media" && (
            <MediaStorageSection
              initialJson={initial.media_storage_json}
              onSave={async (json) => {
                const res = await fetch("/api/settings", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ media_storage_json: json }),
                });
                if (!res.ok) throw new Error(b("সংরক্ষণ ব্যর্থ হয়েছে", "Saving failed"));
              }}
            />
          )}
          {tab === "mail" && <MailSection />}
          {tab === "maintenance" && <MaintenanceEditor />}
          {tab === "operations" && (
            <OperationsSection
              initialRuns={initialRuns}
              inbox={inbox}
              collectionPaused={initial.collection_paused === 1}
              collectionPausedReason={initial.collection_paused_reason ?? null}
            />
          )}
        </div>

        {tab !== "design" && tab !== "fonts" && tab !== "media" && (
          <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-ink/15 pt-4">
            <button
              onClick={() => void save()}
              disabled={saving || !dirty}
              className="flex items-center gap-2 border-2 border-ink bg-ink px-6 py-2.5 text-[13px] font-bold text-on-accent transition hover:bg-alizarin disabled:cursor-not-allowed disabled:opacity-40"
            >
              {saving
                ? b("সংরক্ষণ হচ্ছে…", "Saving…")
                : dirty
                  ? b("সংরক্ষণ করুন →", "Save →")
                  : b("✓ সংরক্ষিত", "✓ Saved")}
            </button>
            <button
              onClick={() => void resetDefaults()}
              disabled={saving}
              className="flex items-center gap-2 border-2 border-ink/30 px-5 py-2.5 text-[13px] font-bold text-ink-soft transition hover:border-alizarin hover:text-alizarin disabled:cursor-not-allowed disabled:opacity-40"
            >
              ⟲ {b("ডিফল্টে রিসেট", "Reset to defaults")}
            </button>
            {status === "ok" && (
              <span className="text-[12.5px] font-bold text-ink">
                {b(
                  "সব সেটিংস সংরক্ষিত — পাবলিক সাইট এখনই নতুন কনফিগ অনুসরণ করবে।",
                  "All settings saved — the public site follows the new configuration immediately.",
                )}
              </span>
            )}
            {status === "err" && (
              <span className="text-[12.5px] font-bold text-alizarin">
                {b("ব্যর্থ — আবার চেষ্টা করুন।", "Failed — please try again.")}
              </span>
            )}
            {status === "denied" && (
              <span className="text-[12.5px] font-bold text-alizarin">
                {b("অনুমতি নেই — admin প্রয়োজন।", "Not permitted — admin role required.")}
              </span>
            )}
          </div>
        )}
      </div>
    </SettingsCtx.Provider>
  );
}
