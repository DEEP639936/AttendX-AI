# ═══════════════════════════════════════════════════════════════
# AttendX AI — ml/ : Machine Learning · Deep Learning · RAG · LLM · NLP
#
# A standalone, backend-agnostic Python package used by the FastAPI
# service (../backend) and reusable in any Python process that can
# provide a SQLAlchemy session.
#
#   module             discipline    what it does
#   ───────────────    ──────────    ────────────────────────────────
#   risk_model.py      Deep Learning scikit-learn MLP neural network
#                                    (16→8 ReLU units) scoring each
#                                    student's attendance-dropout risk
#                                    from 5 engineered behavioural
#                                    features; persisted with joblib
#                                    to artifacts/attendance_risk.joblib
#   nlp.py             NLP           TF-IDF char-ngram intent
#                                    classification + regex/lexicon
#                                    slot extraction (departments,
#                                    dates, statuses, student codes)
#   rag.py             RAG           live-database knowledge corpus
#                                    (KPIs, trends, per-department
#                                    stats, risk scores, audit trail,
#                                    settings) + static platform
#                                    knowledge, embedded with TF-IDF
#                                    (1-2 grams) and retrieved by
#                                    cosine similarity
#   llm/client.py      LLM           pluggable providers:
#                                    ai-gateway (bundled Next.js
#                                    bridge) | OpenAI-compatible |
#                                    grounded extractive fallback
# ═══════════════════════════════════════════════════════════════

## Why a separate package

The AI/ML layer is deliberately isolated from the web layer:

- **No raw data ever reaches a model.** The LLM never writes SQL and
  never sees raw rows — every number in its prompt context is produced
  by `rag.build_corpus()` from real, RBAC-scoped queries.
- **No raw biometrics.** Face detection + 128-d FaceNet embeddings are
  computed client-side (face-api.js / TensorFlow.js, WebGL). This
  package only ever handles numeric vectors (cosine matching lives in
  `backend/app/services/recognition_service.py`).
- **Portable.** No backend imports at module scope — `rag.py` resolves
  the SQLAlchemy models lazily at call time, so you can unit-test the
  NLP/RAG/LLM modules without a database.

## Usage inside the backend

Nothing to install — the backend puts the repository root on `sys.path`
(`app/__init__.py`, plus `PYTHONPATH` in `run.sh`), so:

```python
from ml.nlp import parse_query
from ml.rag import index            # TF-IDF retrieval index (60s TTL)
from ml.llm.client import chat      # chat(messages, system, settings)
from ml.risk_model import predict_proba, extract_features
```

## Standalone usage

```bash
pip install numpy scikit-learn joblib httpx   # same pins as backend/requirements.txt

python3 - <<'PY'
from ml.nlp import parse_query
parsed = parse_query("show CSE absentees last week")
print(parsed.intent, parsed.department, parsed.from_date, parsed.to_date)
PY
```

## Endpoints backed by this package

| Endpoint | Modules used | Access |
|---|---|---|
| `GET /api/v1/ml/risk-scores` | `risk_model.extract_features`, `predict_proba`, `band` | staff + auditor |
| `POST /api/v1/ml/risk/retrain` | `risk_model.retrain` (+ audited) | ADMIN |
| `POST /api/v1/assistant/chat` | `nlp.parse_query` → `rag.index.retrieve` → `llm.client.chat` | staff + auditor |
| `GET /api/v1/assistant/capabilities` | live self-description of the stack | staff + auditor |

## Retraining policy

`attendance_risk.joblib` ships pre-trained on a documented synthetic
bootstrap cohort (4,000 samples, seed 42). As real attendance history
accumulates, `POST /api/v1/ml/risk/retrain` refits on observed outcomes
(label: attendance fell below 75% in the most recent school week),
augmenting with the synthetic cohort until ≥30 real samples exist.
Delete the artifact file to re-bootstrap.

## Honesty notes

- The risk model is a small, interpretable MLP — not a foundation model.
  Its synthetic bootstrap is documented, and probabilities are advisory
  (LOW / MEDIUM / HIGH bands), never automated decisions.
- `LLM_PROVIDER=none` (or a gateway outage) degrades gracefully to
  grounded extractive answers built only from retrieved context.
