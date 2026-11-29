"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { FacebookShareState, PostStatus } from "@hoichoi/shared-types";
import { useBi } from "@/components/i18n/LocaleProvider";

/**
 * "Share this story on our Facebook Page" — the editor's choice.
 *
 * Publishing and sharing are separate decisions: the desks publish dozens of
 * routine items a day, and a Page that mirrored all of them would read as a
 * firehose. Nothing reaches the Page unless it is queued here (and the pipeline
 * shares only `facebook_share = 'queued'`).
 *
 * The state shown is the one stored on the post, so "শেয়ার হয়েছে" can never be
 * guessed: `shared` carries the Facebook post id the pipeline wrote back.
 */
export function FacebookSharePanel({
  postId,
  status,
  initial,
  facebookPostId,
  sharedAt,
  note,
}: {
  postId: string;
  status: PostStatus;
  initial: FacebookShareState;
  facebookPostId?: string | null;
  sharedAt?: string | null;
  note?: string | null;
}) {
  const router = useRouter();
  const b = useBi();
  const [state, setState] = useState<FacebookShareState>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const published = status === "published";

  async function setShare(next: "queued" | "none") {
    setBusy(true);
    setErr(null);
    setInfo(null);
    try {
      const res = await fetch(`/api/posts/${postId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ facebook_share: next }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
      setState(next);
      setInfo(
        next === "queued"
          ? b(
              "কিউ হয়েছে — পরের পাইপলাইন রানে পেজে যাবে।",
              "Queued — the next pipeline run posts it to the Page.",
            )
          : b("তালিকা থেকে সরানো হয়েছে।", "Removed from the queue."),
      );
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const label: Record<FacebookShareState, string> = {
    none: b("শেয়ার করা হবে না", "Not shared"),
    queued: b("কিউতে আছে", "Queued"),
    shared: b("শেয়ার হয়েছে", "Shared"),
    failed: b("ব্যর্থ — আবার চেষ্টা করুন", "Failed — retry"),
    blocked: b("শেয়ার ব্লকড (সংবেদনশীল)", "Blocked (sensitive desk)"),
  };
  const tone: Record<FacebookShareState, string> = {
    none: "border-ink/25 text-ink-soft",
    queued: "border-amberx text-ink",
    shared: "border-cat-teal text-ink",
    failed: "border-alizarin text-alizarin",
    blocked: "border-ink/25 text-ink-soft",
  };

  return (
    <section className="mt-5 border border-ink/20 bg-paper-deep p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono-x text-[10px] tracking-[0.24em] text-alizarin uppercase">
            ▚ FACEBOOK PAGE
          </p>
          <h2 className="mt-1 font-serif-bn text-[17px] font-bold text-ink">
            {b("এই সংবাদটি ফেসবুক পেজে শেয়ার করবেন?", "Share this story on the Facebook Page?")}
          </h2>
          <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-ink-soft">
            {b(
              "স্বয়ংক্রিয়ভাবে কিছুই যায় না — শুধু আপনি যে পোস্টগুলো বেছে নেবেন সেগুলোই পেজে পোস্ট হবে।",
              "Nothing is shared automatically — only the stories you select here reach the Page.",
            )}
          </p>
        </div>
        <span
          className={`shrink-0 border px-3 py-1 font-mono-x text-[10px] font-bold uppercase tracking-wide ${tone[state]}`}
        >
          {label[state]}
        </span>
      </div>

      {state === "shared" && (facebookPostId || sharedAt) ? (
        <p className="mt-3 font-mono-x text-[10.5px] break-all text-ink-soft">
          {facebookPostId ? <>post id: {facebookPostId}</> : null}
          {facebookPostId && sharedAt ? " · " : null}
          {sharedAt ? new Date(sharedAt).toLocaleString("en-GB") : null}
        </p>
      ) : null}

      {state === "failed" || state === "blocked" ? (
        <p className="mt-3 border border-alizarin/40 bg-alizarin/10 px-3 py-2 text-[11.5px] text-ink">
          {b("কারণ:", "Reason:")} {note ?? b("অজানা", "unknown")}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!published ? (
          <p className="text-[12px] text-ink-soft">
            {b(
              "শুধু প্রকাশিত পোস্ট শেয়ার করা যায় — আগে পোস্টটি প্রকাশ করুন।",
              "Only a published story can be shared — publish it first.",
            )}
          </p>
        ) : state === "queued" ? (
          <button
            type="button"
            onClick={() => void setShare("none")}
            disabled={busy}
            className="border-2 border-ink/30 px-4 py-2 text-[12.5px] font-bold text-ink-soft transition hover:border-alizarin hover:text-alizarin disabled:opacity-40"
          >
            {b("কিউ থেকে বাদ দিন", "Remove from queue")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void setShare("queued")}
            disabled={busy}
            className="border-2 border-ink bg-ink px-4 py-2 text-[12.5px] font-bold text-on-accent transition hover:bg-alizarin disabled:opacity-40"
          >
            {state === "shared"
              ? b("আবার শেয়ার করুন", "Share again")
              : b("পেজে পোস্ট করুন", "Queue for the Page")}
          </button>
        )}
        {busy ? (
          <span className="font-mono-x text-[11px] text-ink-soft">…</span>
        ) : null}
      </div>

      {info ? (
        <p className="mt-3 text-[12px] font-bold text-ink">✓ {info}</p>
      ) : null}
      {err ? (
        <p className="mt-3 text-[12px] font-bold text-alizarin">✕ {err}</p>
      ) : null}
    </section>
  );
}
