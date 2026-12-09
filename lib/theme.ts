/**
 * Light / dark theme. The user's choice ("light", "dark" or "system") lives in
 * localStorage; the resolved theme is the `data-theme` attribute on <html>, which
 * app/globals.css uses to re-point the colour variables.
 */

export type ThemePreference = "system" | "light" | "dark";
export const THEME_KEY = "calorie-tracker:theme";

/** Runs in <head> before first paint (see app/layout.tsx). Keep it tiny and dependency-free. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");var d=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.setAttribute("data-theme",d?"dark":"light")}catch(e){}})()`;

export function readPreference(): ThemePreference {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(pref: ThemePreference) {
  const dark = pref === "dark" || (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}

export function savePreference(pref: ThemePreference) {
  try {
    if (pref === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {
    /* private mode: theme still applies for this visit */
  }
  applyTheme(pref);
}
