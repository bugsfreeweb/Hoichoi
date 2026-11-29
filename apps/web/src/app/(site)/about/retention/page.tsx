import type { Metadata } from "next";
import Link from "next/link";
import { PageSection } from "@/components/PageSection";
import { getSettings } from "@/lib/settings";
import { toBn } from "@/lib/format";
import { serverBi } from "@/lib/bi-server";

export async function generateMetadata(): Promise<Metadata> {
  // The tab title is part of what an English reader sees, so it follows
  // the locale like the page body does.
  const { b } = await serverBi();
  return { title: b("কত দিন কী থাকে — ধারণ নীতি", "How long what is kept — retention policy") };
}

export const revalidate = 300;

/**
 * Retention policy — the page the audit asked for.
 *
 * The numbers on this page are read from the same `settings` row the archive
 * job reads (`archive_visible_days`, `archive_retention_days`). If an operator
 * changes the window in the console, this page changes with it: a retention
 * promise that is typed by hand goes stale the first time somebody edits a
 * setting, and a stale promise is worse than none.
 */
export default async function RetentionPolicyPage() {
  const { b } = await serverBi();
  const settings = await getSettings().catch(() => null);
  const visible = settings?.archive_visible_days ?? 7;
  const retention = settings?.archive_retention_days ?? 30;

  return (
    <PageSection kicker="RETENTION" title={b("কত দিন কী থাকে", "How long what is kept")}>
      <p>{b("এই ডেস্ক একটি নির্দিষ্ট জানালার জন্য সংবাদ রাখে — অনির্দিষ্টকালের আর্কাইভ নয়। নিচের সংখ্যাগুলো কোনো প্রতিশ্রুতির লেখা নয়, বরং", "This desk keeps news for a fixed window — not an indefinite archive. The numbers below are not a promise written down; they are")}<strong>{b("সেটিংসের সেই একই মান", "the same values from settings")}</strong>{b("যা আর্কাইভ জব পড়ে। তাই সময়সীমা বদলালে এই পাতাও বদলায়।", "that the archive job reads. Change the window and this page changes too.")}</p>

      <h2>{b("প্রতিবেদন", "Reports")}</h2>
      <ul>
        <li>{b("প্রকাশের পর", "after publication")}<strong>{toBn(visible)} {b("দিন", "days")}</strong>{b("প্রতিবেদনটি সাইটে ও তালিকায় দেখা যায়।", "The report is visible on the site and in the lists.")}</li>
        <li>
          {b("এরপর সেটি স্বয়ংক্রিয়ভাবে আর্কাইভে চলে যায় — ঠিকানা আরও", "After that it moves to the archive automatically — the address keeps working for a further")}{" "}
          <strong>{toBn(Math.max(0, retention - visible))} {b("দিন", "days")}</strong>{b("কাজ করে, কিন্তু হোমপেজ ও বিভাগের তালিকা থেকে সরে যায়।", "still works, but it drops out of the homepage and desk lists.")}</li>
        <li>{b("প্রকাশের", "after publication")}<strong>{toBn(retention)} {b("দিন", "days")}</strong>{b("পর প্রতিবেদনটি স্থায়ীভাবে মুছে যায়, আর মুছে ফেলার একটি রেকর্ড (কী গেল, কেন, কে বলল) থেকে যায়।", "the report is permanently deleted, and a record of the deletion (what went, why, who asked) stays.")}</li>
      </ul>
      <p className="font-mono-x text-[12px] text-ink-soft">{b("চালায়:", "Run by:")}<code>packages/db/src/archive.ts</code> · {b("মুছে ফেলার খাতা:", "deletion log:")}{" "}
        <code>packages/db/src/deletion-log.ts</code>
      </p>

      <h2>{b("ব্যতিক্রম — আইনি ধারণ (legal hold)", "Exception — legal hold")}</h2>
      <p>{b("কোনো প্রতিবেদনের বিরুদ্ধে অভিযোগ, মামলা বা তদন্ত চললে সেটি", "If a report is under complaint, litigation or investigation it can be put on")}<strong>legal hold</strong>{b("-এ রাখা যায়। তখন স্বয়ংক্রিয় মোছা বন্ধ থাকে, যতদিন না মানুষ সেটি ছেড়ে দেয়। নিখোঁজ-শিশু বিভাগের সক্রিয় কেস-ও স্থায়ীভাবে রাখা হয়, কারণ কেসটি তখনো জীবিত।", "legal hold. Automatic deletion then stops until a human releases it. An active missing-children case is also kept permanently, because the case is still")}</p>

      <h2>{b("মিডিয়া ফাইল", "Media files")}</h2>
      <ul>
        <li>{b("প্রতিবেদনের সঙ্গে যুক্ত ছবি/ভিডিও প্রতিবেদনের সঙ্গেই মুছে যায়; স্টোরেজে অনাথ হয়ে থাকা ফাইল আলাদা যাচাইয়ের পর সরানো হয় —", "Images and video attached to a report are deleted with the report; files left orphaned in storage are removed after separate checks —")}<strong>{b("৬ ঘণ্টার সুরক্ষা-সীমার", "after the 6-hour safety margin")}</strong>{b("পরে, যাতে চলমান আপলোড কেটে না যায়।", "so an upload in progress is not cut off.")}</li>
        <li>{b("একটি ফাইল তখনই মুছে ফেলা হয় যখন প্রমাণ থাকে যে কোনো প্রতিবেদন সেটি আর ব্যবহার করছে না; প্রতিটি সিদ্ধান্তের রেকর্ড থাকে।", "A file is deleted only when there is evidence that no report uses it any more; every decision is recorded.")}</li>
      </ul>
      <p className="font-mono-x text-[12px] text-ink-soft">{b("চালায়:", "Run by:")}<code>packages/db/src/media-reconcile.ts</code>
      </p>

      <h2>{b("পাঠকের তথ্য", "Reader data")}</h2>
      <ul>
        <li>{b("মন্তব্য, রিপোর্ট ও সাবমিশনে দেওয়া ইমেইল ও আইপি", "Emails and IPs given in comments, reports and submissions are kept as a")}<strong>{b("হ্যাশ", "hash")}</strong>{b("আকারে রাখা হয় — কাঁচা ঠিকানা নয়। আইপি /২৪–/৬৪ পর্যন্ত ছোট করা হয়, তারপর হ্যাশ।", "— never the raw address. The IP is shortened to /24–/64, then hashed.")}</li>
        <li>{b("একজন পাঠক নিজের সব ডেটা চাইতে বা মুছে ফেলতে পারেন; মুছলে সেই পাঠকের ব্যবহার করা প্রতিটি ইমেইল হ্যাশ ধরে খোঁজা হয়।", "A reader can ask for all their data or its deletion; deletion looks for every email hash that reader used.")}</li>
      </ul>
      <p className="font-mono-x text-[12px] text-ink-soft">{b("চালায়:", "Run by:")}<code>packages/db/src/guest.ts</code> · <code>apps/web/src/lib/guest.ts</code>
      </p>

      <h2>{b("লগ", "Logs")}</h2>
      <ul>
        <li>{b("অ্যাডমিন কাজের অডিট লগ ও লগইন লগ", "Admin audit logs and login logs")}<strong>{b("মুছে ফেলা যায় না", "cannot be deleted")}</strong>{b("— কনসোল থেকে কোনো বাটন নেই। লগ থাকাই এর কাজ।", "— there is no button in the console. Being kept is the point of a log.")}</li>
        <li>{b("CSP রিপোর্ট", "CSP reports")}<strong>{b("সংরক্ষণ করা হয় না", "are not stored")}</strong>{b("— সেগুলোতে পাঠকের পাতার ঠিকানা থাকে।", "— they contain the reader's page address.")}</li>
      </ul>
      <p className="font-mono-x text-[12px] text-ink-soft">{b("চালায়:", "Run by:")}<code>apps/web/src/app/api/csp-report/route.ts</code> ·{" "}
        <code>packages/db/src/audit.ts</code>
      </p>

      <p>{b("সংশোধন কীভাবে হয় তা", "How corrections are made is in the")}<Link className="font-bold text-alizarin hover:underline" href="/about/corrections">{b("সংশোধন নীতিতে", "corrections policy")}</Link>{b(", আর কোন ফাইল কোন নীতি চালায় তা", ", and which file runs which policy is on the")}<Link className="font-bold text-alizarin hover:underline" href="/about">{b("আমাদের সম্পর্কে", "about us")}</Link>{b("পাতায় আছে।", "page.")}</p>
    </PageSection>
  );
}