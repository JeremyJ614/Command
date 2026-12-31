import type { NextConfig } from "next";

/**
 * The PIN lock is plain routing: a phone without the device cookie is sent to /unlock by the
 * network itself, so no server function runs on any page view (free-limit rule).
 */
const key = process.env.DEVICE_KEY;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: { unoptimized: true },
  async redirects() {
    if (!key) return [];
    return [
      {
        source: "/((?!unlock|api/|_next/|brand/|icons/|vendor/|geo/|models/|\\.well-known/|sw\\.js|manifest\\.webmanifest|favicon\\.ico).*)",
        missing: [{ type: "cookie" as const, key: "wx_key", value: key }],
        destination: "/unlock",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      { source: "/(.*)", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }] },
      { source: "/brand/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/models/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/icons/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
};

export default nextConfig;
