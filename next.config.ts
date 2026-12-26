import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
    images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdni.iconscout.com",
        port: "",
        pathname: "/illustration/**",
      },
    ],
  },
};

export default nextConfig;
