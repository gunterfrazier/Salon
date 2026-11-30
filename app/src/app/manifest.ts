import type { MetadataRoute } from "next";
import { THEME_COLORS } from "@/lib/ui/theme";

/** Lets Chairvana be added to the home screen and run like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Chairvana",
    short_name: "Chairvana",
    description: "Online booking, client history, and color formulas for independent stylists and salons.",
    start_url: "/app/today",
    display: "standalone",
    background_color: THEME_COLORS.dark,
    theme_color: THEME_COLORS.dark,
    icons: [
      { src: "/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
