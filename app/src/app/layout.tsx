import type { Metadata, Viewport } from "next";
import { Cinzel, Cormorant_Garamond, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { themeBootstrap, THEME_COLORS } from "@/lib/ui/theme";
import { BOOKING_COPY, SITE } from "@/lib/site";
import { ChairvanaBadge } from "@/components/ChairvanaBadge";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const cinzel = Cinzel({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-cinzel", display: "swap" });
const cormorant = Cormorant_Garamond({ subsets: ["latin"], weight: ["400", "500"], style: ["normal", "italic"], variable: "--font-cormorant", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `Chairvana Booking · ${BOOKING_COPY.headline}`, template: "%s · Chairvana" },
  description: BOOKING_COPY.description,
  applicationName: "Chairvana",
  icons: { apple: "/apple-touch-icon.png?v=2" },
  twitter: { card: "summary_large_image", title: `Chairvana Booking · ${BOOKING_COPY.headline}`, description: BOOKING_COPY.description, images: ["/brand/og.png?v=3"] },
  openGraph: { type: "website", siteName: "Chairvana", title: `Chairvana Booking · ${BOOKING_COPY.headline}`, description: BOOKING_COPY.description, images: [{ url: "/brand/og.png?v=3", width: 1200, height: 630, alt: "Chairvana" }] },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // The app has its own dark theme, so browsers shouldn't recolor pages themselves.
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${cinzel.variable} ${cormorant.variable} ${mono.variable}`}>
      <head><script dangerouslySetInnerHTML={{ __html: themeBootstrap }} /></head>
      <body className="antialiased">
        <div className="cv-page">{children}</div>
        <ChairvanaBadge />
      </body>
    </html>
  );
}
