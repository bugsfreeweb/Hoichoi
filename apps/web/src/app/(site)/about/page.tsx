import type { Metadata } from "next";
import Link from "next/link";
import { PageSection } from "@/components/PageSection";
import { listCategories } from "@hoichoi/db";
import { BRAND } from "@/lib/brand";
import { toBn } from "@/lib/format";
import { serverBi } from "@/lib/bi-server";

export async function generateMetadata(): Promise<Metadata> {
  // The tab title is part of what an English reader sees, so it follows
  // the locale like the page body does.
  const { b } = await serverBi();
  return { title: b("আমাদের সম্পর্কে", "About us") };
}

export const revalidate = 300;

export default async function AboutPage() {
  const { b } = await serverBi();
  // Categories are DB-owned: adding or renaming one in /admin/categories must
  // flow straight into this page instead of leaving a stale hardcoded trio.
  const categories = await listCategories().catch(() => []);
  const active = categories.filter((c) => c.slug);

  return (
    <PageSection kicker="ABOUT THE DESK" title={b("আমাদের সম্পর্কে", "About us")}>
      <img
        src="/logo.png"
        alt=""
        className="h-16 w-16 rounded-full object-cover ring-2 ring-alizarin/30"
      />
      <p>
        {BRAND.bn} — একটি <strong>{b("স্বয়ংক্রিয় সংবাদ কিউরেশন ডেস্ক", "Automated news curation desk")}</strong>{b("। ফেসবুকের অনুমোদিত পেজ ও গ্রুপ, অনলাইন সংবাদপত্র, ম্যাগাজিন এবং এক্স/টুইটার সূত্র থেকে গল্প সংগ্রহ করে সেগুলো সম্পাদকীয় সংবাদ আকারে বাংলায় সাজিয়ে প্রকাশ করা হয়, তারপর নির্দিষ্ট জানালা শেষ হলে সরিয়ে ফেলা হয়। আমাদের ট্যাগলাইন —", ". It collects stories from approved Facebook pages and groups, online newspapers, magazines and X/Twitter sources, then arranges them as editorial news in Bangla.")}<em>“{BRAND.tagline}”</em>।
      </p>
      <p>
        প্রতিটি রানে নির্ধারিত সূত্রের তালিকা থেকে কনটেন্ট সংগ্রহ করা হয়, হ্যাশ ও এম্বেডিং
        ফিঙ্গারপ্রিন্টে ডুপ্লিকেট ঠেকানো হয়, এবং কেবল অনুমোদিত AI প্রোভাইডারে বাংলা সম্পাদকীয়
        শৈলীতে পুনর্লিখন করা হয়। বর্তমানে সাইটে{" "}
        <strong>{toBn(active.length)}টি</strong>{b("বিভাগ সক্রিয়:", "Desks active:")}</p>
      {active.length > 0 ? (
        <ul>
          {active.map((cat) => (
            <li key={cat.slug}>
              <Link className="font-meta-bn font-bold text-alizarin hover:underline" href={`/category/${cat.slug}`}>
                {cat.displayNameBn || cat.displayNameEn || cat.slug}
              </Link>
              {cat.descriptionBn ? ` — ${cat.descriptionBn}` : ""}
            </li>
          ))}
        </ul>
      ) : (
        <p>{b("বিভাগের তালিকা এখনো প্রকাশিত হয়নি — অ্যাডমিন কনসোল থেকে যোগ করুন।", "No desk has been published yet — add one from the admin console.")}</p>
      )}
      <h2>{b("নীতি, এবং কোন কোড সেটা চালায়", "policy, and which code runs it")}</h2>
      <p>{b("প্রতিটি নীতি শুধু লেখা নয় — কোন ফাইল সেটা কার্যকর করে, সেটাও এখানে বলা আছে। নীতি আর কোড আলাদা হয়ে গেলে দুটোরই দাম কমে যায়।", "Every policy here is more than prose — it names the file that enforces it. When policy and code drift apart, both lose their value.")}</p>
      <ul>
        <li>
          <Link className="font-bold text-alizarin hover:underline" href="/about/editorial">{b("সম্পাদকীয় নীতি", "Editorial policy")}</Link>{" "}
          — হুবহু কপি নয়, নিজের ভাষায় সারমর্ম। চালায়:{" "}
          <code>apps/scraper/src/source-overlap.ts</code>
        </li>
        <li>
          <Link className="font-bold text-alizarin hover:underline" href="/about/ai">{b("এআই নীতি", "AI policy")}</Link>{" "}
          — কোন মডেল, কী কাজে, আর কোথায় মানুষ অনুমোদন দেয়। চালায়:{" "}
          <code>packages/llm/src/build.ts</code>
        </li>
        <li>
          <Link className="font-bold text-alizarin hover:underline" href="/about/corrections">{b("সংশোধন নীতি", "Corrections policy")}</Link>{" "}
          — প্রতিটি সংশোধনের রেকর্ড থাকে। চালায়: <code>packages/db/src/verification.ts</code>
        </li>
        <li>
          <Link className="font-bold text-alizarin hover:underline" href="/about/retention">{b("ধারণ নীতি", "Retention policy")}</Link>{" "}
          — কত দিন কী থাকে, কোন ব্যতিক্রমে থাকে বেশি। চালায়:{" "}
          <code>packages/db/src/archive.ts</code>
        </li>
        <li>
          <Link className="font-bold text-alizarin hover:underline" href="/about/security">{b("নিরাপত্তা ও দুর্বলতা জানানো", "Security and vulnerability disclosure")}</Link>{" "}
          — ৭২ ঘণ্টায় উত্তর। চালায়: <code>SECURITY.md</code>,{" "}
          <code>apps/web/security-headers.mjs</code>
        </li>
        <li>
          <Link className="font-bold text-alizarin hover:underline" href="/privacy">{b("গোপনীয়তা", "Privacy")}</Link>{" "}
          · <Link className="font-bold text-alizarin hover:underline" href="/cookies">{b("কুকি", "Cookies")}</Link>{" "}
          — পাঠকের ফর্ম ইমেইল/আইপির হ্যাশ রাখে, কাঁচা ঠিকানা নয়। চালায়:{" "}
          <code>packages/db/src/guest.ts</code>
        </li>
        <li>
          <Link className="font-bold text-alizarin hover:underline" href="/terms">{b("শর্তাবলি", "Terms")}</Link>{" "}
          · <Link className="font-bold text-alizarin hover:underline" href="/dmca">
            DMCA
          </Link>{" "}
          — সরানোর অনুরোধের কিউ ও সময়সীমা। চালায়: <code>apps/web/src/app/api/report-content</code>
        </li>
      </ul>
      <h2>{b("সাইটের কাঠামো", "How the site works")}</h2>
      <ul>
        <li>
          <strong>{b("সূত্রসমূহ", "Sources")}</strong>{b("— প্রতিটি সূত্রের একটি ধরন থাকে (ফেসবুক পেজ/গ্রুপ, সংবাদ, ম্যাগাজিন, সামাজিক) ও একটি বিভাগ; অ্যাডমিন অনুমোদন দিলেই তালিকায় যুক্ত হয়।", " — every source has a type (Facebook page/group, news, magazine, social) and a desk; it joins the list once an admin approves it.")}</li>
        <li>
          <strong>{b("সংগ্রহ → ডেডুপ → পুনর্লিখন → মান-গেট", "collect → dedup → rewrite → quality gate")}</strong>{b("— কেবল পাস করা কনটেন্ট কিউতে ওঠে, তারপর প্রকাশ পায়।", " — only content that passes reaches the queue, and then publication.")}</li>
        <li>
          <strong>{b("আর্কাইভ জানালা", "Archive window")}</strong>{b("— সম্পূর্ণ প্রতিবেদন আর্কাইভ পাতায় থাকে; নির্দিষ্ট সময় পরে স্থায়ীভাবে মুছে ফেলা হয়।", " — the full report stays on the archive page and is permanently deleted after a set period.")}</li>
      </ul>
      <p>{b("যেকোনো পোস্ট তার প্রকাশের জানালা শেষ হলে স্বয়ংক্রিয়ভাবে আর্কাইভে চলে যায় এবং নির্ধারিত সময় পর স্থায়ীভাবে মুছে যায় — এটাই আমাদের স্বচ্ছতার অঙ্গীকার।", "Any post moves to the archive automatically when its publication window ends and is permanently deleted after the set period — that is our transparency pledge.")}</p>
      <Link className="mt-4 inline-block border border-ink bg-ink px-5 py-2.5 text-[13px] font-bold text-on-accent hover:bg-alizarin" href="/system">{b("সিস্টেম ব্লুপ্রিন্ট দেখুন →", "See the system blueprint →")}</Link>
    </PageSection>
  );
}
