import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

const PUBLIC_AGENT_FILES = [
  "/agent-manifest.json",
  "/skill_hub.network.json",
  "/links.json",
  "/agent-mcp.json",
  "/.well-known/nsdeploy.json",
  "/.well-known/nsdeploy-agent.json",
  "/api/v1/skills",
  "/api/v1/skills/:slug",
  "/api/v1/skills/:slug/invoke",
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      ...PUBLIC_AGENT_FILES.map((source) => ({
        source,
        headers: [{ key: "Access-Control-Allow-Origin", value: "*" }],
      })),
      {
        source: "/runtime/sandbox-worker.js",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'",
          },
        ],
      },
    ];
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
};

export default withSerwist(nextConfig);
