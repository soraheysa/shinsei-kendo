import type { Metadata, Viewport } from "next";
import { PullToRefresh } from "@/components/PullToRefresh";
import { RegisterSW } from "@/components/RegisterSW";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shinsei Challengers",
  description: "Shiai tracking, Kendo Elo ranking and the SHC economy for Shinsei Kendo Club.",
  applicationName: "Shinsei",
  // iOS "Add to Home Screen": opens full screen with a black status bar that blends into the header band.
  appleWebApp: { capable: true, title: "Shinsei", statusBarStyle: "black" },
  formatDetection: { telephone: false },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  // Next emits mobile-web-app-capable; older iOS versions still look for the apple- prefixed tag.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0d0d0d",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        {children}
        <RegisterSW />
        <PullToRefresh />
        {/* Vercel Web Analytics (turned on 2026-12-16): cookieless page views, served by Vercel itself. */}
        {process.env.VERCEL && <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />}
      </body>
    </html>
  );
}
