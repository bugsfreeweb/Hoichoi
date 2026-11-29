"use client";

import { useBi } from "@/components/i18n/LocaleProvider";
import { Field, Section, TextArea } from "./ui";
import { useSettings } from "./state";

export function AdsSection() {
  const { ads, setAds } = useSettings();
  const b = useBi();
  return (
    <Section
      kicker="Ad slots"
      title={b("বিজ্ঞাপন স্লট", "Ad slots")}
      hint={b(
        "প্রতিটি স্লটে যেকোনো অ্যাড-নেটওয়ার্ক কোড / HTML / <script> ব্লক পেস্ট করুন (AdSense, Adsterra, ইন-হাউজ ব্যানার…)। খালি রাখলে ডিফল্ট স্পনসর কার্ড দেখাবে। সংরক্ষণের পর সরাসরি সাইটে লাইভ হয়।",
        "Paste any ad-network code, HTML or <script> block into a slot (AdSense, Adsterra, in-house banners…). Left empty, the default sponsor card shows. Changes go live on the site as soon as you save.",
      )}
    >
      <Field label={b("Leaderboard (হোমপেজের শীর্ষ · ~728×90)", "Leaderboard (top of the home page · ~728×90)")}>
        <TextArea rows={3} className="font-mono-x text-[12px]" placeholder={b('<ins class="adsbygoogle" ... /> অথবা ব্যানার HTML', '<ins class="adsbygoogle" ... /> or banner HTML')} value={ads.ad_leaderboard_html} onChange={(e) => setAds({ ad_leaderboard_html: e.target.value })} />
      </Field>
      <Field label={b("Strip (হোমপেজের নিচের ডার্ক ব্যানার · ~970×64)", "Strip (dark banner at the bottom of the home page · ~970×64)")}>
        <TextArea rows={3} className="font-mono-x text-[12px]" placeholder={'<a href="..."><img src="..." /></a>'} value={ads.ad_strip_html} onChange={(e) => setAds({ ad_strip_html: e.target.value })} />
      </Field>
      <Field label={b("Infeed (গ্রিডে প্রতি ৪র্থ আইটেমে)", "Infeed (every 4th item in the grid)")}>
        <TextArea rows={4} className="font-mono-x text-[12px]" placeholder={b("নিউজফিড-স্টাইলের বিজ্ঞাপন কোড", "Newsfeed-style ad code")} value={ads.ad_infeed_html} onChange={(e) => setAds({ ad_infeed_html: e.target.value })} />
      </Field>
      <Field label={b("Rect (আর্টিকেল পেজে · ~300×250)", "Rect (on article pages · ~300×250)")}>
        <TextArea rows={4} className="font-mono-x text-[12px]" placeholder={b("আর্টিকেল ভেতরের বক্স বিজ্ঞাপন", "In-article box ad")} value={ads.ad_rect_html} onChange={(e) => setAds({ ad_rect_html: e.target.value })} />
      </Field>
    </Section>
  );
}
