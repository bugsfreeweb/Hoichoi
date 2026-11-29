"use client";

import { useEffect, useState } from "react";
import { safeImageSrc } from "@/lib/safe-url";
import { useRouter } from "next/navigation";
import type {
  Post,
  PostStatus,
  CaseStatus,
  CategorySlug,
} from "@hoichoi/shared-types";
import { PostImageGenerator } from "./PostImageGenerator";
import VerificationPanel from "@/components/admin/VerificationPanel";
import ImageReviewPanel from "@/components/admin/ImageReviewPanel";
import { AiAssistPanel } from "@/components/admin/AiAssistPanel";
import { FacebookSharePanel } from "@/components/admin/FacebookSharePanel";
import { useBi } from "@/components/i18n/LocaleProvider";

const CATEGORY_LABELS: Record<CategorySlug, string> = {
  "child-sexual-abuse": "শিশু যৌন নির্যাতন",
  "extramarital-crime": "অবৈধ সম্পর্ক ও ব্ল্যাকমেইল",
  "missing-children": "নিখোঁজ শিশু",
};

interface CatOption {
  slug: CategorySlug;
  label: string;
}

const CASE_LABELS: Array<{ value: CaseStatus; label: string }> = [
  { value: "active", label: "চলমান (active)" },
  { value: "found", label: "উদ্ধার (found)" },
  { value: "unresolved", label: "অমীমাংসিত (unresolved)" },
  { value: "false-alarm", label: "ভুয়া খবর (false-alarm)" },
  { value: "unknown", label: "অজানা (unknown)" },
];

const STATUS_LABELS: Record<PostStatus, string> = {
  pending_review: "⏳ pending_review",
  approved: "🟦 approved",
  rejected: "❌ rejected",
  published: "🟢 published (দৃশ্যমান)",
  removed: "⚪ removed (লুকানো)",
};

const field =
  "mt-1 w-full border border-ink/30 bg-paper px-3 py-2 text-[13px] focus:outline-none";
const btnPrimary =
  "border-2 border-ink bg-ink px-6 py-2.5 text-[13px] font-bold text-on-accent transition hover:bg-alizarin disabled:opacity-50";
const btnLime =
  "border-2 border-ink bg-lime px-4 py-2.5 text-[13px] font-bold text-ink transition hover:bg-paper disabled:opacity-50";
const btnGhost =
  "border border-ink/40 px-4 py-2.5 text-[13px] font-bold text-ink transition hover:border-alizarin hover:text-alizarin disabled:opacity-50";

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

interface MediaCandidate {
  url: string;
  ok: boolean;
  status: number;
  contentType: string | null;
}

interface GalleryImage {
  id: string;
  path: string;
  kind: string;
  is_primary: number;
}

export function PostEditor({
  post,
  portraitPath,
  shareDomain = "hoichoifeed.vercel.app",
  shareUrl = null,
}: {
  post: Post;
  portraitPath?: string | null;
  shareDomain?: string;
  shareUrl?: string | null;
}) {
  const b = useBi();
  const router = useRouter();
  const [title, setTitle] = useState(post.title_bn);
  const [body, setBody] = useState(post.body_bn);
  const [summary, setSummary] = useState(post.summary_bn ?? "");
  /** Which AI task wrote into this post, or null if the text is a human's. */
  const [aiAssisted, setAiAssisted] = useState<string | null>(
    post.ai_prompt_version ?? (post.ai_assisted ? "legacy" : null),
  );
  const [category, setCategory] = useState<CategorySlug>(post.category);
  const [caseStatus, setCaseStatus] = useState<CaseStatus | "">(
    post.case_status ?? "",
  );
  const [publishedAt, setPublishedAt] = useState(
    toLocalInput(post.published_at),
  );
  // Edited separately from `post` so the image can be saved without also
  // writing back whatever else is sitting in the text fields.
  const [mediaPath, setMediaPath] = useState(post.media_path ?? "");
  const [candidates, setCandidates] = useState<MediaCandidate[] | null>(null);
  const [mediaMsg, setMediaMsg] = useState<string | null>(null);
  const [mediaErr, setMediaErr] = useState<string | null>(null);
  const [mediaBusy, setMediaBusy] = useState<string | null>(null);
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [galleryUrl, setGalleryUrl] = useState("");
  const [galleryMsg, setGalleryMsg] = useState<string | null>(null);
  const [galleryErr, setGalleryErr] = useState<string | null>(null);
  const [galleryBusy, setGalleryBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [catOptions, setCatOptions] = useState<CatOption[] | null>(null);

  // Candidate images, loaded on demand rather than on mount: this fires remote
  // HEAD requests, and most visits to the editor are about editing text.
  const loadCandidates = async () => {
    setMediaErr(null);
    try {
      const res = await fetch(`/api/posts/${post.id}/media`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as { candidates?: MediaCandidate[] };
      setCandidates(j.candidates ?? []);
    } catch (e) {
      setCandidates([]);
      setMediaErr(e instanceof Error ? e.message : "ছবি খোঁজা ব্যর্থ");
    }
  };

  const attachImage = async (url: string) => {
    setMediaBusy(url);
    setMediaErr(null);
    setMediaMsg(null);
    try {
      const res = await fetch(`/api/posts/${post.id}/media`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const j = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) throw new Error(j?.error ?? `HTTP ${res.status}`);
      setMediaPath(url);
      setMediaMsg("✓ ছবিটি যুক্ত হয়েছে");
    } catch (e) {
      setMediaErr(e instanceof Error ? e.message : "ছবি যুক্ত করা ব্যর্থ");
    } finally {
      setMediaBusy(null);
    }
  };

  const clearImage = async () => {
    if (!window.confirm("ছবিটি মুছে ফেলবেন? পোস্টটি ছবি ছাড়া প্রকাশিত হবে।"))
      return;
    setMediaBusy("__clear__");
    setMediaErr(null);
    setMediaMsg(null);
    try {
      const res = await fetch(`/api/posts/${post.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ media_path: "" }),
      });
      const j = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) throw new Error(j?.error ?? `HTTP ${res.status}`);
      setMediaPath("");
      setMediaMsg("✓ ছবি মুছে ফেলা হয়েছে");
    } catch (e) {
      setMediaErr(e instanceof Error ? e.message : "ছবি মুছতে ব্যর্থ");
    } finally {
      setMediaBusy(null);
    }
  };

  // Gallery (extra) images attached to this post. Loaded once on mount so the
  // strip reflects what the collector mirrored plus anything added here.
  const loadGallery = async () => {
    try {
      const res = await fetch(`/api/posts/${post.id}/images`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const j = (await res.json()) as { images?: GalleryImage[] };
      setGallery(j.images ?? []);
    } catch {
      /* non-fatal — the strip just stays empty */
    }
  };

  const addGalleryImage = async (url: string) => {
    const u = url.trim();
    if (!u) return;
    setGalleryBusy(u);
    setGalleryErr(null);
    setGalleryMsg(null);
    try {
      const res = await fetch(`/api/posts/${post.id}/images`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: u }),
      });
      const j = (await res.json().catch(() => null)) as {
        error?: string;
        image?: GalleryImage;
      } | null;
      if (!res.ok || !j?.image)
        throw new Error(j?.error ?? `HTTP ${res.status}`);
      setGallery((g) => [...g, j.image!]);
      setGalleryUrl("");
      setGalleryMsg("✓ গ্যালারিতে যুক্ত হয়েছে");
    } catch (e) {
      setGalleryErr(e instanceof Error ? e.message : "গ্যালারিতে যুক্ত করা ব্যর্থ");
    } finally {
      setGalleryBusy(null);
    }
  };

  const removeGalleryImage = async (id: string) => {
    if (!window.confirm("এই ছবিটি গ্যালারি থেকে মুছবেন?")) return;
    setGalleryBusy(id);
    setGalleryErr(null);
    setGalleryMsg(null);
    try {
      const res = await fetch(`/api/posts/${post.id}/images`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(j?.error ?? `HTTP ${res.status}`);
      }
      setGallery((g) => g.filter((x) => x.id !== id));
    } catch (e) {
      setGalleryErr(e instanceof Error ? e.message : "মুছতে ব্যর্থ");
    } finally {
      setGalleryBusy(null);
    }
  };

  const makeGalleryPrimary = async (img: GalleryImage) => {
    setGalleryBusy(img.id);
    setGalleryErr(null);
    setGalleryMsg(null);
    try {
      const res = await fetch(`/api/posts/${post.id}/images`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: img.id }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(j?.error ?? `HTTP ${res.status}`);
      }
      setMediaPath(img.path);
      setGalleryMsg("✓ প্রধান ছবি বদলানো হয়েছে");
      await loadGallery();
    } catch (e) {
      setGalleryErr(e instanceof Error ? e.message : "প্রধান ছবি বদলাতে ব্যর্থ");
    } finally {
      setGalleryBusy(null);
    }
  };

  // Dynamic categories come from the config table so admins can recategorize a
  // post into any custom section, not just the three built-in slugs.
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/categories", { cache: "no-store" });
        const j = (await res.json()) as {
          categories?: Array<{ slug: string; display_name_bn: string }>;
        };
        const opts = (j.categories ?? []).map((c) => ({
          slug: c.slug as CategorySlug,
          label:
            CATEGORY_LABELS[c.slug as CategorySlug] ??
            c.display_name_bn ??
            c.slug,
        }));
        if (!opts.some((o) => o.slug === post.category)) {
          opts.unshift({
            slug: post.category,
            label: CATEGORY_LABELS[post.category] ?? post.category,
          });
        }
        setCatOptions(opts);
      } catch {
        setCatOptions([
          {
            slug: post.category,
            label: CATEGORY_LABELS[post.category] ?? post.category,
          },
        ]);
      }
    })();
  }, [post.category]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    void loadGallery();
  }, [post.id]);

  const save = async () => {
    setBusy("save");
    setMsg(null);
    setErr(null);
    if (!title.trim()) {
      setErr("শিরোনাম খালি রাখা যাবে না — একটি শিরোনাম লিখুন।");
      setBusy(null);
      return;
    }
    try {
      const res = await fetch(`/api/posts/${post.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title_bn: title,
          body_bn: body,
          summary_bn: summary,
          category,
          case_status: caseStatus || null,
          published_at: fromLocalInput(publishedAt),
          // Sent on every save so the image field is part of the same atomic
          // write as the text fields. An empty string clears the image.
          media_path: mediaPath,
          // Provenance: set by the AI assistant panel when it filled a field.
          // An editor who rewrites by hand clears it, and the record follows.
          ai_assisted: aiAssisted !== null,
          ai_prompt_version: aiAssisted,
        }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(j?.error ?? `HTTP ${res.status}`);
      }
      window.location.reload();
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(null);
    }
  };

  const toggleVisible = async () => {
    const next: PostStatus =
      post.status === "published" ? "removed" : "published";
    setBusy(`tog-${next}`);
    setErr(null);
    try {
      const res = await fetch(`/api/posts/${post.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setMsg(
        next === "published"
          ? "পোস্টটি এখন পাবলিক দেখা যাবে।"
          : "পোস্টটি লুকানো হলো।",
      );
      window.location.reload();
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(null);
    }
  };

  const destroy = async () => {
    if (
      !window.confirm("পোস্টটি স্থায়ীভাবে মুছে ফেলবেন? একবার মুছলে ফেরানো যাবে না।")
    )
      return;
    setBusy("delete");
    try {
      const res = await fetch(`/api/posts/${post.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      router.replace("/admin/posts");
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono-x text-[10px] tracking-[0.24em] text-alizarin uppercase">
            ✏️ POST EDITOR
          </p>
          <h1 className="mt-1 max-w-xl font-serif-bn text-[28px] font-black leading-tight text-ink">
            {post.title_bn}
          </h1>
        </div>
        <span className="rounded-full border border-ink/20 bg-paper-deep px-3 py-1 font-mono-x text-[10px] font-bold uppercase tracking-wide text-ink-soft">
          {STATUS_LABELS[post.status]}
        </span>
      </div>

      <p className="mt-2 font-mono-x text-[11px] text-ink-soft">
        slug: <span className="text-ink">{post.slug}</span>{b("· শিরোনাম বদলালেও URL অপরিবর্তিত থাকে।", "· the URL stays the same even if you change the title.")}</p>

      {msg && (
        <p className="mt-4 border border-cat-teal bg-cat-teal/10 px-3 py-2 text-[12.5px] font-bold text-ink">
          ✓ {msg}
        </p>
      )}
      {err && (
        <p className="mt-4 border border-alizarin bg-alizarin/10 px-3 py-2 text-[12.5px] font-bold text-ink">
          ✕ {err}
        </p>
      )}

      <AiAssistPanel
        onAiAssisted={(task) => setAiAssisted(task)}
        sourceText={body}
        sourceName={post.source_name}
        category={category}
        onTitle={setTitle}
        onSummary={setSummary}
        onBody={setBody}
      />

      <div className="mt-5 space-y-4 border border-ink/20 bg-paper-deep p-5">
        <Field label={b("শিরোনাম (title_bn)", "Headline (title_bn)")}>
          <textarea
            className={field}
            rows={2}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>

        <Field label={b("বিবরণ / বডি (body_bn)", "Body (body_bn)")}>
          <textarea
            className={field}
            rows={10}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </Field>

        <Field label={b("সারাংশ (summary_bn — খালি = নেই)", "Summary (summary_bn — empty = none)")}>
          <textarea
            className={field}
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={b("ক্যাটাগরি", "Desk")}>
            <select
              className={field}
              value={category}
              onChange={(e) => setCategory(e.target.value as CategorySlug)}
            >
              {(
                catOptions ?? [
                  {
                    slug: post.category,
                    label: CATEGORY_LABELS[post.category] ?? post.category,
                  },
                ]
              ).map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={b("কেস স্ট্যাটাস", "Case status")}>
            <select
              className={field}
              value={caseStatus}
              onChange={(e) => setCaseStatus(e.target.value as CaseStatus | "")}
            >
              <option value="">{b("— নেই —", "— none —")}</option>
              {CASE_LABELS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={b("প্রকাশের তারিখ/সময়", "Publication date/time")}>
            <input
              className={field}
              type="datetime-local"
              value={publishedAt}
              onChange={(e) => setPublishedAt(e.target.value)}
            />
          </Field>
        </div>
      </div>

      <div className="mt-5 border border-ink/20 bg-paper-deep p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-sans-bn text-[15px] font-bold text-ink">{b("🖼 ছবি", "🖼 Image")}</h3>
          {mediaPath && (
            <button
              className="border border-alizarin px-3 py-1.5 text-[12px] font-bold text-alizarin transition hover:bg-alizarin hover:text-on-accent disabled:opacity-50"
              onClick={() => void clearImage()}
              disabled={mediaBusy !== null}
            >{b("🗑 ছবি মুছুন", "🗑 Delete image")}</button>
          )}
        </div>

        {mediaPath ? (
          <div className="mt-3 flex flex-wrap items-start gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={safeImageSrc(previewSrc(mediaPath))}
              alt=""
              className="h-40 w-auto max-w-full border border-ink/20 object-contain"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
            <div className="min-w-0 flex-1">
              <p className="break-all font-mono-x text-[11px] text-ink-soft">
                {mediaPath}
              </p>
              {mediaMsg && (
                <p className="mt-2 text-[12.5px] font-bold text-cat-teal">
                  {mediaMsg}
                </p>
              )}
            </div>
          </div>
        ) : (
          <p className="mt-2 text-[12.5px] text-ink-soft">{b("এই পোস্টে কোনো ছবি নেই। নিচে লিঙ্ক পেস্ট করে সংরক্ষণ করুন, অথবা সংগ্রাহক যে ছবিটি দেখেছিল সেটি থেকে বেছে নিন।", "This post has no image. Paste a link below and save, or pick one of the images the collector saw.")}</p>
        )}

        <div className="mt-4">
          <Field label={b("ছবির লিঙ্ক (https://… অথবা /uploads/… — ফাঁকা = ছবি নেই)", "Image link (https://… or /uploads/… — empty = no image)")}>
            <input
              className={field}
              value={mediaPath}
              placeholder="https://example.com/photo.jpg"
              onChange={(e) => setMediaPath(e.target.value)}
            />
          </Field>
          <p className="mt-1 text-[11px] text-ink-soft">
            লিঙ্ক বসালে নিচের সংরক্ষণ বোতামে ছবিটি যুক্ত হবে। জরুরি হলে এখনই{" "}
            <button
              className="font-bold text-alizarin underline underline-offset-2"
              onClick={() => void attachImage(mediaPath.trim())}
              disabled={mediaBusy !== null || mediaPath.trim() === ""}
            >{b("এখনই যুক্ত করুন", "Attach now")}</button>{" "}
            — দুটোতেই একই যাচাই ও অডিট ট্রেইল লাগে।
          </p>
        </div>

        {mediaErr && (
          <p className="mt-3 border border-alizarin bg-alizarin/10 px-3 py-2 text-[12.5px] font-bold text-ink">
            ✕ {mediaErr}
          </p>
        )}

        <div className="mt-4 border-t border-ink/15 pt-4">
          {candidates === null ? (
            <button className={btnGhost} onClick={() => void loadCandidates()}>{b("🔍 সংগ্রাহকের ছবি খুঁজুন", "🔍 Find the collector's image")}</button>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-ink-soft">{b("সংগ্রাহক যে ছবিগুলো দেখেছিল", "Images the collector saw")}</p>
                <button
                  className="text-[11px] font-bold text-ink-soft underline"
                  onClick={() => void loadCandidates()}
                >{b("আবার দেখুন", "Look again")}</button>
              </div>
              {candidates.length === 0 ? (
                <p className="mt-2 text-[12.5px] text-ink-soft">{b("সংগ্রাহক কোনো ছবি সংরক্ষণ করেনি। উপরের ঘরে সরাসরি লিঙ্ক বসান।", "The collector saved no image. Paste a link straight into the box above.")}</p>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                  {candidates.map((c) => (
                    <figure key={c.url} className="min-w-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={c.url}
                        alt=""
                        loading="lazy"
                        className={`h-24 w-full border object-cover ${c.ok ? "border-ink/20" : "border-alizarin/60 opacity-40"}`}
                      />
                      <button
                        className="mt-1 w-full truncate border border-ink/30 px-2 py-1 text-[10.5px] font-bold text-ink transition hover:bg-lime disabled:opacity-50"
                        onClick={() => void attachImage(c.url)}
                        disabled={mediaBusy !== null}
                        title={c.ok ? c.url : `অনুপলব্ধ (HTTP ${c.status})`}
                      >
                        {mediaBusy === c.url
                          ? "যুক্ত হচ্ছে…"
                          : c.ok
                            ? "এটি নিন"
                            : "মরা লিঙ্ক"}
                      </button>
                      <button
                        className="mt-1 w-full truncate border border-ink/20 px-2 py-0.5 text-[10px] font-bold text-ink-soft transition hover:bg-ink hover:text-paper disabled:opacity-50"
                        onClick={() => void addGalleryImage(c.url)}
                        disabled={galleryBusy !== null || !c.ok}
                        title={b("গ্যালারিতে যোগ করুন", "Add to the gallery")}
                      >
                        {galleryBusy === c.url ? "…" : "+ গ্যালারি"}
                      </button>
                    </figure>
                  ))}
                </div>
              )}
              <p className="mt-2 text-[11px] text-ink-soft">{b("ছবিটি যুক্ত হওয়ার পর অ্যাডমিন নিশ্চিত করলে সেটিই প্রকাশিত ছবি হয়।", "Once the image is attached, it becomes the published image after an admin confirms it.")}</p>
            </>
          )}
        </div>

        <div className="mt-4 border-t border-ink/15 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-soft">{b("গ্যালারি (অতিরিক্ত ছবি)", "Gallery (extra images)")}</p>
            <span className="font-mono-x text-[10.5px] text-ink-soft">
              · {gallery.length} টি
            </span>
          </div>

          {gallery.length === 0 ? (
            <p className="mt-2 text-[12.5px] text-ink-soft">{b("এখনো কোনো অতিরিক্ত ছবি নেই। নিচে লিঙ্ক পেস্ট করে যোগ করুন — সংগ্রাহক একাধিক ছবি পেলে সেগুলো স্বয়ংক্রিয়ভাবে এখানে থাকে।", "No extra image yet. Paste a link below to add one — when the collector gets several images they are kept here automatically.")}</p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {gallery.map((g) => (
                <figure key={g.id} className="min-w-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewSrc(g.path)}
                    alt=""
                    loading="lazy"
                    className="h-24 w-full border border-ink/20 object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                  <div className="mt-1 flex gap-1">
                    <button
                      className="min-w-0 flex-1 truncate border border-ink/30 px-2 py-1 text-[10.5px] font-bold text-ink transition hover:bg-lime disabled:opacity-50"
                      onClick={() => void makeGalleryPrimary(g)}
                      disabled={galleryBusy !== null}
                      title={b("প্রধান ছবি করুন", "Make it the lead image")}
                    >
                      {galleryBusy === g.id ? "…" : "প্রধান"}
                    </button>
                    <button
                      className="shrink-0 border border-alizarin px-2 py-1 text-[10.5px] font-bold text-alizarin transition hover:bg-alizarin hover:text-on-accent disabled:opacity-50"
                      onClick={() => void removeGalleryImage(g.id)}
                      disabled={galleryBusy !== null}
                      title={b("গ্যালারি থেকে মুছুন", "Delete from the gallery")}
                    >
                      🗑
                    </button>
                  </div>
                </figure>
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="min-w-[240px] flex-1">
              <Field label={b("গ্যালারিতে নতুন ছবির লিঙ্ক", "Link to a new gallery image")}>
                <input
                  className={field}
                  value={galleryUrl}
                  placeholder="https://example.com/photo2.jpg"
                  onChange={(e) => setGalleryUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void addGalleryImage(galleryUrl);
                  }}
                />
              </Field>
            </div>
            <button
              className={btnGhost}
              onClick={() => void addGalleryImage(galleryUrl)}
              disabled={galleryBusy !== null || galleryUrl.trim() === ""}
            >{b("➕ গ্যালারিতে যোগ", "➕ Add to the gallery")}</button>
          </div>
          {galleryMsg && (
            <p className="mt-2 text-[12.5px] font-bold text-cat-teal">
              {galleryMsg}
            </p>
          )}
          {galleryErr && (
            <p className="mt-2 border border-alizarin bg-alizarin/10 px-3 py-2 text-[12.5px] font-bold text-ink">
              ✕ {galleryErr}
            </p>
          )}
        </div>

        <PostImageGenerator
          postId={post.id}
          socialAspect={post.social_share_aspect ?? "4:5"}
          portraitPath={portraitPath ?? null}
          webImagePath={mediaPath || post.media_path || null}
          shareTitle={title || post.title_bn}
          shareDescription={summary || post.summary_bn || body.slice(0, 160)}
          initialSocialTitle={post.social_title ?? ""}
          initialSocialDescription={post.social_description ?? ""}
          shareDomain={shareDomain}
          shareUrl={shareUrl}
          onAttached={(path) => {
            setMediaPath(path);
            setMediaMsg("✓ এআই-তৈরি ছবি যুক্ত হয়েছে");
            setMediaErr(null);
          }}
        />
      </div>

      <FacebookSharePanel
        postId={post.id}
        status={post.status}
        initial={post.facebook_share ?? "none"}
        facebookPostId={post.facebook_post_id ?? null}
        sharedAt={post.facebook_shared_at ?? null}
        note={post.facebook_share_note ?? null}
      />

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button
          className={btnPrimary}
          onClick={() => void save()}
          disabled={busy !== null}
        >{b("💾 সংরক্ষণ (save)", "💾 Save")}</button>
        <button
          className={btnLime}
          onClick={() => void toggleVisible()}
          disabled={busy !== null}
        >
          {post.status === "published"
            ? "🙈 লুকাও (hide)"
            : "👁 দেখাও (show/publish)"}
        </button>
        <button
          className={btnGhost}
          onClick={() => void destroy()}
          disabled={busy !== null}
        >{b("🗑 মুছে ফেল (delete)", "🗑 Delete")}</button>
        <button
          className={`${btnGhost} ml-auto`}
          onClick={() => router.push("/admin/posts")}
        >{b("← সব পোস্ট", "← All posts")}</button>
      </div>
      {busy === "save" && (
        <p className="mt-3 font-mono-x text-[11px] text-ink-soft">{b("সংরক্ষণ হচ্ছে…", "Saving…")}</p>
      )}

      <ImageReviewPanel postId={post.id} canEdit />
      <VerificationPanel postId={post.id} canEdit />
    </div>
  );
}

/**
 * Mirrors mediaUrl() in apps/web/src/lib/media.ts so the editor preview and the
 * public page resolve the same reference identically.
 */
function previewSrc(p: string): string {
  return /^https?:\/\//i.test(p) ? p : `/uploads/${p.replace(/\\/g, "/")}`;
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-[11px] font-bold uppercase tracking-wide text-ink-soft">
        {label}
      </span>
      {children}
    </label>
  );
}
