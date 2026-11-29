import type { Metadata } from "next";
import { PageSection } from "@/components/PageSection";
import { serverBi } from "@/lib/bi-server";

export async function generateMetadata(): Promise<Metadata> {
  // The tab title is part of what an English reader sees, so it follows
  // the locale like the page body does.
  const { b } = await serverBi();
  return { title: b("সিস্টেম ব্লুপ্রিন্ট", "System blueprint") };
}

export default async function SystemPage() {
  const { b } = await serverBi();
  return (
    <PageSection kicker="SYSTEM BLUEPRINT · খোলামেলা" title={b("সিস্টেম ব্লুপ্রিন্ট", "System blueprint")}>
      <p>{b("হৈচৈ কেমন করে কাজ করে, কী কী নীতি মানে এবং কেন আমরা সাত দিনের জানালা ব্যবহার করি — এই পাতায় সবকিছু খোলামেলা লেখা।", "Everything is laid out on this page: how Hoichoi works, which policies it follows and why we use a seven-day window.")}</p>
      <h2>{b("প্রবাহ (পাইপলাইন)", "The pipeline")}</h2>
      <ol>
        <li><strong>{b("সংগ্রহ", "Collection")}</strong>{b("— অনুমোদিত পেজ/গ্রুপ তালিকা থেকে পোস্ট স্ক্র্যাপ; ডেস্কটপ কলেক্টর (Tauri) বা হোস্টেড স্ক্র্যাপার (Playwright)।", " — scrapes posts from the approved page/group list; a desktop collector (Tauri) or a hosted scraper (Playwright).")}</li>
        <li><strong>{b("ফিঙ্গারপ্রিন্ট", "Fingerprint")}</strong>{b("— পোস্টের URL হ্যাশ, ছবির pHash (কাছাকাছি-ডুপ ডিটেক্ট)।", " — a hash of the post URL and a pHash of the image (near-duplicate detection).")}</li>
        <li><strong>{b("অর্থবহ ডেডুপ", "Meaningful dedup")}</strong>{b("— এম্বেডিং কোসাইন সিমিলারিটি ≥ 0.94 হলে ডুপ্লিকেট ধরা হয় (SEM-1) এবং ক্যাটাগরি প্রোফাইল থেকে অপ্রাসঙ্গিক বাদ।", " — a duplicate is caught when embedding cosine similarity is ≥ 0.94 (SEM-1), and irrelevant items are dropped by category profile.")}</li>
        <li><strong>{b("এআই পুনর্লিখন", "AI rewrite")}</strong>{b("— বিনামূল্যের স্তর থেকে মূল্যবান স্তরের ফ্যালব্যাক; কেবল অনুমোদিত প্রোভাইডার ব্যবহার হয়।", " — fallback from the free tier to the paid tier; only approved providers are used.")}</li>
        <li><strong>{b("মান-গেট", "Quality gate")}</strong>{b("— বাংলা-স্ক্রিপ্ট যাচাই, রিড্যাকশন নীতি প্রয়োগ, ক্যাটাগরি-ন্যূনতম মান; কেবল পাশ করা পোস্ট কিউতে।", " — Bangla-script check, redaction policy applied, per-desk minimum quality; only passing posts reach the queue.")}</li>
        <li><strong>{b("মডারেশন ও প্রকাশ", "Moderation and publication")}</strong>{b("— প্রথম অনুমোদনে pending_review / ডাবল-অনুমোদন ক্যাটাগরির জন্য দ্বিতীয় মডারেটর; প্রকাশের পর ৭ দিনের জানালা।", " — pending_review on first approval / a second moderator for double-approval desks; a 7-day window after publication.")}</li>
        <li><strong>{b("আর্কাইভ ও মুছন", "Archive and deletion")}</strong>{b("— ৭ দিন পর auto_rollover আর্কাইভ, retention-দিন পরে স্থায়ী মুছন।", " — auto_rollover archive after 7 days, permanent deletion after the retention days.")}</li>
      </ol>
      <h2>{b("সাত দিন কেন?", "Why seven days?")}</h2>
      <p>{b("ভাইরাল কনটেন্টের প্রকৃতিই ক্ষণস্থায়ী। সীমিত জানালা আমাদের হালকা রাখে, মান-যাচাইয়ের সময় দেয়, এবং সবচেয়ে গুরুত্বপূর্ণ — সময়ের সঙ্গে কনটেন্ট সতেজ ও প্রাসঙ্গিক থাকে। এরপর তা আর্কাইভে গিয়ে নির্দিষ্ট সময় পর স্থায়ীভাবে মুছে যায়।", "Viral content is by nature short-lived. A limited window keeps us light, gives time to verify quality, and most importantly keeps content fresh and")}</p>
      <h2>{b("রিড্যাকশন নীতি", "Redaction policy")}</h2>
      <ul>
        <li><strong>{b("শিশু যৌন নির্যাতন", "Child sexual abuse")}</strong>{b("— সর্বাধিক রিড্যাকশন; শিশু, প্রতিষ্ঠান, স্থানের নাম কখনো ছাপা হয় না; ডাবল-অনুমোদন বাধ্যতামূলক।", " — maximum redaction; names of children, institutions and places are never printed; double approval is mandatory.")}</li>
        <li><strong>{b("পরকীয়া অপরাধ", "Extramarital crime")}</strong>{b("— অপরাধের বর্ণনা মুখ্য, অভিযোগ ভাষায়; যাচাইকৃত নিউজ পেজের নাম রাখা যায়।", " — describing the crime comes first, in the language of allegation; a verified news page may be named.")}</li>
        <li><strong>{b("নিখোঁজ শিশু", "Missing children")}</strong>{b("— সনাক্তকরণ তথ্য (নাম/বয়স/স্থান) উদ্ধারে সহায়ক; গুজব-সতর্কতা ও হেল্পলাইন দেওয়া হয়।", " — identifying details (name/age/place) help a recovery; a rumour warning and helplines are given.")}</li>
      </ul>
      <h2>{b("স্বচ্ছতা", "Transparency")}</h2>
      <p>{b("প্রতিটি পোস্ট উৎস ও মূল লেখকের নামসহ প্রকাশিত; মূল পোস্টে ডুপ-লিংক দেওয়া থাকে। AI-প্রোভাইডার ও রান পরিসংখ্যান অ্যাডমিন কনসোলে দৃশ্যমান।", "Every post is published with the source and the original author's name; the original post gets a dupe link. AI provider and run statistics are visible in the admin console.")}</p>
      <h2>{b("রোবটস ও API", "Robots and API")}</h2>
      <p>{b("যে কোনো সফটওয়্যার আমাদের সাইট স্ক্র্যাপ/মাইন করার অনুমতি নেই — কার্যকরী অনুমতির জন্য যোগাযোগ করুন।", "No software may scrape/mine our site — contact us for a working permission.")}</p>
    </PageSection>
  );
}