import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Grade certificates (up to 5 MB) are uploaded through a server action.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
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
