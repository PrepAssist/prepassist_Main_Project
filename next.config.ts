import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Prevent Next.js from bundling native node modules like firebase-admin
  // This stops the Turbopack "Cannot find module firebase-admin-hash" crashes in production Cloud Functions
  serverExternalPackages: ["pdf-parse", "@napi-rs/canvas", "firebase-admin"],
  
  typescript: {
    ignoreBuildErrors: true,
  },
  
  images: {
    qualities: [100, 75],
  },
  
  experimental: {
    serverActions: {
      bodySizeLimit: '100mb',
    },
  },
  
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Credentials", value: "true" },
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET,OPTIONS,PATCH,DELETE,POST,PUT" },
          { key: "Access-Control-Allow-Headers", value: "X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization" },
        ]
      }
    ];
  }
};

export default nextConfig;
