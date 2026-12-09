"use client";

import { useEffect, useState } from "react";
import { applyTheme, readPreference, savePreference, type ThemePreference } from "@/lib/theme";

const ORDER: ThemePreference[] = ["system", "light", "dark"];
const LABEL: Record<ThemePreference, { icon: string; text: string }> = {
  system: { icon: "🖥️", text: "System theme" },
  light: { icon: "☀️", text: "Light theme" },
  dark: { icon: "🌙", text: "Dark theme" },
};

/** Cycles System → Light → Dark. "System" follows the OS setting live. */
export default function ThemeToggle() {
  const [pref, setPref] = useState<ThemePreference | null>(null); // null until mounted

  useEffect(() => {
    setPref(readPreference());
  }, []);

  // While on "system", follow OS changes without a reload.
  useEffect(() => {
    if (pref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);

  const current = pref ?? "system";
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];

  return (
    <button
      type="button"
      onClick={() => {
        savePreference(next);
        setPref(next);
      }}
      aria-label={`${LABEL[current].text}. Switch to ${LABEL[next].text.toLowerCase()}`}
      title={`${LABEL[current].text} (click for ${LABEL[next].text.toLowerCase()})`}
      className="grid h-9 w-9 place-items-center rounded-lg text-base hover:bg-stone-200/60"
    >
      <span aria-hidden suppressHydrationWarning>
        {LABEL[current].icon}
      </span>
    </button>
  );
}
