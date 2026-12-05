// GET /api/healthz — lightweight frontend liveness probe (no backend call).
// The full-stack probe is GET /api/v1/system/health (proxied to FastAPI).
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ ok: true, service: "attendx-frontend" });
}
