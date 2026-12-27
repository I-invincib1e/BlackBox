"""Game rules. No network calls, so this is easy to test and explain."""
from collections import OrderedDict
import json
from pathlib import Path
import uuid

SCENARIOS = json.loads((Path(__file__).parent / "scenarios.json").read_text(encoding="utf-8"))
EVIDENCE_KINDS = ("logs", "metrics", "code")
MAX_CUSTOM_SCENARIOS = 200
CUSTOM_SCENARIOS = OrderedDict()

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


def _as_text(val):
    if isinstance(val, list):
        return "\n".join(str(x) for x in val).strip()
    return str(val or "").strip()


def normalize_scenario(raw):
    """Validate and normalize a scenario dict (built-in or LLM-generated)."""
    if not isinstance(raw, dict):
        raise ValueError("Scenario must be a JSON object")
    ev = raw.get("evidence") or {}
    if not isinstance(ev, dict):
        raise ValueError("Missing evidence object")
    logs = _as_text(ev.get("logs"))
    metrics = _as_text(ev.get("metrics"))
    code = _as_text(ev.get("code"))
    if not (logs and metrics and code):
        raise ValueError("Scenario evidence must include logs, metrics, and code")

    fixes = [str(f).strip() for f in (raw.get("fixes") or []) if str(f).strip()]
    answer = raw.get("answer")
    if not isinstance(answer, int) or isinstance(answer, bool) or not 0 <= answer < len(fixes):
        raise ValueError(f"Invalid scenario answer index: {answer!r}")
    if len(fixes) > 4:
        correct_fix = fixes[answer]
        others = [f for i, f in enumerate(fixes) if i != answer][:3]
        fixes = others + [correct_fix]
        answer = 3
    if len(fixes) != 4:
        raise ValueError("Scenario must provide exactly 4 fixes")

    sev_raw = str(raw.get("severity", "SEV-1")).strip().upper()
    if sev_raw in ("0", "1", "2"):
        sev_raw = f"SEV-{sev_raw}"
    if sev_raw not in ("SEV-0", "SEV-1", "SEV-2"):
        sev_raw = "SEV-1"

    title = str(raw.get("title", "Production Incident")).strip()[:120]
    service = str(raw.get("service", "prod-api")).strip()[:60] or "prod-api"
    call = str(raw.get("call", "Production is throwing errors. I need you on this now.")).strip()[:400]
    hints = [str(h).strip() for h in (raw.get("hints") or []) if str(h).strip()][:2]
    keywords = [str(k).strip().lower() for k in (raw.get("keywords") or []) if str(k).strip()]
    if not keywords:
        keywords = [w.lower() for w in fixes[answer].split() if len(w) > 3][:5] or ["fix"]
    keyterms = [str(t).strip()[:64] for t in (raw.get("keyterms") or []) if str(t).strip()][:20]

    return {
        "id": str(raw.get("id", "custom")).strip()[:32] or "custom",
        "severity": sev_raw,
        "service": service,
        "title": title,
        "call": call,
        "evidence": {"logs": logs, "metrics": metrics, "code": code},
        "fixes": fixes,
        "answer": answer,
        "hints": hints,
        "keywords": keywords,
        "keyterms": keyterms,
        "consequences": raw.get("consequences") if isinstance(raw.get("consequences"), dict) else {},
    }


def register_scenario(raw):
    """Store a validated AI-generated scenario under an opaque server-side ID."""
    scenario = normalize_scenario(raw)
    sid = f"gen_{uuid.uuid4().hex[:8]}"
    scenario["id"] = sid
    CUSTOM_SCENARIOS[sid] = scenario
    while len(CUSTOM_SCENARIOS) > MAX_CUSTOM_SCENARIOS:
        CUSTOM_SCENARIOS.popitem(last=False)
    return sid, scenario


def get_scenario(ref):
    """Resolve either an integer built-in level or a generated scenario ID."""
    if isinstance(ref, int) and not isinstance(ref, bool):
        if 0 <= ref < len(SCENARIOS):
            return SCENARIOS[ref]
        raise ValueError(f"Unknown level: {ref}")
    if isinstance(ref, str) and ref in CUSTOM_SCENARIOS:
        CUSTOM_SCENARIOS.move_to_end(ref)
        return CUSTOM_SCENARIOS[ref]
    raise ValueError(f"Unknown scenario reference: {ref!r}")


def stt_keyterms(level=None):
    """Return up to 50 concise domain keyterms for Saaras v4 recognition."""
    terms = list(BASE_KEYTERMS)
    if level is not None:
        try:
            terms.extend(get_scenario(level).get("keyterms", []))
        except ValueError:
            pass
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
    s = get_scenario(level)
    is_custom = isinstance(level, str)
    return {
        "title": s["title"],
        "severity": s.get("severity", "SEV-1"),
        "service": s.get("service", "prod-api"),
        "call": s["call"],
        "fixes": s["fixes"],
        "level": level,
        "total": 1 if is_custom else len(SCENARIOS),
        "custom": is_custom,
        "hints_left": len(s["hints"]),
    }


def evidence(level, kind):
    if kind not in EVIDENCE_KINDS:
        raise ValueError(f"Invalid evidence kind: {kind!r}")
    return get_scenario(level)["evidence"][kind]


def hint(level, used):
    hints = get_scenario(level)["hints"]
    return hints[used] if 0 <= used < len(hints) else None


def hints_remaining(level, used):
    total = len(get_scenario(level)["hints"])
    return max(0, total - max(0, used))


def keyword_explained(level, reason):
    s = get_scenario(level)
    lowered = reason.lower()
    return any(word in lowered for word in s["keywords"])


def offline_teammate_reply(level, question):
    """Deterministic text-mode fallback when Sarvam API is unavailable."""
    s = get_scenario(level)
    q = (question or "").lower()
    if any(w in q for w in ("cpu", "mem", "ram", "metric", "rate", "load", "traffic")):
        return f"Check Metrics — here is what I see: {s['evidence']['metrics']}"
    if any(w in q for w in ("log", "error", "deploy", "when", "timeout", "warn")):
        first_line = s["evidence"]["logs"].splitlines()[0]
        return f"From the logs right now: {first_line}. Open Logs to inspect the full trace."
    if any(w in q for w in ("code", "func", "line", "file", "query", "loop")):
        return "Pull up the Code tab — the bug is right in that function."
    return f"I'm still watching {s.get('service', 'the service')} melt down. Check Logs, Metrics, and Code."


def offline_exec(level, command):
    """Deterministic CLI simulation fallback when Sarvam API is unavailable."""
    s = get_scenario(level)
    cmd = (command or "").strip().lower()
    svc = s.get("service", "prod-api")
    if cmd in ("help", "?"):
        return "Available tools: git log -n 3 | top | ps aux | tail -n 20 app.log | curl -i /health"
    if cmd.startswith("git"):
        return f"commit 8f31c2a (HEAD -> main) deploy {svc} latest\ncommit 4a19e02 previous stable release"
    if cmd.startswith(("top", "ps", "free", "htop")):
        return f"SERVICE={svc}\n{s['evidence']['metrics']}"
    if cmd.startswith(("tail", "cat", "grep", "journalctl", "kubectl logs")):
        return s["evidence"]["logs"]
    if cmd.startswith("curl"):
        return f"HTTP/1.1 503 Service Unavailable\nX-Service: {svc}\nDetail: degraded under current load"
    return f"bash: simulated shell for {svc} (try: git log -n 3, top, tail app.log, curl -i /health)"


def offline_interview_probe(level):
    s = get_scenario(level)
    svc = s.get("service", "prod-api")
    return (
        f"Before shipping this fix to {svc}, how would you deploy it safely at peak traffic "
        "and what signal tells you to roll back?"
    )


def offline_interview_grade(level, defense):
    text = (defense or "").lower().strip()
    signals = ("rollback", "canary", "monitor", "metric", "alert", "latency", "error", "lock", "test", "gradual", "zero")
    hits = sum(1 for w in signals if w in text)
    passed = len(text) >= 15 and hits >= 1
    safety = 4 if hits >= 2 else (3 if passed else 2)
    comm = 4 if len(text) >= 25 else 3
    return {
        "passed": passed,
        "bonus": 200 if passed else 0,
        "rubric": {"diagnosis": 4, "production_safety": safety, "communication": comm},
        "feedback": "Good rollout and monitoring thinking." if passed else "Mention how you would validate metrics or roll back safely.",
    }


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


def offline_consequence(level, fix):
    """Return realistic system side effects when a wrong fix is deployed."""
    s = get_scenario(level)
    preset = (s.get("consequences") or {}).get(str(fix))
    if isinstance(preset, dict) and preset.get("log") and preset.get("metrics"):
        return {
            "log": preset["log"],
            "metrics": preset["metrics"],
            "reaction": preset.get("reaction", "That deploy didn't fix the root cause—errors are climbing."),
            "health_delta": -15,
            "error_delta": 14,
        }
    fix_label = s["fixes"][fix]
    svc = s.get("service", "prod-api")
    return {
        "log": f"WARN  deployed '{fix_label}' on {svc}\nERROR symptom persists — alerts firing at higher rate",
        "metrics": f"{s['evidence']['metrics']}  |  Post-deploy: DEGRADED",
        "reaction": f"'{fix_label}' didn't stop the outage on {svc}—metrics are still degrading!",
        "health_delta": -15,
        "error_delta": 14,
    }


def check(level, fix, reason, judge=None, consequence=None):
    """A fix counts only if it is right AND the player can say why."""
    s = get_scenario(level)
    right = fix == s["answer"]
    if not right:
        cons = None
        if consequence is not None:
            try:
                cons = consequence(s, s["fixes"][fix], fix)
            except Exception as err:
                print("Consequence fallback:", err)
        if not cons:
            cons = offline_consequence(level, fix)
        return {
            "right": False,
            "explained": False,
            "solved": False,
            "judge": "none",
            "feedback": "",
            "consequence": cons,
        }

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
