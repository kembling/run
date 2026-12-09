"use client";

import { useState } from "react";
import type { DemoStatus } from "@/app/api/demo/route";

interface Props {
  status: DemoStatus;
  /** Reset this visitor's data to the samples; resolves when done. */
  onReset: () => Promise<void>;
}

/** Shown only in demo mode: what this is, how long changes last, and a way back to the samples. */
export default function DemoBanner({ status, onReset }: Props) {
  const [busy, setBusy] = useState(false);

  async function reset() {
    if (!window.confirm("Reset to the sample data? Your changes in this demo will be lost.")) return;
    setBusy(true);
    try {
      await onReset();
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside
      aria-label="About this demo"
      className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm"
    >
      <p className="max-w-[70ch] text-stone-700">
        <span className="font-semibold text-stone-900">This is a demo with sample meals.</span> Your changes are only
        visible in this browser and are cleared after {status.idleHours} hours without use. AI lookups are limited to{" "}
        {status.aiPerDay} a day.
      </p>
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={reset}
          disabled={busy}
          className="font-semibold text-brand-700 underline decoration-brand-500/40 underline-offset-4 hover:decoration-brand-700 disabled:opacity-50"
        >
          {busy ? "Resetting…" : "Reset sample data"}
        </button>
        {status.sourceUrl && (
          <a
            href={status.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-brand-700 underline decoration-brand-500/40 underline-offset-4 hover:decoration-brand-700"
          >
            Source code on GitHub
          </a>
        )}
      </div>
    </aside>
  );
}
