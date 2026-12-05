# ═══════════════════════════════════════════════════════════════
# AttendX AI — backend package bootstrap
#
# Puts the project root on sys.path so the sibling `ml/` package
# (Machine Learning · Deep Learning · RAG · LLM · NLP) is importable
# no matter how the backend is launched (run.sh, uvicorn module,
# instrumentation auto-spawn, containers). backend/ and ml/ are
# always siblings inside the repository root.
# ═══════════════════════════════════════════════════════════════
import sys
from pathlib import Path

_PROJECT_ROOT = str(Path(__file__).resolve().parents[2])
if _PROJECT_ROOT not in sys.path:
    sys.path.insert(0, _PROJECT_ROOT)
