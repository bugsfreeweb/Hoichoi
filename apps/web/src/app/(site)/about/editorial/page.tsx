import type { Metadata } from "next";
import Link from "next/link";
import { PageSection } from "@/components/PageSection";
import { BRAND } from "@/lib/brand";
import { serverBi } from "@/lib/bi-server";

export async function generateMetadata(): Promise<Metadata> {
  // The tab title is part of what an English reader sees, so it follows
  // the locale like the page body does.
  const { b } = await serverBi();
  return { title: b("সম্পাদকীয় নীতি", "Editorial policy") };
}

/**
 * Editorial policy — public, and the page the rest of the code must agree with.
 *
 * It states the aggregation rule the pipeline now enforces (`source-overlap.ts`):
 * summarise in our own words, quote briefly, always link the source. If that
 * changes in code, this page changes with it.
 */
export default async function EditorialPolicyPage() {
  const { b } = await serverBi();
  return (
    <PageSection kicker="EDITORIAL POLICY" title={b("সম্পাদকীয় নীতি", "Editorial policy")}>
      <p>
        {BRAND.bn} একটি সংবাদ-কিউরেশন ডেস্ক। আমরা অন্য প্রতিষ্ঠানের প্রতিবেদন হুবহু প্রকাশ করি না;
        সংক্ষেপে নিজের ভাষায় লিখি, সামান্য অংশ উদ্ধৃতি দিই, আর মূল সূত্রে লিঙ্ক রাখি — যাতে পাঠক
        নিজেই যাচাই করতে পারেন।
      </p>

      <h2>{b("আমরা কী করি", "What we do")}</h2>
      <ul>
        <li>{b("প্রতিটি প্রতিবেদনের নিচে মূল সূত্রের নাম ও লিঙ্ক থাকে।", "Every report carries the original source's name and link at the bottom.")}</li>
        <li>{b("প্রতিবেদন নিজের ভাষায় সংক্ষেপে লেখা হয়; উদ্ধৃতি ছোট রাখা হয়।", "The report is written briefly in our own words; quotes are kept short.")}</li>
        <li>{b("সূত্রের সঙ্গে ৩৫ শব্দের বেশি হুবহু মিল থাকলে পোস্টটি স্বয়ংক্রিয়ভাবে প্রকাশ না হয়ে", "If a post matches its source word for word for more than 35 words, it is not published automatically — it goes to the")}<strong>{b("মানুষ-পর্যালোচনার কিউতে", "human review queue")}</strong>{b("যায়।", ".")}</li>
        <li>{b("শিরোনাম, সারসংক্ষেপ ও মূল লেখক — যেখানে পাওয়া যায় — উল্লেখ করা হয়।", "The headline, summary and original author — where available — are credited.")}</li>
      </ul>

      <h2>{b("আমরা কী করি না", "What we don't do")}</h2>
      <ul>
        <li>{b("অন্য কারও সম্পূর্ণ প্রতিবেদন আমাদের নিজের লেখা বলে প্রকাশ করি না।", "We don't publish someone else's full report as our own writing.")}</li>
        <li>{b("কোনও ব্যক্তির বিরুদ্ধে প্রমাণ ছাড়া অভিযোগকে তথ্য হিসেবে উপস্থাপন করি না।", "We don't present an allegation against a person as fact without evidence.")}</li>
        <li>{b("শিশু বা নির্যাতনের শিকার ব্যক্তির পরিচয় প্রকাশ করি না।", "We don't reveal the identity of children or of victims of abuse.")}</li>
        <li>{b("“ফ্যাক্ট-চেকড” ধরণের সিল দিই না — যাচাইয়ের রেকর্ড থাকলে তার ধরন আলাদা করে লেখা হয়।", "We don't hand out \"fact-checked\" style seals — when a verification record exists, its type is stated separately.")}</li>
      </ul>

      <h2>{b("যাচাই কীভাবে দেখানো হয়", "How verification is shown")}</h2>
      <p>{b("কোনও প্রতিবেদনে যাচাই-লেবেল থাকলে সেটি রেকর্ড থেকে আসে — যেমন", "When a report carries a verification label, it comes from the record — such as")}<strong>{b("একাধিক সূত্র", "multiple sources")}</strong>{" "}
        (দুই বা তার বেশি স্বতন্ত্র সূত্র মিলে গেছে), <strong>{b("সম্পাদক যাচাইকৃত", "editor-verified")}</strong>{b("(নামযুক্ত সম্পাদক দেখেছেন) বা", "(a named editor has seen it) or")}<strong>{b("সংশোধিত", "corrected")}</strong>{b("(প্রকাশের পর সংশোধন হয়েছে)। একটি সূত্র থাকলে “একাধিক সূত্র” কখনও দেখানো হয় না।", "(corrected after publication). With a single source, \"multiple sources\" is never shown.")}</p>

      <h2>{b("সংশোধন", "Corrections")}</h2>
      <p>
        ভুল ধরা পড়লে সংশোধনের ইতিহাস রাখা হয় — কোন লেখা, কী বদলেছে, কেন। বিস্তারিত{" "}
        <Link className="font-bold text-alizarin underline" href="/about/corrections">{b("সংশোধন নীতি", "Corrections policy")}</Link>{" "}
        পৃষ্ঠায়।
      </p>

      <h2>{b("এআই কীভাবে ব্যবহার হয়", "How AI is used")}</h2>
      <p>
        পুনর্লিখনের খসড়া এআই তৈরি করে, কিন্তু প্রকাশের আগে নিয়ম-ভিত্তিক গেট (দৈর্ঘ্য, অনুলিপি,
        ঝুঁকি) পেরোতে হয়। বিস্তারিত{" "}
        <Link className="font-bold text-alizarin underline" href="/about/ai">{b("এআই ব্যবহার নীতি", "AI usage policy")}</Link>{" "}
        পৃষ্ঠায়।
      </p>
    </PageSection>
  );
}
