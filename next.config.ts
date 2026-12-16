import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Grade certificates (up to 5 MB) are uploaded through a server action.
  // staleTimes (Sò 2026-12-16 speed pass): a page opened in the last 30 s shows again at once when a member
  // taps back to it (tab bar hopping), instead of reloading the whole club from the database. Any server
  // action that saves something (they call revalidatePath) and pull-to-refresh clear this cache, so a
  // member never sees their own change missing.
  experimental: { serverActions: { bodySizeLimit: "6mb" }, staleTimes: { dynamic: 30 } },
  // The service worker must always be re-checked so updates reach installed home-screen apps promptly.
  async headers() {
    return [
      { source: "/sw.js", headers: [
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Service-Worker-Allowed", value: "/" },
        { key: "Content-Type", value: "application/javascript; charset=utf-8" },
      ] },
    ];
  },
};

export default nextConfig;
