import type { NextConfig } from "next";

// ── AttendX AI — frontend configuration ─────────────────────────────
// The Python backend (FastAPI, :8000) owns every /api/v1 route. The Next.js
// server transparently proxies API traffic to it (same origin → cookies
// flow without CORS). Set BACKEND_URL to override the target.
//
// The Python process itself is supervised from src/instrumentation.ts:
// the Next.js server spawns uvicorn on boot if :8000 is not healthy yet.
// proxy target (override with BACKEND_URL). Sandbox note: the supervised
// Next server also supervises the Python process via instrumentation.
const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:8000";
const USE_PYTHON_BACKEND = process.env.ATTENDX_PY_BACKEND !== "false"; // proxy → FastAPI — FastAPI backend

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  async rewrites() {
    if (!USE_PYTHON_BACKEND) return [];
    return [
      {
        source: "/api/v1/:path*",
        destination: `${BACKEND_URL}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
