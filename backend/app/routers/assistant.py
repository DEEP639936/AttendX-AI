# ═══════════════════════════════════════════════════════════════
# /api/v1/assistant — RAG + NLP + LLM chat for staff & auditors
#
# Pipeline per question:
#   1. NLP (scikit-learn TF-IDF): intent classification + slot
#      extraction (departments, relative dates, statuses, student codes)
#   2. RAG: retrieve grounded chunks (live DB aggregates + platform
#      knowledge) by TF-IDF cosine similarity
#   3. LLM: grounded answer via the configured provider
#      (ai-gateway | OpenAI-compatible | extractive fallback)
#
# The model NEVER touches SQL directly — every number in the context
# comes from real queries built by the retrieval layer.
# ═══════════════════════════════════════════════════════════════
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..core.config import get_settings
from ..core.deps import AuthContext, get_db, require_staff_or_auditor
from ..core.envelope import ok
from ml.llm.client import ASSISTANT_SYSTEM_PROMPT, chat, extractive_answer
from ml.nlp import parse_query
from ml.rag import index

router = APIRouter(tags=["assistant"])

MAX_HISTORY = 8


class ChatMessage(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=4000)


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: Optional[list[ChatMessage]] = Field(default=None, max_length=MAX_HISTORY)


@router.post("/assistant/chat")
def assistant_chat(
    body: AssistantChatRequest,
    auth: AuthContext = Depends(require_staff_or_auditor),
    db: Session = Depends(get_db),
):
    parsed = parse_query(body.message)
    chunks = index.retrieve(db, body.message, k=6)

    context_block = "\n\n".join(
        f"[{i + 1}] {c['title']}\n{c['text']}" for i, c in enumerate(chunks)
    )
    system = (
        f"{ASSISTANT_SYSTEM_PROMPT}\n\n"
        f"Detected intent: {parsed.intent} (confidence {parsed.confidence}).\n"
        f"Current user: {auth.name} ({auth.role}).\n\n"
        f"CONTEXT (the only ground truth you may use):\n{context_block}"
    )

    history = [m.model_dump() for m in (body.history or [])][-MAX_HISTORY:]
    messages = [*history, {"role": "user", "content": body.message}]

    answer = chat(messages, system, get_settings())
    provider_used = get_settings().llm_provider
    fallback_used = False
    if not answer:
        answer = extractive_answer(body.message, chunks)
        provider_used = "extractive-fallback"
        fallback_used = True

    return ok(
        {
            "answer": answer,
            "provider": provider_used,
            "llmFallback": fallback_used,
            "sources": [{"title": c["title"], "score": c.get("score")} for c in chunks[:5]],
            "nlp": {
                "intent": parsed.intent,
                "confidence": parsed.confidence,
                "department": parsed.department,
                "status": parsed.status,
                "studentQuery": parsed.student_query,
                "fromDate": parsed.from_date,
                "toDate": parsed.to_date,
            },
        }
    )


@router.get("/assistant/capabilities")
def capabilities(
    auth: AuthContext = Depends(require_staff_or_auditor),
    db: Session = Depends(get_db),
):
    cfg = get_settings()
    return ok(
        {
            "nlp": {
                "engine": "TF-IDF char-ngram intent classifier + slot extraction",
                "intents": [
                    "attendance_summary",
                    "at_risk",
                    "department_breakdown",
                    "student_lookup",
                    "recognition_events",
                    "system_help",
                ],
            },
            "rag": {
                "retriever": "TF-IDF (1-2 grams) + cosine similarity over live DB aggregates",
                "corpus": "KPIs, 14-day trend, department stats, at-risk scores, audit trail, settings, platform knowledge",
            },
            "llm": {
                "provider": cfg.llm_provider,
                "fallback": "grounded extractive answer from retrieved context",
            },
            "ml": {
                "riskModel": "scikit-learn MLPClassifier (16, 8) neural network",
                "note": "FaceNet-128 embeddings are computed client-side (face-api.js WebGL); matching and risk scoring run server-side on numpy/scikit-learn",
            },
        }
    )
