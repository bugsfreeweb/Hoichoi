import type { Metadata } from "next";
import Link from "next/link";
import { PageSection } from "@/components/PageSection";
import { serverBi } from "@/lib/bi-server";

export async function generateMetadata(): Promise<Metadata> {
  // The tab title is part of what an English reader sees, so it follows
  // the locale like the page body does.
  const { b } = await serverBi();
  return { title: b("সংশোধন ও সংরক্ষণ নীতি", "Corrections and retention policy") };
}

/**
 * Corrections + retention.
 *
 * Retention is the part readers and ad networks actually care about: aggregated
 * stories are windowed and disappear, original editorial does not. That split is
 * made explicit here because the code has two different lifetimes.
 */
export default async function CorrectionsPolicyPage() {
  const { b } = await serverBi();
  return (
    <PageSection kicker="CORRECTIONS & RETENTION" title={b("সংশোধন ও সংরক্ষণ নীতি", "Corrections and retention policy")}>
      <h2>{b("সংশোধন কীভাবে হয়", "How corrections are made")}</h2>
      <ol>
        <li>{b("ভুল ধরা পড়লে লেখাটি সম্পাদনা করা হয় এবং পুরনো লেখা সংশোধন-রেকর্ডে সংরক্ষিত থাকে।", "When a mistake is found the text is edited and the old text is kept in the correction record.")}</li>
        <li>{b("প্রতিবেদনের উপর", "On the report a")}<strong>{b("সংশোধিত", "corrected")}</strong>{b("লেবেল বসে, যাতে পাঠক বুঝতে পারেন কিছু বদলেছে।", "label is placed, so a reader can see something changed.")}</li>
        <li>{b("রেকর্ডে থাকে: কোন অংশ, আগের লেখা, নতুন লেখা, কারণ এবং কে সংশোধন করেছেন।", "The record holds: which part, the previous text, the new text, the reason, and who corrected it.")}</li>
      </ol>
      <p>
        গুরুতর ভুলের ক্ষেত্রে সংশোধনী আলাদা নোটিশ হিসেবেও প্রকাশ করা হয়। সংশোধন চাইতে আমাদের{" "}
        <Link className="font-bold text-alizarin underline" href="/report">{b("ভুল রিপোর্ট", "Reporting a mistake")}</Link>{" "}
        ফর্ম ব্যবহার করুন — প্রতিটি রিপোর্ট পর্যালোচনার কিউতে যায়।
      </p>

      <h2>{b("কত দিন সংরক্ষণ থাকে", "How long things are kept")}</h2>
      <ul>
        <li>
          <strong>{b("সংগৃহীত/সংক্ষিপ্ত প্রতিবেদন:", "Collected/summarised reports:")}</strong>{b("নির্দিষ্ট জানালা শেষ হলে সাইট থেকে সরিয়ে ফেলা হয়। পুরনো সংবাদ অপরিবর্তিত আকারে অনির্দিষ্টকাল রাখা হয় না।", "removed from the site when the fixed window ends. Old news is not kept indefinitely in unchanged form.")}</li>
        <li>
          <strong>{b("মৌলিক সম্পাদকীয় লেখা", "Original editorial writing")}</strong>{b("(নিজস্ব প্রতিবেদন, ব্যাখ্যা, তদন্ত): দীর্ঘ সময় রাখা হয়, কারণ এগুলো অনুসন্ধান ও আর্কাইভের জন্য গুরুত্বপূর্ণ।", "(own reports, explainers, investigations): kept much longer, because these matter for research and the archive.")}</li>
        <li>
          <strong>{b("উদ্ধৃতি/সূত্রের লিঙ্ক:", "Quote/source links:")}</strong>{b("প্রতিবেদন সরানোর পরও লিঙ্কটি আর্কাইভে থাকতে পারে, যাতে পাঠক মূল সূত্র খুঁজে পান।", "the link may stay in the archive after the report is removed, so readers can still find the original source.")}</li>
        <li>
          <strong>{b("আইনি কারণ", "Legal reasons")}</strong>{b(": কোনও বিষয় তদন্তাধীন বা আইনি নোটিশের অধীনে থাকলে সংশ্লিষ্ট প্রতিবেদনে", ": if a matter is under investigation or a legal notice, the report it concerns carries a")}<em>legal hold</em>{b("বসে — তখন স্বয়ংক্রিয় মেয়াদ সেটিতে প্রযোজ্য হয় না।", "legal hold — the automatic expiry then does not apply to it.")}</li>
      </ul>

      <h2>{b("অভিযোগ ও অপসারণ", "Complaints and removal")}</h2>
      <p>
        কোনও ব্যক্তি বা প্রতিষ্ঠান নিজের সম্পর্কে প্রকাশিত তথ্য নিয়ে আপত্তি জানাতে পারেন। আমাদের{" "}
        <Link className="font-bold text-alizarin underline" href="/dmca">{b("অপসারণ নীতি", "removal policy")}</Link>{" "}
        অনুযায়ী দাবি যাচাই করে সিদ্ধান্ত নেওয়া হয়, এবং সিদ্ধান্তের কারণ রেকর্ডে থাকে।
      </p>

      <h2>{b("কেন এই নীতি প্রকাশ্য", "Why this policy is public")}</h2>
      <p>{b("পাঠকের আস্থা নিয়মের উপর নির্ভর করে, দাবির উপর নয়। আমরা কী লিখি, কীভাবে যাচাই করি এবং কত দিন রাখি — তিনটাই এখানে খোলাখুলি বলা আছে, যাতে আমাদের কাজ যাচাইযোগ্য হয়।", "A reader's trust rests on rules, not on claims. What we write, how we verify it and how long we keep it — all three are stated openly here, so that our work is verifiable.")}</p>
    </PageSection>
  );
}
