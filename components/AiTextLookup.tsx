"use client";

import { useEffect, useState } from "react";
import { MAX_DESCRIPTION_LENGTH } from "@/lib/ai-nutrition";
import { api, type BatchItem } from "@/lib/api";
import type { Food, NewCustomFood } from "@/lib/types";
import AiReview from "./AiReview";
import { AiLoading, ErrorNotice } from "./Spinner";
import { useAiLookup } from "./useAiLookup";

interface Props {
  mealLabel: string;
  onConfirm: (items: BatchItem[]) => Promise<void>;
  customFoods: Food[];
  onSaveCustom: (food: NewCustomFood) => Promise<void>;
  /** A lookup requested from elsewhere ("Ask AI" in Quick add); runs once per id. */
  request?: { text: string; id: number } | null;
}

const EXAMPLES = ["Grilled chicken with rice and salad", "2 scrambled eggs on toast with butter", "Large latte and a blueberry muffin"];

/** "Describe" tab: plain-English meal description → AI estimate → review → log. */
export default function AiTextLookup({ mealLabel, onConfirm, request, customFoods, onSaveCustom }: Props) {
  const [text, setText] = useState("");
  const { result, resultId, error, loading, seconds, run, cancel, reset } = useAiLookup("text");

  const trimmed = text.trim();
  const canSubmit = trimmed.length >= 2 && !loading;

  useEffect(() => {
    if (!request) return;
    setText(request.text);
    void run((signal) => api.aiText(request.text, signal));
  }, [request, run]);

  function submit() {
    if (!canSubmit) return;
    void run((signal) => api.aiText(trimmed, signal));
  }

  async function confirm(items: BatchItem[]) {
    await onConfirm(items);
    reset();
    setText("");
  }

  return (
    <div className="space-y-4 p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-2"
      >
        <label htmlFor="ai-text" className="block text-sm font-medium text-stone-700">
          What did you eat?
        </label>
        <textarea
          id="ai-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              submit();
            }
          }}
          rows={3}
          maxLength={MAX_DESCRIPTION_LENGTH}
          disabled={loading}
          placeholder="e.g. A bowl of spaghetti bolognese with parmesan and a glass of orange juice"
          className="w-full resize-y rounded-lg border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm outline-none placeholder:text-stone-400 focus:border-brand-500 focus:bg-white focus:ring-4 focus:ring-brand-100 disabled:opacity-60"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-stone-500 tabular-nums">
            {text.length}/{MAX_DESCRIPTION_LENGTH} · Ctrl+Enter to look up
          </p>
          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            Look up nutrition
          </button>
        </div>
      </form>

      {!text && !result && !loading && !error && (
        <div className="flex flex-wrap gap-2" aria-label="Examples">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setText(ex)}
              className="rounded-full border border-stone-200 px-3 py-1 text-sm text-stone-600 hover:border-stone-400 hover:text-stone-900"
            >
              {ex}
            </button>
          ))}
        </div>
      )}

      {loading && <AiLoading message="Estimating nutrition…" seconds={seconds} onCancel={cancel} />}
      {error && <ErrorNotice message={error} onRetry={submit} />}
      {result && <AiReview key={resultId} analysis={result} mealLabel={mealLabel} onConfirm={confirm} customFoods={customFoods} onSaveCustom={onSaveCustom} onDiscard={reset} />}
    </div>
  );
}
