import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // Geolocation is only used on the Explore screen, after an explicit tap.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Don't let `next dev` write AGENTS.md into the repo.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Dev-only Next.js indicator: keep it clear of the bottom nav and the alerts bell.
  devIndicators: { position: "top-left" },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
