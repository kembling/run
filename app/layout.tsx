import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

// One variable family: normal width for text, condensed width (the .figure class) for numbers.
// next/font self-hosts the files, so the browser never contacts Google.
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });

export const metadata: Metadata = {
  title: "Calorie Tracker",
  description: "Log what you eat and track calories and macros for the day.",
  appleWebApp: { capable: true, title: "Calories", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f3f6" },
    { media: "(prefers-color-scheme: dark)", color: "#151118" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The inline script sets data-theme before first paint (no light flash in dark mode),
    // so React must accept the attribute it finds on <html>.
    <html lang="en" data-theme="light" className={archivo.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
