import type { MetadataRoute } from "next";
import { APP_NAME } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: "The true record of your work: hours, breaks, jobs, expenses, and earnings.",
    // The homepage sends signed-in people straight to their dashboard.
    start_url: "/",
    display: "standalone",
    background_color: "#f2f2f7",
    theme_color: "#f2f2f7",
    orientation: "portrait-primary",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Long-press the app icon (Android and desktop) to jump straight to these.
    shortcuts: [
      { name: "Clock in or out", short_name: "Clock", url: "/time", description: "Start or finish your shift" },
      { name: "Log a shift", short_name: "Log shift", url: "/time?new=shift", description: "Add a completed shift" },
      { name: "Add expense", short_name: "Expense", url: "/expenses?new=1", description: "Record a work cost" },
    ],
  };
}
