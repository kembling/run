"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AiAnalysis } from "@/lib/ai-nutrition";
import { friendlyAiError } from "@/lib/api";

/**
 * Shared state machine for an AI lookup: idle → loading → result | error.
 * Tracks elapsed seconds for the spinner, supports cancel (AbortController),
 * and ignores responses that arrive after a cancel or a newer request.
 */
export function useAiLookup(kind: "text" | "photo") {
  const [result, setResult] = useState<AiAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [resultId, setResultId] = useState(0); // bumps per result, so review UIs remount fresh
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!loading) return;
    setSeconds(0);
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [loading]);

  // Abort any in-flight request when the component unmounts.
  useEffect(() => () => controller.current?.abort(), []);

  const run = useCallback(
    async (call: (signal: AbortSignal) => Promise<AiAnalysis>) => {
      controller.current?.abort();
      const ctrl = new AbortController();
      controller.current = ctrl;
      setLoading(true);
      setError(null);
      setResult(null);
      try {
        const analysis = await call(ctrl.signal);
        if (!ctrl.signal.aborted) {
          setResult(analysis);
          setResultId((n) => n + 1);
        }
      } catch (e) {
        if (!ctrl.signal.aborted) setError(friendlyAiError(e, kind));
      } finally {
        if (controller.current === ctrl) {
          setLoading(false);
          controller.current = null;
        }
      }
    },
    [kind]
  );

  const cancel = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    setLoading(false);
  }, []);

  const reset = useCallback(() => {
    cancel();
    setResult(null);
    setError(null);
  }, [cancel]);

  return { result, resultId, error, loading, seconds, run, cancel, reset };
}
