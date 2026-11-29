import Link from "next/link";
import {
  getAllAdAnalytics,
  listAllAdBookings,
  listAdClients,
  listAllAdCreatives,
  listAllAdEvents,
  listAdSlots,
} from "@hoichoi/db";
import { notFound } from "next/navigation";
import { requirePageUser, requiresRole } from "@/lib/auth";
import { AdsAdminNavigation } from "@/components/admin/ads/AdsAdminNavigation";
import { saveAdSlotSettings, updateAdBookingStatus, updateAdClientStatus } from "../actions";
import { serverBi } from "@/lib/bi-server";

export const dynamic = "force-dynamic";

const SECTION_TITLES: Record<string, string> = {
  analytics: "বিজ্ঞাপন অ্যানালিটিক্স",
  slots: "বিজ্ঞাপন স্লট",
  bookings: "বুকিং পরিচালনা",
  clients: "ক্লায়েন্ট অ্যাকাউন্ট",
  templates: "ক্রিয়েটিভ টেমপ্লেট",
  studio: "ক্রিয়েটিভ স্টুডিও",
  builder: "লেআউট বিল্ডার",
  payments: "পেমেন্ট ও ইনভয়েস",
  activity: "ডেলিভারি অ্যাক্টিভিটি",
};

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 border border-line bg-paper p-4 md:p-6">
      <h2 className="mb-4 font-serif-bn text-[20px] font-black text-ink">{title}</h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="border border-dashed border-ink/20 px-4 py-6 text-center text-[12px] text-ink-soft">{children}</p>;
}

export default async function AdminAdsSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { b, locale } = await serverBi();
  const { section } = await params;
  const title = SECTION_TITLES[section];
  if (!title) notFound();

  const user = await requirePageUser();
  const canManage = requiresRole(user, "admin");
  const [slots, creatives, bookings, clients, analytics, events] = await Promise.all([
    listAdSlots(),
    listAllAdCreatives(),
    listAllAdBookings(),
    listAdClients(),
    getAllAdAnalytics(),
    listAllAdEvents(),
  ]);
  const card = "border border-ink/15 bg-card p-4";
  const field = "border border-ink/25 bg-paper px-2 py-1.5 text-[11px] text-ink";

  return (
    <div>
      <header>
        <p className="eyebrow">{b("▚ AD MANAGEMENT · বিজ্ঞাপন ব্যবস্থাপনা", "▚ AD MANAGEMENT")}</p>
        <h1 className="mt-2 font-serif-bn text-[30px] font-black text-ink md:text-[36px]">{title}</h1>
        <p className="mt-1 text-[12px] text-ink-soft">{b("প্ল্যাটফর্ম বিজ্ঞাপনের বুকিং, ক্লায়েন্ট, স্লট ও ডেলিভারি পরিচালনা করুন।", "Manage platform ad bookings, clients, slots and delivery.")}</p>
      </header>
      <AdsAdminNavigation active={section} />

      {section === "analytics" && (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {[
              ["১৪ দিনের ইম্প্রেশন", analytics.reduce((sum, day) => sum + day.impressions, 0)],
              ["১৪ দিনের ক্লিক", analytics.reduce((sum, day) => sum + day.clicks, 0)],
              ["CTR", `${analytics.reduce((sum, day) => sum + day.impressions, 0) ? (analytics.reduce((sum, day) => sum + day.clicks, 0) / analytics.reduce((sum, day) => sum + day.impressions, 0) * 100).toFixed(2) : "0.00"}%`],
            ].map(([label, value]) => (
              <div key={label} className={card}>
                <p className="font-mono-x text-[9px] tracking-wider text-ink-soft uppercase">{label}</p>
                <p className="mt-2 font-display text-[24px] font-bold text-ink">{value}</p>
              </div>
            ))}
          </div>
          <Panel title={b("দৈনিক ডেলিভারি · গত ১৪ দিন", "Daily delivery · last 14 days")}>
            <div className="space-y-2">
              {analytics.map((day) => {
                const max = Math.max(1, ...analytics.map((item) => item.impressions));
                return (
                  <div key={day.date} className="grid grid-cols-[90px_1fr_80px] items-center gap-3 text-[10px]">
                    <span className="font-mono-x text-ink-soft">{day.date}</span>
                    <div className="h-2 bg-ink/10">
                      <div className="h-full bg-alizarin" style={{ width: `${(day.impressions / max) * 100}%` }} />
                    </div>
                    <span className="text-right font-mono-x text-ink">{day.impressions.toLocaleString()} imp</span>
                  </div>
                );
              })}
            </div>
          </Panel>
        </>
      )}

      {section === "slots" && (
        <Panel title={b("স্লটের অবস্থা ও দৈনিক মূল্য", "Slot state and daily price")}>
          {!slots.length ? <Empty>{b("কোনো platform ad slot পাওয়া যায়নি।", "No platform ad slot found.")}</Empty> : (
            <div className="space-y-3">
              {slots.map((slot) => (
                <form key={slot.slotKey} action={saveAdSlotSettings} className={`${card} flex flex-wrap items-end justify-between gap-4`}>
                  <input type="hidden" name="slotKey" value={slot.slotKey} />
                  <div className="min-w-[180px] flex-1">
                    <p className="font-mono-x text-[10px] font-bold uppercase text-alizarin">{slot.slotKey}</p>
                    <p className="mt-1 font-serif-bn text-[14px] font-bold text-ink">{locale === "en" ? slot.nameEn : slot.name}</p>
                    {slot.description && <p className="mt-1 text-[10px] text-ink-soft">{slot.description}</p>}
                  </div>
                  <label className="grid gap-1 text-[10px] text-ink-soft">{b("বুকিং", "Bookings")}<select name="enabled" defaultValue={String(slot.enabled)} disabled={!canManage} className={field}>
                      <option value="true">{b("সক্রিয়", "Active")}</option><option value="false">{b("বন্ধ", "Off")}</option>
                    </select>
                  </label>
                  <label className="grid gap-1 text-[10px] text-ink-soft">{b("ডেলিভারি", "Delivery")}<select name="deliveryMode" defaultValue={slot.deliveryMode} disabled={!canManage} className={field}>
                      <option value="both">{b("প্ল্যাটফর্ম + HTML/Google", "Platform + HTML/Google")}</option>
                      <option value="platform">{b("শুধু বুক করা ক্লায়েন্ট বিজ্ঞাপন", "Booked client ads only")}</option>
                      <option value="house">{b("শুধু HTML/Google বিজ্ঞাপন", "HTML/Google ads only")}</option>
                    </select>
                  </label>
                  <label className="grid gap-1 text-[10px] text-ink-soft">{b("দৈনিক মূল্য (৳)", "Daily price (৳)")}<input name="dayRateBdt" type="number" min={0} max={100000000} step={1} required defaultValue={slot.dayRateBdt} disabled={!canManage} className={`${field} w-32`} />
                  </label>
                  {canManage && <button className="bg-ink px-3 py-2 text-[10px] font-bold text-on-accent hover:bg-alizarin">{b("সেটিং সংরক্ষণ", "Save setting")}</button>}
                </form>
              ))}
            </div>
          )}
          <p className="mt-4 text-[10px] leading-relaxed text-ink-soft">{b("একই প্লেসমেন্টে HTML/Google বিজ্ঞাপন ও ক্লায়েন্ট বুকিংয়ের ডেলিভারি বেছে নিন। বুক করা বিজ্ঞাপন শুধু অনুমোদিত বুকিংয়ের শুরুর ও শেষ সময়ের মধ্যে দেখা যায়; ‘প্ল্যাটফর্ম + HTML/Google’ নির্বাচন করলে দুটিই দেখাবে।", "Choose whether a placement delivers HTML/Google ads or client bookings. A booked ad shows only between the start and end time of an approved booking.")}</p>
        </Panel>
      )}

      {section === "bookings" && (
        <Panel title={`সব বুকিং · ${bookings.length}`}>
          {!bookings.length ? <Empty>{b("এখনো কোনো বুকিং অনুরোধ নেই।", "No booking request yet.")}</Empty> : (
            <div className="space-y-3">
              {bookings.map((booking) => {
                const client = clients.find((item) => item.id === booking.clientId);
                const creative = creatives.find((item) => item.id === booking.creativeId);
                return (
                  <article key={booking.id} className={`${card} flex flex-wrap items-center justify-between gap-4`}>
                    <div>
                      <p className="font-mono-x text-[10px] font-bold uppercase text-alizarin">{booking.slotKey} · {booking.status}</p>
                      <p className="mt-1 text-[12px] font-semibold text-ink">{client?.company || client?.name || "Client"} · {creative?.name || "Creative"}</p>
                      <p className="mt-1 text-[10px] text-ink-soft">{booking.startsAt.slice(0, 10)} — {booking.endsAt.slice(0, 10)} · {booking.days} দিন · ৳{booking.totalBdt.toLocaleString()}</p>
                    </div>
                    {canManage && booking.status !== "active" && booking.status !== "rejected" && (
                      <div className="flex gap-2">
                        {(["active", "rejected"] as const).map((status) => (
                          <form key={status} action={updateAdBookingStatus}>
                            <input type="hidden" name="bookingId" value={booking.id} />
                            <input type="hidden" name="status" value={status} />
                            <button className={`border px-3 py-2 text-[10px] font-bold ${status === "active" ? "border-lime/40 text-lime" : "border-alizarin/30 text-alizarin"}`}>
                              {status === "active" ? "অনুমোদন ও চালু" : "প্রত্যাখ্যান"}
                            </button>
                          </form>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </Panel>
      )}

      {section === "clients" && (
        <Panel title={`ক্লায়েন্ট অ্যাকাউন্ট · ${clients.length}`}>
          {!clients.length ? <Empty>{b("এখনো কোনো ক্লায়েন্ট নিবন্ধন করেনি।", "No client has registered yet.")}</Empty> : (
            <div className="space-y-3">
              {clients.map((client) => (
                <article key={client.id} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
                  <div>
                    <p className="font-serif-bn text-[14px] font-bold text-ink">{client.name}{client.company ? ` · ${client.company}` : ""}</p>
                    <p className="mt-1 text-[10px] text-ink-soft">{client.email} · {client.status} · যোগদান {client.createdAt.slice(0, 10)}</p>
                  </div>
                  {canManage && client.role === "client" && (
                    <form action={updateAdClientStatus} className="flex gap-2">
                      <input type="hidden" name="clientId" value={client.id} />
                      {client.status === "approved" ? (
                        <><input type="hidden" name="status" value="suspended" /><button className="border border-alizarin/30 px-3 py-2 text-[10px] font-bold text-alizarin">{b("স্থগিত করুন", "Suspend")}</button></>
                      ) : (
                        <><input type="hidden" name="status" value="approved" /><button className="border border-lime/40 px-3 py-2 text-[10px] font-bold text-lime">{b("অনুমোদন দিন", "Approve")}</button></>
                      )}
                    </form>
                  )}
                </article>
              ))}
            </div>
          )}
        </Panel>
      )}

      {section === "templates" && (
        <Panel title={`সংরক্ষিত creative template · ${new Set(creatives.map((item) => item.templateId)).size}`}>
          {creatives.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[...new Set(creatives.map((item) => item.templateId))].map((template) => (
                <div key={template} className={card}>
                  <p className="font-mono-x text-[11px] font-bold uppercase text-alizarin">{template}</p>
                  <p className="mt-2 text-[11px] text-ink-soft">{creatives.filter((item) => item.templateId === template).length} টি creative এই template ব্যবহার করছে।</p>
                </div>
              ))}
            </div>
          ) : <Empty>{b("কোনো creative template এখনও ব্যবহৃত হয়নি।", "No creative template has been used yet.")}</Empty>}
        </Panel>
      )}

      {(section === "studio" || section === "builder") && (
        <Panel title={section === "studio" ? "ক্রিয়েটিভ পরিচালনা" : "লেআউট ও creative কাঠামো"}>
          <p className="max-w-3xl text-[12px] leading-relaxed text-ink-soft">{b("ক্লায়েন্টের creative-গুলো তাদের নিজস্ব account-এ সংরক্ষিত থাকে। নিরাপদ client-scoped builder/studio থেকে client-দের creative তৈরি করতে বলুন; admin হিসেবে এখান থেকে preview ও template ব্যবহার পর্যালোচনা করুন।", "Clients' creatives stay in their own account. Ask clients to build creatives in the safe client-scoped builder/studio; the admin can")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/admin/ads/templates" className="border border-ink/20 px-3 py-2 text-[10px] font-bold text-ink">{b("টেমপ্লেট দেখুন", "View the template")}</Link>
            <Link href="/admin/ads/clients" className="border border-ink/20 px-3 py-2 text-[10px] font-bold text-ink">{b("ক্লায়েন্ট পরিচালনা", "Manage clients")}</Link>
            <Link href="/portal/login" className="bg-ink px-3 py-2 text-[10px] font-bold text-paper">{b("ক্লায়েন্ট পোর্টাল", "Client portal")}</Link>
          </div>
          {creatives.length > 0 && (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {creatives.slice(0, 8).map((creative) => (
                <div key={creative.id} className={card}>
                  <p className="text-[12px] font-bold text-ink">{creative.name}</p>
                  <p className="mt-1 font-mono-x text-[9px] uppercase text-ink-soft">{creative.templateId} · {creative.palette} · {creative.baseLang}</p>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}

      {section === "payments" && (
        <Panel title={b("পেমেন্ট ইন্টিগ্রেশন অবস্থা", "Payment integration status")}>
          <p className="text-[12px] leading-relaxed text-ink-soft">{b("এই deployment-এ কোনো payment gateway configured নেই। বুকিংয়ের মূল্য একটি request estimate; পেমেন্ট যাচাই না করে booking active করবেন না। HTML/Google ad configuration এবং platform billing আলাদা।", "No payment gateway is configured in this deployment. A booking price is a request estimate; do not activate a booking without verifying payment. HTML/Google")}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className={card}><p className="text-[10px] text-ink-soft">{b("বুকিং estimate", "Booking estimates")}</p><p className="mt-1 font-display text-[20px] font-bold text-ink">৳{bookings.reduce((sum, item) => sum + item.totalBdt, 0).toLocaleString()}</p></div>
            <div className={card}><p className="text-[10px] text-ink-soft">{b("অনুমোদন/পেমেন্ট অপেক্ষায়", "Awaiting approval/payment")}</p><p className="mt-1 font-display text-[20px] font-bold text-ink">{bookings.filter((item) => item.status === "draft").length}</p></div>
          </div>
        </Panel>
      )}

      {section === "activity" && (
        <Panel title={`সাম্প্রতিক delivery events · ${events.length}`}>
          {!events.length ? <Empty>{b("এখনো কোনো delivery event রেকর্ড হয়নি।", "No delivery event has been recorded yet.")}</Empty> : (
            <div className="divide-y divide-ink/10">
              {events.map((event) => (
                <div key={event.id} className="grid gap-1 py-3 text-[10px] sm:grid-cols-[1fr_120px_120px_160px] sm:items-center">
                  <span className="font-mono-x text-ink">{event.slotKey} · {event.bookingId || "booking unavailable"}</span>
                  <span className="font-bold uppercase text-alizarin">{event.kind}</span>
                  <span className="text-ink-soft">{event.device || "device unknown"}</span>
                  <time className="text-ink-soft">{event.createdAt.replace("T", " ").slice(0, 16)}</time>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
