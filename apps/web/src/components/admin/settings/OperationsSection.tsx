"use client";

import Link from "next/link";
import type { RecentPipelineRun } from "@hoichoi/db";
import { ManualRun } from "@/components/admin/ManualRun";
import { CollectionPause } from "./CollectionPause";
import LoginLogViewer from "@/components/admin/LoginLogViewer";
import { Section } from "./ui";
import type { MaintenanceInbox } from "./state";
import { useBi, useLocale } from "@/components/i18n/LocaleProvider";

export function OperationsSection({
  initialRuns,
  inbox,
  collectionPaused,
  collectionPausedReason,
}: {
  initialRuns: RecentPipelineRun[];
  inbox: MaintenanceInbox | null;
  collectionPaused: boolean;
  collectionPausedReason: string | null;
}) {
  const b = useBi();
  const { locale } = useLocale();
  // Bangla digits are part of the Bangla console; an English console keeps the
  // Latin ones so the numbers read like the rest of the page.
  const num = (v: number | string) =>
    locale === "en"
      ? String(v)
      : String(v).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)] ?? d);

  return (
    <div className="space-y-6">
      <Section
        kicker="Pipeline control"
        title={b("পাইপলাইন", "Pipeline")}
        hint={b(
          "GitHub Actions cron প্রতি ৮ ঘণ্টায় চলে। নিচের বাটনটি সরাসরি GitHub-এ একটি রান ট্রিগার করে — সার্ভারে GH_TRIGGER_TOKEN ও GH_REPO সেট থাকতে হয়।",
          "The GitHub Actions cron runs every 8 hours. The button below triggers a run on GitHub directly — the server needs GH_TRIGGER_TOKEN and GH_REPO.",
        )}
      >
        <ManualRun initialRuns={initialRuns} />
        <div className="mt-4">
          <CollectionPause paused={collectionPaused} reason={collectionPausedReason} />
        </div>
        <p className="border-t border-ink/15 pt-4 text-[12px] text-ink-soft">
          {b("সেটআপ নিয়ে বিস্তারিত জানতে", "For the full setup walkthrough see the")}{" "}
          <Link href="/admin/setup" className="font-bold text-alizarin underline underline-offset-2">
            {b("সেটআপ গাইড", "setup guide")}
          </Link>{" "}
          {b(
            "দেখুন — প্রতিটি সিক্রেট কোথা থেকে পাবেন তা ধাপে ধাপে দেখানো আছে।",
            "— every secret is explained step by step, including where to obtain it.",
          )}
        </p>
      </Section>

      <Section
        kicker="Maintenance inbox"
        title={b("রক্ষণাবেক্ষণ ইনবক্স", "Maintenance inbox")}
        hint={b(
          "মেইনটেন্যান্স মোড চলাকালীন ভিজিটররা যে ইমেইল রেখে যায় বা যোগাযোগ ফর্মে পাঠায় — সব এখানে হিসেবে। বার্তার বডি দেখতে /admin/comments-এর পাশে আলাদা কিউ নেই; সংখ্যাই যথেষ্ট।",
          "The emails visitors leave, or send through the contact form, while maintenance mode is on — counted here. There is no separate queue for message bodies; the counts are the signal.",
        )}
      >
        {inbox ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                [b("সাবস্ক্রাইবার", "Subscribers"), inbox.subscribers],
                [b("আজ নতুন", "New today"), inbox.newSubscribersToday],
                [b("মোট বার্তা", "Messages"), inbox.messages],
                [b("অপঠিত বার্তা", "Unread"), inbox.openMessages],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-lg border border-ink/15 bg-paper p-4">
                <p className="font-mono-x text-[9px] tracking-[0.18em] text-ink-soft uppercase">{label}</p>
                <p className="mt-1.5 font-serif-bn text-[28px] leading-none font-black">{num(value)}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[12.5px] text-ink-soft">
            {b("ইনবক্স পড়া যায়নি — এখনো টেবিল তৈরি হয়নি।", "The inbox could not be read — the table has not been created yet.")}
          </p>
        )}
      </Section>

      <LoginLogViewer />
    </div>
  );
}
