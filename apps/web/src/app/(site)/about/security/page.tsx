import type { Metadata } from "next";
import Link from "next/link";
import { PageSection } from "@/components/PageSection";
import { BRAND } from "@/lib/brand";
import { serverBi } from "@/lib/bi-server";

export const metadata: Metadata = {
  title: "নিরাপত্তা ও দুর্বলতা জানানো",
  description:
    "হৈচৈ-এ নিরাপত্তা দুর্বলতা কীভাবে জানাবেন, কত সময়ে উত্তর পাবেন, আর আমরা ইতিমধ্যে কী প্রতিরক্ষা চালু রেখেছি।",
};

/**
 * Coordinated disclosure, in Bangla first.
 *
 * `SECURITY.md` in the repository is the norm for a developer, but a reader or a
 * researcher who finds a problem lands on the website, not on the repository. So
 * the same promises live here: an address, a response time, a scope, and an
 * explicit list of what is already defended.
 *
 * If the policy in `SECURITY.md` changes, this page changes with it.
 */
export default async function SecurityPolicyPage() {
  const { b } = await serverBi();
  return (
    <PageSection kicker="SECURITY & DISCLOSURE" title={b("নিরাপত্তা ও দুর্বলতা জানানো", "Security and vulnerability disclosure")}>
      <p>
        {BRAND.bn}-এর কোনো নিরাপত্তা সমস্যা খুঁজে পেলে <strong>{b("পাবলিক ইস্যু খুলবেন না", "Don't open a public issue")}</strong>।
        সরাসরি লিখুন{" "}
        <a className="font-bold text-alizarin hover:underline" href="mailto:security@hoichoi.io">
          security@hoichoi.io
        </a>{b("-এ, সাথে যা যা দরকার:", "— but include everything needed:")}</p>
      <ul>
        <li>{b("কী পেয়েছেন এবং কোথায় (URL, এন্ডপয়েন্ট বা ফাইল),", "what you found and where (URL, endpoint or file),")}</li>
        <li>{b("সবচেয়ে ছোট ধাপে কীভাবে পুনরুৎপাদন করা যায়,", "how to reproduce it with the smallest possible steps,")}</li>
        <li>{b("আক্রমণকারী আসলে কী পায়,", "what an attacker actually gains,")}</li>
        <li>{b("কোনো পাঠকের তথ্য বা ক্রেডেনশিয়াল প্রকাশ পেয়েছে কি না।", "whether any reader's data or credentials were exposed.")}</li>
      </ul>

      <h2>{b("আমরা কখন উত্তর দিই", "When we reply")}</h2>
      <ul>
        <li>
          <strong>{b("৭২ ঘণ্টার", "72 hours")}</strong>{b("মধ্যে অভিস্বীকৃতি (acknowledgement)।", "with an acknowledgement.")}</li>
        <li>
          <strong>{b("৭ দিনের", "7 days")}</strong>{b("মধ্যে প্রাথমিক মূল্যায়ন — সমস্যা কি, কতটা গুরুতর, কী করতে হবে।", "with an initial assessment — what the issue is, how serious it is, what it needs.")}</li>
        <li>{b("সমাধান লাগলে ঠিক করার সময় জানানো হবে; আমরা একমত না হলে কেন এটাকে দুর্বলতা মনে করছি না, সেটাও লিখে জানানো হবে।", "If a fix is needed we say when; if we disagree we write down why we don't consider it a vulnerability.")}</li>
      </ul>

      <h2>{b("যা পরীক্ষা করা যায়", "What you may test")}</h2>
      <p>{b("পাবলিক সাইট ও তার API, অ্যাডমিন কনসোল, স্ক্র্যাপার পাইপলাইন, ডেস্কটপ অ্যাপ এবং রিলিজ আর্টিফ্যাক্ট।", "The public site and its API, the admin console, the scraper pipeline, the desktop app and release artifacts.")}<strong>{b("যা পরীক্ষা করবেন না:", "What not to test:")}</strong>{b("নিজের ডিভাইস ইতিমধ্যেই আক্রান্ত ধরে নিয়ে করা অনুসন্ধান, নিজের সেশন ঘুরিয়ে রেট-লিমিট এড়ানো, নন-প্রোডাকশন হোস্টে অনুপস্থিত হেডার, এবং সোশ্যাল ইঞ্জিনিয়ারিং।", "searches made while assuming your own device is already compromised, rotating your own session to dodge rate limits, missing headers on non-production hosts, and social engineering.")}</p>

      <h2>{b("আমরা ইতিমধ্যে যা করি", "What we already do")}</h2>
      <ul>
        <li>{b("পাঠকের ফর্ম ইমেইল ও নেটওয়ার্কের", "Reader forms keep an")}<strong>{b("HMAC হ্যাশ", "HMAC hash")}</strong>{b("রাখে, কখনো কাঁচা ঠিকানা নয়; গেস্ট পরিচয় একটি অস্বচ্ছ কুকি আইডি (", "of the email and network, never the raw address; a guest identity is an opaque cookie id (")}<code>packages/db/src/guest.ts</code>)।
        </li>
        <li>{b("প্রতিটি অ্যাডমিন API রুট তার সর্বনিম্ন রোল ঘোষণা করে, আর অডিট সারি অভিনেতার স্ন্যাপশট রাখে।", "Every admin API route declares its minimum role, and the audit row keeps a snapshot of the actor.")}</li>
        <li>{b("CSP প্রথমে", "CSP runs first")}<strong>report-only</strong>{b("চলে, সচেতনভাবে", "and is switched on deliberately")}<code>CSP_ENFORCE=true</code>{b("দিয়ে চালু করা হয়; ভায়োলেশন কখনো সংরক্ষণ করা হয় না।", "; violations are never stored.")}</li>
        <li>{b("যে এন্ডপয়েন্টের সিক্রেট দরকার, সেটি সিক্রেট সেট না থাকলে বন্ধ থাকে (503)।", "An endpoint that needs a secret stays off (503) when the secret is not set.")}</li>
        <li>{b("ক্রেডেনশিয়ালের মেয়াদ ট্র্যাক হয় — শুধু লেবেল ও তারিখ, কখনো সিক্রেট নয়।", "Credential expiry is tracked — only label and date, never the secret.")}</li>
        <li>{b("Dependabot, CodeQL এবং gitleaks এই রিপোজিটরিতে চলে।", "Dependabot, CodeQL and gitleaks run on this repository.")}</li>
      </ul>

      <h2>{b("স্বীকৃতি", "Credit")}</h2>
      <p>{b("অনুমতি থাকলে সমাধানের কমিটে রিপোর্টারের নাম রাখা হয়। আমরা অর্থপ্রদত্ত বাউন্টি চালাই না — কিন্তু সঠিক রিপোর্ট অস্বীকার করা হয় না।", "Where permission is given, the reporter's name goes in the fix commit. We don't run a paid bounty — but a correct report is never dismissed.")}</p>

      <h2 lang="en">Security policy (English)</h2>
      <div lang="en">
        <p>
          Please do not open a public issue for a security problem. Email{" "}
          <a className="font-bold text-alizarin hover:underline" href="mailto:security@hoichoi.io">
            security@hoichoi.io
          </a>{" "}
          with what you found, the smallest reproduction, what an attacker gains, and whether reader
          data or a credential was exposed. You will get an acknowledgement within 72 hours and an
          assessment within 7 days.
        </p>
        <p>
          Read the repository&rsquo;s <code>SECURITY.md</code> for the same policy in full, including
          the out-of-scope list.
        </p>
      </div>

      <p className="mt-6">
        <Link className="font-bold text-alizarin hover:underline" href="/about">{b("← সব নীতি ও নীতির তালিকা", "← all policies and the policy list")}</Link>
      </p>
    </PageSection>
  );
}
