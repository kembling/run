"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_NOTE_LENGTH } from "@/lib/ai-nutrition";
import { api, type BatchItem } from "@/lib/api";
import type { Food, NewCustomFood } from "@/lib/types";
import { prepareImage } from "@/lib/image";
import AiReview from "./AiReview";
import { AiLoading, ErrorNotice } from "./Spinner";
import { useAiLookup } from "./useAiLookup";

interface Props {
  mealLabel: string;
  onConfirm: (items: BatchItem[]) => Promise<void>;
  customFoods: Food[];
  onSaveCustom: (food: NewCustomFood) => Promise<void>;
}

const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif";

/** "Photo" tab: take or upload a meal photo → preview → AI identifies foods → review → log. */
export default function AiPhotoLookup({ mealLabel, onConfirm, customFoods, onSaveCustom }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [note, setNote] = useState("");
  const [dragging, setDragging] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  const { result, resultId, error, loading, seconds, run, cancel, reset } = useAiLookup("photo");

  // Free the preview's object URL when it changes or the component unmounts.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function choose(f: File | undefined | null) {
    if (!f) return;
    setPickError(null);
    if (!f.type.startsWith("image/") && !/\.(heic|heif)$/i.test(f.name)) {
      setPickError("That doesn't look like a photo. Please choose an image file.");
      return;
    }
    reset();
    setFile(f);
    setPreviewFailed(false);
    setPreviewUrl(URL.createObjectURL(f));
  }

  function clear() {
    reset();
    setFile(null);
    setPreviewUrl(null);
    setNote("");
    setPickError(null);
  }

  function analyze() {
    if (!file || loading) return;
    void run(async (signal) => api.aiImage(await prepareImage(file), note, signal));
  }

  async function confirm(items: BatchItem[]) {
    await onConfirm(items);
    clear();
  }

  const btn = "flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold";

  return (
    <div className="space-y-4 p-4">
      {/* Hidden inputs: one opens the camera on phones, one opens the file picker / gallery */}
      <input
        ref={cameraInput}
        type="file"
        accept={ACCEPT}
        capture="environment"
        className="hidden"
        onChange={(e) => {
          choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={uploadInput}
        type="file"
        accept={ACCEPT}
        className="hidden"
        aria-label="Upload a meal photo"
        data-testid="photo-input"
        onChange={(e) => {
          choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {!file ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            choose(e.dataTransfer.files?.[0]);
          }}
          className={`flex flex-col items-center gap-3 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors ${
            dragging ? "border-brand-500 bg-brand-50" : "border-stone-300 bg-stone-50"
          }`}
        >
          <span className="text-4xl" aria-hidden>
            📷
          </span>
          <div>
            <p className="font-medium">Snap or upload your meal</p>
            <p className="mt-1 text-sm text-stone-500">The AI will identify each food and estimate its nutrition.</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => cameraInput.current?.click()} className={`${btn} bg-brand-600 text-white hover:bg-brand-700`}>
              Take photo
            </button>
            <button
              type="button"
              onClick={() => uploadInput.current?.click()}
              className={`${btn} border border-stone-300 bg-white text-stone-700 hover:bg-stone-100`}
            >
              Upload photo
            </button>
          </div>
          <p className="text-xs text-stone-500">Or drag a photo here. JPEG, PNG, WebP or HEIC.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative overflow-hidden rounded-lg border border-stone-200 bg-stone-100">
            {previewUrl && !previewFailed ? (
              // eslint-disable-next-line @next/next/no-img-element -- local object URL, next/image can't optimise it
              <img
                src={previewUrl}
                alt="Your meal photo"
                onError={() => setPreviewFailed(true)}
                className={`mx-auto max-h-64 w-full object-contain ${loading ? "opacity-60" : ""}`}
              />
            ) : (
              <div className="grid h-40 place-items-center px-4 text-center text-sm text-stone-500">
                Preview not available for this format, but the AI can still read it.
                <br />
                {file.name}
              </div>
            )}
            {!loading && (
              <button
                type="button"
                onClick={clear}
                aria-label="Remove photo"
                className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-stone-600 shadow hover:bg-white"
              >
                ✕
              </button>
            )}
          </div>

          {!result && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={MAX_NOTE_LENGTH}
                disabled={loading}
                placeholder="Optional note, e.g. “large plate”, “cooked in butter”"
                aria-label="Optional note about the photo"
                className="min-w-0 flex-1 basis-48 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={analyze}
                disabled={loading}
                className={`${btn} bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50`}
              >
                Analyze photo
              </button>
            </div>
          )}
        </div>
      )}

      {pickError && <ErrorNotice message={pickError} />}
      {loading && <AiLoading message="Looking at your meal…" seconds={seconds} onCancel={cancel} />}
      {error && <ErrorNotice message={error} onRetry={analyze} />}
      {result && <AiReview key={resultId} analysis={result} mealLabel={mealLabel} onConfirm={confirm} customFoods={customFoods} onSaveCustom={onSaveCustom} onDiscard={clear} />}
    </div>
  );
}
