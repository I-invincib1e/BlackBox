"""Game rules. No network calls, so this is easy to test and explain."""
import json
from pathlib import Path

SCENARIOS = json.loads((Path(__file__).parent / "scenarios.json").read_text(encoding="utf-8"))

def public(level):
    """What the browser may see: never the answer, hints or keywords."""
    s = SCENARIOS[level]
    return {k: s[k] for k in ("title", "call", "fixes")} | {
        "level": level, "total": len(SCENARIOS), "hints_left": len(s["hints"])}

def evidence(level, kind):
    return SCENARIOS[level]["evidence"][kind]

def hint(level, used):
    hints = SCENARIOS[level]["hints"]
    return hints[used] if used < len(hints) else None

def check(level, fix, reason):
    """A fix counts only if it is right AND the player can say why."""
    s = SCENARIOS[level]
    right = fix == s["answer"]
    explained = any(word in reason.lower() for word in s["keywords"])
    return {"right": right, "explained": explained, "solved": right and explained}
