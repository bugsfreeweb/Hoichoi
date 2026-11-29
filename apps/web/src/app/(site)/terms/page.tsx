import type { Metadata } from "next";
import { PageSection } from "@/components/PageSection";
import { serverBi } from "@/lib/bi-server";

export async function generateMetadata(): Promise<Metadata> {
  // The tab title is part of what an English reader sees, so it follows
  // the locale like the page body does.
  const { b } = await serverBi();
  return { title: b("ব্যবহারের শর্তাবলি", "Terms of use") };
}

export default async function TermsPage() {
  const { b } = await serverBi();
  return (
    <PageSection kicker="TERMS OF USE" title={b("ব্যবহারের শর্তাবলি", "Terms of use")}>
      <p>{b("হৈচৈ। একটি স্বয়ংক্রিয় নিউজ কিউরেশন ডেস্ক। সাইট ব্যবহারে নিচের শর্তাবলি প্রযোজ্য।", "Hoichoi. An automated news curation desk. Using the site means accepting the terms below.")}</p>
      <h2>{b("সামগ্রীর প্রকৃতি", "The nature of the content")}</h2>
      <ul>
        <li>{b("প্রতিটি সংবাদ ফেসবুক পোস্ট থেকে সংগ্রহ করে সম্পাদকীয় পুনর্লিখন — উৎস প্রমাণসহ।", "Every story is collected from Facebook posts and editorially rewritten — with the source on record.")}</li>
        <li>{b("সংবেদনশীল ক্যাটাগরিতে রিড্যাকশন (পরিচয় গোপন) সর্বোচ্চ প্রয়োগ করা হয়।", "Redaction (identity masking) is applied at the highest level in sensitive desks.")}</li>
        <li>{b("পোস্ট ৭ দিনের জন্য সর্বসাধারণের কাছে থাকে, তারপর আর্কাইভ ও মুছে যায়।", "A post stays public for 7 days, then goes to the archive and is deleted.")}</li>
      </ul>
      <h2>{b("ব্যবহার-নিষেধ", "Prohibited use")}</h2>
      <ul>
        <li>{b("সংবেদনশীল কনটেন্ট (শিশু যৌন নির্যাতন) পুনর্প্রকাশ বা নিজস্ব প্রচারমাধ্যমে কপি করা নিষিদ্ধ।", "Republishing sensitive content (child sexual abuse) or copying it into your own channel is forbidden.")}</li>
        <li>{b("যে কোনো সংবাদের পেছনের ব্যক্তি/সংস্থার পরিচয় বের করার চেষ্টা নিষিদ্ধ।", "Trying to identify the people or organisations behind any story is forbidden.")}</li>
        <li>{b("সাইট অটোমেটেড স্ক্র্যাপিং/মাইনেরিং নিষেধ (রোবটস-নীতিও দেখুন)।", "Automated scraping/mining of the site is forbidden (see also robots policy).")}</li>
      </ul>
      <h2>{b("দায়বদ্ধতা অস্বীকার", "Disclaimer")}</h2>
      <p>{b("তথ্য ভালোভাবে যাচাইয়ের চেষ্টা করা হয়, কিন্তু ভুল বা অসম্পূর্ণতার জন্য আইনত দায় নেওয়া সম্ভব নয়। ভুক্তভোগীদের গোপনীয়তা ও নিরাপত্তা সর্বোচ্চ অগ্রাধিকার।", "We try hard to verify facts, but we cannot take legal liability for errors or omissions. The privacy and safety of victims comes first.")}</p>
      <h2>{b("পরিবর্তন", "Changes")}</h2>
      <p>{b("শর্তাবলি সময়ে সময়ে পরিবর্তিত হতে পারে; গুরুত্বপূর্ণ পরিবর্তনগুলো হোমপেজে জানানো হবে।", "These terms may change from time to time; important changes are announced on the homepage.")}</p>
    </PageSection>
  );
}