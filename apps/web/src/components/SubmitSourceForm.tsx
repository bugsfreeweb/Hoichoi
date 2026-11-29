"use client";

import { useEffect, useState } from "react";
import { useBi } from "@/components/i18n/LocaleProvider";

/** Fallback shown until the live category list loads. */
const FALLBACK_CATEGORIES: Array<{ slug: string; label: string }> = [
  { slug: "child-sexual-abuse", label: "শিশু যৌন নির্যাতন" },
  { slug: "extramarital-crime", label: "পরকীয়া অপরাধ" },
  { slug: "missing-children", label: "নিখোঁজ শিশু" },
];

export function SubmitSourceForm() {
  const b = useBi();
  const [form, setForm] = useState({
    pageUrl: "",
    pageName: "",
    category: "",
    submitterEmail: "",
    submitterName: "",
    notes: "",
  });
  const [status, setStatus] = useState<null | "ok" | "err" | "sending">(null);
  // Terms/privacy acceptance is recorded with the submission (standard practice
  // for a form that becomes public content).
  const [accepted, setAccepted] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES);

  // Categories are DB-owned, so pull the live list (including any added in
  // /admin/categories) instead of freezing the original three.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/categories", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          categories?: Array<{ slug: string; displayNameBn?: string; displayNameEn?: string; isActive?: boolean }>;
        };
        const rows = (data.categories ?? [])
          .filter((c) => c.slug && c.isActive !== false)
          .map((c) => ({ slug: c.slug, label: c.displayNameBn || c.displayNameEn || c.slug }));
        if (alive && rows.length > 0) setCategories(rows);
      } catch {
        /* keep fallback */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // পাবলিক ফর্মে রেট লিমিট — প্রতি সাবমিশনে localStorage গার্ড।
  function recentSubmissionAllowed(): boolean {
    const last = Number(localStorage.getItem("hoichoi_submit_ts") ?? 0);
    const ok = Date.now() - last > 60_000;
    if (ok) localStorage.setItem("hoichoi_submit_ts", String(Date.now()));
    return ok;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!accepted) {
      setErrorMsg("শর্তাবলি ও কুকি নীতিতে সম্মতি না দিলে প্রস্তাব জমা দেওয়া যাবে না।");
      setStatus("err");
      return;
    }
    if (typeof window !== "undefined" && !recentSubmissionAllowed()) {
      setErrorMsg("এক মিনিটে একবারের বেশি প্রস্তাব গ্রহণ করা হয় না।");
      setStatus("err");
      return;
    }
    setStatus("sending");
    try {
      const res = await fetch("/api/submit-page", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "submission failed");
      setStatus("ok");
    } catch (err) {
      setErrorMsg((err as Error).message);
      setStatus("err");
    }
  }

  const field =
    "border border-ink/30 bg-paper px-3 py-2 text-[13.5px] font-medium focus:border-ink focus:outline-none";

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
      <label className="block">
        <span className="block text-[11px] font-bold text-ink-soft">{b("ফেসবুক পেজ/গ্রুপ URL *", "Facebook page/group URL *")}</span>
        <input
          required
          type="url"
          placeholder="https://www.facebook.com/pagename"
          className={`${field} mt-1 w-full`}
          value={form.pageUrl}
          onChange={(e) => setForm({ ...form, pageUrl: e.target.value })}
        />
      </label>
      <label className="block">
        <span className="block text-[11px] font-bold text-ink-soft">{b("পেজের নাম", "Page name")}</span>
        <input
          className={`${field} mt-1 w-full`}
          value={form.pageName}
          onChange={(e) => setForm({ ...form, pageName: e.target.value })}
        />
      </label>
      <label className="block">
        <span className="block text-[11px] font-bold text-ink-soft">{b("ক্যাটাগরি", "Desk")}</span>
        <select
          className={`${field} mt-1 w-full`}
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
        >
          <option value="">{b("বাছাই করুন…", "Choose…")}</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>{c.label}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="block text-[11px] font-bold text-ink-soft">{b("আপনার ইমেইল", "Your email")}</span>
        <input
          type="email"
          className={`${field} mt-1 w-full`}
          value={form.submitterEmail}
          onChange={(e) => setForm({ ...form, submitterEmail: e.target.value })}
        />
      </label>
      <label className="block sm:col-span-2">
        <span className="block text-[11px] font-bold text-ink-soft">{b("নোট / কেন এই পেজ?", "Note / why this page?")}</span>
        <textarea
          rows={4}
          className={`${field} mt-1 w-full`}
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
        />
      </label>

      <label className="flex items-start gap-2 sm:col-span-2 text-[12px] leading-relaxed text-ink-soft">
        <input
          type="checkbox"
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 shrink-0"
          required
        />
        <span>
          আমি{" "}
          <a href="/terms" target="_blank" className="font-bold text-alizarin hover:underline">{b("ব্যবহারের শর্তাবলি", "Terms of use")}</a>
          ,{" "}
          <a href="/privacy" target="_blank" className="font-bold text-alizarin hover:underline">{b("গোপনীয়তা নীতি", "Privacy policy")}</a>{" "}
          ও{" "}
          <a href="/cookies" target="_blank" className="font-bold text-alizarin hover:underline">{b("কুকি নীতি", "Cookie policy")}</a>{" "}
          পড়েছি এবং সম্মত আছি। জমা দেওয়া তথ্য (পেজ লিংক, নাম, ইমেইল) শুধু যাচাইয়ের জন্য
          ব্যবহৃত হবে।
        </span>
      </label>

      {status === "ok" && (
        <p className="sm:col-span-2 border border-cat-teal bg-cat-teal/10 px-4 py-3 text-[13px] font-bold text-ink">{b("ধন্যবাদ! আপনার প্রস্তাবটি সাবমিশন কিউতে যোগ হয়েছে — মডারেটর রিভিউ করবেন।", "Thank you! Your suggestion has joined the submission queue — a moderator will review it.")}</p>
      )}
      {status === "err" && (
        <p className="sm:col-span-2 border border-alizarin bg-alizarin/10 px-4 py-3 text-[13px] font-bold text-ink">
          পাঠানো যায়নি: {errorMsg || "আবার চেষ্টা করুন"}
        </p>
      )}

      <button
        disabled={status === "sending"}
        className="sm:col-span-2 border-2 border-ink bg-ink px-6 py-3 text-[13.5px] font-bold text-on-accent transition hover:bg-alizarin disabled:opacity-50"
      >
        {status === "sending" ? "পাঠানো হচ্ছে…" : "প্রস্তাব জমা দিন →"}
      </button>
      <p className="sm:col-span-2 text-[11px] text-ink-soft">{b("ব্যক্তিগত প্রোফাইল নয় — কেবল পেজ ও গ্রুপ গ্রহণ করা হয়। প্রতিটি প্রস্তাব ম্যানুয়াল যাচাইয়ের পর অনুমোদিত হয়।", "Personal profiles are not accepted — pages and groups only. Every suggestion is approved after manual verification.")}</p>
    </form>
  );
}