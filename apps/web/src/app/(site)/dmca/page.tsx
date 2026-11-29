import type { Metadata } from "next";
import { PageSection } from "@/components/PageSection";
import { serverBi } from "@/lib/bi-server";

export async function generateMetadata(): Promise<Metadata> {
  // The tab title is part of what an English reader sees, so it follows
  // the locale like the page body does.
  const { b } = await serverBi();
  return { title: b("DMCA / কপিরাইট নীতি", "DMCA / copyright policy") };
}

export default async function DmcaPage() {
  const { b } = await serverBi();
  return (
    <PageSection kicker="DMCA · COPYRIGHT" title={b("কপিরাইট ও অপসারণ নীতি", "Copyright and removal policy")}>
      <p>{b("হৈচৈ। কোনো ছবি, ভিডিও বা লেখা কপি করে প্রচার করে না — উৎস পোস্টের সম্পাদকীয় সারাংশ তৈরি করে এবং মুল পোস্টে লিংক দেয়। তবুও যদি আপনার ছবি/ভিডিও/পাঠ্য কোনোটির ব্যবহারে আপত্তি থাকে:", "Hoichoi. It does not copy and republish any image, video or text — it writes an editorial summary of the source post and links to the original. If your image/video/text")}</p>
      <h2>{b("অপসারণের অনুরোধ", "Removal request")}</h2>
      <ol>
        <li><a className="font-bold text-alizarin" href="/contact">{b("যোগাযোগ", "contact")}</a>{b("পেজে পোস্টের লিংক ও কারণ দিন।", "page with the post link and the reason.")}</li>
        <li>{b("অনুরোধ প্রাপ্তির ৪৮ ঘণ্টার মধ্যে সংশ্লিষ্ট পোস্ট মডারেশন কিউ থেকে সরানো হয়।", "The post is removed from the moderation queue within 48 hours of the request.")}</li>
        <li>{b("অনুরোধকারীকে ফলাফল জানানো হয়।", "The person who asked is told the outcome.")}</li>
      </ol>
      <h2>{b("রিপোর্ট করা কনটেন্ট", "Reported content")}</h2>
      <p>{b("পোস্টের নিচের “রিপোর্ট করুন” বাটন থেকে ভুল তথ্য, অসম্পূর্ণতা, ভুক্তভোগীর পরিচয়-ফাঁস বা অনুপযুক্ত বিষয়বস্তু সরাসরি রিপোর্ট করা যায় — এগুলো removal_requests কিউতে জমা হয় এবং দ্রুত রিভিউ হয়।", "The “Report” button under a post reports wrong information, incompleteness, exposed identity or inappropriate content directly — these go to removal_r")}</p>
      <h2>{b("আর্কাইভ ও মুছে ফেলা", "Archive and deletion")}</h2>
      <p>{b("নির্ধারিত retention-পর্ব শেষে কনটেন্ট স্থায়ীভাবে ডেটাবেস ও স্টোরেজ থেকে মুছে যায় — নতুন করে পুনরুত্থান সম্ভব নয়।", "After the set retention period, content is permanently deleted from the database and storage — it cannot be brought back.")}</p>
    </PageSection>
  );
}