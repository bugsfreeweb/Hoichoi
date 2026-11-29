import type { Metadata } from "next";
import Link from "next/link";
import { PageSection } from "@/components/PageSection";
import { serverBi } from "@/lib/bi-server";

export async function generateMetadata(): Promise<Metadata> {
  // The tab title is part of what an English reader sees, so it follows
  // the locale like the page body does.
  const { b } = await serverBi();
  return { title: b("এআই ব্যবহার নীতি", "AI usage policy") };
}

/**
 * AI policy — describes what the pipeline actually does, not an aspiration.
 *
 * Every claim here is checkable in code: the rewrite path (`packages/llm`), the
 * rules gate (`pipeline.ts`), the republication check (`source-overlap.ts`) and
 * the consent/redaction rules for sensitive categories.
 */
export default async function AiPolicyPage() {
  const { b } = await serverBi();
  return (
    <PageSection kicker="AI POLICY" title={b("এআই ব্যবহার নীতি", "AI usage policy")}>
      <p>{b("আমরা এআই ব্যবহার করি", "We use AI")}<strong>{b("খসড়া লেখার জন্য", "to draft writing")}</strong>{b(", সিদ্ধান্ত নেওয়ার জন্য নয়। এআই-এর লেখা সরাসরি প্রকাশ পায় না — নিয়ম-ভিত্তিক গেট পেরোতে হয়, আর ঝুঁকিপূর্ণ বা অস্পষ্ট ক্ষেত্রে মানুষ দেখে।", ", not to decide. AI text is never published directly — it has to pass rule-based gates, and risky or unclear cases get a human look.")}</p>

      <h2>{b("এআই কী করে", "What AI does")}</h2>
      <ul>
        <li>{b("সূত্রের লেখা থেকে বাংলায় সংক্ষিপ্ত ও নিরপেক্ষ প্রতিবেদনের খসড়া তৈরি করে।", "Drafts a short, neutral report in Bangla from the source text.")}</li>
        <li>{b("বিভাগ ঠিক করার সময় কীওয়ার্ড-ভিত্তিক শ্রেণিবিন্যাস করে, যা মানুষের সম্পাদনাযোগ্য।", "Classifies by keywords when fixing a desk, which a human can edit.")}</li>
        <li>{b("কিছু ক্ষেত্রে প্রতীকী ছবি তৈরি করে; ছবিটি এআই-তৈরি বলে চিহ্নিত থাকে।", "Generates a stand-in image in some cases; the image is marked as AI-made.")}</li>
      </ul>

      <h2>{b("এআই কী করে না", "What AI does not do")}</h2>
      <ul>
        <li>{b("নিজে থেকে প্রকাশ করে না — প্রতিটি রান নির্দিষ্ট নিয়ম পেরোয়।", "Doesn't publish on its own — every run passes fixed rules.")}</li>
        <li>{b("সূত্রে না থাকা তথ্য, নাম, তারিখ বা উদ্ধৃতি যোগ করে না (প্রম্পটে নিষিদ্ধ)।", "Doesn't add facts, names, dates or quotes that aren't in the source (forbidden by the prompt).")}</li>
        <li>{b("অন্য প্রতিবেদনের অনুচ্ছেদ হুবহু তুলে নেয় না — ৩৫ শব্দের বেশি মিল ধরা পড়লে পোস্ট হোল্ড হয়।", "Doesn't lift paragraphs from another report — more than 35 words of overlap holds the post.")}</li>
        <li>{b("শিশু নির্যাতন বা সংবেদনশীল ঘটনার ক্ষেত্রে পরিচয়পূর্ণ তথ্য লিখে না: সেগুলো নিয়মে বাধ্যতামূলকভাবে বাদ যায়।", "Doesn't write identifying details in child abuse or sensitive cases: the rules remove them.")}</li>
      </ul>

      <h2>{b("কোথায় মানুষ থাকে", "Where humans stay")}</h2>
      <ul>
        <li>{b("শ্রেণিবিন্যাসের আস্থা কম হলে পোস্ট কিউতে অপেক্ষা করে।", "If classification confidence is low, the post waits in the queue.")}</li>
        <li>{b("ঝুঁকি-মূল্যায়ন সম্পাদকীয় হস্তক্ষেপ চাইলে একইভাবে হোল্ড হয়।", "If the risk assessment asks for editorial intervention, the post is likewise held.")}</li>
        <li>{b("সংশোধন ও যাচাইয়ের গ্রেড মানুষ (নামযুক্ত সম্পাদক) সেট করেন — সিস্টেম তা অনুমান করে না।", "Correction and verification grades are set by a human (a named editor) — the system does not guess them.")}</li>
      </ul>

      <h2>{b("স্বচ্ছতা", "Transparency")}</h2>
      <p>
        কোনও প্রতিবেদনে যাচাই-লেবেল থাকলে সেটি রেকর্ডভিত্তিক; লেবেলের ধরন দেখেই বোঝা যায় কী করা
        হয়েছে। আমাদের সম্পাদকীয় নীতি{" "}
        <Link className="font-bold text-alizarin underline" href="/about/editorial">{b("এখানে", "here")}</Link>
        , আর সংশোধনের নীতি{" "}
        <Link className="font-bold text-alizarin underline" href="/about/corrections">{b("এখানে", "here")}</Link>
        ।
      </p>
    </PageSection>
  );
}
