import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Grade certificates (up to 5 MB) are uploaded through a server action.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
