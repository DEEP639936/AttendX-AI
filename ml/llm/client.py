# ═══════════════════════════════════════════════════════════════
# AttendX AI — LLM client (pluggable providers)
#
#   ai-gateway : LLM gateway bundled with the AttendX frontend
#                (Next.js route src/app/api/ai/chat — wraps the
#                z-ai-web-dev-sdk chat-completions SDK)
#   openai     : any OpenAI-compatible chat-completions endpoint
#   none       : grounded extractive fallback — composes an answer
#                purely from the retrieved RAG context (no LLM)
#
# The caller passes the platform Settings object in (ml/ stays
# decoupled from backend/). The assistant NEVER trusts the model
# with live SQL: all numbers in the context come from real queries
# built by the RAG layer.
# ═══════════════════════════════════════════════════════════════
import httpx


def chat(messages: list[dict], system: str, settings) -> str:
    provider = settings.llm_provider
    if provider == "ai-gateway":
        return _via_gateway(messages, system, settings)
    if provider == "openai":
        return _via_openai(messages, system, settings)
    return ""


def _via_gateway(messages: list[dict], system: str, settings) -> str:
    payload = {
        "system": system,
        "messages": [{"role": m["role"], "content": m["content"]} for m in messages],
    }
    try:
        res = httpx.post(
            settings.ai_gateway_url.rstrip("/"),
            json=payload,
            timeout=settings.llm_timeout_seconds,
        )
        res.raise_for_status()
        data = res.json()
        return (data.get("text") or "").strip()
    except Exception as err:
        print(f"[AttendX AI] ai-gateway LLM call failed: {err!r}")
        return ""


def _via_openai(messages: list[dict], system: str, settings) -> str:
    if not settings.openai_base_url or not settings.openai_api_key:
        print("[AttendX AI] OPENAI_BASE_URL/OPENAI_API_KEY not configured — falling back.")
        return ""
    payload = {
        "model": settings.openai_model,
        "messages": [{"role": "system", "content": system}, *messages],
        "temperature": 0.2,
    }
    try:
        res = httpx.post(
            f"{settings.openai_base_url.rstrip('/')}/chat/completions",
            json=payload,
            headers={"Authorization": f"Bearer {settings.openai_api_key}"},
            timeout=settings.llm_timeout_seconds,
        )
        res.raise_for_status()
        data = res.json()
        return (data["choices"][0]["message"]["content"] or "").strip()
    except Exception as err:
        print(f"[AttendX AI] OpenAI-compatible LLM call failed: {err!r}")
        return ""


# ── Grounded extractive fallback (LLM_PROVIDER=none or provider down) ──


def extractive_answer(question: str, chunks: list[dict]) -> str:
    if not chunks:
        return (
            "I could not retrieve grounded data for this question. "
            "Try asking about attendance rates, at-risk students, department "
            "statistics or recent recognition activity."
        )
    parts = []
    for chunk in chunks[:3]:
        parts.append(f"**{chunk['title']}**\n{chunk['text']}")
    return "\n\n".join(parts)


ASSISTANT_SYSTEM_PROMPT = """You are the AttendX AI assistant for an educational-institution attendance platform.

Rules you MUST follow:
1. Ground EVERY factual claim in the numbered CONTEXT snippets provided. Never invent numbers.
2. If the context does not contain the answer, say so plainly and suggest what to ask instead.
3. You may briefly explain platform concepts (recognition pipeline, liveness, privacy, roles) using the context.
4. Never reveal credentials, embeddings, or personal contact data. You may reference student codes and attendance statistics.
5. Be concise and practical: short paragraphs or tight bullet lists. Use markdown minimally.
6. Answer in the language of the user's question (default: English).
"""
