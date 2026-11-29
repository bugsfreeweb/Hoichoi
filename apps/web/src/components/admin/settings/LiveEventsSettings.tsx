"use client";

import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import { Field, Section, ToggleRow } from "./ui";
import { useSettings } from "./state";
import { useBi } from "@/components/i18n/LocaleProvider";
import type { LiveThemeKey } from "@hoichoi/shared-types";
import { LiveThemePreview } from "../live/LiveThemePreview";

const THEMES: Array<{
  key: LiveThemeKey;
  no: string;
  bn: string;
  en: string;
  hint: string;
  features: string;
  accent: string;
}> = [
  { key: "stage", no: "০১", bn: "মঞ্চ", en: "Stage Takeover", hint: "বড় ঘটনার জন্য পূর্ণাঙ্গ লাইভ মঞ্চ", features: "ভিডিও · স্কোর · আপডেট · রিঅ্যাকশন", accent: "#d2202c" },
  { key: "broadsheet", no: "০২", bn: "ব্রডশিট", en: "Editorial Broadsheet", hint: "সম্পাদকীয়, সংবাদ ও পাঠকের মতামত", features: "সম্পাদকীয় লেআউট · পোল · পাঠকের মত", accent: "#0b7c72" },
  { key: "scoreboard", no: "০৩", bn: "স্কোরবোর্ড", en: "Data-first Scoreboard", hint: "ফলাফল ও লাইভ ডেটাকে সামনে রাখে", features: "স্কোর · মেট্রিক · আপডেট · এনগেজমেন্ট", accent: "#5f8f0e" },
  { key: "timeline", no: "০৪", bn: "টাইমলাইন", en: "Live Blog Timeline", hint: "সময়ের ধারায় যাচাইকৃত ঘটনাপ্রবাহ", features: "স্টিকি ভিডিও · গুরুত্বপূর্ণ মুহূর্ত · আপডেট", accent: "#2563eb" },
  { key: "compact", no: "০৫", bn: "স্ট্রিপ", en: "Compact Strip", hint: "হোমপেজের জন্য সংক্ষিপ্ত লাইভ কার্ড", features: "কমপ্যাক্ট ভিডিও · স্কোর · সর্বশেষ আপডেট", accent: "#b45309" },
  { key: "studio", no: "০৬", bn: "স্টুডিও", en: "TV Studio", hint: "একাধিক সম্প্রচার-চ্যানেলের ডার্ক স্টুডিও", features: "চ্যানেল সুইচার · লাইভ চ্যাট · স্কোর ব্যান্ড", accent: "#111827" },
];

export function LiveEventsSettings({ eventCount }: { eventCount: number }) {
  const { cfg, setCfg } = useSettings();
  const live = cfg.live_events;
  const b = useBi();
  const patch = <K extends keyof typeof live>(key: K, value: (typeof live)[K]) =>
    setCfg((current) => ({ ...current, live_events: { ...current.live_events, [key]: value } }));

  const activeTheme = (THEMES.find((theme) => theme.key === live.default_theme) ?? THEMES[0])!;

  return (
    <div className="space-y-6">
      <Section
        kicker="Live events"
        title={b("লাইভ ইভেন্টের গ্লোবাল সেটিংস", "Global live-event settings")}
        hint={b("এই ডিফল্ট থিম ও অভিজ্ঞতা সব ইভেন্টে প্রযোজ্য। কোনো ইভেন্টে আলাদা থিম বেছে নিলে সেটি শুধু ওই ইভেন্টে প্রযোজ্য হবে।", "These defaults apply to every event. An event with its own theme uses only that theme.")}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border border-ink/15 bg-paper px-4 py-3">
          <p className="text-[12.5px] text-ink-soft">{b("সংরক্ষিত লাইভ ইভেন্ট: ", "Saved live events:")}<b className="text-ink">{eventCount}</b>{b(" · কোনো নমুনা বা ডেমো ইভেন্ট দেখানো হয় না।", "· no sample or demo events are shown.")}</p>
          <Link href="/admin/live" className="inline-flex items-center gap-1.5 border border-ink/25 px-3 py-2 text-[12px] font-bold text-ink hover:border-ink">{b("ইভেন্ট পরিচালনা ", "Manage events")}<ArrowUpRight size={13} />
          </Link>
        </div>

        <div>
          <div className="mb-3">
            <h4 className="text-[13px] font-bold text-ink">{b("গ্লোবাল ডিফল্ট থিম", "Global default theme")}</h4>
            <p className="mt-1 text-[11.5px] text-ink-soft">{b("ইভেন্টের থিম “সাইটের ডিফল্ট” থাকলে এই ডিজাইনটি ব্যবহৃত হবে।", "Used whenever an event's theme is set to “site default”.")}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {THEMES.map((theme) => {
              const active = live.default_theme === theme.key;
              return (
                <button
                  key={theme.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => patch("default_theme", theme.key)}
                  className={`overflow-hidden border text-left transition-colors ${active ? "border-ink bg-paper shadow-[3px_3px_0_0_var(--color-ink)]" : "border-ink/15 bg-paper-deep hover:border-ink/45"}`}
                >
                  <div className="flex h-12 items-center gap-1.5 border-b border-ink/10 px-3" aria-hidden="true">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: theme.accent }} />
                    <span className="h-1.5 w-12 rounded-full bg-ink/15" />
                    <span className="ml-auto h-4 w-10 rounded-sm" style={{ backgroundColor: `${theme.accent}24` }} />
                    <span className="h-4 w-6 rounded-sm" style={{ backgroundColor: `${theme.accent}55` }} />
                  </div>
                  <span className="block p-3.5">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-mono-x text-[9px] tracking-[0.16em] text-alizarin">{theme.no} · {theme.en}</span>
                      {active && <Check size={14} className="shrink-0 text-lime" aria-label={b("নির্বাচিত", "Selected")} />}
                    </span>
                    <span className="mt-1 block font-serif-bn text-[16px] font-extrabold text-ink">{theme.bn}</span>
                    <span className="mt-1 block text-[11.5px] leading-relaxed text-ink-soft">{theme.hint}</span>
                    <span className="mt-2 block font-mono-x text-[9px] leading-relaxed text-ink-soft">{theme.features}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-4">
            <LiveThemePreview
              theme={activeTheme.key}
              title={b("বাংলাদেশ বনাম ভারত — লাইভ আপডেট", "Bangladesh vs India — live updates")}
              summary="ম্যাচের যাচাইকৃত আপডেট, স্কোর ও দর্শকের অংশগ্রহণ একসাথে দেখুন।"
            />
            <p className="mt-2 text-[10.5px] leading-relaxed text-ink-soft">{b("সংরক্ষণের পর এই ডিজাইনটি গ্লোবাল ডিফল্ট হিসেবে প্রযোজ্য হবে; কোনো ইভেন্টে আলাদা থিম বেছে নিলে সেটি ওই ইভেন্টেই প্রযোজ্য হবে।", "This design becomes the global default once saved; an event with its own theme keeps that theme.")}</p>
          </div>
          {eventCount === 0 && (
            <p className="mt-3 border-l-2 border-amberx px-3 py-2 text-[11.5px] text-ink-soft">{b("প্রিভিউটি নমুনা লেখা দিয়ে দেখানো হয়েছে; এটি কোনো সংরক্ষিত বা প্রকাশিত ইভেন্ট তৈরি করে না।", "The preview uses sample copy; it creates no saved or published event.")}</p>
          )}
        </div>
      </Section>

      <Section kicker="Reader experience" title={b("রিডার অভিজ্ঞতা ও মডারেশন", "Reader experience and moderation")}>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label={b("লাইভ ডেটা রিফ্রেশ (৪–৬০ সেকেন্ড)", "Live data refresh (4–60 seconds)")}>
            <input
              type="number"
              min={4}
              max={60}
              value={live.refresh_seconds}
              onChange={(event) => patch("refresh_seconds", Math.min(60, Math.max(4, Number(event.target.value) || 8)))}
              className="w-full border border-ink/30 bg-paper px-3 py-2 text-[13px] text-ink outline-none focus:border-alizarin"
            />
          </Field>
          <Field label={b("লাইভ টিকারের লেবেল", "Live ticker label")}>
            <input
              maxLength={60}
              value={live.ticker_label}
              onChange={(event) => patch("ticker_label", event.target.value)}
              className="w-full border border-ink/30 bg-paper px-3 py-2 text-[13px] text-ink outline-none focus:border-alizarin"
            />
          </Field>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <ToggleRow
            on={live.floating_player}
            onChange={(value) => patch("floating_player", value)}
            label={b("ভাসমান মিনি প্লেয়ার", "Floating mini player")}
            hint={b("ভিডিও স্ক্রল করে পর্দার বাইরে গেলে প্লেয়ারটি কোণে থাকবে।", "The player stays in the corner when the video scrolls out of view.")}
          />
          <ToggleRow
            on={live.auto_moderation}
            onChange={(value) => patch("auto_moderation", value)}
            label={b("স্বয়ংক্রিয় মন্তব্য পর্যালোচনা", "Automatic comment moderation")}
            hint={b("নিষিদ্ধ শব্দযুক্ত মন্তব্য প্রকাশের আগে রিভিউতে যাবে।", "Comments with banned words go to review before they are published.")}
          />
        </div>
        <Field label={b("পর্যালোচনার জন্য নিষিদ্ধ শব্দ", "Banned words for review")} hint={b("কমা বা নতুন লাইনে আলাদা করুন।", "Separate with commas or new lines.")}>
          <textarea
            rows={3}
            value={live.banned_words.join(", ")}
            onChange={(event) => patch("banned_words", event.target.value.split(/[,\n]/).map((word) => word.trim()).filter(Boolean).slice(0, 100))}
            className="w-full border border-ink/30 bg-paper px-3 py-2 text-[13px] leading-relaxed text-ink outline-none focus:border-alizarin"
          />
        </Field>
      </Section>
    </div>
  );
}
