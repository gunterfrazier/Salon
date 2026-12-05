import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: { default: "Chairvana HQ", template: "%s · Chairvana HQ" },
  applicationName: "Chairvana HQ",
  manifest: "/hq/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Chairvana HQ", statusBarStyle: "black-translucent" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function HqLayout({ children }: { children: React.ReactNode }) {
  return children;
}
