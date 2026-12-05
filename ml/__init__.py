# ═══════════════════════════════════════════════════════════════
# AttendX AI — ml/ package
#
# Machine Learning · Deep Learning · RAG · LLM · NLP for the
# AttendX smart-attendance platform, packaged as a standalone,
# backend-agnostic Python package.
#
#   ml.risk_model   — Deep Learning : scikit-learn MLP neural network
#                     scoring per-student attendance-dropout risk
#                     (persisted to ml/artifacts/attendance_risk.joblib)
#   ml.nlp          — NLP           : TF-IDF intent classification +
#                     slot extraction for natural-language queries
#   ml.rag          — RAG           : live-database knowledge corpus +
#                     TF-IDF vector retrieval (grounded context)
#   ml.llm.client   — LLM           : pluggable providers
#                     (ai-gateway | OpenAI-compatible | extractive)
#
# Design rules:
#   • No direct SQL from the model layer — every number the LLM sees
#     comes from real queries built by the retrieval layer (rag.py
#     imports the backend's SQLAlchemy models lazily at call time).
#   • Raw biometric images are never handled here; matching operates
#     exclusively on numeric 128-d FaceNet embeddings (computed
#     client-side by face-api.js / TensorFlow.js).
#
# The backend (../backend) adds this package's parent directory to
# sys.path, so `import ml.xxx` works regardless of launch method.
# ═══════════════════════════════════════════════════════════════
