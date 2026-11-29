import { PageHeading } from "@/components/admin/ui/PageHeader";
import { biFor } from "@hoichoi/i18n";
import { getLocale } from "@/lib/locale";
import { SectionTabs, type SectionTab } from "@/components/admin/ui/SectionTabs";
import { MODERATION_SECTION } from "@/components/admin/ui/sections";
import { getAllComments } from "@hoichoi/db";
import { ModerationTable } from "@/components/admin/ModerationTable";

export const dynamic = "force-dynamic";

/**
 * Reader-comment moderation, split out of the article moderation page. Content
 * approve/block decisions act on posts; this queue holds reader-submitted
 * comments ("অনুমোদন ছাড়া পাবলিকে না"). The table component polls nothing —
 * the row list is hydrated server-side and refreshed by revalidation.
 */
export default async function AdminCommentsPage() {
  const comments = await getAllComments(600).catch(() => []);
  const b = biFor(await getLocale());
  return (
    <div>
      <SectionTabs
        tabs={MODERATION_SECTION.tabs as unknown as SectionTab[]}
        current="/admin/comments"
        label={MODERATION_SECTION.label}
      />
      <PageHeading
        emoji="💬"
        kicker="PUBLIC COMMENTS · QUEUE → LIVE"
        title={b("মন্তব্য মডারেশন", "Comment moderation")}
        description={b(
          "পাঠকের মন্তব্য অনুমোদন, ব্লক বা মুছে ফেলুন। শুধু অনুমোদিত মন্তব্য পাবলিক পেজে দেখায়।",
          "Approve, block or delete reader comments. Only approved comments appear on the public site.",
        )}
      />
      <p className="mt-2 max-w-2xl text-[12.5px] text-ink-soft">
        {b(
          "পাবলিক মন্তব্যগুলো অনুমোদন ছাড়া সাইটে দেখা যায় না। অপেক্ষমান মন্তব্যগুলো «অপেক্ষমান» ট্যাবে — যেগুলো মডারেট করবেন তা অনুমোদন করুন, স্প্যাম/আপত্তিকর ব্লক করুন।",
          "Public comments stay off the site until approved. Pending comments are on the “Pending” tab — approve the ones you clear, block spam and abuse.",
        )}
      </p>
      <div className="mt-6">
        <ModerationTable rows={comments} />
      </div>
    </div>
  );
}

