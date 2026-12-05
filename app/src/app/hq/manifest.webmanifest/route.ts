import { THEME_COLORS } from "@/lib/ui/theme";

/** Lets HQ install as its own app (computers, phones, warehouse tablets), apart from the salon app. */
export function GET() {
  return Response.json(
    {
      name: "Chairvana HQ",
      short_name: "HQ",
      description: "Chairvana and Hairvana support, catalog, orders and fulfillment, for Chairvana employees.",
      id: "/hq",
      start_url: "/hq",
      scope: "/hq",
      display: "standalone",
      background_color: THEME_COLORS.dark,
      theme_color: THEME_COLORS.dark,
      icons: [
        { src: "/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
        { src: "/icon-maskable-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" } },
  );
}
