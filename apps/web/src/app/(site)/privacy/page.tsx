import type { Metadata } from "next";
import { PageSection } from "@/components/PageSection";
import { serverBi } from "@/lib/bi-server";

export async function generateMetadata(): Promise<Metadata> {
  // The tab title is part of what an English reader sees, so it follows
  // the locale like the page body does.
  const { b } = await serverBi();
  return { title: b("গোপনীয়তা নীতি", "Privacy policy") };
}

export default async function PrivacyPage() {
  const { b } = await serverBi();
  return (
    <PageSection kicker="PRIVACY · BD GDPR STYLE" title={b("গোপনীয়তা নীতি", "Privacy policy")}>
      <p>{b("হৈচৈ। সর্বনিম্ন-ডেটা নীতিতে পরিচালিত হয়। আমরা সংবাদ সংগ্রহ, প্রকাশ ও আর্কাইভই প্রধানত করি — পাঠকদের ব্যক্তিগত তথ্য সংগ্রহ করা আমাদের কাজ নয়।", "Hoichoi. It runs on a minimum-data policy. Our main work is collecting, publishing and archiving news — collecting readers' personal data is not our job.")}</p>
      <h2>{b("আমরা যা সংগ্রহ করি", "What we collect")}</h2>
      <ul>
        <li><strong>{b("সাবমিশন ফর্ম", "Submission form")}</strong>{b("— আপনি স্বেচ্ছায় যে পেজ-প্রস্তাব ও ইমেইল দেন, তা শুধু প্রস্তাব যাচাইয়ে ব্যবহৃত হয়।", " — the page suggestion and email you give voluntarily are used only to verify the suggestion.")}</li>
        <li><strong>{b("রিপোর্ট", "Report")}</strong>{b("— সমস্যা রিপোর্টে আপনার ইমেইল থাকলে তা শুধু উত্তর দিতে ব্যবহৃত হয়।", " — if your email is in a problem report, it is used only to reply.")}</li>
        <li><strong>{b("সার্ভার লগ", "Server logs")}</strong>{b("— নিরাপত্তার জন্য অস্থায়ী লগ রাখা হয় (৭ দিন)।", " — temporary logs are kept for security (7 days).")}</li>
      </ul>
      <h2>{b("আমরা যা সংগ্রহ করি না", "What we do not collect")}</h2>
      <ul>
        <li>{b("অ্যাড-ট্র্যাকার, ক্রস-সাইট ট্র্যাকিং বা behavioral প্রোফাইলিং নেই।", "No ad trackers, cross-site tracking or behavioural profiling.")}</li>
        <li>{b("নিউজ-পাঠের অভ্যাস বিক্রি বা শেয়ার করা হয় না।", "News-reading habits are never sold or shared.")}</li>
        <li>{b("কুকি ব্যবহার কেবল অ্যাডমিন সেশনের জন্য (HttpOnly)।", "Cookies are used only for the admin session (HttpOnly).")}</li>
      </ul>
      <h2>{b("তথ্য সুরক্ষা", "Data protection")}</h2>
      <p>{b("টার্সো ডেটাবেসে সংকুচিত (libSQL) — API কী Stronghold/পরিবেশভেদে সংরক্ষিত, কখনো ডেটাবেসে লেখা হয় না। আর্কাইভ মেয়াদ শেষে কনটেন্ট স্থায়ীভাবে মুছে যায় (retention policy)।", "In a Turso database (libSQL), compressed — API keys live in Stronghold/the environment and are never written to the database. Content is permanently deleted when the archive window ends.")}</p>
      <h2>{b("আপনার অধিকার", "Your rights")}</h2>
      <p>{b("যেকোনো কনটেন্ট অপসারণ/সংশোধনের অনুরোধ জানাতে", "To request removal or correction of any content, use the")}<a className="font-bold text-alizarin" href="/contact">{b("যোগাযোগ", "contact")}</a>{b("পেজ ব্যবহার করুন।", "page.")}</p>
    </PageSection>
  );
}