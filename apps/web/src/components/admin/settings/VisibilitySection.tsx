"use client";

import { Field, Section, Segmented, ToggleRow } from "./ui";
import { useSettings } from "./state";
import { useBi } from "@/components/i18n/LocaleProvider";

const GRID_ITEMS: Array<{ key: "show_hero" | "show_live_graph" | "show_categories" | "show_ads" | "show_rewrite_engine" | "show_footer" | "ai_hero_images" | "show_live_events" | "show_live_polls"; label: string; labelEn: string; hint: string; hintEn: string }> = [
  { key: "show_hero", label: "হিরো সেকশন", labelEn: "Hero section", hint: "শীর্ষের বড় ক্যাটাগরি-কার্ড", hintEn: "The big category cards at the top" },
  { key: "show_live_graph", label: "Live Analytics গ্রাফ", labelEn: "Live analytics graph", hint: "প্রবন্ধ-card-এর উপরে ট্রেন্ডগ্রাফ", hintEn: "Trend graph above the article cards" },
  { key: "show_live_events", label: "লাইভ ইভেন্ট", labelEn: "Live events", hint: "আসল, অ্যাডমিন-তৈরি লাইভ কভারেজ হোমপেজ ও পাবলিক লাইভ কেন্দ্রে দেখান", hintEn: "Show real, admin-created live coverage on the home page and the public live hub" },
  { key: "show_live_polls", label: "লাইভ পোল", labelEn: "Live polls", hint: "আসল, অ্যাডমিন-তৈরি লাইভ পোল হোমপেজ ও পাবলিক লাইভ কেন্দ্রে দেখান", hintEn: "Show real, admin-created polls on the home page and the public live hub" },
  { key: "show_categories", label: "বিভাগ স্ট্রিপ", labelEn: "Desk strip", hint: "হোমপেজ গ্রিডের আগে ক্যাটাগরি-বোতাম", hintEn: "Desk buttons before the home grid" },
  { key: "show_ads", label: "বিজ্ঞাপন স্লট", labelEn: "Ad slots", hint: "সব ad slot জায়গা", hintEn: "Every ad slot position" },
  { key: "show_rewrite_engine", label: "রিরাইট ইঞ্জিন ব্যাজ", labelEn: "Rewrite engine badge", hint: "আর্টিকেল পেজে AI Engine-লেবেল", hintEn: "The AI engine label on article pages" },
  { key: "show_footer", label: "ফুটার", labelEn: "Footer", hint: "নিচের ফুটার প্যানেল", hintEn: "The footer panel at the bottom" },
  { key: "ai_hero_images", label: "AI Fallback Image", labelEn: "AI fallback image", hint: "মিডিয়া ছাড়া পোস্টে AI হিরো ছবি (Gemini)", hintEn: "An AI hero image (Gemini) for posts without media" },
];

const PAGE_PRESETS = [12, 14, 16, 20];

/** পাবলিক সাইটে কতগুলো আইটেম এক পৃষ্ঠায়/সেকশনে দেখাবে। */
export function VisibilitySection() {
  const { cfg, setCfg } = useSettings();
  const b = useBi();
  const patch = <K extends keyof typeof cfg>(k: K, v: (typeof cfg)[K]) =>
    setCfg((c) => ({ ...c, [k]: v }));

  return (
    <div className="space-y-6">
      <Section
        kicker="Sections"
        title={b("সেকশন গোপন/প্রদর্শন", "Show or hide sections")}
        hint={b(
          "কোন সেকশন পাবলিক সাইটে দেখাবে — ডেস্কটপ Settings-এও একই কনফিগ (app_config_json) সম্পাদনা করা যায়।",
          "Which sections appear on the public site — the desktop Settings screen edits the same app_config_json.",
        )}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {GRID_ITEMS.map((v) => (
            <ToggleRow
              key={v.key}
              on={cfg[v.key]}
              onChange={(next) => patch(v.key, next)}
              label={b(v.label, v.labelEn)}
              hint={b(v.hint, v.hintEn)}
            />
          ))}
        </div>
      </Section>

      <Section
        danger
        kicker="Maintenance mode"
        title={b("মেইনটেন্যান্স মোড", "Maintenance mode")}
        hint={b(
          "চালু করলে সাধারণ দর্শকরা নিচের 'রক্ষণাবেক্ষণ' ট্যাবে সাজানো মেইনটেন্যান্স পেজ দেখবে; লগ-ইন করা অ্যাডমিনদের জন্য সাইট খোলা থাকবে ও সার্চ-ইঞ্জিন থেকে ডি-ইনডেক্স থাকবে।",
          "When on, ordinary visitors see the maintenance page configured on the “Maintenance” tab; signed-in admins keep the site open and search engines are de-indexed.",
        )}
      >
        <ToggleRow
          accent="alizarin"
          on={cfg.maintenance_mode}
          onChange={(next) => patch("maintenance_mode", next)}
          label={cfg.maintenance_mode ? b("মেইনটেন্যান্স চলছে", "Maintenance is running") : b("মেইনটেন্যান্স মোড", "Maintenance mode")}
          hint={b("সঙ্গে 'রক্ষণাবেক্ষণ' ট্যাবে কনফিগ সম্পাদনা করুন।", "Edit the configuration on the “Maintenance” tab.")}
        />
      </Section>

      <Section
        kicker="Pagination & limits"
        title={b("দৃশ্যমানতা সংখ্যা", "Display counts")}
        hint={b(
          "হোম, আর্টিকেল ও মন্তব্যের 'জনপ্রতি' হিসাব — ব্যক্তিগত পছন্দ অনুযায়ী ১২/১৪/১৬/২০ বা কাস্টম।",
          "How many items the home page, articles and comments show — 12/14/16/20 or a custom number.",
        )}
      >
        <Field
          label={b("হোমপেজে কতটি পোস্ট (প্রতি পৃষ্ঠা)", "Posts per page on the home page")}
          hint={b("হোমপেজের নিউজফিড গ্রিড — ডিফল্ট ১২।", "The home newsfeed grid — default 12.")}
        >
          <div className="flex flex-wrap items-center gap-2">
            {PAGE_PRESETS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => patch("home_post_count", n)}
                className={`rounded-lg px-4 py-2 text-[13px] font-bold transition-all ${
                  cfg.home_post_count === n ? "bg-ink text-paper" : "border border-ink/20 bg-paper text-ink-soft hover:text-ink"
                }`}
              >
                {n}
              </button>
            ))}
            <label className="ml-1 flex items-center gap-2">
              <span className="font-mono-x text-[10px] tracking-[0.16em] text-ink-soft uppercase">{b("কাস্টম", "CUSTOM")}</span>
              <input
                type="number"
                min={4}
                max={50}
                className="w-20 rounded-lg border border-ink/30 bg-paper px-3 py-2 text-[13px] outline-none focus:border-alizarin"
                value={cfg.home_post_count}
                onChange={(e) => patch("home_post_count", Math.max(4, Number(e.target.value) || 12))}
              />
            </label>
          </div>
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field
            label={b("আর্টিকেল পেজে 'একই বিভাগ' পোস্ট", "Same-desk posts on an article page")}
            hint={b("পোস্টের নিচে দেখানো সম্পর্কিত পোস্টের সংখ্যা।", "How many related posts appear below a story.")}
          >
            <input
              type="number"
              min={0}
              max={12}
              className="w-full rounded-lg border border-ink/30 bg-paper px-3 py-2 text-[13px] outline-none focus:border-alizarin"
              value={cfg.detail_similar_count}
              onChange={(e) => patch("detail_similar_count", Math.max(0, Number(e.target.value) || 0))}
            />
          </Field>
          <Field
            label={b("পোস্টে 'প্রথমে দেখানো' মন্তব্য", "Comments shown first on a post")}
            hint={b("অনুমোদিত মন্তব্যের তালিকা একবারে কতগুলো দেখাবে।", "How many approved comments the list shows at once.")}
          >
            <input
              type="number"
              min={0}
              max={30}
              className="w-full rounded-lg border border-ink/30 bg-paper px-3 py-2 text-[13px] outline-none focus:border-alizarin"
              value={cfg.comments_show_count}
              onChange={(e) => patch("comments_show_count", Math.max(0, Number(e.target.value) || 0))}
            />
          </Field>
        </div>
      </Section>

      <Section
        kicker="Theme & graph"
        title={b("থিম ও লাইভ গ্রাফ", "Theme and live graph")}
        hint={b(
          "ডিফল্ট থিম হাইড্রেশনের আগে বসে; surge থ্রেশহোল্ড লাইভ গ্রাফ 'হঠাৎ ঢেউ' চিনতে ব্যবহার করে।",
          "The default theme is applied before hydration; the surge threshold is what the live graph uses to spot a sudden spike.",
        )}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label={b("ডিফল্ট থিম", "Default theme")}>
            <Segmented<"light" | "dark">
              value={cfg.theme_default}
              options={[
                { value: "light", label: b("লাইট", "Light") },
                { value: "dark", label: b("ডার্ক", "Dark") },
              ]}
              onChange={(v) => patch("theme_default", v)}
            />
          </Field>
          <Field label="Surge threshold">
            <input
              type="number"
              min={1}
              className="w-full rounded-lg border border-ink/30 bg-paper px-3 py-2 text-[13px] outline-none focus:border-alizarin"
              value={cfg.surge_threshold}
              onChange={(e) => patch("surge_threshold", Math.max(1, Number(e.target.value) || 1))}
            />
          </Field>
        </div>
      </Section>
    </div>
  );
}
