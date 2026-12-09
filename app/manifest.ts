import type { MetadataRoute } from "next";

/** Lets phones "Add to Home Screen" / install the tracker as an app (install needs HTTPS: `npm run dev:https`). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Calorie Tracker",
    short_name: "Calories",
    description: "Log what you eat and track calories and macros for the day.",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f3f6",
    theme_color: "#55285e",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
