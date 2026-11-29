import { listNoticesPaged } from "@hoichoi/db";
import { AdminNotices } from "@/components/admin/AdminNotices";
import { Paginator } from "@/components/admin/Paginator";
import { PageHeading } from "@/components/admin/ui/PageHeader";
import { biFor } from "@hoichoi/i18n";
import { getLocale } from "@/lib/locale";
import { SectionTabs, type SectionTab } from "@/components/admin/ui/SectionTabs";
import { PROGRAM_SECTION } from "@/components/admin/ui/sections";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

export default async function AdminNoticesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: pageParam } = await searchParams;
  const b = biFor(await getLocale());

  // The board now pages. It previously loaded up to 200 notices on the server and
  // then refetched the whole table from the client on mount, so the server query
  // was discarded and anything past the cap was unreachable.
  const result = await listNoticesPaged({ page: Number(pageParam ?? 1), pageSize: PAGE_SIZE });

  return (
    <div>
      <SectionTabs
        tabs={PROGRAM_SECTION.tabs as unknown as SectionTab[]}
        current="/admin/notices"
        label={PROGRAM_SECTION.label}
      />
      <PageHeading
        emoji="📣"
        kicker="SITE NOTICE BOARD"
        title={b("নোটিশ", "Notices")}
        description={b(
          "সাইটের উপরে দেখানো ঘোষণা, সতর্কতা ও বিজ্ঞপ্তি — কোনটি কখন থেকে কখন পর্যন্ত দেখাবে তা ঠিক করুন।",
          "Announcements, warnings and circulars shown at the top of the site — set which one appears, and from when until when.",
        )}
      />
      <AdminNotices notices={result.rows} />
      <Paginator
        page={result.page}
        pageSize={result.pageSize}
        total={result.total}
        basePath="/admin/notices"
      />
    </div>
  );
}
