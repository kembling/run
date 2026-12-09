"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/api";
import type { RestoreResult } from "@/lib/backup";
import Dialog, { secondaryButton } from "./Dialog";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Called after a successful restore so the page can reload its data. */
  onRestored: () => void;
  /** Public demo: data lives on the server per browser, not on "this computer". */
  demo?: boolean;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function summary(r: RestoreResult): string {
  const parts = [`Added ${plural(r.entriesAdded, "entry", "entries")}`];
  if (r.foodsAdded) parts.push(plural(r.foodsAdded, "custom food"));
  let text = parts.join(" and ") + ".";
  if (r.goalsRestored) text += " Goals restored.";
  const skipped = r.entriesSkipped + r.foodsSkipped;
  if (skipped) text += ` ${skipped.toLocaleString()} already here, skipped.`;
  if (r.invalid) text += ` ${plural(r.invalid, "invalid row")} ignored.`;
  return text;
}

const linkButton =
  "flex items-center gap-3 rounded-lg border border-stone-200 px-4 py-3 text-left hover:border-brand-500 hover:bg-brand-50";

/** Export (CSV, JSON backup) and restore. Restore merges and never deletes. */
export default function DataDialog({ open, onClose, onRestored, demo = false }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function restore(file: File) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await api.restoreBackup(await file.text());
      setMessage({ ok: true, text: summary(result) });
      onRestored();
    } catch (e) {
      setMessage({ ok: false, text: `Couldn't restore: ${(e as Error).message}` });
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <Dialog
      title="Your data"
      open={open}
      onClose={() => {
        setMessage(null);
        onClose();
      }}
    >
      <div className="space-y-3">
        <p className="text-sm text-stone-500">
          {demo ? (
            "In this demo, your data is kept on the server for this browser only, and cleared after a day without use."
          ) : (
            <>
              Everything is stored on this computer in <code className="text-xs">data/calories.db</code>.
            </>
          )}
        </p>
        <a href="/api/backup" download className={linkButton}>
          <span className="text-xl" aria-hidden>
            💾
          </span>
          <span>
            <span className="block text-sm font-semibold">Download backup</span>
            <span className="block text-xs text-stone-500">Log, custom foods and goals as a JSON file</span>
          </span>
        </a>
        <a href="/api/export" download className={linkButton}>
          <span className="text-xl" aria-hidden>
            📊
          </span>
          <span>
            <span className="block text-sm font-semibold">Export CSV</span>
            <span className="block text-xs text-stone-500">Every entry, for spreadsheets</span>
          </span>
        </a>
        <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className={`${linkButton} w-full disabled:opacity-60`}>
          <span className="text-xl" aria-hidden>
            📂
          </span>
          <span>
            <span className="block text-sm font-semibold">{busy ? "Restoring…" : "Restore from backup"}</span>
            <span className="block text-xs text-stone-500">Merges into your log; nothing is deleted or duplicated</span>
          </span>
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          data-testid="restore-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void restore(file);
          }}
        />
        {message && (
          <p role="status" className={`text-sm ${message.ok ? "text-brand-700" : "text-red-600"}`}>
            {message.text}
          </p>
        )}
        <div className="flex justify-end pt-1">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Done
          </button>
        </div>
      </div>
    </Dialog>
  );
}
