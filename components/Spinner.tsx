/** Small accessible spinner. Pair with visible text describing what is loading. */
export default function Spinner({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Loading panel for AI calls: spinner, message, elapsed seconds and a cancel button. */
export function AiLoading({ message, seconds, onCancel }: { message: string; seconds: number; onCancel: () => void }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-700"
    >
      <Spinner />
      <div className="flex-1">
        <p className="font-semibold">{message}</p>
        <p className="text-xs text-brand-700/80 tabular-nums">
          {seconds < 12 ? "This usually takes 5–10 seconds" : "Still working, the AI is busy"} · {seconds}s
        </p>
      </div>
      <button
        type="button"
        onClick={onCancel}
        className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100"
      >
        Cancel
      </button>
    </div>
  );
}

/** Friendly error box with an optional retry button. */
export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      <span aria-hidden className="mt-0.5">⚠️</span>
      <p className="flex-1">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="shrink-0 font-semibold hover:underline">
          Try again
        </button>
      )}
    </div>
  );
}
