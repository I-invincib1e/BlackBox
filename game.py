"""Game rules. No network calls, so this is easy to test and explain."""
import json
from pathlib import Path

SCENARIOS = json.loads((Path(__file__).parent / "scenarios.json").read_text(encoding="utf-8"))
EVIDENCE_KINDS = ("logs", "metrics", "code")


def public(level):
    """What the browser may see: never the answer, hints or keywords."""
    s = SCENARIOS[level]
    return {k: s[k] for k in ("title", "call", "fixes")} | {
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
