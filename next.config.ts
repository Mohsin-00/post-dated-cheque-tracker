import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
];

const config: NextConfig = {
  poweredByHeader: false,
  // This and agentUpgrade below stop "next dev" from writing files of its own into the project.
  agentRules: false,
  serverExternalPackages: ["@libsql/client", "libsql", "pdfkit", "sharp"],
  // Files read from disk at run time. Hosts that bundle each route need to be told about them.
  outputFileTracingIncludes: {
    "/*": ["./drizzle/**/*"],
    "/api/export/*": ["./src/fonts/print/*"],
    "/api/deposit-slip": ["./src/fonts/print/*"],
  },
  experimental: {
    agentUpgrade: false,
    serverActions: { bodySizeLimit: "3mb" },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default config;
