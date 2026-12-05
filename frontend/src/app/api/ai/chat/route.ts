// ═══════════════════════════════════════════════════════════════
// POST /api/ai/chat — LLM bridge for the Python backend
//
// The z-ai-web-dev-sdk is Node-only; the Python backend reaches it
// through this route (server-to-server, not exposed via /api/v1).
// The route is NOT proxied to Python (it lives outside /api/v1/*).
//
// Request:  { system?: string, messages: [{ role, content }] }
// Response: { text: string }
// ═══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server";
import ZAI from "z-ai-web-dev-sdk";

interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

// Only the local Python backend may call this route: browser-originated
// calls (Origin header) and external forwarded hosts are rejected.
function authorized(req: NextRequest): boolean {
  if (req.headers.get("origin")) return false;
  const fwdHost = req.headers.get("x-forwarded-host");
  if (fwdHost && !fwdHost.includes("localhost") && !fwdHost.includes("127.0.0.1")) {
    return false;
  }
  return true;
}

let zaiPromise: ReturnType<typeof ZAI.create> | null = null;
function getZai() {
  if (!zaiPromise) zaiPromise = ZAI.create();
  return zaiPromise;
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: { system?: string; messages?: ChatMessage[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const incoming = Array.isArray(body?.messages) ? body.messages.slice(-12) : [];
  if (incoming.length === 0) {
    return NextResponse.json({ error: "messages[] is required" }, { status: 400 });
  }

  // SDK convention: system prompt travels as an 'assistant' message first.
  const messages: ChatMessage[] = [];
  if (body.system) messages.push({ role: "assistant", content: body.system });
  for (const m of incoming) {
    messages.push({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content ?? ""),
    });
  }

  try {
    const zai = await getZai();
    const completion = await zai.chat.completions.create({
      messages: messages as any,
      thinking: { type: "disabled" },
    });
    const text = completion?.choices?.[0]?.message?.content ?? "";
    return NextResponse.json({ text });
  } catch (err) {
    console.error("[AttendX AI] LLM bridge error:", err);
    return NextResponse.json({ error: "LLM completion failed" }, { status: 502 });
  }
}
