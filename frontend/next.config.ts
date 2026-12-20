import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const mediaProxyOrigin = (
  process.env.MEDIA_PROXY_ORIGIN ||
  process.env.API_INTERNAL_URL?.replace(/\/api\/v1\/?$/, "") ||
  "http://localhost:8000"
).replace(/\/$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Self-contained server bundle for the Docker image.
  output: "standalone",
  async rewrites() {
    return [
      {
        source: "/media/:path*",
        destination: `${mediaProxyOrigin}/media/:path*`,
      },
    ];
  },
};

export default withNextIntl(nextConfig);
