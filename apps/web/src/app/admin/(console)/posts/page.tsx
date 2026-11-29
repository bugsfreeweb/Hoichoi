import { PageHeading as AdminPageHeading } from "@/components/admin/ui/PageHeader";
import { biFor } from "@hoichoi/i18n";
import { getLocale } from "@/lib/locale";
import { ViewToggle } from "@/components/admin/ui/ViewToggle";
import { viewFromSearch } from "@/lib/view";
import Link from "next/link";
import { mapPost, pageRows } from "@hoichoi/db";
import type { Post, PostStatus } from "@hoichoi/shared-types";
import { Paginator } from "@/components/admin/Paginator";
import { AdminThumb, OriginBadge } from "@/components/admin/AdminThumb";
import { OriginMark, PostCover } from "@/components/admin/PostCover";
import { QuickImageButton } from "@/components/admin/QuickImageButton";
import { imageOrigin } from "@/lib/image-origin";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

const STATUS_STYLE: Record<PostStatus, string> = {
  pending_review: "bg-amberx",
  approved: "bg-cat-blue",
  rejected: "bg-alizarin",
  published: "bg-lime",
  removed: "bg-ink-soft",
};

/**
 * Content manager.
 *
 * Two views over the same rows:
 *  - **card** — picture first, so an operator can judge an article at a glance
 *    and regenerate its image without opening the editor;
 *  - **list** — the dense table the desk already used for bulk scanning.
 *
 * The image badge (`মূল উৎস` / `AI তৈরি` / `অ্যাডমিন আপলোড` / `বাইরের লিংক`) is
 * fed by `posts.media_origin`, so "where did this picture come from" is answered
 * by the row instead of by opening the post.
 */
export default async function AdminPostsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; view?: string }>;
}) {
  const sp = await searchParams;
  const view = viewFromSearch(sp);
  const locale = await getLocale();
  const b = biFor(locale);
  const numberLocale = locale === "en" ? "en-US" : "bn-BD";

  const result = await pageRows({
    sql: "SELECT * FROM posts",
    order: "updated_at DESC",
    page: Number(sp.page ?? 1),
    pageSize: PAGE_SIZE,
    map: mapPost,
  });

  return (
    <div>
      <PageHeading />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] text-ink-soft">
          {b(
            `মোট ${result.total.toLocaleString(numberLocale)} পোস্ট · পৃষ্ঠা ${result.page}/${Math.max(1, Math.ceil(result.total / result.pageSize))} · ছবি না থাকলে এক ক্লিকেই AI ছবি তৈরি করুন।`,
            `${result.total.toLocaleString(numberLocale)} posts in total · page ${result.page}/${Math.max(1, Math.ceil(result.total / result.pageSize))} · generate an AI image in one click when a post has none.`,
          )}
        </p>
        <ViewToggle labelBn="দেখার ধরন" />
      </div>

      {result.rows.length === 0 && (
        <p className="mt-6 border border-dashed border-ink/30 p-6 text-center text-[13px] text-ink-soft">
          {b("এখনো কোনো পোস্ট নেই। পাইপলাইন চালালে এখানে আসবে।", "No posts yet. They appear here once the pipeline runs.")}
        </p>
      )}

      {view === "card" ? (
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
          {result.rows.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
        </div>
      ) : (
        <div className="mt-5 divide-y divide-ink/10 border border-ink/20">
          {result.rows.map((p) => (
            <PostListRow key={p.id} post={p} />
          ))}
        </div>
      )}

      <Paginator
        page={result.page}
        pageSize={result.pageSize}
        total={result.total}
        basePath="/admin/posts"
        extraParams={view === "card" ? { view: "card" } : {}}
      />
    </div>
  );
}

function PageHeading() {
  return (
    <AdminPageHeading
      emoji="✏️"
      kicker="CONTENT MANAGER"
      title="পোস্ট এডিটর"
      titleEn="Post editor"
      description="যেকোনো পোস্টের শিরোনাম, বিবরণ, সারাংশ, ক্যাটাগরি, কেস-স্ট্যাটাস ও প্রকাশের তারিখ-সময় বদলান; ছবির উৎস দেখুন, এক ক্লিকে AI ছবি তৈরি করুন; দেখান-লুকান বা মুছে ফেলুন। প্রতিটি কাজ লগ-এ রেকর্ড হয়।"
      descriptionEn="Change any post's title, body, summary, desk, case status and publication time; inspect where its image came from and generate an AI image in one click; hide, show or delete it. Every action is recorded in the log."
    />
  );
}

const date = (v: string | null) =>
  v ? new Date(v).toLocaleString("bn-BD", { dateStyle: "short", timeStyle: "short" }) : "—";

function StatusPill({ status }: { status: PostStatus }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-paper ${STATUS_STYLE[status]}`}>
      {status}
    </span>
  );
}

/**
 * The Facebook decision, visible in the list.
 *
 * Only shown when a story was actually chosen, because "not shared" is the
 * normal state of 99% of posts and a chip on every row would be noise. The
 * label is a short token (FB · QUEUED) so it stays readable at 9px, and the
 * title carries the full sentence in both languages.
 */
function FacebookChip({ post }: { post: Post }) {
  const state = post.facebook_share ?? "none";
  if (state === "none") return null;
  const tones: Record<string, string> = {
    queued: "border-amberx/60 text-ink",
    shared: "border-cat-teal/70 text-ink",
    failed: "border-alizarin/70 text-alizarin",
    blocked: "border-ink/30 text-ink-soft",
  };
  const titles: Record<string, string> = {
    queued: "ফেসবুক: পরের রানে পোস্ট হবে / Facebook: queued for the next run",
    shared: "ফেসবুকে পোস্ট হয়েছে / Facebook: posted",
    failed: "ফেসবুক পোস্ট ব্যর্থ / Facebook: failed",
    blocked: "ফেসবুকে যাবে না (সংবেদনশীল) / Facebook: blocked",
  };
  return (
    <span
      className={`rounded-full border px-2 py-0.5 font-mono-x text-[9px] font-bold uppercase tracking-wide ${tones[state] ?? "border-ink/20 text-ink-soft"}`}
      title={`${titles[state] ?? state}${post.facebook_share_note ? ` — ${post.facebook_share_note}` : ""}`}
    >
      FB · {state}
    </span>
  );
}

function PostCard({ post }: { post: Post }) {
  const o = imageOrigin(post);
  return (
    <div className="group flex flex-col overflow-hidden border border-ink/20 bg-paper-deep transition-colors hover:border-alizarin/60">
      <Link href={`/admin/posts/${post.id}`} className="relative block">
        {/* The cover fills its box: the old fixed-size thumbnail inside a 16:9
            frame letterboxed every picture, which is what made the card view
            look unfinished. */}
        <PostCover post={post} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0b0e14]/90 via-[#0b0e14]/45 to-transparent" />
        <span className="absolute top-1.5 left-1.5">
          <StatusPill status={post.status} />
        </span>
        <span className="absolute top-1.5 right-1.5">
          <OriginMark origin={o} />
        </span>
        <span className="absolute bottom-1.5 left-1.5">
          {/* Solid paper chip: a translucent one lost the category against a
              bright photo, and the console has no light-theme override for it. */}
          <span className="rounded-sm bg-paper px-1.5 py-0.5 text-[9px] font-bold text-ink">{post.category}</span>
        </span>
        {post.facebook_share && post.facebook_share !== "none" ? (
          <span className="absolute bottom-1.5 right-1.5">
            <span className="rounded-sm bg-paper px-1.5 py-0.5">
              <FacebookChip post={post} />
            </span>
          </span>
        ) : null}
      </Link>
      <div className="flex flex-1 flex-col px-2 pt-1.5">
        <Link href={`/admin/posts/${post.id}`} className="line-clamp-2 font-serif-bn text-[13px] font-extrabold leading-snug text-ink hover:text-alizarin">
          {post.title_bn}
        </Link>
        <p className="mt-0.5 line-clamp-1 text-[10.5px] leading-relaxed text-ink-soft">
          {post.summary_bn ?? post.body_bn}
        </p>
        <div className="mt-auto flex items-center justify-between gap-1 pt-1.5 pb-2">
          {/* The date lives here rather than on the picture: 9px over an unknown
              photograph was the one line an operator could not read. */}
          <span className="font-mono-x text-[9px] text-ink-soft">{date(post.updated_at)}</span>
          <QuickImageButton postId={post.id} hasImage={Boolean(post.media_path)} compact />
          <Link
            href={`/admin/posts/${post.id}`}
            className="border border-ink/25 bg-paper px-1.5 py-0.5 text-[10px] font-bold text-ink hover:border-ink"
            title={o.hint}
          >
            এডিট →
          </Link>
        </div>
      </div>
    </div>
  );
}

function PostListRow({ post }: { post: Post }) {
  return (
    <div className="flex flex-wrap items-center gap-3 bg-paper-deep px-3 py-2.5 transition-colors hover:bg-paper">
      <Link href={`/admin/posts/${post.id}`} className="shrink-0">
        {post.media_path && post.media_kind !== "none" ? <AdminThumb post={post} size="sm" /> : <AdminThumb post={post} size="sm" />}
      </Link>
      <div className="min-w-[200px] flex-1">
        <Link href={`/admin/posts/${post.id}`} className="block truncate text-[13px] font-bold text-ink hover:text-alizarin">
          {post.title_bn}
        </Link>
        <p className="truncate text-[11px] text-ink-soft">{post.summary_bn ?? post.body_bn}</p>
        <p className="truncate font-mono-x text-[9.5px] text-ink-soft">
          {post.slug} · আপডেট: {date(post.updated_at)}
        </p>
      </div>
      <OriginBadge post={post} />
      <span className="rounded-full border border-ink/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-soft">
        {post.category}
      </span>
      {post.case_status && (
        <span className="rounded-full border border-ink/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-soft">
          case: {post.case_status}
        </span>
      )}
      <FacebookChip post={post} />
      <StatusPill status={post.status} />
      <span className="hidden font-mono-x text-[10px] text-ink-soft sm:inline">{date(post.published_at)}</span>
      <QuickImageButton postId={post.id} hasImage={Boolean(post.media_path)} compact />
    </div>
  );
}
