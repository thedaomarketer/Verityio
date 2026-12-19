import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Resources merged into Help; keep old links and bookmarks working.
  async redirects() {
    return [{ source: "/resources", destination: "/help", permanent: true }];
  },
  experimental: {
    serverActions: {
      // Receipt scans send a downsized photo (or a small PDF) to a server
      // action; the default 1 MB is too tight. Vercel's own cap is 4.5 MB.
      bodySizeLimit: "4mb",
    },
  },
};

export default nextConfig;
