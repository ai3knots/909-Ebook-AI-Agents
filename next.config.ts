import type { NextConfig } from "next";
import { getAllBrandDomains } from "./src/lib/brands";

/** Every brand website (and its subdomains) may embed the chat iframe. */
const BRAND_FRAME_ANCESTORS = getAllBrandDomains()
  .flatMap((domain) => [`https://${domain}`, `https://*.${domain}`])
  .join(" ");

const nextConfig: NextConfig = {
  allowedDevOrigins: [
    "ai.marketingandpublishinghousellc.com",
    "www.ai.marketingandpublishinghousellc.com",
    "thebestdevsolutions.space",
    "www.thebestdevsolutions.space",
  ],
  async rewrites() {
    return [
      {
        source: '/widget-controller.js',
        destination: '/api/widget-controller',
      },
      {
        source: '/uploads/:path*',
        destination: '/api/uploads/:path*',
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/embed/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              `frame-ancestors 'self' ${BRAND_FRAME_ANCESTORS} http://localhost:* https://localhost:* http://127.0.0.1:* https://127.0.0.1:*;`,
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
        ],
      },
      {
        source: "/widget.js",
        headers: [
          {
            key: "Access-Control-Allow-Origin",
            value: "*",
          },
          {
            key: "Cache-Control",
            value: "public, max-age=300, stale-while-revalidate=3600",
          },
        ],
      },
      {
        // The service worker must never be served from a stale cache, or updates would not apply.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;
