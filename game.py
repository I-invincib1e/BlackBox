"""Game rules. No network calls, so this is easy to test and explain."""
import json
from pathlib import Path

SCENARIOS = json.loads((Path(__file__).parent / "scenarios.json").read_text(encoding="utf-8"))
EVIDENCE_KINDS = ("logs", "metrics", "code")
BASE_KEYTERMS = (
    "checkout",
    "TimeoutError",
    "database",
    "connection pool",
    "latency",
    "deploy",
    "Redis",
    "index",
    "cache",
    "OOMKilled",
    "backoff",
)


def stt_keyterms(level=None):
    """Return up to 50 concise domain keyterms for Saaras v4 recognition."""
    terms = list(BASE_KEYTERMS)
    if level is not None and 0 <= level < len(SCENARIOS):
        terms.extend(SCENARIOS[level].get("keyterms", []))
    seen = set()
    unique = []
    for raw in terms:
        term = str(raw).strip()[:64]
        if term and term not in seen:
            seen.add(term)
            unique.append(term)
    return unique[:50]


def public(level):
    """What the browser may see: never the answer, hints or keywords."""
    s = SCENARIOS[level]
    return {
        "title": s["title"],
        "severity": s.get("severity", "SEV-1"),
        "service": s.get("service", "prod-api"),
        "call": s["call"],
        "fixes": s["fixes"],
        "level": level,
        "total": len(SCENARIOS),
        "hints_left": len(s["hints"]),
    }


def evidence(level, kind):
    if kind not in EVIDENCE_KINDS:
        raise ValueError(f"Invalid evidence kind: {kind!r}")
    return SCENARIOS[level]["evidence"][kind]


def hint(level, used):
    hints = SCENARIOS[level]["hints"]
    return hints[used] if 0 <= used < len(hints) else None


def hints_remaining(level, used):
    total = len(SCENARIOS[level]["hints"])
    return max(0, total - max(0, used))


def keyword_explained(level, reason):
    s = SCENARIOS[level]
    lowered = reason.lower()
    return any(word in lowered for word in s["keywords"])


def offline_teammate_reply(level, question):
    """Deterministic text-mode fallback when Sarvam API is unavailable."""
    s = SCENARIOS[level]
    q = (question or "").lower()
    if any(w in q for w in ("cpu", "mem", "ram", "metric", "rate", "load", "traffic")):
        return f"Check Metrics — here is what I see: {s['evidence']['metrics']}"
    if any(w in q for w in ("log", "error", "deploy", "when", "timeout", "warn")):
        first_line = s["evidence"]["logs"].splitlines()[0]
        return f"From the logs right now: {first_line}. Open Logs to inspect the full trace."
    if any(w in q for w in ("code", "func", "line", "file", "query", "loop")):
        return "Pull up the Code tab — the bug is right in that function."
    return f"I'm still watching {s.get('service', 'the service')} melt down. Check Logs, Metrics, and Code."


def offline_debrief(stats):
    """Deterministic post-shift debrief when Sarvam API is unavailable."""
    solved = int(stats.get("solved", 0))
    total = int(stats.get("total", len(SCENARIOS)))
    hints = int(stats.get("hints", 0))
    wrong = int(stats.get("wrong", 0))
    elapsed = int(stats.get("elapsed_s", 0))
    return (
        f"Shift complete: resolved {solved}/{total} incidents in {elapsed}s "
        f"with {hints} hints and {wrong} failed deploys."
    )


def check(level, fix, reason, judge=None):
    """A fix counts only if it is right AND the player can say why."""
    s = SCENARIOS[level]
    right = fix == s["answer"]
    if not right:
        return {"right": False, "explained": False, "solved": False, "judge": "none", "feedback": ""}

    cleaned = (reason or "").strip()
    if not cleaned:
        return {
            "right": True,
            "explained": False,
            "solved": False,
            "judge": "none",
            "feedback": "Explain what caused the failure before applying the fix.",
        }

    if judge is not None:
        try:
            verdict = judge(s, s["fixes"][fix], cleaned)
            explained = bool(verdict["explained"])
            feedback = str(verdict.get("feedback", "")).strip()
            return {
                "right": True,
                "explained": explained,
                "solved": explained,
                "judge": "llm",
                "feedback": feedback,
            }
        except Exception as err:
            print("Judge fallback to keyword check:", err)

    explained = keyword_explained(level, cleaned)
    return {
        "right": True,
        "explained": explained,
        "solved": explained,
        "judge": "keyword",
        "feedback": "",
    }
