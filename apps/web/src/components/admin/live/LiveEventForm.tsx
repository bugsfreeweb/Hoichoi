"use client";

import { useActionState, useState } from "react";
import { CalendarClock, LoaderCircle, Plus, Radio, Trash2 } from "lucide-react";
import type { LiveEventRecord, LiveStream, LiveStreamType } from "@hoichoi/db";
import type { LiveThemeKey } from "@hoichoi/shared-types";
import { saveLiveEvent } from "@/app/admin/(console)/live/actions";
import { LIVE_THEMES } from "@/lib/live-themes";
import { LiveThemePreview } from "./LiveThemePreview";
import { useBi } from "@/components/i18n/LocaleProvider";

type StreamDraft = LiveStream & { autoLabel: boolean; autoType: boolean };

function dhakaDateInput(value?: string): string {
  const date = value ? new Date(value) : new Date(Date.now() + 60 * 60_000);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() + 6 * 60 * 60_000).toISOString().slice(0, 16);
}

function slugFromTitle(title: string, fallback: string): string {
  const slug = title.toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 89)
    .replace(/-+$/g, "");
  return slug.length >= 2 ? slug : `live-event-${fallback}`;
}

function streamTypeFromUrl(value: string): LiveStreamType {
  const url = value.trim().toLowerCase();
  if (/\.m3u8(?:[?#]|$)/.test(url)) return "hls";
  if (/\.mp4(?:[?#]|$)/.test(url)) return "mp4";
  if (/(?:youtube\.com|youtu\.be)/.test(url)) return "youtube";
  return "iframe";
}

function streamLabelFromUrl(value: string, index: number): string {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, "").split(".")[0] ?? "";
    return host
      ? host.replace(/[-_]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
      : `চ্যানেল ${index + 1}`;
  } catch {
    return `চ্যানেল ${index + 1}`;
  }
}

function Check({
  name,
  label,
  hint,
  checked,
}: {
  name: string;
  label: string;
  hint?: string;
  checked: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 border border-ink/15 bg-paper p-3 transition-colors hover:border-ink/40">
      <span>
        <span className="block text-[12.5px] font-semibold text-ink">{label}</span>
        {hint && <span className="mt-0.5 block text-[11px] leading-relaxed text-ink-soft">{hint}</span>}
      </span>
      <input type="checkbox" name={name} defaultChecked={checked} className="mt-0.5 h-4 w-4 accent-alizarin" />
    </label>
  );
}

function SectionHeading({ number, title, description }: { number: string; title: string; description: string }) {
  return (
    <div className="mb-5 flex items-start gap-3 border-b border-ink/10 pb-4">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-ink font-mono-x text-[11px] font-bold text-paper">{number}</span>
      <div>
        <h3 className="font-serif-bn text-[17px] font-extrabold text-ink">{title}</h3>
        <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-soft">{description}</p>
      </div>
    </div>
  );
}

export function LiveEventForm({ event }: { event?: LiveEventRecord }) {
  const b = useBi();
  const [formState, formAction, pending] = useActionState(saveLiveEvent, null);
  const [title, setTitle] = useState(event?.title ?? "");
  const [slug, setSlug] = useState(event?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(Boolean(event));
  const [fallbackSlug] = useState(() => Date.now().toString(36));
  const [streamUrl, setStreamUrl] = useState(event?.streamUrl ?? "");
  const [streamType, setStreamType] = useState<LiveStreamType>(event?.streamType ?? "youtube");
  const [streamTypeEdited, setStreamTypeEdited] = useState(Boolean(event));
  const [sources, setSources] = useState<StreamDraft[]>(
    () => event?.streams.map((source) => ({ ...source, autoLabel: false, autoType: false })) ?? [],
  );
  const [summary, setSummary] = useState(event?.summary ?? "");
  const [template, setTemplate] = useState<LiveThemeKey | "auto">(event?.template ?? "auto");
  const input = "field";
  const hiddenSources = sources
    .filter((source) => source.label.trim() || source.url.trim())
    .map((source) => `${source.label.trim()} | ${source.type} | ${source.url.trim()}`)
    .join("\n");
  const hasSignedUrl = [streamUrl, ...sources.map((source) => source.url)]
    .some((url) => /[?&](?:token|signature|sig)=/i.test(url));

  function updateSource(index: number, patch: Partial<StreamDraft>) {
    setSources((current) => current.map((source, sourceIndex) => {
      if (sourceIndex !== index) return source;
      const next = { ...source, ...patch };
      if (patch.url !== undefined) {
        if (next.autoType) next.type = streamTypeFromUrl(patch.url);
        if (next.autoLabel) next.label = streamLabelFromUrl(patch.url, index + 1);
      }
      return next;
    }));
  }

  return (
    <form action={formAction} className="space-y-6">
      {event && <input type="hidden" name="id" value={event.id} />}
      <input type="hidden" name="streams" value={hiddenSources} />

      <header className="border border-ink/10 bg-paper-deep/30 px-4 py-4 md:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono-x text-[9px] font-bold tracking-[0.2em] text-alizarin uppercase">{event ? "Event editor · saved record" : "Live desk · new event"}</p>
            <h3 className="mt-1 font-serif-bn text-[20px] font-black text-ink">{event ? "ইভেন্ট সম্পাদনা" : "ইভেন্ট সেটআপ"}</h3>
            <p className="mt-1 text-[11px] text-ink-soft">{b("একই ফর্মে সংরক্ষণ, সম্পাদনা ও থিম প্রিভিউ—সব পরিবর্তন সেভ না করা পর্যন্ত পাবলিক হবে না।", "Saving, editing and theme preview live in the same form — nothing goes public until you save.")}</p>
          </div>
          <span className="border border-ink/15 bg-card px-2.5 py-1.5 font-mono-x text-[9px] font-semibold text-ink-soft">
            {event ? `ID ${event.id.slice(0, 8)}` : "DRAFT"}
          </span>
        </div>
        <nav aria-label={b("ইভেন্ট ফর্ম বিভাগ", "Event form sections")} className="no-scrollbar mt-4 flex gap-2 overflow-x-auto border-t border-ink/10 pt-3">
          {[
            ["live-event-info", "01", "পরিচিতি"],
            ["live-event-stream", "02", "সম্প্রচার"],
            ["live-event-points", "03", "তথ্য"],
            ["live-event-engagement", "04", "অংশগ্রহণ"],
          ].map(([id, number, label]) => (
            <a key={id} href={`#${id}`} className="flex shrink-0 items-center gap-2 border border-ink/15 bg-card px-3 py-2 text-[10px] font-bold text-ink transition-colors hover:border-ink">
              <span className="font-mono-x text-[9px] text-alizarin">{number}</span>{label}
            </a>
          ))}
        </nav>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <fieldset id="live-event-info" className="scroll-mt-24 border border-ink/12 bg-card p-4 md:p-6">
            <SectionHeading number="01" title={b("ইভেন্ট পরিচিতি", "Event identity")} description="শিরোনাম লিখুন—ইউআরএল স্লাগ স্বয়ংক্রিয়ভাবে তৈরি হবে, চাইলে পরে সম্পাদনা করুন।" />
            <div className="grid gap-4 md:grid-cols-2">
              <label className="md:col-span-2">
                <span className="field-label">{b("ইভেন্টের শিরোনাম *", "Event title *")}</span>
                <input
                  name="title"
                  required
                  minLength={2}
                  maxLength={200}
                  value={title}
                  onChange={(inputEvent) => {
                    const value = inputEvent.target.value;
                    setTitle(value);
                    if (!slugEdited) setSlug(slugFromTitle(value, fallbackSlug));
                  }}
                  className={`${input} font-serif-bn !text-[16px] font-bold`}
                  placeholder={b("যেমন: বাংলাদেশ বনাম ভারত — ফাইনাল", "e.g. Bangladesh v India — the final")}
                />
              </label>
              <label>
                <span className="field-label">{b("ইভেন্ট URL / স্লাগ *", "Event URL / slug *")}</span>
                <div className="relative">
                  <span className="absolute top-1/2 left-3 -translate-y-1/2 font-mono-x text-[12px] text-ink-soft">/live/</span>
                  <input
                    name="slug"
                    required
                    pattern="[a-z0-9][a-z0-9-]{1,88}"
                    maxLength={89}
                    value={slug}
                    onChange={(inputEvent) => {
                      setSlugEdited(true);
                      setSlug(inputEvent.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
                    }}
                    className={`${input} pl-[58px] font-mono-x !text-[12px]`}
                    placeholder="event-name"
                  />
                </div>
                <span className="mt-1 block text-[10.5px] text-ink-soft">{b("শিরোনাম থেকে অটো-তৈরি · ইংরেজি অক্ষর ও হাইফেন", "Built automatically from the title · Latin letters and hyphens")}</span>
              </label>
              <label>
                <span className="field-label">{b("কিকার / লাইভ লেবেল", "Kicker / live label")}</span>
                <input name="kicker" maxLength={80} defaultValue={event?.kicker ?? "লাইভ"} className={input} placeholder="LIVE DESK" />
              </label>
              <label>
                <span className="field-label">{b("বিভাগ", "Desk")}</span>
                <input name="category" maxLength={80} defaultValue={event?.category ?? "জাতীয়"} className={input} placeholder={b("খেলা, জাতীয়, বিনোদন...", "Sports, national, entertainment...")} />
              </label>
              <label>
                <span className="field-label">{b("বিভাগের রং", "Desk colour")}</span>
                <input type="color" name="categoryColor" defaultValue={event?.categoryColor ?? "#d2202c"} className={`${input} !h-[42px] !p-1`} />
              </label>
              <label>
                <span className="field-label">{b("স্থান (ঐচ্ছিক)", "Place (optional)")}</span>
                <input name="location" maxLength={120} defaultValue={event?.location} className={input} placeholder={b("শহর, ভেন্যু বা অঞ্চল", "City, venue or region")} />
              </label>
              <label className="md:col-span-2">
                <span className="flex items-center justify-between gap-3">
                  <span className="field-label">{b("ইভেন্টের বিবরণ", "Event description")}</span>
                  <span className="font-mono-x text-[10px] text-ink-soft">{summary.length}/১২০০</span>
                </span>
                <textarea
                  name="summary"
                  rows={3}
                  maxLength={1200}
                  value={summary}
                  onChange={(inputEvent) => setSummary(inputEvent.target.value)}
                  className={`${input} resize-y leading-relaxed`}
                  placeholder={b("কী ঘটছে, কোথায় এবং কেন এটি গুরুত্বপূর্ণ—সংক্ষেপে লিখুন।", "Briefly: what is happening, where, and why it matters.")}
                />
              </label>
              <label>
                <span className="field-label">{b("প্রকাশের অবস্থা", "Publication state")}</span>
                <select name="status" defaultValue={event?.status ?? "scheduled"} className={input}>
                  <option value="scheduled">{b("আসন্ন · কাউন্টডাউন", "Upcoming · countdown")}</option>
                  <option value="live">{b("লাইভ চলছে", "Live now")}</option>
                  <option value="ended">{b("শেষ · রিপ্লে", "Ended · replay")}</option>
                </select>
              </label>
              <label>
                <span className="field-label">{b("শুরুর সময় · ঢাকা", "Start time · Dhaka")}</span>
                <input type="datetime-local" name="startsAt" defaultValue={dhakaDateInput(event?.startsAt)} className={input} />
              </label>
              <label className="md:col-span-2">
                <span className="field-label">{b("পাবলিক পেজের ডিজাইন", "Public page design")}</span>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  <label className={`flex cursor-pointer flex-col border p-3 transition-colors ${template === "auto" ? "border-ink bg-paper shadow-[3px_3px_0_0_var(--color-ink)]" : "border-ink/15 bg-paper-deep hover:border-ink/45"}`}>
                    <input type="radio" name="template" value="auto" checked={template === "auto"} onChange={() => setTemplate("auto")} className="sr-only" />
                    <span className="font-mono-x text-[9px] text-ink-soft">AUTO</span>
                    <span className="mt-1 font-serif-bn text-[15px] font-black text-ink">{b("সাইটের ডিফল্ট", "The site default")}</span>
                    <span className="mt-1 text-[10.5px] leading-snug text-ink-soft">{b("গ্লোবাল থিম ব্যবহার হবে", "The global theme is used")}</span>
                  </label>
                  {LIVE_THEMES.map((theme) => (
                    <label key={theme.key} className={`flex cursor-pointer flex-col border p-3 transition-colors ${template === theme.key ? "border-ink bg-paper shadow-[3px_3px_0_0_var(--color-ink)]" : "border-ink/15 bg-paper-deep hover:border-ink/45"}`}>
                      <input type="radio" name="template" value={theme.key} checked={template === theme.key} onChange={() => setTemplate(theme.key)} className="sr-only" />
                      <span className="font-mono-x text-[9px] tracking-[0.16em] text-alizarin">{theme.no} · {theme.en}</span>
                      <span className="mt-1 font-serif-bn text-[15px] font-black text-ink">{theme.bn}</span>
                      <span className="mt-1 text-[10.5px] leading-snug text-ink-soft">{theme.hint}</span>
                    </label>
                  ))}
                </div>
              </label>
            </div>
          </fieldset>

          <fieldset id="live-event-stream" className="scroll-mt-24 border border-ink/12 bg-card p-4 md:p-6">
            <SectionHeading number="02" title={b("লাইভ সম্প্রচার", "Live stream")} description="স্ট্রিম URL দিলে ধরনটি অটো শনাক্ত হবে; প্রয়োজনে ম্যানুয়ালি বদলান।" />
            <div className="grid gap-4 md:grid-cols-2">
              <label>
                <span className="field-label">{b("প্রধান স্ট্রিমের ধরন", "Main stream type")}</span>
                <select
                  name="streamType"
                  value={streamType}
                  onChange={(inputEvent) => {
                    setStreamType(inputEvent.target.value as LiveStreamType);
                    setStreamTypeEdited(true);
                  }}
                  className={input}
                >
                  <option value="youtube">YouTube</option>
                  <option value="hls">HLS / TV (.m3u8)</option>
                  <option value="iframe">Embed / iframe</option>
                  <option value="mp4">MP4</option>
                </select>
              </label>
              <label>
                <span className="field-label">{b("প্রধান স্ট্রিম URL", "Main stream URL")}</span>
                <input
                  name="streamUrl"
                  type="url"
                  maxLength={1000}
                  value={streamUrl}
                  onChange={(inputEvent) => {
                    const value = inputEvent.target.value;
                    setStreamUrl(value);
                    if (!streamTypeEdited && value) setStreamType(streamTypeFromUrl(value));
                  }}
                  className={`${input} font-mono-x !text-[11px]`}
                  placeholder="https://.../playlist.m3u8"
                />
              </label>
            </div>

            <div className="mt-6 border-t border-ink/10 pt-5">
              <p className="mb-3 border-l-2 border-lime bg-lime/10 px-3 py-2 text-[11px] leading-relaxed text-ink">{b("HLS/MP4 সোর্স দর্শকের কাছে encrypted proxy token দিয়ে চলে। YouTube-এর ভিডিও/চ্যানেল আইডি প্রদানকারীর এমবেডে দৃশ্যমান থাকে; iframe সোর্স গোপন রাখা যায় না বলে পাবলিক প্লেয়ারে দেখানো হবে না। সংরক্ষিত মূল লিংক প্রশাসক ও হোস্টিং অপারেটরের কাছে দৃশ্যমান থাকবে।", "An HLS/MP4 source reaches the viewer through an encrypted proxy token. A YouTube video/channel id stays visible in the provider's embed; an iframe source can be kept hidden.")}</p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-[12.5px] font-bold text-ink">{b("বিকল্প চ্যানেল", "Alternative channels")}</h4>
                  <p className="mt-0.5 text-[11px] text-ink-soft">{b("স্টুডিও থিমে দর্শক চ্যানেল বদলাতে পারবেন · সর্বোচ্চ ৫টি", "Viewers can switch channels in the studio theme · up to 5")}</p>
                </div>
                <button
                  type="button"
                  disabled={sources.length >= 5}
                  onClick={() => setSources((current) => [...current, {
                    label: "",
                    type: "youtube",
                    url: "",
                    autoLabel: true,
                    autoType: true,
                  }])}
                  className="inline-flex items-center gap-1.5 border border-ink/20 px-3 py-2 text-[11.5px] font-bold text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus size={13} />{b("চ্যানেল যোগ", "Add channel")}</button>
              </div>
              {sources.length > 0 ? (
                <div className="mt-3 space-y-3">
                  {sources.map((source, index) => (
                    <div key={index} className="grid gap-3 border border-ink/12 bg-paper p-3 md:grid-cols-[1fr_170px_auto]">
                      <label>
                        <span className="field-label">{b("চ্যানেলের নাম", "Channel name")}</span>
                        <input
                          value={source.label}
                          onChange={(inputEvent) => updateSource(index, { label: inputEvent.target.value, autoLabel: false })}
                          className={input}
                          placeholder={b("URL থেকে নাম নিন", "Take the name from the URL")}
                        />
                      </label>
                      <label>
                        <span className="field-label">{b("ধরন", "Type")}</span>
                        <select
                          value={source.type}
                          onChange={(inputEvent) => updateSource(index, { type: inputEvent.target.value as LiveStreamType, autoType: false })}
                          className={input}
                        >
                          <option value="youtube">YouTube</option>
                          <option value="hls">HLS / TV</option>
                          <option value="iframe">Embed / iframe</option>
                          <option value="mp4">MP4</option>
                        </select>
                      </label>
                      <button
                        type="button"
                        aria-label={`${source.label || `চ্যানেল ${index + 1}`} মুছুন`}
                        onClick={() => setSources((current) => current.filter((_, sourceIndex) => sourceIndex !== index))}
                        className="mt-5 flex h-10 w-10 items-center justify-center border border-alizarin/30 text-alizarin hover:bg-alizarin hover:text-on-accent md:mt-0 md:self-end"
                      >
                        <Trash2 size={14} />
                      </button>
                      <label className="md:col-span-3">
                        <span className="field-label">{b("চ্যানেল স্ট্রিম URL", "Channel stream URL")}</span>
                        <input
                          type="url"
                          maxLength={1000}
                          value={source.url}
                          onChange={(inputEvent) => updateSource(index, { url: inputEvent.target.value })}
                          className={`${input} font-mono-x !text-[11px]`}
                          placeholder="https://.../playlist.m3u8"
                        />
                      </label>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-3 border border-dashed border-ink/20 px-4 py-5 text-center">
                  <Radio size={16} className="mx-auto text-ink-soft" />
                  <p className="mt-1 text-[11.5px] text-ink-soft">{b("এখনো বিকল্প চ্যানেল যোগ করা হয়নি।", "No alternative channel added yet.")}</p>
                </div>
              )}
              {hasSignedUrl && (
                <p role="status" className="mt-3 border-l-2 border-amberx bg-amberx/10 px-3 py-2 text-[11px] leading-relaxed text-ink">{b("URL-এ অ্যাক্সেস টোকেন থাকতে পারে। stream credentials বা sensitive access parameters যুক্ত URL ব্যবহার করার আগে অনুমতি ও মেয়াদ যাচাই করুন।", "A URL can carry an access token. Before using a URL with stream credentials or sensitive access parameters, check the permission and the expiry.")}</p>
              )}
            </div>
          </fieldset>

          <fieldset id="live-event-points" className="scroll-mt-24 border border-ink/12 bg-card p-4 md:p-6">
            <SectionHeading number="03" title={b("গুরুত্বপূর্ণ তথ্য", "Key facts")} description="যাচাইকৃত তথ্যগুলো আলাদা লাইনে লিখুন; ফাঁকা রাখলেও ইভেন্ট তৈরি হবে।" />
            <textarea name="keyPoints" rows={4} defaultValue={(event?.keyPoints ?? []).join("\n")} className={`${input} resize-y leading-relaxed`} placeholder={"প্রতি লাইনে একটি তথ্য\nযেমন: টস জিতে ব্যাটিংয়ে বাংলাদেশ"} />
          </fieldset>

          <fieldset id="live-event-engagement" className="scroll-mt-24 border border-ink/12 bg-card p-4 md:p-6">
            <SectionHeading number="04" title={b("পাঠকের অংশগ্রহণ", "Reader participation")} description="মন্তব্য, রিঅ্যাকশন, পোল ও প্রশ্নোত্তরের নিয়ন্ত্রণ নির্ধারণ করুন।" />
            <div className="grid gap-2 sm:grid-cols-2">
              <Check name="featured" label={b("হোমপেজে ফিচার্ড", "Featured on the homepage")} hint={b("লাইভ ইভেন্ট সেকশনে অগ্রাধিকার", "Priority in the live events section")} checked={event?.featured ?? false} />
              <Check name="commentsEnabled" label={b("লাইভ মন্তব্য", "Live comments")} checked={event?.commentsEnabled ?? true} />
              <Check name="reactionsEnabled" label={b("রিঅ্যাকশন", "Reactions")} checked={event?.reactionsEnabled ?? true} />
              <Check name="pollsEnabled" label={b("পোল", "Polls")} checked={event?.pollsEnabled ?? true} />
              <Check name="qaEnabled" label={b("প্রশ্নোত্তর", "Q&A")} checked={event?.qaEnabled ?? true} />
              <Check name="showViewerCount" label={b("বাস্তব দর্শক সংখ্যা", "Real viewer count")} checked={event?.showViewerCount ?? true} />
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <label>
                <span className="field-label">{b("মন্তব্য মডারেশন", "Comment moderation")}</span>
                <select name="moderation" defaultValue={event?.moderation ?? "post"} className={input}>
                  <option value="post">{b("প্রকাশের পর মডারেশন", "Moderate after publication")}</option>
                  <option value="pre">{b("অনুমোদনের পর প্রকাশ", "Publish after approval")}</option>
                </select>
              </label>
              <label>
                <span className="field-label">{b("স্লো মোড · সেকেন্ড", "Slow mode · seconds")}</span>
                <input type="number" name="slowMode" min={0} max={300} defaultValue={event?.slowMode ?? 0} className={input} />
                <span className="mt-1 block text-[10.5px] text-ink-soft">{b("০ দিলে বন্ধ থাকবে · সর্বোচ্চ ৩০০", "0 turns it off · maximum 300")}</span>
              </label>
            </div>
          </fieldset>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-20">
          <LiveThemePreview theme={template} title={title} summary={summary} />
          <section className="border border-ink/10 bg-paper p-4">
            <div className="flex items-start gap-2.5">
              <CalendarClock size={15} className="mt-0.5 shrink-0 text-alizarin" />
              <div>
                <p className="text-[11.5px] font-bold text-ink">{b("প্রকাশের আগে যাচাই", "Verify before publishing")}</p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-ink-soft">{b("শিরোনাম, সম্প্রচারের অনুমতি, সঠিক সময় ও স্ট্রিম লিংক নিশ্চিত করে তারপর সংরক্ষণ করুন।", "Confirm the headline, the streaming permission, the right time and the stream link, then save.")}</p>
              </div>
            </div>
          </section>
          {event && (
            <a href={`/live/${event.slug}`} target="_blank" rel="noreferrer" className="block border border-ink/15 bg-card px-4 py-3 text-center text-[11px] font-bold text-ink transition-colors hover:border-ink">{b("বর্তমান পাবলিক ইভেন্ট দেখুন ↗", "See the current public event ↗")}</a>
          )}
        </aside>
      </div>

      {formState?.error && (
        <p role="alert" className="border border-alizarin/30 bg-alizarin/10 px-4 py-3 text-[12.5px] font-semibold text-alizarin">
          {formState.error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-ink/15 pt-5">
        <p className="max-w-2xl text-[11px] leading-relaxed text-ink-soft">{b("সংরক্ষণ করলে ইভেন্টটি পাবলিক লাইভ কেন্দ্রে দেখা যাবে। কোনো ডেমো দর্শক বা নমুনা আপডেট যোগ করা হবে না।", "Once saved the event appears in the public live hub. No demo viewers or sample updates are added.")}</p>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 bg-alizarin px-5 py-3 text-[12.5px] font-bold text-on-accent transition-colors hover:bg-alizarin-deep disabled:cursor-wait disabled:opacity-60"
        >
          {pending && <LoaderCircle size={15} className="animate-spin" />}
          {pending ? "সংরক্ষণ হচ্ছে…" : event ? "পরিবর্তন সংরক্ষণ করুন" : "লাইভ ইভেন্ট তৈরি করুন"}
          {!pending && <span aria-hidden="true">→</span>}
        </button>
      </div>
    </form>
  );
}
