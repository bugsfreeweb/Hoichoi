import { PageHeading } from "@/components/admin/ui/PageHeader";
import { biFor } from "@hoichoi/i18n";
import { getLocale } from "@/lib/locale";
import { SectionTabs, type SectionTab } from "@/components/admin/ui/SectionTabs";
import { INBOX_SECTION } from "@/components/admin/ui/sections";
import { getPostById, mapRemovalRequest, pageRows } from "@hoichoi/db";
import { RemovalRow, type RemovalPostRef } from "@/components/admin/RemovalRow";
import { Paginator } from "@/components/admin/Paginator";
import { ViewToggle } from "@/components/admin/ui/ViewToggle";
import { viewFromSearch } from "@/lib/view";
import { mediaUrl } from "@/lib/media";
import type { MediaKind } from "@hoichoi/shared-types";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

export default async function AdminRemovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ openPage?: string; donePage?: string; view?: string }>;
}) {
  const sp = await searchParams;
  const { openPage: openParam, donePage: doneParam } = sp;
  const view = viewFromSearch(sp);
  const b = biFor(await getLocale());
  const extra = {
    ...(openParam ? { openPage: openParam } : {}),
    ...(doneParam ? { donePage: doneParam } : {}),
    ...(view === "card" ? { view: "card" } : {}),
  };

  // The two queues page separately. This page used to read every row of
  // removal_requests, split it in JS, and render all of it, so an open request
  // could fall past the fold with no way to reach it, and the closed list grew
  // without limit.
  const [open, done] = await Promise.all([
    pageRows({
      sql: "SELECT * FROM removal_requests",
      where: "status = 'open'",
      order: "created_at DESC",
      page: Number(openParam ?? 1),
      pageSize: PAGE_SIZE,
      map: mapRemovalRequest,
    }),
    pageRows({
      sql: "SELECT * FROM removal_requests",
      where: "status != 'open'",
      order: "created_at DESC",
      page: Number(doneParam ?? 1),
      pageSize: PAGE_SIZE,
      map: mapRemovalRequest,
    }),
  ]);

  // Resolve post titles for the rows actually on screen. Resolving them for the
  // whole table meant one getPostById per historical request.
  const posts = new Map<string, RemovalPostRef>();
  for (const r of [...open.rows, ...done.rows]) {
    if (posts.has(r.post_id)) continue;
    const p = await getPostById(r.post_id);
    if (p)
      posts.set(r.post_id, {
        slug: p.slug,
        title: p.title_bn,
        mediaPath: mediaUrl(p),
        mediaKind: (p.media_kind ?? "image") as MediaKind,
      });
  }

  return (
    <div>
      <SectionTabs
        tabs={INBOX_SECTION.tabs as unknown as SectionTab[]}
        current="/admin/removals"
        label={INBOX_SECTION.label}
      />
      <PageHeading
        emoji="⚠️"
        kicker="CONTENT TAKEDOWN REQUESTS"
        title={b("রিমুভাল রিকোয়েস্ট", "Removal requests")}
        description={b(
          "পাঠক বা কর্তৃপক্ষের সরানোর অনুরোধ — যাচাই করে পোস্ট রাখুন বা সরিয়ে দিন। প্রতিটি সিদ্ধান্ত লগ হয়।",
          "Reader and authority takedown requests — verify, then keep or remove the post. Every decision is logged.",
        )}
      />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] text-ink-soft">{b("প্রতিটি অনুরোধে পোস্টের ছবি ও কারণ দেখে সিদ্ধান্ত নিন।", "Decide each request after looking at the post's image and the stated reason.")}</p>
        <ViewToggle labelBn="দেখার ধরন" />
      </div>
      <div className="mt-6 grid gap-10">
        <section>
          <QueueTitle count={open.total} label="খোলা" />
          <div className={view === "card" ? "mt-3 space-y-3" : "mt-3 divide-y divide-ink/10 border border-ink/20"}>
            {open.rows.length === 0 && <Empty />}
            {open.rows.map((r) => (
              <RemovalRow key={r.id} req={r} post={posts.get(r.post_id)} compact={view === "list"} />
            ))}
          </div>
          <Paginator
            page={open.page}
            pageSize={open.pageSize}
            total={open.total}
            basePath="/admin/removals"
            paramName="openPage"
            extraParams={extra}
          />
        </section>
        <section>
          <QueueTitle count={done.total} label="প্রসেসড" />
          <div className={view === "card" ? "mt-3 space-y-3" : "mt-3 divide-y divide-ink/10 border border-ink/20"}>
            {done.rows.length === 0 && <Empty />}
            {done.rows.map((r) => (
              <RemovalRow key={r.id} req={r} post={posts.get(r.post_id)} compact={view === "list"} />
            ))}
          </div>
          <Paginator
            page={done.page}
            pageSize={done.pageSize}
            total={done.total}
            basePath="/admin/removals"
            paramName="donePage"
            extraParams={extra}
          />
        </section>
      </div>
    </div>
  );
}

function QueueTitle({ count, label }: { count: number; label: string }) {
  return (
    <h2 className="flex items-center gap-2 font-sans-bn text-[16px] font-bold text-ink">
      <span className="h-2 w-2 bg-alizarin"></span> {label}
      <span className="rounded-full bg-ink px-2 py-0.5 font-mono-x text-[10px] text-paper">{count}</span>
    </h2>
  );
}

function Empty() {
  return <p className="border border-dashed border-ink/30 p-6 text-center text-[13px] text-ink-soft">কোনো রিকোয়েস্ট নেই।</p>;
}