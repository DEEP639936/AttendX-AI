# ═══════════════════════════════════════════════════════════════
# AttendX AI — NLP query understanding for the AI Assistant
#
# Two cooperating stages:
#   1. Intent classification — TF-IDF character-n-gram similarity
#      between the user's sentence and labelled intent examples
#      (scikit-learn TfidfVectorizer + cosine matching).
#   2. Slot (entity) extraction — regex + lexicon parsing of
#      departments, relative date ranges, statuses and student names.
#
# Fully self-contained: no external NLP service required.
# ═══════════════════════════════════════════════════════════════
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

# ── Intent training examples (few-shot corpus) ─────────────────
_INTENT_EXAMPLES = {
    "attendance_summary": [
        "what is the attendance rate",
        "show attendance summary",
        "how many students are present today",
        "overall attendance percentage",
        "attendance overview for the institution",
        "what percentage of students showed up",
        "attendance statistics",
    ],
    "at_risk": [
        "which students are at risk",
        "list students with low attendance",
        "who might fall behind",
        "students likely to drop below threshold",
        "risk of defaulting students",
        "worst attendees",
    ],
    "department_breakdown": [
        "attendance by department",
        "compare departments",
        "which department has the best attendance",
        "department wise statistics",
        "how is CSE doing compared to IT",
    ],
    "student_lookup": [
        "attendance of student",
        "show me STU101",
        "how often was arjun present",
        "find student priya patel",
        "attendance record for a specific student",
    ],
    "recognition_events": [
        "recent recognition events",
        "unknown faces detected",
        "how many faces were recognized today",
        "recognition activity",
        "failed liveness checks",
    ],
    "system_help": [
        "how does face recognition work",
        "what threshold is used",
        "explain the recognition pipeline",
        "how is attendance marked",
        "what is liveness detection",
        "privacy of biometric data",
    ],
}

# ── Slot-extraction lexicons ────────────────────────────────────
_DEPT_ALIASES = {
    "cse": "CSE",
    "computer science": "CSE",
    "it": "IT",
    "information technology": "IT",
    "ece": "ECE",
    "electronics": "ECE",
    "mech": "MECH",
    "mechanical": "MECH",
}

_STATUS_WORDS = {"present": "PRESENT", "late": "LATE", "absent": "ABSENT", "excused": "EXCUSED"}

_WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]


@dataclass
class ParsedQuery:
    intent: str
    confidence: float
    department: str | None = None
    status: str | None = None
    student_query: str | None = None
    from_date: str | None = None
    to_date: str | None = None
    keywords: list[str] = field(default_factory=list)


def _iso(d: datetime) -> str:
    return f"{d.year:04d}-{d.month:02d}-{d.day:02d}"


def extract_entities(text: str) -> dict:
    t = text.lower()

    department = None
    for alias, code in _DEPT_ALIASES.items():
        if re.search(rf"\b{re.escape(alias)}\b", t):
            department = code
            break

    status = None
    for word, code in _STATUS_WORDS.items():
        if re.search(rf"\b{word}\b", t):
            status = code
            break

    today = datetime.now()
    to_date, from_date = _iso(today), None

    if re.search(r"\btoday\b", t):
        from_date = _iso(today)
    elif re.search(r"\byesterday\b", t):
        from_date = to_date = _iso(today - timedelta(days=1))
    elif re.search(r"\bthis week\b", t):
        from_date = _iso(today - timedelta(days=today.weekday()))
    elif re.search(r"\blast week\b", t):
        from_date = _iso(today - timedelta(days=today.weekday() + 7))
        to_date = _iso(today - timedelta(days=today.weekday() + 1))
    elif re.search(r"\bthis month\b", t):
        from_date = _iso(today.replace(day=1))
    elif re.search(r"\blast month\b", t):
        first = (today.replace(day=1) - timedelta(days=1)).replace(day=1)
        from_date = _iso(first)
        to_date = _iso(today.replace(day=1) - timedelta(days=1))
    else:
        m = re.search(r"last (\d+) days?", t)
        if m:
            from_date = _iso(today - timedelta(days=int(m.group(1)) - 1))
        else:
            for i, wd in enumerate(_WEEKDAYS):
                if re.search(rf"\b{wd}\b", t):
                    delta = (today.weekday() - i) % 7 or 7
                    from_date = to_date = _iso(today - timedelta(days=delta))
                    break

    # Student reference: explicit code (STU\d+, STU-DEMO) or "student <name>".
    student_query = None
    m = re.search(r"\b((?:STU|stu)[-_]?[0-9A-Za-z]{2,12})\b", text)
    if m:
        student_query = m.group(1).upper()
    else:
        m = re.search(r"\b(?:of|for|about)\s+student\s+([A-Za-z][A-Za-z .'-]{1,40})", text, re.IGNORECASE)
        if m:
            student_query = m.group(1).strip()

    keywords = [w for w in re.findall(r"[a-z0-9]{3,}", t)]
    return {
        "department": department,
        "status": status,
        "studentQuery": student_query,
        "from": from_date,
        "to": to_date,
        "keywords": keywords,
    }


# ── TF-IDF intent classifier (lazy, rebuilt rarely) ─────────────
_vectorizer: TfidfVectorizer | None = None
_intent_matrix = None
_intent_names: list[str] = []


def _ensure_classifier() -> None:
    global _vectorizer, _intent_matrix, _intent_names
    if _vectorizer is not None:
        return
    docs, names = [], []
    for intent, examples in _INTENT_EXAMPLES.items():
        for ex in examples:
            docs.append(ex)
            names.append(intent)
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)
    _vectorizer = vec
    _intent_matrix = vec.fit_transform(docs)
    _intent_names = names


def parse_query(text: str) -> ParsedQuery:
    _ensure_classifier()
    entities = extract_entities(text)

    intent, confidence = "general", 0.0
    if text.strip():
        q = _vectorizer.transform([text])
        sims = cosine_similarity(q, _intent_matrix)[0]
        best_idx = int(sims.argmax())
        intent = _intent_names[best_idx]
        confidence = float(sims[best_idx])

    # Entity signals override weak classification.
    if entities["studentQuery"] and intent in ("general", "attendance_summary"):
        intent = "student_lookup"
    if entities["department"] and intent == "general":
        intent = "department_breakdown"

    return ParsedQuery(
        intent=intent,
        confidence=round(confidence, 3),
        department=entities["department"],
        status=entities["status"],
        student_query=entities["studentQuery"],
        from_date=entities["from"],
        to_date=entities["to"],
        keywords=entities["keywords"],
    )
