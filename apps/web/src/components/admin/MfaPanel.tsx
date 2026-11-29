"use client";

import { useCallback, useEffect, useState } from "react";
import { useAdminAction } from "@/lib/admin-api";
import { useBi } from "@/components/i18n/LocaleProvider";

/**
 * Second factor, managed by the account that owns it.
 *
 * Three states, three screens: off (with the option to turn it on), enrolling
 * (secret shown once + a live code to prove the app is set up), and on (with a
 * ten-character recovery code stash that is shown exactly once). Every action
 * targets the caller's own account — there is intentionally no email field.
 */
export function MfaPanel() {
  const b = useBi();
  const [state, setState] = useState<{
    enabled: boolean;
    confirmedAt: string | null;
    recoveryCodesRemaining: number;
  } | null>(null);

  const [enrolling, setEnrolling] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const action = useAdminAction();

  const refresh = useCallback(async () => {
    const res = await fetch("/api/admin/mfa", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { enabled: boolean; confirmedAt: string | null; recoveryCodesRemaining: number };
      setState({ enabled: json.enabled, confirmedAt: json.confirmedAt, recoveryCodesRemaining: json.recoveryCodesRemaining });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function begin(): Promise<void> {
    setError(null);
    const res = await action<{ ok?: boolean; secret?: string; uri?: string; error?: string }>({
      path: "/api/admin/mfa",
      busy: "দুই-ধাপ যাচাইয়ের সেটআপ শুরু হচ্ছে…",
      init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "begin" }) },
      success: "সেটআপ শুরু হয়েছে",
      detail: "সিক্রেটটি একবারই দেখানো হচ্ছে — এখনই অ্যাপে দিন।",
    });
    if (res?.secret && res.uri) setEnrolling({ secret: res.secret, uri: res.uri });
  }

  async function confirm(): Promise<void> {
    setError(null);
    const res = await action<{ ok?: boolean; recoveryCodes?: string[]; error?: string }>({
      path: "/api/admin/mfa",
      busy: "কোড যাচাই হচ্ছে…",
      init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "confirm", code }) },
      success: "দুই-ধাপ যাচাই চালু হয়েছে",
      detail: "রিকভারি কোডগুলো নিচে — একবার দেখানো হয়, পরে দেখা যাবে না।",
    });
    if (res?.recoveryCodes) {
      setRecoveryCodes(res.recoveryCodes);
      setEnrolling(null);
      setCode("");
    }
    void refresh();
  }

  async function disable(): Promise<void> {
    setError(null);
    if (code.trim() === "") {
      setError("বন্ধ করতে একটি বর্তমান কোড দিন।");
      return;
    }
    const res = await action<{ ok?: boolean; error?: string }>({
      path: "/api/admin/mfa",
      busy: "দুই-ধাপ যাচাই বন্ধ হচ্ছে…",
      init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "disable", code }) },
      success: "দুই-ধাপ যাচাই বন্ধ হয়েছে",
    });
    if (res) {
      setCode("");
      void refresh();
    }
  }

  return (
    <div className="border border-ink/20 bg-paper-deep p-4">
      <p className="font-mono-x text-[10px] tracking-[0.18em] text-ink-soft uppercase">2FA · Authenticator app</p>

      {state?.enabled ? (
        <div className="mt-3">
          <p className="font-sans-bn text-[15px] font-bold text-ink">{b("দুই-ধাপ যাচাই চালু আছে ✓", "Two-step verification is on ✓")}</p>
          <p className="mt-1 text-[12.5px] text-ink-soft">
            লগইনে এখন কোড লাগবেই। {state.confirmedAt ? `চালু হয়েছে ${new Date(state.confirmedAt).toLocaleString("bn-BD")}` : ""}
            {state.recoveryCodesRemaining > 0
              ? ` · ${state.recoveryCodesRemaining}টি রিকভারি কোড বাকি`
              : " · কোনো রিকভারি কোড বাকি নেই"}
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="font-mono-x text-[10px] tracking-[0.16em] text-ink-soft uppercase">{b("বর্তমান কোড", "Current code")}</span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={8}
                className="mt-1 w-40 border border-ink/25 bg-paper px-3 py-2 font-mono-x text-[14px] tracking-[0.2em] text-ink"
                aria-label={b("দুই-ধাপ কোড", "Two-step code")}
              />
            </label>
            <button
              type="button"
              onClick={() => void disable()}
              className="border border-alizarin px-3 py-2 text-[12px] font-bold text-alizarin transition hover:bg-alizarin hover:text-on-accent disabled:opacity-40"
            >{b("বন্ধ করুন", "Turn off")}</button>
          </div>
        </div>
      ) : enrolling ? (
        <div className="mt-3">
          <p className="font-sans-bn text-[15px] font-bold text-ink">{b("অথেন্টিকেটর অ্যাপে যোগ করুন", "Add it in an authenticator app")}</p>
          <p className="mt-1 text-[12px] text-ink-soft">{b("Google Authenticator বা সমতুল্য অ্যাপে নিচের কোডটি দিন (QR স্ক্যান করার বিকল্প — অ্যাপটি otpauth:// লিংক স্ক্যান করতে পারে)। সিক্রেটটি কেবল এবারই দেখানো হবে।", "Enter the code below in Google Authenticator or an equivalent app (an alternative to scanning a QR — the app can scan the otpauth:// link). The secret is shown only this once.")}</p>
          <p className="mt-3 select-all break-all border border-ink/25 bg-paper px-3 py-2 font-mono-x text-[13px] text-ink">
            {enrolling.secret}
          </p>
          <details className="mt-2">
            <summary className="cursor-pointer text-[12px] font-bold text-ink-soft hover:text-ink">{b("otpauth লিংক", "otpauth link")}</summary>
            <p className="mt-1 select-all break-all font-mono-x text-[11px] text-ink-soft">{enrolling.uri}</p>
          </details>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="font-mono-x text-[10px] tracking-[0.16em] text-ink-soft uppercase">{b("অ্যাপ থেকে ৬ অক্ষরের কোড", "The 6-character code from the app")}</span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={8}
                className="mt-1 w-40 border border-ink/25 bg-paper px-3 py-2 font-mono-x text-[14px] tracking-[0.2em] text-ink"
                aria-label={b("নিশ্চিতকরণ কোড", "Confirmation code")}
              />
            </label>
            <button
              type="button"
              disabled={code.trim().length < 6}
              onClick={() => void confirm()}
              className="border border-ink/40 px-3 py-2 text-[12px] font-bold text-ink transition hover:bg-lime disabled:opacity-40"
            >{b("নিশ্চিত করুন", "Confirm")}</button>
            <button
              type="button"
              onClick={() => setEnrolling(null)}
              className="px-3 py-2 text-[12px] font-bold text-ink-soft hover:text-ink"
            >{b("বাতিল", "Cancel")}</button>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <p className="font-sans-bn text-[15px] font-bold text-ink">{b("দুই-ধাপ যাচাই বন্ধ", "Two-step verification off")}</p>
          <p className="mt-1 text-[12.5px] text-ink-soft">{b("চালু করলে লগইনে এক-বারের কোডের পাশে অ্যাপের ৬ অক্ষরের কোডও লাগবে। কনসোলে যত বেশি ক্ষমতা, তার সুরক্ষাও তত বেশি হওয়া উচিত।", "Turning it on means login asks for the app's 6-character code alongside the one-time code. The more power a console holds, the better it should be protected.")}</p>
          <button
            type="button"
            onClick={() => void begin()}
            className="mt-3 border border-ink/40 px-4 py-2 text-[12.5px] font-bold text-ink transition hover:bg-lime"
          >{b("চালু করুন", "Turn on")}</button>
        </div>
      )}

      {recoveryCodes && (
        <div className="mt-4 border border-amberx/40 bg-amberx/10 p-3">
          <p className="font-mono-x text-[10px] tracking-[0.18em] text-ink-soft uppercase">{b("রিকভারি কোড — একবারই", "Recovery codes — only once")}</p>
          <p className="mt-1 text-[12px] text-ink-soft">{b("ফোন হারালে এই কোডগুলো দিয়ে ঢুকতে পারবেন। এগুলো আর কোথাও দেখা যাবে না — এখনই কোথাও লিখে রাখুন।", "If you lose your phone you can get in with these codes. They will not be shown again anywhere — write them down now.")}</p>
          <pre className="mt-2 grid grid-cols-2 gap-1 font-mono-x text-[12px] text-ink sm:grid-cols-4">
            {recoveryCodes.map((c) => (
              <span key={c}>{c}</span>
            ))}
          </pre>
          <button
            type="button"
            onClick={() => setRecoveryCodes(null)}
            className="mt-2 text-[12px] font-bold text-alizarin underline underline-offset-2 hover:text-ink"
          >{b("বুঝেছি, মুছে দিন", "I understand, clear them")}</button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 border border-alizarin bg-alizarin/10 px-3 py-2 text-[12px] font-bold text-ink">
          ✕ {error}
        </p>
      )}
    </div>
  );
}