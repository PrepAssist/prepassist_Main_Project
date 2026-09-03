import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Prevent Next.js from bundling native node modules like firebase-admin
  // Also include the hashed alias that Firebase CLI forcefully injects during deployment
  serverExternalPackages: ["pdf-parse", "@napi-rs/canvas", "firebase-admin", "firebase-admin-a14c8a5423a75469"],
  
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
