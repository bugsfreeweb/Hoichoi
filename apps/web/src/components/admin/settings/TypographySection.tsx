"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BANGLA_FONTS, banglaFontById } from "@hoichoi/bangla-fonts";
import { useSettings } from "./state";
import { useBi } from "@/components/i18n/LocaleProvider";

const SAMPLE = "হৈচৈ — ভাইরাল বাংলা, সপ্তাহখানেক। ১২৩৪৫৬৭৮৯০";

type FontSlot =
  | "headline"
  | "body"
  | "meta"
  | "pageTitle"
  | "subtitle"
  | "header"
  | "footer"
  | "sidebar"
  | "comments"
  | "reports"
  | "admin"
  | "desk";

const SLOTS: Array<{ key: FontSlot; label: string; labelEn: string; fallback: string; fallbackEn: string }> = [
  { key: "headline", label: "শিরোনাম / টাইটেল", labelEn: "Headline / title", fallback: "ডিফল্ট — Noto Serif Bengali", fallbackEn: "Default — Noto Serif Bengali" },
  { key: "body", label: "বর্ণনা / বডি", labelEn: "Body", fallback: "ডিফল্ট — Hind Siliguri", fallbackEn: "Default — Hind Siliguri" },
  { key: "meta", label: "ট্যাগ ও বিভাগ", labelEn: "Tags and desks", fallback: "বডির ফন্টই ব্যবহার হবে", fallbackEn: "Uses the body font" },
  { key: "pageTitle", label: "পাতার শিরোনাম", labelEn: "Page title", fallback: "বডির শিরোনাম ফন্ট", fallbackEn: "The body headline font" },
  { key: "subtitle", label: "উপশিরোনাম / সারাংশ", labelEn: "Subtitle / summary", fallback: "বডির ফন্ট", fallbackEn: "The body font" },
  { key: "header", label: "হেডার / টপ বার", labelEn: "Header / top bar", fallback: "বডির ফন্ট", fallbackEn: "The body font" },
  { key: "footer", label: "ফুটার", labelEn: "Footer", fallback: "বডির ফন্ট", fallbackEn: "The body font" },
  { key: "sidebar", label: "অ্যাডমিন সাইডবার", labelEn: "Admin sidebar", fallback: "বডির ফন্ট", fallbackEn: "The body font" },
  { key: "comments", label: "পাঠকের মন্তব্য", labelEn: "Reader comments", fallback: "বডির ফন্ট", fallbackEn: "The body font" },
  { key: "reports", label: "রিপোর্ট ও সংশোধন", labelEn: "Reports and corrections", fallback: "বডির ফন্ট", fallbackEn: "The body font" },
  { key: "admin", label: "অ্যাডমিন প্যানেল", labelEn: "Admin panel", fallback: "বডির ফন্ট", fallbackEn: "The body font" },
  { key: "desk", label: "ডেস্কটপ অ্যাপ", labelEn: "Desktop app", fallback: "বডির ফন্ট", fallbackEn: "The body font" },
];

/**
 * The bundled type library, made visible.
 *
 * Picking a family writes the shared site config, so the browser site and the
 * desktop's site panel agree. The gallery is not decoration: editors choose
 * typefaces by reading them, not by guessing from a name.
 */
export function TypographySection() {
  const { cfg, setCfg } = useSettings();
  const router = useRouter();
  const b = useBi();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const chosen = cfg.typography ?? { headline: "", body: "", meta: "" };
  const headline = banglaFontById(chosen.headline);
  const body = banglaFontById(chosen.body);
  const meta = banglaFontById(chosen.meta);

  const setFont = (key: FontSlot, id: string) => {
    setCfg((c) => ({
      ...c,
      typography: {
        ...(c.typography ?? { headline: "", body: "", meta: "" }),
        [key]: id,
      },
    }));
    setMsg(null);
  };

  /**
   * The design tab hides the console-wide save button, and a font choice is a
   * publishing decision, not a draft. Save the whole shared config here so the
   * site and the desktop panel both move on one click.
   */
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ app_config_json: JSON.stringify(cfg) }),
      });
      const j = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) throw new Error(j?.error ?? `HTTP ${res.status}`);
      setMsg(b("✓ ফন্ট সংরক্ষিত — সাইট এখনই নতুন ফন্ট ব্যবহার করবে", "✓ Fonts saved — the site uses them immediately"));
      router.refresh();
    } catch (e) {
      setMsg(`✕ ${e instanceof Error ? e.message : b("সংরক্ষণ ব্যর্থ", "save failed")}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-5 border border-ink/15 bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="font-sans-bn text-[16px] font-bold text-ink">
            {b("বাংলা ফন্ট লাইব্রেরি", "Bangla font library")}
          </h4>
          <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-ink-soft">
            {b("রিপোজিটরির", "The repository's")}{" "}
            <code className="font-mono-x">Bangla Fonts</code>{" "}
            {b(
              `ফোল্ডারের ${BANGLA_FONTS.length}টি ইউনিকোড পরিবার এখানে বান্ডল করা আছে — কোনো Google Fonts রিকোয়েস্ট নেই। এখন প্রতিটি সারফেসের জন্য আলাদা ফন্ট বেছে নিন: শিরোনাম, সারাংশ, ট্যাগ, হেডার, ফুটার, সাইডবার, মন্তব্য, রিপোর্ট, অ্যাডমিন এবং ডেস্কটপ অ্যাপ। ফাঁকা রাখলে আগের স্লটই ব্যবহার হবে।`,
              `folder bundles ${BANGLA_FONTS.length} Unicode families — no Google Fonts request is made. Each surface can now pick its own font: headline, summary, tags, header, footer, sidebar, comments, reports, admin and the desktop app. Left empty, the previous slot keeps its font.`,
            )}
          </p>
        </div>
        <span className="font-mono-x text-[10px] text-ink-soft">
          {BANGLA_FONTS.length} {b("পরিবার", "families")} ·{" "}
          {BANGLA_FONTS.reduce((n, f) => n + f.faces.length, 0)} {b("ফেস", "faces")}
        </span>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {SLOTS.map((slot) => (
          <label key={slot.key} className="block text-[11px] font-bold text-ink">
            {b(slot.label, slot.labelEn)}
            {/* Native dropdowns do not inherit a theme the way page text does:
                on Windows the popup is painted by the OS. In the dark console
                the inherited light ink landed on a white popup, so the family
                names were invisible. Pin both the control and its options to a
                readable light surface in either theme. */}
            <select
              value={(chosen[slot.key] as string | undefined) ?? ""}
              onChange={(e) => setFont(slot.key, e.target.value)}
              style={{
                colorScheme: "light",
                backgroundColor: "#ffffff",
                color: "#141414",
              }}
              className="mt-1 w-full border border-ink/25 px-2 py-2 text-[12px] font-normal outline-none focus:border-ink"
            >
              <option
                value=""
                style={{ backgroundColor: "#ffffff", color: "#141414" }}
              >
                {b(slot.fallback, slot.fallbackEn)}
              </option>
              {BANGLA_FONTS.map((f) => (
                <option
                  key={f.id}
                  value={f.id}
                  style={{ backgroundColor: "#ffffff", color: "#141414" }}
                >
                  {f.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      <div className="mt-3 border border-ink/15 bg-card p-3">
        <p className="font-mono-x text-[9px] uppercase tracking-[0.18em] text-ink-soft">
          {b("লাইভ প্রিভিউ", "LIVE PREVIEW")}
        </p>
        <p
          className="mt-1 text-[26px] leading-tight text-ink"
          style={{
            fontFamily: headline ? `'${headline.family}', serif` : undefined,
          }}
        >
          {headline ? headline.label : "Noto Serif Bengali"} — {b("শিরোনাম এমন দেখাবে", "headlines read like this")}
        </p>
        <p
          className="mt-1 text-[13px] leading-relaxed text-ink-soft"
          style={{
            fontFamily: body ? `'${body.family}', sans-serif` : undefined,
          }}
        >
          {body ? body.label : "Hind Siliguri"} — {b("সংবাদের বডি এই ফন্টে পড়া হবে।", "story body text reads in this font.")}{" "}
          {b("সংখ্যা ১২৩৪৫৬৭৮৯০, যুক্তাক্ষর: ক্ষ্ম, ন্ত, স্ত্র, ঞ্জ।", "Numerals 0123456789, conjuncts: kshma, nta, stra, nja.")}
        </p>
        <p
          className="mt-1 text-[11px] font-bold tracking-wide text-ink-soft"
          style={{
            fontFamily: meta ? `'${meta.family}', sans-serif` : undefined,
          }}
        >
          {meta ? meta.label : b("বডির ফন্ট", "body font")} — {b("ট্যাগ · বিভাগ · বিষয়", "tags · desks · topics")}
        </p>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {BANGLA_FONTS.map((f) => (
          <div key={f.id} className="border border-ink/12 bg-card p-2">
            <p
              className="truncate text-[17px] leading-snug text-ink"
              style={{ fontFamily: `'${f.family}', sans-serif` }}
              title={f.label}
            >
              {SAMPLE}
            </p>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span
                className="truncate font-mono-x text-[9px] text-ink-soft"
                title={f.label}
              >
                {f.label}
              </span>
              <span className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => setFont("headline", f.id)}
                  aria-pressed={chosen.headline === f.id}
                  className={`px-1.5 py-0.5 text-[9px] font-bold ${
                    chosen.headline === f.id
                      ? "bg-ink text-paper"
                      : "border border-ink/20 text-ink-soft hover:text-ink"
                  }`}
                >
                  {b("শিরোনাম", "Headline")}
                </button>
                <button
                  type="button"
                  onClick={() => setFont("body", f.id)}
                  aria-pressed={chosen.body === f.id}
                  className={`px-1.5 py-0.5 text-[9px] font-bold ${
                    chosen.body === f.id
                      ? "bg-ink text-paper"
                      : "border border-ink/20 text-ink-soft hover:text-ink"
                  }`}
                >
                  {b("বডি", "Body")}
                </button>
                <button
                  type="button"
                  onClick={() => setFont("meta", f.id)}
                  aria-pressed={chosen.meta === f.id}
                  className={`px-1.5 py-0.5 text-[9px] font-bold ${
                    chosen.meta === f.id
                      ? "bg-ink text-paper"
                      : "border border-ink/20 text-ink-soft hover:text-ink"
                  }`}
                >
                  {b("ট্যাগ", "Tags")}
                </button>
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy}
          className="border-2 border-ink bg-ink px-4 py-2 text-[12px] font-bold text-on-accent transition hover:bg-alizarin disabled:cursor-wait disabled:opacity-50"
        >
          {busy ? b("সংরক্ষণ হচ্ছে…", "Saving…") : b("ফন্ট সংরক্ষণ করুন", "Save fonts")}
        </button>
        {msg && (
          <span
            role="status"
            className={`text-[11px] font-bold ${msg.startsWith("✕") ? "text-red-700" : "text-ink"}`}
          >
            {msg}
          </span>
        )}
      </div>
      <p className="mt-2 text-[10.5px] leading-relaxed text-ink-soft">
        {b(
          `${BANGLA_FONTS.length}টি পরিবারই বান্ডল করা — টাইটেল, বর্ণনা, ট্যাগ, বিভাগ ও বাকি ইন্টারফেসে একই তালিকা থেকে বেছে নিন। প্রতিটি পরিবারের সোর্স লাইসেন্স/রিডমি`,
          `All ${BANGLA_FONTS.length} families are bundled — pick from the same list for titles, body, tags, desks and the rest of the interface. Each family's source licence/readme is kept in`,
        )}{" "}
        <code className="font-mono-x">packages/bangla-fonts/licenses/</code>.
      </p>
    </div>
  );
}
