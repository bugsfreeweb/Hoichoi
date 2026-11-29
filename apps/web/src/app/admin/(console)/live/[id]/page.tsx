import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Eye, Pin, PinOff, Radio, Trash2 } from "lucide-react";
import {
  getLiveEventAdmin,
  getLiveEventFeed,
  getSettings,
  parseAppConfig,
} from "@hoichoi/db";
import { LiveEventForm } from "@/components/admin/live/LiveEventForm";
import { LiveDeleteButton } from "@/components/admin/live/LiveDeleteButton";
import { bn, bnCompact, bnTime, clsx } from "@/lib/live-format";
import {
  answerLiveQuestion,
  approveCleanComments,
  changeLiveEventStatus,
  changePollStatus,
  createPollAction,
  deleteLiveUpdate,
  moderateComment,
  moderateQuestion,
  pinComment,
  pinLiveUpdate,
  publishLiveUpdate,
  saveScoreboardAction,
} from "../actions";
import { serverBi } from "@/lib/bi-server";

export const dynamic = "force-dynamic";

const UPDATE_KINDS = [
  ["update", "সাধারণ আপডেট"],
  ["key", "গুরুত্বপূর্ণ"],
  ["breaking", "ব্রেকিং"],
  ["quote", "উদ্ধৃতি"],
  ["stat", "ডেটা / পরিসংখ্যান"],
];

export default async function LiveEventControlPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { b } = await serverBi();
  const { id } = await params;
  const sp = await searchParams;
  const [data, settings] = await Promise.all([getLiveEventAdmin(id), getSettings()]);
  if (!data) notFound();
  const { event } = data;
  const config = parseAppConfig(settings.app_config_json);
  const feed = await getLiveEventFeed(event.slug, "", {
    refreshSeconds: config.live_events.refresh_seconds,
    floatingPlayer: config.live_events.floating_player,
  });
  const pendingComments = data.comments.filter((comment) => comment.status === "pending").length;
  const pendingQuestions = data.questions.filter((question) => question.status === "pending").length;
  const tab = typeof sp.tab === "string" && ["desk", "moderation", "polls", "data", "settings", "analytics"].includes(sp.tab) ? sp.tab : "desk";

  return (
    <div>
      <Link href="/admin/live" className="inline-flex items-center gap-1.5 font-mono-x text-[10px] tracking-[0.18em] text-ink-soft uppercase hover:text-ink">
        <ArrowLeft size={12} />{b("ყველა ইভেন্ট", "All events")}</Link>
      <header className="mt-4 flex flex-wrap items-start justify-between gap-4 border-b-2 border-ink pb-5">
        <div className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className={clsx("px-2.5 py-1 font-mono-x text-[10px] font-bold tracking-[0.18em] uppercase", event.status === "live" ? "bg-live text-white" : event.status === "scheduled" ? "bg-[#ffb454] text-[#1a140d]" : "bg-[#1a140d] text-white")}>
              {event.status === "live" ? "● LIVE" : event.status === "scheduled" ? "আসন্ন" : "শেষ"}
            </span>
            {event.status === "live" && <span className="inline-flex items-center gap-1 font-mono-x text-[11px] text-live"><Eye size={12} /> {bnCompact(feed?.viewers ?? 0)} এখন দেখছেন</span>}
            <span className="font-mono-x text-[10.5px] text-ink-soft">/{event.slug}</span>
          </div>
          <h1 className="mt-2 font-serif-bn text-[24px] leading-snug font-black text-ink md:text-[30px]">{event.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {event.status !== "live" ? (
            <form action={changeLiveEventStatus.bind(null, event.id, "live")}>
              <button type="submit" className="bg-live px-4 py-2.5 text-[12px] font-bold text-white">{b("● লাইভ শুরু করুন", "● Start the live")}</button>
            </form>
          ) : (
            <form action={changeLiveEventStatus.bind(null, event.id, "ended")}>
              <button type="submit" className="border border-ink/25 px-4 py-2.5 text-[12px] font-bold text-ink">{b("■ লাইভ শেষ করুন", "■ End the live")}</button>
            </form>
          )}
          <Link href={`/live/${event.slug}`} target="_blank" className="inline-flex items-center gap-1.5 border border-ink/20 px-4 py-2.5 text-[12px] font-bold text-ink hover:border-ink">{b("পাবলিক পাতা", "Public page")}<ArrowUpRight size={13} />
          </Link>
          <LiveDeleteButton id={event.id} />
        </div>
      </header>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ["এখনকার দর্শক", bnCompact(feed?.viewers ?? 0)],
          ["লাইভ আপডেট", bn(feed?.totals.updates ?? 0)],
          ["অনুমোদিত মন্তব্য", bn(feed?.totals.comments ?? 0)],
          ["রিঅ্যাকশন", bn(feed?.totals.reactions ?? 0)],
          ["পোল ভোট", bn(feed?.totals.votes ?? 0)],
        ].map(([label, value]) => (
          <div key={label} className="border border-ink/15 bg-card px-4 py-3">
            <p className="font-mono-x text-[9px] tracking-[0.15em] text-ink-soft uppercase">{label}</p>
            <p className="mt-1 font-display text-[22px] font-bold text-ink">{value}</p>
          </div>
        ))}
      </div>

      <nav className="no-scrollbar mt-6 flex gap-2 overflow-x-auto border-b border-ink/15 pb-3 font-mono-x text-[10px] tracking-[0.12em] uppercase">
        {([
          ["desk", "লাইভ ডেস্ক"],
          ["moderation", `মডারেশন (${bn(pendingComments + pendingQuestions)})`],
          ["polls", "পোল"],
          ["data", "স্কোর ও তথ্য"],
          ["settings", "সেটিংস"],
          ["analytics", "অ্যানালিটিক্স"],
        ] as const).map(([key, label]) => (
          <Link
            key={key}
            href={`/admin/live/${event.id}?tab=${key}`}
            className={`shrink-0 border-b-2 px-3 py-2 ${tab === key ? "border-ink text-ink" : "border-transparent text-ink-soft hover:text-ink"}`}
          >
            {label}
          </Link>
        ))}
      </nav>

      <div className={tab !== "settings" ? "hidden" : ""}>
      <section id="event-settings" className="mt-8 scroll-mt-20 border border-line bg-paper p-5 md:p-7">
        <p className="eyebrow">▚ EVENT SETTINGS</p>
        <h2 className="mt-1 mb-5 font-serif-bn text-[22px] font-black text-ink">{b("ইভেন্টের তথ্য ও থিম", "Event details and theme")}</h2>
        <LiveEventForm event={event} />
      </section>

      </div>
      <div className={tab !== "desk" ? "hidden" : ""}>
      <section id="updates" className="mt-10 scroll-mt-20 border border-line bg-paper p-5 md:p-7">
        <p className="eyebrow">▚ VERIFIED LIVE DESK</p>
        <h2 className="mt-1 font-serif-bn text-[22px] font-black text-ink">{b("লাইভ আপডেট", "Live updates")}</h2>
        <p className="mt-1 text-[12px] text-ink-soft">{b("নতুন তথ্য প্রকাশের আগে যাচাই করুন; প্রকাশের পর আপডেট পাবলিক পাতায় সঙ্গে সঙ্গে দেখা যাবে।", "Verify new information before publishing; once published, an update appears on the public page immediately.")}</p>
        <form action={publishLiveUpdate} className="mt-5 grid gap-3 border border-ink/15 bg-card p-4 md:grid-cols-2">
          <input type="hidden" name="eventId" value={event.id} />
          <label>
            <span className="field-label">{b("আপডেটের ধরন", "Update type")}</span>
            <select name="kind" className="field">{UPDATE_KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </label>
          <label>
            <span className="field-label">{b("সম্পাদকের নাম", "Editor's name")}</span>
            <input name="author" defaultValue="হৈচৈ ডেস্ক" className="field" />
          </label>
          <label className="md:col-span-2">
            <span className="field-label">{b("শিরোনাম", "Headline")}</span>
            <input name="title" maxLength={200} className="field" />
          </label>
          <label className="md:col-span-2">
            <span className="field-label">{b("যাচাইকৃত আপডেট *", "Verified update *")}</span>
            <textarea name="body" required minLength={2} maxLength={3000} rows={4} className="field" />
          </label>
          <label className="md:col-span-2">
            <span className="field-label">{b("ছবি / মিডিয়া URL (ঐচ্ছিক)", "Image / media URL (optional)")}</span>
            <input name="mediaUrl" type="url" className="field font-mono-x !text-[11px]" />
          </label>
          <div className="md:col-span-2"><button className="bg-alizarin px-4 py-2.5 text-[12px] font-bold text-on-accent">{b("আপডেট প্রকাশ করুন →", "Publish the update →")}</button></div>
        </form>
        <div className="mt-5 divide-y divide-ink/10">
          {data.updates.length ? data.updates.map((update) => (
            <article key={update.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-mono-x text-[9px] tracking-[0.12em] text-ink-soft uppercase">
                  <span className={clsx("px-1.5 py-0.5", update.kind === "breaking" ? "bg-live text-white" : update.kind === "key" ? "bg-lime text-paper" : "border border-ink/20")}>{update.kind}</span>
                  {bnTime(update.createdAt)} · {update.author}
                  {update.pinned && <span className="text-alizarin">{b("পিন করা", "Pinned")}</span>}
                </p>
                {update.title && <h3 className="mt-1 font-serif-bn text-[16px] font-bold text-ink">{update.title}</h3>}
                <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-soft">{update.body}</p>
                {update.mediaUrl && <a href={update.mediaUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block break-all text-[11px] text-alizarin underline">{b("মিডিয়া লিংক", "Media link")}</a>}
              </div>
              <div className="flex shrink-0 gap-2">
                <form action={pinLiveUpdate.bind(null, update.id, event.id, !update.pinned)}>
                  <button title={update.pinned ? "পিন সরান" : "পিন করুন"} className="border border-ink/20 p-2 text-ink-soft hover:text-ink">{update.pinned ? <PinOff size={13} /> : <Pin size={13} />}</button>
                </form>
                <form action={deleteLiveUpdate.bind(null, update.id, event.id)}>
                  <button title={b("আপডেট মুছুন", "Delete the update")} className="border border-alizarin/30 p-2 text-alizarin hover:bg-alizarin hover:text-on-accent"><Trash2 size={13} /></button>
                </form>
              </div>
            </article>
          )) : <p className="py-6 text-center text-[12.5px] text-ink-soft">{b("এখনো কোনো লাইভ আপডেট প্রকাশিত হয়নি।", "No live update has been published yet.")}</p>}
        </div>
      </section>

      </div>
      <div className={tab !== "data" ? "hidden" : ""}>
      <section id="scoreboard" className="mt-10 scroll-mt-20 border border-line bg-paper p-5 md:p-7">
        <p className="eyebrow">▚ REAL-TIME DATA</p>
        <h2 className="mt-1 font-serif-bn text-[22px] font-black text-ink">{b("স্কোরবোর্ড ও গুরুত্বপূর্ণ তথ্য", "Scoreboard and key facts")}</h2>
        <p className="mt-1 text-[12px] text-ink-soft">{b("শুধু যাচাইকৃত ফল/পরিসংখ্যান লিখুন। প্রতিটি আইটেমের লাইন: লেবেল | সংখ্যা | #রং | বর্ণনা | প্রদর্শিত মান।", "Enter only verified results/figures. Each line: label | number | #colour | description | displayed value.")}</p>
        <form action={saveScoreboardAction} className="mt-5 grid gap-4 md:grid-cols-2">
          <input type="hidden" name="eventId" value={event.id} />
          <label>
            <span className="field-label">{b("স্কোরবোর্ডের ধরন", "Scoreboard type")}</span>
            <select name="scoreKind" defaultValue={event.scoreboard?.kind ?? "metrics"} className="field">
              <option value="match">{b("খেলা / মুখোমুখি", "Match / head to head")}</option>
              <option value="election">{b("নির্বাচনী ফল", "Election results")}</option>
              <option value="metrics">{b("পরিসংখ্যান", "Statistics")}</option>
            </select>
          </label>
          <label>
            <span className="field-label">{b("শিরোনাম", "Headline")}</span>
            <input name="scoreTitle" defaultValue={event.scoreboard?.title ?? ""} className="field" />
          </label>
          <label>
            <span className="field-label">{b("নোট", "Note")}</span>
            <input name="scoreNote" defaultValue={event.scoreboard?.note ?? ""} className="field" />
          </label>
          <label>
            <span className="field-label">{b("অগ্রগতি (ঐচ্ছিক, ০–১০০)", "Progress (optional, 0–100)")}</span>
            <input name="progress" type="number" min={0} max={100} defaultValue={event.scoreboard?.progress ?? ""} className="field" />
          </label>
          <label className="md:col-span-2">
            <span className="field-label">{b("ডেটা আইটেম", "Data items")}</span>
            <textarea
              name="items"
              rows={4}
              defaultValue={(event.scoreboard?.items ?? []).map((item) => `${item.label} | ${item.value} | ${item.color ?? ""} | ${item.sub ?? ""} | ${item.display ?? ""}`).join("\n")}
              className="field font-mono-x !text-[11px]"
            />
          </label>
          <label className="md:col-span-2">
            <span className="field-label">{b("এক নজরে গুরুত্বপূর্ণ তথ্য (প্রতি লাইনে একটি)", "Key figures at a glance (one per line)")}</span>
            <textarea name="keyPoints" rows={4} defaultValue={event.keyPoints.join("\n")} className="field" />
          </label>
          <div className="md:col-span-2"><button className="bg-ink px-4 py-2.5 text-[12px] font-bold text-paper">{b("স্কোর ও তথ্য সংরক্ষণ করুন", "Save score and figures")}</button></div>
        </form>
      </section>

      </div>
      <div className={tab !== "polls" ? "hidden" : ""}>
      <section id="polls" className="mt-10 scroll-mt-20 border border-line bg-paper p-5 md:p-7">
        <p className="eyebrow">▚ READER POLL</p>
        <h2 className="mt-1 font-serif-bn text-[22px] font-black text-ink">{b("লাইভ পোল", "Live polls")}</h2>
        {event.pollsEnabled ? (
          <>
            <form action={createPollAction} className="mt-5 grid gap-3 border border-ink/15 bg-card p-4">
              <input type="hidden" name="eventId" value={event.id} />
              <label>
                <span className="field-label">{b("প্রশ্ন", "Question")}</span>
                <input name="question" required minLength={3} maxLength={300} className="field" />
              </label>
              <label>
                <span className="field-label">{b("অপশন (প্রতি লাইনে একটি, ২–১২টি)", "Options (one per line, 2–12)")}</span>
                <textarea name="options" required rows={3} className="field" />
              </label>
              <button className="w-fit bg-ink px-4 py-2.5 text-[12px] font-bold text-paper">{b("পোল তৈরি করুন", "Create the poll")}</button>
            </form>
            <div className="mt-5 space-y-3">
              {data.polls.length ? data.polls.map((poll) => (
                <article key={poll.id} className="border border-ink/15 bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-serif-bn text-[15px] font-bold text-ink">{poll.question}</p>
                      <p className="mt-1 font-mono-x text-[9px] text-ink-soft uppercase">{poll.status} · {bnTime(poll.createdAt)}</p>
                      <ul className="mt-2 space-y-2 text-[12px] text-ink-soft">
                      {poll.options.map((option) => {
                        const percent = poll.total > 0 ? Math.round((option.votes / poll.total) * 100) : 0;
                        return (
                          <li key={option.id}>
                            <div className="flex items-center justify-between gap-2">
                              <span>• {option.label}</span>
                              <span className="font-mono-x text-[10px] text-ink-soft">{option.votes} · {percent}%</span>
                            </div>
                            <div className="mt-1 h-1.5 overflow-hidden bg-ink/10">
                              <div className="h-full bg-alizarin" style={{ width: `${percent}%` }} />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="mt-2 font-mono-x text-[9px] text-ink-soft uppercase">মোট ভোট: {poll.total}</p>
                    </div>
                    <form action={changePollStatus.bind(null, poll.id, event.id, poll.status === "open" ? "closed" : "open")}>
                      <button className="border border-ink/25 px-3 py-2 text-[11px] font-bold text-ink">{poll.status === "open" ? "পোল বন্ধ করুন" : "পোল আবার খুলুন"}</button>
                    </form>
                  </div>
                </article>
              )) : <p className="text-[12px] text-ink-soft">{b("এখনো কোনো পোল তৈরি করা হয়নি।", "No poll has been created yet.")}</p>}
            </div>
          </>
        ) : <p className="mt-3 text-[12px] text-ink-soft">{b("এই ইভেন্টে পোল বন্ধ রাখা হয়েছে।", "Polls are closed on this event.")}</p>}
      </section>

      </div>
      <div className={tab !== "moderation" ? "hidden" : ""}>
      <section id="moderation" className="mt-10 scroll-mt-20 border border-line bg-paper p-5 md:p-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">▚ READER MODERATION</p>
            <h2 className="mt-1 font-serif-bn text-[22px] font-black text-ink">{b("মন্তব্য ও প্রশ্নোত্তর", "Comments and Q&A")}</h2>
            <p className="mt-1 text-[11.5px] text-ink-soft">অপেক্ষমাণ মন্তব্য: {bn(pendingComments)} · প্রশ্ন: {bn(pendingQuestions)}</p>
          </div>
          {pendingComments > 0 && (
            <form action={approveCleanComments.bind(null, event.id)}>
              <button className="border border-lime/50 bg-lime/10 px-3 py-2 text-[11px] font-bold text-ink">{b("পরিষ্কার মন্তব্যগুলো অনুমোদন", "Approve the clean comments")}</button>
            </form>
          )}
        </div>

        <div className="mt-5 grid gap-8 xl:grid-cols-2">
          <div>
            <h3 className="border-b border-ink/15 pb-2 font-serif-bn text-[16px] font-bold text-ink">{b("মন্তব্য", "Comment")}</h3>
            <div className="divide-y divide-ink/10">
              {data.comments.length ? data.comments.map((comment) => (
                <article key={comment.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2 font-mono-x text-[9px] text-ink-soft">
                    <b className="font-sans text-[12px] text-ink">{comment.name}</b>
                    <span>{bnTime(comment.createdAt)}</span>
                    <span className={clsx("px-1.5 py-0.5 uppercase", comment.status === "approved" ? "bg-lime/15 text-ink" : comment.status === "pending" ? "bg-amberx/15 text-amberx" : "bg-alizarin/10 text-alizarin")}>{comment.status}</span>
                    {comment.pinned && <Pin size={11} className="text-alizarin" />}
                  </div>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">{comment.body}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {comment.status !== "approved" && <form action={moderateComment.bind(null, comment.id, event.id, "approved")}><button className="border border-lime/40 px-2 py-1 text-[10px] font-bold text-ink">{b("অনুমোদন", "Approve")}</button></form>}
                    {comment.status !== "rejected" && <form action={moderateComment.bind(null, comment.id, event.id, "rejected")}><button className="border border-alizarin/30 px-2 py-1 text-[10px] font-bold text-alizarin">{b("প্রত্যাখ্যান", "Reject")}</button></form>}
                    {comment.status === "approved" && <form action={pinComment.bind(null, comment.id, event.id, !comment.pinned)}><button className="border border-ink/20 px-2 py-1 text-[10px] font-bold text-ink">{comment.pinned ? "পিন সরান" : "পিন করুন"}</button></form>}
                  </div>
                </article>
              )) : <p className="py-4 text-[12px] text-ink-soft">{b("এখনো কোনো পাঠক মন্তব্য করেননি।", "No reader has commented yet.")}</p>}
            </div>
          </div>
          <div>
            <h3 className="border-b border-ink/15 pb-2 font-serif-bn text-[16px] font-bold text-ink">{b("পাঠকের প্রশ্ন", "Reader questions")}</h3>
            <div className="divide-y divide-ink/10">
              {data.questions.length ? data.questions.map((question) => (
                <article key={question.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2 font-mono-x text-[9px] text-ink-soft">
                    <b className="font-sans text-[12px] text-ink">{question.name}</b>
                    <span>{bnTime(question.createdAt)}</span>
                    <span className="uppercase">{question.status}</span>
                    <span>↑ {bn(question.upvotes)}</span>
                  </div>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-ink">{question.body}</p>
                  {question.answer && <p className="mt-1 border-l-2 border-lime pl-2 text-[12px] text-ink-soft">উত্তর: {question.answer}</p>}
                  {question.status === "pending" && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <form action={moderateQuestion.bind(null, question.id, event.id, "approved")}><button className="border border-lime/40 px-2 py-1 text-[10px] font-bold text-ink">{b("অনুমোদন", "Approve")}</button></form>
                      <form action={moderateQuestion.bind(null, question.id, event.id, "hidden")}><button className="border border-alizarin/30 px-2 py-1 text-[10px] font-bold text-alizarin">{b("লুকান", "Hide")}</button></form>
                    </div>
                  )}
                  {question.status === "approved" && (
                    <form action={answerLiveQuestion} className="mt-2 flex gap-2">
                      <input type="hidden" name="eventId" value={event.id} />
                      <input type="hidden" name="questionId" value={question.id} />
                      <input name="answer" required minLength={2} maxLength={1000} defaultValue={question.answer} className="field !py-1.5 !text-[11px]" placeholder={b("সম্পাদকের যাচাইকৃত উত্তর", "The editor's verified answer")} />
                      <button className="shrink-0 bg-ink px-3 py-1.5 text-[10px] font-bold text-paper">{b("উত্তর দিন", "Answer")}</button>
                    </form>
                  )}
                </article>
              )) : <p className="py-4 text-[12px] text-ink-soft">{b("এখনো কোনো পাঠক প্রশ্ন করেননি।", "No reader has asked a question yet.")}</p>}
            </div>
          </div>
        </div>
      </section>
      </div>
      <div className={tab !== "analytics" ? "hidden" : ""}>
        <section id="analytics" className="mt-10 scroll-mt-20 border border-line bg-paper p-5 md:p-7">
          <p className="eyebrow">▚ ANALYTICS</p>
          <h2 className="mt-1 font-serif-bn text-[22px] font-black text-ink">{b("ইভেন্ট অ্যানালিটিক্স", "Event analytics")}</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ["এখনকার দর্শক", bnCompact(feed?.viewers ?? 0)],
              ["লাইভ আপডেট", bn(feed?.totals.updates ?? 0)],
              ["অনুমোদিত মন্তব্য", bn(feed?.totals.comments ?? 0)],
              ["রিঅ্যাকশন", bn(feed?.totals.reactions ?? 0)],
              ["পোল ভোট", bn(feed?.totals.votes ?? 0)],
            ].map(([label, value]) => (
              <div key={label} className="border border-ink/15 bg-card px-4 py-3">
                <p className="font-mono-x text-[9px] tracking-[0.15em] text-ink-soft uppercase">{label}</p>
                <p className="mt-1 font-display text-[22px] font-bold text-ink">{value}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[12px] text-ink-soft">{b("বিস্তারিত সময়-ভিত্তিক চার্ট ও ট্রাফিক সোর্স পরবর্তী সংস্করণে যোগ করা হবে।", "Detailed time-based charts and traffic sources arrive in the next version.")}</p>
        </section>
      </div>
    </div>
  );
}