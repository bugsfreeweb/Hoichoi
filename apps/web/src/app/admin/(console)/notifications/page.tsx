import { PageHeading } from "@/components/admin/ui/PageHeader";
import { biFor } from "@hoichoi/i18n";
import { getLocale } from "@/lib/locale";
import { NotificationList } from "@/components/admin/NotificationList";
import { countUnreadNotifications, listNotifications } from "@hoichoi/db";

export const dynamic = "force-dynamic";

/**
 * The full alert list.
 *
 * Reached from the bell's "সব দেখুন". It reads the same table the bell polls, but
 * without the bell's eight-row ceiling, so "what happened overnight" is a page you
 * can scan rather than a dropdown you have to scroll.
 */
export default async function AdminNotificationsPage() {
  const [alerts, unread] = await Promise.all([
    listNotifications({ limit: 50 }),
    countUnreadNotifications().catch(() => 0),
  ]);
  const b = biFor(await getLocale());

  return (
    <div className="pb-8">
      <PageHeading
        emoji="🔔"
        kicker="EVENT LOG · READ, EXPAND, CLEAR"
        title={b("নোটিফিকেশন", "Notifications")}
        description={b(
          "প্রোভাইডার কুলডাউন, ক্রেডেনশিয়ালের মেয়াদ, ব্যর্থ ক্রন — যেসব ঘটনা কিউ-তে দেখা যায় না।",
          "Provider cooldowns, credential expiry and failed cron runs — the events the queues never show.",
        )}
      />
      <NotificationList alerts={alerts} total={alerts.length} unread={unread} />
    </div>
  );
}
