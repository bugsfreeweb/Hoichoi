"use client";

import { useState } from "react";
import type { MediaStorageAdapterConfig, MediaStorageConfig, MediaStorageMode } from "@hoichoi/shared-types";
import { Field, Section, Segmented, TextInput, ToggleRow } from "./ui";
import { useBi } from "@/components/i18n/LocaleProvider";

const DEFAULT_CONFIG: MediaStorageConfig = {
  adapters: [],
  mode: "failover",
  purge_local_after_upload: false,
  retention_months: 1,
  cleanup_enabled: false,
};

function effectiveCdnBase(adapter: MediaStorageAdapterConfig): string {
  const custom = adapter.cdnBase?.trim();
  if (custom) return custom;
  const repo = adapter.repo?.trim();
  if (!repo) return "";
  return `https://cdn.jsdelivr.net/gh/${repo}@${adapter.branch?.trim() || "main"}`;
}

export function MediaStorageSection({
  initialJson,
  onSave,
}: {
  initialJson?: string | null;
  onSave: (jsonStr: string) => Promise<void>;
}) {
  const [cfg, setCfg] = useState<MediaStorageConfig>(() => {
    if (!initialJson) return DEFAULT_CONFIG;
    try {
      const parsed = JSON.parse(initialJson) as MediaStorageConfig;
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        adapters: Array.isArray(parsed.adapters) ? parsed.adapters : [],
      };
    } catch {
      return DEFAULT_CONFIG;
    }
  });

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const b = useBi();

  const updateAdapter = (index: number, patch: Partial<MediaStorageAdapterConfig>) => {
    setCfg((prev) => {
      const nextAdapters = [...prev.adapters];
      nextAdapters[index] = { ...nextAdapters[index]!, ...patch };
      return { ...prev, adapters: nextAdapters };
    });
  };

  const addGithubRepo = () => {
    setCfg((prev) => ({
      ...prev,
      adapters: [
        ...prev.adapters,
        {
          kind: "github",
          label: `GitHub media repo ${prev.adapters.length + 1}`,
          repo: "",
          branch: "main",
          mediaPath: "media/",
          enabled: true,
        },
      ],
    }));
  };

  const removeAdapter = (index: number) => {
    setCfg((prev) => ({
      ...prev,
      adapters: prev.adapters.filter((_, i) => i !== index),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      await onSave(JSON.stringify(cfg));
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Section
        title={b("মাল্টি-রিপোজিটরি মিডিয়া স্টোরেজ পলিসি", "Multi-repository media storage policy")}
        kicker="MEDIA STORAGE & CDN DECOUPLING"
        hint={b(
          "আপনার অ্যাপের মিডিয়া ফাইলগুলোকে অ্যাপ রিপো থেকে সম্পূর্ণ আলাদা করে এক বা একাধিক ডেডিকেটেড পাবলিক GitHub রিপোজিটরিতে সংরক্ষণ করুন। রিপো নাম শুধু এখানেই কনফিগার হবে — অ্যাপ রিপোতে কোনো ফলব্যাক হয় না।",
          "Keep the app's media completely out of the app repository, in one or more dedicated public GitHub repositories. Repositories are configured only here — there is no fallback to the app repo.",
        )}
      >
        <Field
          label={b("ডিস্ট্রিবিউশন মোড (DISTRIBUTION MODE)", "DISTRIBUTION MODE")}
          hint={b(
            "একাধিক স্টোরেজ রিপোজিটরিতে মিডিয়া কীভাবে ফাইল বন্টন করা হবে তা চয়ন করুন।",
            "Choose how media files are spread across multiple storage repositories.",
          )}
        >
          <Segmented<MediaStorageMode>
            value={cfg.mode ?? "failover"}
            options={[
              { value: "failover", label: b("Failover (ব্যাকআপ চেইন)", "Failover (backup chain)") },
              { value: "shard", label: b("Shard (রিপো জুড়ে সমবন্টন)", "Shard (spread across repos)") },
              { value: "mirror", label: b("Mirror (সব রিপোতে হুবহু কপি)", "Mirror (identical copy in every repo)") },
            ]}
            onChange={(m) => setCfg((prev) => ({ ...prev, mode: m }))}
          />
        </Field>

        <div className="space-y-4 pt-2">
          <div className="flex items-center justify-between">
            <h4 className="font-sans-bn text-[14px] font-bold text-ink">
              {b(`কনফিগার করা মিডিয়া রিপোজিটরি ও অবজেক্ট স্টোর (${cfg.adapters.length})`, `Configured media repositories and object stores (${cfg.adapters.length})`)}
            </h4>
            <button
              type="button"
              onClick={addGithubRepo}
              className="rounded border border-ink/30 bg-paper px-3 py-1 text-[12px] font-bold text-ink hover:bg-ink hover:text-paper"
            >
              {b("+ নতুন GitHub মিডিয়া রিপো যোগ করুন", "+ Add a GitHub media repository")}
            </button>
          </div>

          {cfg.adapters.length === 0 && (
            <div className="rounded-lg border border-dashed border-ink/25 bg-paper-deep/40 p-5 text-[12.5px] text-ink-soft">
              {b(
                "এখনো কোনো মিডিয়া রিপো কনফিগার করা হয়নি। উপরের বোতাম দিয়ে একটি GitHub মিডিয়া রিপো যোগ করুন। কনফিগার না করা পর্যন্ত মিডিয়া শুধু লোকাল ডিস্কে থাকবে।",
                "No media repository is configured yet. Use the button above to add one. Until then media stays on the local disk only.",
              )}
            </div>
          )}

          {cfg.adapters.map((ad, idx) => (
            <div key={idx} className="space-y-3 rounded-lg border border-ink/20 bg-paper p-4">
              <div className="flex items-center justify-between gap-2 border-b border-ink/10 pb-2">
                <span className="font-mono-x text-[11px] font-bold uppercase text-alizarin">
                  #{idx + 1} {ad.kind === "github" ? "GitHub Media Repository" : `S3 (${ad.provider})`}
                </span>
                <div className="flex items-center gap-2">
                  <ToggleRow
                    on={ad.enabled}
                    onChange={(v) => updateAdapter(idx, { enabled: v })}
                    label={ad.enabled ? b("সক্রিয়", "Active") : b("নিষ্ক্রিয়", "Inactive")}
                  />
                  <button
                    type="button"
                    onClick={() => removeAdapter(idx)}
                    className="text-[11px] font-bold text-rose-600 hover:underline"
                  >
                    {b("মুছে ফেলুন", "Remove")}
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={b("লেবেল (LABEL)", "LABEL")}>
                  <TextInput
                    value={ad.label}
                    onChange={(e) => updateAdapter(idx, { label: e.target.value })}
                  />
                </Field>

                {ad.kind === "github" && (
                  <Field label={b("GitHub রিপোজিটরি (OWNER/REPO)", "GitHub repository (OWNER/REPO)")}>
                    <TextInput
                      value={ad.repo ?? ""}
                      placeholder="owner/media-repo"
                      onChange={(e) => updateAdapter(idx, { repo: e.target.value.trim() })}
                    />
                  </Field>
                )}

                {ad.kind === "github" && (
                  <Field label={b("ব্রাঞ্চ (BRANCH)", "BRANCH")}>
                    <TextInput
                      value={ad.branch ?? "main"}
                      onChange={(e) => updateAdapter(idx, { branch: e.target.value })}
                    />
                  </Field>
                )}

                {ad.kind === "github" && (
                  <Field label={b("রিপো পাথ (MEDIA PATH)", "MEDIA PATH")}>
                    <TextInput
                      value={ad.mediaPath ?? "media/"}
                      onChange={(e) => updateAdapter(idx, { mediaPath: e.target.value })}
                    />
                  </Field>
                )}

                {ad.kind === "github" && (
                  <Field label={b("CDN Base URL (ঐচ্ছিক কাস্টম সিডিএন)", "CDN base URL (optional custom CDN)")}>
                    <TextInput
                      value={ad.cdnBase ?? ""}
                      placeholder="https://cdn.jsdelivr.net/gh/owner/repo@main"
                      onChange={(e) => updateAdapter(idx, { cdnBase: e.target.value })}
                    />
                    <p className="mt-1 break-all font-mono-x text-[10px] text-ink-soft">
                      {b("কার্যকর CDN:", "Effective CDN:")} {effectiveCdnBase(ad) || b("repo নির্বাচন করলে স্বয়ংক্রিয়ভাবে তৈরি হবে", "built automatically once a repository is chosen")}
                    </p>
                  </Field>
                )}
              </div>

              {ad.kind === "github" && !(ad.repo ?? "").trim() && (
                <p className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-800">
                  {b(
                    "⚠ রিপো নাম খালি — এই অ্যাডাপ্টার আপলোডে অংশ নেবে না। মিডিয়া অ্যাপ রিপোতে ফলব্যাক করবে না।",
                    "⚠ Repository name is empty — this adapter will not take part in uploads, and media will not fall back to the app repo.",
                  )}
                </p>
              )}
            </div>
          ))}
        </div>

        <div className="space-y-3 border-t border-ink/10 pt-4">
          <ToggleRow
            on={cfg.purge_local_after_upload}
            onChange={(v) => setCfg((prev) => ({ ...prev, purge_local_after_upload: v }))}
            label={b(
              "রিমোট আপলোডের পর লোকাল কপি মুছে ফেলুন (Purge local disk copy)",
              "Delete the local copy after a remote upload",
            )}
            hint={b(
              "সফলভাবে GitHub/S3 তে ফাইল ওঠার পর লোকাল ডিস্কের জায়গা খালি করতে সাহায্য করবে।",
              "Frees local disk space once a file has been uploaded to GitHub/S3 successfully.",
            )}
          />

          <ToggleRow
            on={cfg.cleanup_enabled}
            onChange={(v) => setCfg((prev) => ({ ...prev, cleanup_enabled: v }))}
            label={b(
              "মাসে একবার পুরোনো মিডিয়া মোটামুটি পরিচ্ছন্নকরণ (Scheduled Remote Cleanup)",
              "Scheduled remote cleanup of old media (monthly)",
            )}
            hint={b(
              "কনফিগার করা মাসের চেয়ে পুরোনো ফাইল স্বয়ংক্রিয়ভাবে মুছে যাবে।",
              "Files older than the configured number of months are deleted automatically.",
            )}
          />
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="rounded border border-ink bg-ink px-5 py-2 text-[13px] font-bold text-on-accent transition hover:bg-alizarin disabled:opacity-50"
          >
            {saving
              ? b("সংরক্ষণ হচ্ছে...", "Saving...")
              : saved
                ? b("✓ সংরক্ষিত হয়েছে", "✓ Saved")
                : b("মিডিয়া কনফিগ সংরক্ষণ করুন", "Save media configuration")}
          </button>
        </div>
      </Section>
    </div>
  );
}
