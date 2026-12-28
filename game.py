"""Game rules, authoritative incident state, and stdlib SQLite persistence."""
from collections import OrderedDict, deque
import contextlib
import ipaddress
import json
import os
from pathlib import Path
import random
import re
import sqlite3
import threading
import time
import uuid

SCENARIOS = json.loads((Path(__file__).parent / "scenarios.json").read_text(encoding="utf-8"))
EVIDENCE_KINDS = ("logs", "metrics", "code")
MAX_CUSTOM_SCENARIOS = 200
CUSTOM_SCENARIOS = OrderedDict()

DEFAULT_HEALTH = 48
DEFAULT_ERROR_RATE = 62
DEFAULT_SESSION_ID = "default"
DEFAULT_DB_PATH = Path(__file__).with_name("blackbox.db")
_DB_LOCK = threading.Lock()
_RATE_LOCK = threading.Lock()
_IP_WINDOWS = {}
_GEN_WINDOWS = {}
MAX_HISTORY_RUNS_PER_CLIENT = 50
MAX_BREAKDOWN_ITEMS = 12
ALLOWED_MODES = frozenset({"shift", "Shift", "custom", "guided", "interview"})
ALLOWED_GRADES = frozenset({"", "S", "A", "B", "C", "Ungraded"})
ALLOWED_VERDICTS = frozenset({"", "Strong Hire", "Hire", "Needs Practice", "Ungraded", "Not Assessed"})
_RNG = random.SystemRandom()
_TRUSTED_PROXY_NETS = (
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("100.64.0.0/10"),
    ipaddress.ip_network("169.254.0.0/16"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
    ipaddress.ip_network("fe80::/10"),
)

_DISMISSIVE_RE = re.compile(
    r"\b(?:pool|db|database|connection|connections|query|orders|orders\.email|email|cache|redis|key|keys|"
    r"retry|retries|loop|gateway|buffer|memory|heap|ram|service|system|index|it|everything)\s+"
    r"(?:is|are|looks?|seems?|appears?)\s+"
    r"(?:fine|ok|okay|good|healthy|normal|stable|working|clean|true|false)\b"
    r"|\b(?:is|are|was|were|looks?|seems?|appears?|will\s+never|can\s+never)\s+never\s+"
    r"(?:exhausted|full|leaking|slow|broken|down|failing|hit|saturated|blocked|leaked|looping|retrying|missing)\b"
    r"|\bnothing\s+(?:is\s+)?(?:wrong|broken|leaking)\b"
    r"|\bno\s+(?:bug|issue|problem|leak|errors?|loop|timeout)\b"
    r"|^\s*(?:[\w_.-]+\s+){1,3}(?:no|not|none|never|ok|okay|fine|good|true|false|yes)\s*\.?\s*$"
)

_REFUSAL_DEFENSE_RE = re.compile(
    r"\b(?:never|not|won't|will not|don't|do not|skip|avoid|refuse)\b"
    r"[^.!?\n]{0,45}\b(?:monitor\w*|alert\w*|metric\w*|rollback\w*|roll\s+back|canary|test\w*|validat\w*|check\w*|verify\w*)\b"
)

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

CHECKIN_TOPICS = (
    ("affected", "Who is affected?"),
    ("confirmed", "What have you confirmed?"),
    ("uncertain", "What remains uncertain?"),
    ("next_action", "What is your next action?"),
    ("escalate", "Should we escalate?"),
    ("verify", "How will you verify recovery?"),
)
CHECKIN_PROMPT_MAP = dict(CHECKIN_TOPICS)


def _db_path():
    raw = os.environ.get("BLACKBOX_DB", "").strip()
    return Path(raw) if raw else DEFAULT_DB_PATH


@contextlib.contextmanager
def _connect():
    path = _db_path()
    if str(path) != ":memory:":
        path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS custom_scenarios (
                sid TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                created_at REAL NOT NULL,
                updated_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                session_id TEXT NOT NULL,
                level_ref TEXT NOT NULL,
                base_logs TEXT NOT NULL,
                extra_logs TEXT NOT NULL,
                current_metrics TEXT NOT NULL,
                health INTEGER NOT NULL,
                error_rate INTEGER NOT NULL,
                wrong_count INTEGER NOT NULL,
                sla_ticks INTEGER NOT NULL DEFAULT 0,
                solved INTEGER NOT NULL DEFAULT 0,
                fix_order TEXT NOT NULL DEFAULT '[0,1,2,3]',
                updated_at REAL NOT NULL,
                PRIMARY KEY (session_id, level_ref)
            );
            CREATE TABLE IF NOT EXISTS runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                client_id TEXT NOT NULL,
                ts TEXT NOT NULL,
                title TEXT NOT NULL,
                category TEXT NOT NULL,
                category_label TEXT NOT NULL,
                mode TEXT NOT NULL,
                grade TEXT NOT NULL DEFAULT '',
                verdict TEXT NOT NULL DEFAULT '',
                score INTEGER NOT NULL,
                hints INTEGER NOT NULL,
                wrong INTEGER NOT NULL,
                elapsed INTEGER NOT NULL,
                solved INTEGER NOT NULL,
                breakdown TEXT NOT NULL,
                created_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS mastery (
                client_id TEXT NOT NULL,
                category TEXT NOT NULL,
                label TEXT NOT NULL DEFAULT '',
                attempts INTEGER NOT NULL,
                passes INTEGER NOT NULL,
                clean INTEGER NOT NULL,
                best INTEGER NOT NULL,
                PRIMARY KEY (client_id, category)
            );
            CREATE TABLE IF NOT EXISTS daily_usage (
                day TEXT NOT NULL,
                scope TEXT NOT NULL,
                count INTEGER NOT NULL,
                PRIMARY KEY (day, scope)
            );
            """
        )
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(sessions)").fetchall()}
        if "sla_ticks" not in cols:
            conn.execute("ALTER TABLE sessions ADD COLUMN sla_ticks INTEGER NOT NULL DEFAULT 0")
        if "fix_order" not in cols:
            conn.execute("ALTER TABLE sessions ADD COLUMN fix_order TEXT NOT NULL DEFAULT '[0,1,2,3]'")
        run_cols = {r["name"] for r in conn.execute("PRAGMA table_info(runs)").fetchall()}
        if "grade" not in run_cols:
            conn.execute("ALTER TABLE runs ADD COLUMN grade TEXT NOT NULL DEFAULT ''")
        if "verdict" not in run_cols:
            conn.execute("ALTER TABLE runs ADD COLUMN verdict TEXT NOT NULL DEFAULT ''")
        mast_cols = {r["name"] for r in conn.execute("PRAGMA table_info(mastery)").fetchall()}
        if "label" not in mast_cols:
            conn.execute("ALTER TABLE mastery ADD COLUMN label TEXT NOT NULL DEFAULT ''")
        conn.commit()
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _as_text(val):
    if isinstance(val, list):
        return "\n".join(str(x) for x in val).strip()
    return str(val or "").strip()


def _clean_session_id(session_id=None):
    clean = str(session_id or DEFAULT_SESSION_ID).strip()[:64]
    return clean or DEFAULT_SESSION_ID


def _level_key(level):
    if isinstance(level, int) and not isinstance(level, bool):
        return str(level)
    return str(level).strip()


def _parse_fix_order(raw_val, count=4):
    try:
        parsed = json.loads(raw_val or "[]")
        if (
            isinstance(parsed, list)
            and len(parsed) == count
            and sorted(parsed) == list(range(count))
        ):
            return parsed
    except Exception:
        pass
    return list(range(count))


def _state_dict(row, level):
    extra = row["extra_logs"] or ""
    base = row["base_logs"] or ""
    combined_logs = f"{base}\n{extra}" if extra else base
    return {
        "session_id": row["session_id"],
        "level": level,
        "base_logs": base,
        "extra_logs": extra,
        "logs": combined_logs,
        "metrics": row["current_metrics"],
        "health": int(row["health"]),
        "error_rate": int(row["error_rate"]),
        "wrong_count": int(row["wrong_count"]),
        "sla_ticks": int(row["sla_ticks"]),
        "solved": bool(row["solved"]),
    }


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
    call = str(raw.get("call", "Production is degrading—check logs now.")).strip()[:280]
    hints = [str(h).strip() for h in (raw.get("hints") or []) if str(h).strip()][:3]
    keywords = [str(k).strip().lower() for k in (raw.get("keywords") or []) if str(k).strip()]
    if not keywords:
        raise ValueError("Scenario must provide fallback keywords")
    keyterms = [str(t).strip()[:64] for t in (raw.get("keyterms") or []) if str(t).strip()][:20]

    groups = []
    for grp in raw.get("mechanism_groups") or []:
        if isinstance(grp, list):
            tokens = [str(w).strip().lower() for w in grp if str(w).strip()]
            if tokens:
                groups.append(tokens)

    self_check = str(raw.get("self_check") or "").strip() or (
        f"Expected fix: {fixes[answer]}. Verify how {', '.join(keywords[:3])} explain the failure on {service}."
    )
    defense_check = str(raw.get("defense_check") or "").strip() or (
        f"Deploy '{fixes[answer]}' via canary rollout, monitor error rate and saturation metrics on {service}, and auto-rollback on regression."
    )

    return {
        "id": str(raw.get("id", "custom")).strip()[:32] or "custom",
        "severity": sev_raw,
        "service": service,
        "title": title,
        "call": call,
        "evidence": {"logs": logs, "metrics": metrics, "code": code},
        "fixes": fixes,
        "answer": answer,
        "self_check": self_check,
        "defense_check": defense_check,
        "hints": hints,
        "keywords": keywords,
        "mechanism_groups": groups,
        "keyterms": keyterms,
        "consequences": raw.get("consequences") if isinstance(raw.get("consequences"), dict) else {},
    }


def register_scenario(raw):
    """Store a validated AI-generated scenario under an opaque persistent server ID."""
    scenario = normalize_scenario(raw)
    sid = f"gen_{uuid.uuid4().hex[:8]}"
    scenario["id"] = sid
    now = time.time()
    payload = json.dumps(scenario)
    with _DB_LOCK:
        CUSTOM_SCENARIOS[sid] = scenario
        while len(CUSTOM_SCENARIOS) > MAX_CUSTOM_SCENARIOS:
            CUSTOM_SCENARIOS.popitem(last=False)
        with _connect() as conn:
            conn.execute(
                """
                INSERT INTO custom_scenarios (sid, payload, created_at, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(sid) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
                """,
                (sid, payload, now, now),
            )
    return sid, scenario


def get_scenario(ref):
    """Resolve either an integer built-in level or a persisted generated scenario ID."""
    if isinstance(ref, int) and not isinstance(ref, bool):
        if 0 <= ref < len(SCENARIOS):
            return SCENARIOS[ref]
        raise ValueError(f"Unknown level: {ref}")
    if isinstance(ref, str) and ref:
        with _DB_LOCK:
            if ref in CUSTOM_SCENARIOS:
                CUSTOM_SCENARIOS.move_to_end(ref)
                return CUSTOM_SCENARIOS[ref]
            with _connect() as conn:
                row = conn.execute("SELECT payload FROM custom_scenarios WHERE sid = ?", (ref,)).fetchone()
                if row is not None:
                    scenario = normalize_scenario(json.loads(row["payload"]))
                    scenario["id"] = ref
                    CUSTOM_SCENARIOS[ref] = scenario
                    while len(CUSTOM_SCENARIOS) > MAX_CUSTOM_SCENARIOS:
                        CUSTOM_SCENARIOS.popitem(last=False)
                    return scenario
    raise ValueError(f"Unknown scenario reference: {ref!r}")


def _shuffled_order(count=4):
    order = list(range(count))
    _RNG.shuffle(order)
    return order


def init_session(level, session_id=None):
    """Create or reset authoritative incident state with per-session shuffled fixes."""
    s = get_scenario(level)
    sid = _clean_session_id(session_id)
    lkey = _level_key(level)
    now = time.time()
    base_logs = s["evidence"]["logs"]
    metrics = s["evidence"]["metrics"]
    order_json = json.dumps(_shuffled_order(len(s["fixes"])))
    with _DB_LOCK:
        with _connect() as conn:
            conn.execute(
                """
                INSERT INTO sessions (
                    session_id, level_ref, base_logs, extra_logs, current_metrics,
                    health, error_rate, wrong_count, sla_ticks, solved, fix_order, updated_at
                ) VALUES (?, ?, ?, '', ?, ?, ?, 0, 0, 0, ?, ?)
                ON CONFLICT(session_id, level_ref) DO UPDATE SET
                    base_logs = excluded.base_logs,
                    extra_logs = '',
                    current_metrics = excluded.current_metrics,
                    health = excluded.health,
                    error_rate = excluded.error_rate,
                    wrong_count = 0,
                    sla_ticks = 0,
                    solved = 0,
                    fix_order = excluded.fix_order,
                    updated_at = excluded.updated_at
                """,
                (sid, lkey, base_logs, metrics, DEFAULT_HEALTH, DEFAULT_ERROR_RATE, order_json, now),
            )
            row = conn.execute(
                "SELECT * FROM sessions WHERE session_id = ? AND level_ref = ?",
                (sid, lkey),
            ).fetchone()
    return _state_dict(row, level)


def _ensure_session_row(conn, level, sid):
    lkey = _level_key(level)
    row = conn.execute(
        "SELECT * FROM sessions WHERE session_id = ? AND level_ref = ?",
        (sid, lkey),
    ).fetchone()
    if row is not None:
        return row
    s = get_scenario(level)
    now = time.time()
    order_json = json.dumps(_shuffled_order(len(s["fixes"])))
    conn.execute(
        """
        INSERT INTO sessions (
            session_id, level_ref, base_logs, extra_logs, current_metrics,
            health, error_rate, wrong_count, sla_ticks, solved, fix_order, updated_at
        ) VALUES (?, ?, ?, '', ?, ?, ?, 0, 0, 0, ?, ?)
        """,
        (sid, lkey, s["evidence"]["logs"], s["evidence"]["metrics"], DEFAULT_HEALTH, DEFAULT_ERROR_RATE, order_json, now),
    )
    return conn.execute(
        "SELECT * FROM sessions WHERE session_id = ? AND level_ref = ?",
        (sid, lkey),
    ).fetchone()


def get_fix_order(level, session_id=None):
    """Return the fix permutation [orig_idx...] for a session (identity when session_id is None)."""
    s = get_scenario(level)
    count = len(s["fixes"])
    if session_id is None:
        return list(range(count))
    sid = _clean_session_id(session_id)
    with _DB_LOCK:
        with _connect() as conn:
            row = _ensure_session_row(conn, level, sid)
            return _parse_fix_order(row["fix_order"], count)


def resolve_fix_index(level, fix, session_id=None):
    """Map a presented fix index back to its canonical original scenario index."""
    s = get_scenario(level)
    if not isinstance(fix, int) or isinstance(fix, bool) or not 0 <= fix < len(s["fixes"]):
        raise ValueError(f"Invalid fix index: {fix}")
    order = get_fix_order(level, session_id=session_id)
    return order[fix]


def get_session_state(level, session_id=None):
    """Return authoritative live incident state, initializing baseline on first access."""
    get_scenario(level)
    sid = _clean_session_id(session_id)
    with _DB_LOCK:
        with _connect() as conn:
            row = _ensure_session_row(conn, level, sid)
    return _state_dict(row, level)


def apply_session_delta(
    level,
    session_id=None,
    health_delta=0,
    error_delta=0,
    extra_log="",
    metrics=None,
    wrong_delta=0,
    solved=None,
):
    """Atomically mutate authoritative session metrics, logs, health, and error rate."""
    get_scenario(level)
    sid = _clean_session_id(session_id)
    lkey = _level_key(level)
    with _DB_LOCK:
        with _connect() as conn:
            row = _ensure_session_row(conn, level, sid)
            health = max(5, min(100, int(row["health"]) + int(health_delta)))
            err = max(0, min(99, int(row["error_rate"]) + int(error_delta)))
            wrong = max(0, int(row["wrong_count"]) + int(wrong_delta))
            next_solved = int(row["solved"]) if solved is None else (1 if solved else 0)
            extra = row["extra_logs"] or ""
            addition = str(extra_log or "").strip()
            if addition:
                lines = [ln for ln in (f"{extra}\n{addition}" if extra else addition).splitlines() if ln.strip()]
                extra = "\n".join(lines[-24:])
            next_metrics = str(metrics).strip() if metrics and str(metrics).strip() else row["current_metrics"]
            now = time.time()
            conn.execute(
                """
                UPDATE sessions
                SET extra_logs = ?, current_metrics = ?, health = ?, error_rate = ?,
                    wrong_count = ?, solved = ?, updated_at = ?
                WHERE session_id = ? AND level_ref = ?
                """,
                (extra, next_metrics, health, err, wrong, next_solved, now, sid, lkey),
            )
            updated = conn.execute(
                "SELECT * FROM sessions WHERE session_id = ? AND level_ref = ?",
                (sid, lkey),
            ).fetchone()
    return _state_dict(updated, level)


def tick_session(level, sla_ticks, session_id=None):
    """Advance SLA pressure idempotently on the authoritative session state."""
    get_scenario(level)
    sid = _clean_session_id(session_id)
    lkey = _level_key(level)
    target_ticks = max(0, int(sla_ticks))
    with _DB_LOCK:
        with _connect() as conn:
            row = _ensure_session_row(conn, level, sid)
            if not row["solved"] and target_ticks > int(row["sla_ticks"]):
                delta = target_ticks - int(row["sla_ticks"])
                health = max(5, min(100, int(row["health"]) - 3 * delta))
                err = max(0, min(99, int(row["error_rate"]) + 2 * delta))
                conn.execute(
                    """
                    UPDATE sessions
                    SET health = ?, error_rate = ?, sla_ticks = ?, updated_at = ?
                    WHERE session_id = ? AND level_ref = ?
                    """,
                    (health, err, target_ticks, time.time(), sid, lkey),
                )
            updated = conn.execute(
                "SELECT * FROM sessions WHERE session_id = ? AND level_ref = ?",
                (sid, lkey),
            ).fetchone()
    return _state_dict(updated, level)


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


def public(level, session_id=None):
    """What the browser may see: never the answer, hints, keywords, or fix map."""
    s = get_scenario(level)
    is_custom = isinstance(level, str)
    order = get_fix_order(level, session_id=session_id)
    fixes = [s["fixes"][i] for i in order]
    return {
        "title": s["title"],
        "severity": s.get("severity", "SEV-1"),
        "service": s.get("service", "prod-api"),
        "call": s["call"],
        "fixes": fixes,
        "level": level,
        "total": 1 if is_custom else len(SCENARIOS),
        "custom": is_custom,
        "hints_left": len(s["hints"]),
    }


def evidence(level, kind, session_id=None):
    """Read evidence from the single authoritative session state."""
    if kind not in EVIDENCE_KINDS:
        raise ValueError(f"Invalid evidence kind: {kind!r}")
    if kind == "code":
        return get_scenario(level)["evidence"]["code"]
    state = get_session_state(level, session_id=session_id)
    return state["logs"] if kind == "logs" else state["metrics"]


def hint(level, used):
    hints = get_scenario(level)["hints"]
    return hints[used] if 0 <= used < len(hints) else None


def hints_remaining(level, used):
    total = len(get_scenario(level)["hints"])
    return max(0, total - max(0, used))


def _token_matches(lowered, token):
    tok = token.strip().lower()
    if not tok:
        return False
    if re.search(r"[^a-z0-9_]", tok):
        return tok in lowered
    return bool(re.search(rf"\b{re.escape(tok)}\b", lowered))


def self_check_text(scenario):
    """Return the reference root-cause self-check explanation for a scenario."""
    if scenario.get("self_check"):
        return str(scenario["self_check"]).strip()
    fix_label = scenario["fixes"][scenario["answer"]]
    kws = ", ".join((scenario.get("keywords") or [])[:3])
    return f"Expected fix: {fix_label}. Verify how {kws or 'the bug'} explains the telemetry failure."


def defense_check_text(scenario):
    """Return the reference rollout & rollback self-check answer for a scenario."""
    if scenario.get("defense_check"):
        return str(scenario["defense_check"]).strip()
    fix_label = scenario["fixes"][scenario["answer"]]
    svc = scenario.get("service", "prod-api")
    return f"Roll out '{fix_label}' via a small canary, watch {svc} error rate/latency metrics, and auto-rollback on regression."


def _tokenize_words(text):
    """Split text into non-empty Unicode words while preserving Indic combining marks."""
    return [
        tok
        for tok in re.findall(r"[^\s.,!?;:\"'`()\[\]{}।|/\-]+", (text or "").strip())
        if any(ch.isalnum() for ch in tok)
    ]


def validate_explanation_syntax(reason):
    """Reject empty, stub, or negated denial explanations before or without an LLM."""
    cleaned = (reason or "").strip()
    lowered = cleaned.lower()
    if not lowered:
        return False, "Explain what caused the failure before applying the fix."
    words = _tokenize_words(lowered)
    if _DISMISSIVE_RE.search(lowered):
        return False, "Explain the underlying failure mechanism instead of denying or dismissing the outage."
    if len(words) < 3:
        return False, "Provide a full root-cause explanation rather than a short fragment."
    return True, ""


def validate_defense_syntax(defense):
    """Reject empty, fragment, or monitoring/rollback-refusal rollout defenses."""
    cleaned = (defense or "").strip()
    lowered = cleaned.lower()
    if not lowered:
        return False, "Speak or type your rollout and rollback defense first."
    if _REFUSAL_DEFENSE_RE.search(lowered):
        return False, "Production changes require active monitoring and a concrete rollback signal."
    if len(_tokenize_words(lowered)) < 3:
        return False, "Explain how you will monitor and roll back the deployment."
    return True, ""


def explain_fallback(level, reason):
    """Deterministic causal explanation check helper; never grants a pass on its own."""
    s = get_scenario(level)
    ok_syntax, err_msg = validate_explanation_syntax(reason)
    if not ok_syntax:
        return False, err_msg
    lowered = (reason or "").strip().lower()
    groups = s.get("mechanism_groups") or []
    if groups:
        matched_groups = sum(1 for grp in groups if any(_token_matches(lowered, tok) for tok in grp))
        if matched_groups >= len(groups):
            return True, ""
        return False, "Identify both the affected component and why it fails under this load."

    words = _tokenize_words(lowered)
    hits = [kw for kw in s["keywords"] if _token_matches(lowered, kw)]
    needed = min(2, len(s["keywords"]))
    if len(words) >= 3 and len(set(hits)) >= needed:
        return True, ""
    return False, "Explain what broke and the causal mechanism shown in telemetry."


def keyword_explained(level, reason):
    return explain_fallback(level, reason)[0]


def offline_teammate_reply(level, question, session_id=None):
    """Deterministic text-mode fallback reading authoritative session state."""
    s = get_scenario(level)
    state = get_session_state(level, session_id=session_id)
    q = (question or "").lower()
    if any(w in q for w in ("cpu", "mem", "ram", "metric", "rate", "load", "traffic")):
        return f"Check Metrics — here is what I see (Health {state['health']}%, Err {state['error_rate']}%): {state['metrics']}"
    if any(w in q for w in ("log", "error", "deploy", "when", "timeout", "warn")):
        lines = [ln for ln in state["logs"].splitlines() if ln.strip()]
        target = lines[-1] if state["extra_logs"] and lines else (lines[0] if lines else "")
        return f"From the logs right now: {target}. Open Logs to inspect the full trace."
    if any(w in q for w in ("code", "func", "line", "file", "query", "loop")):
        return "Pull up the Code tab — the bug is right in that function."
    return f"I'm still watching {s.get('service', 'the service')} melt down (Health {state['health']}%). Check Logs, Metrics, and Code."


def offline_exec(level, command, session_id=None):
    """Deterministic CLI simulation fallback reading authoritative session state."""
    s = get_scenario(level)
    state = get_session_state(level, session_id=session_id)
    cmd = (command or "").strip().lower()
    svc = s.get("service", "prod-api")
    if cmd in ("help", "?"):
        return "Available tools: git log -n 3 | top | ps aux | tail -n 20 app.log | curl -i /health"
    if cmd.startswith("git"):
        return f"commit 8f31c2a (HEAD -> main) deploy {svc} latest\ncommit 4a19e02 previous stable release"
    if cmd.startswith(("top", "ps", "free", "htop")):
        return f"SERVICE={svc}  HEALTH={state['health']}%  ERR={state['error_rate']}%\n{state['metrics']}"
    if cmd.startswith(("tail", "cat", "grep", "journalctl", "kubectl logs")):
        return state["logs"]
    if cmd.startswith("curl"):
        status = "HTTP/1.1 200 OK" if state["solved"] else "HTTP/1.1 503 Service Unavailable"
        detail = "recovered" if state["solved"] else "degraded under current load"
        return f"{status}\nX-Service: {svc}\nX-Health: {state['health']}% err={state['error_rate']}%\nDetail: {detail}"
    return f"bash: simulated shell for {svc} (try: git log -n 3, top, tail app.log, curl -i /health)"


def offline_interview_probe(level):
    s = get_scenario(level)
    svc = s.get("service", "prod-api")
    return (
        f"Before shipping this fix to {svc}, how would you deploy it safely at peak traffic "
        "and what signal tells you to roll back?"
    )


def offline_interview_grade(level, defense):
    """Return ungraded with self-check and zero pass/bonus when interviewer is unavailable."""
    s = get_scenario(level)
    valid_syntax, syntax_msg = validate_defense_syntax(defense)
    feedback = (
        f"AI interviewer unavailable — marked ungraded (no pass, no bonus). {syntax_msg}".strip()
        if not valid_syntax
        else "AI interviewer unavailable — marked ungraded (no pass, no bonus). Compare your plan against the self-check answer."
    )
    return {
        "status": "ungraded",
        "ungraded": True,
        "passed": False,
        "bonus": 0,
        "rubric": None,
        "self_check": defense_check_text(s),
        "feedback": feedback,
    }


def _pick_checkin_topic(state, topic_key=None):
    if topic_key in CHECKIN_PROMPT_MAP:
        return topic_key
    if state.get("solved"):
        return "verify"
    if int(state.get("wrong_count", 0)) > 0 or int(state.get("health", 100)) <= 25:
        return "escalate"
    if state.get("extra_logs"):
        return "next_action"
    return "confirmed"


def offline_checkin_question(level, topic_key=None, session_id=None):
    """Generate a state-grounded teammate check-in question without leaking root cause."""
    s = get_scenario(level)
    state = get_session_state(level, session_id=session_id)
    chosen = _pick_checkin_topic(state, topic_key)
    svc = s.get("service", "prod-api")
    sev = s.get("severity", "SEV-1")
    h = state.get("health", 48)
    err = state.get("error_rate", 62)
    prompts = {
        "affected": f"{svc} is {sev} at {h}% health and {err}% error rate. Who is affected right now based on telemetry?",
        "confirmed": f"On {svc} ({sev}, error rate {err}%), what have you confirmed so far from the logs or metrics?",
        "uncertain": f"{svc} health is {h}% with {err}% errors. What key facts remain uncertain before we deploy?",
        "next_action": f"Metrics show {state.get('metrics', '')}. What is your next action on {svc} and why?",
        "escalate": f"{svc} dropped to {h}% health ({err}% errors, {state.get('wrong_count', 0)} failed deploys). Should we escalate now?",
        "verify": f"{svc} metrics currently show {state.get('metrics', '')}. How will you verify recovery safely?",
    }
    return chosen, prompts[chosen]


def _checkin_self_check(scenario, state, topic_key):
    svc = scenario.get("service", "prod-api")
    h = state.get("health", 48)
    err = state.get("error_rate", 62)
    return (
        f"Self-check ({CHECKIN_PROMPT_MAP.get(topic_key, 'Check-in')}): cite observed {svc} metrics "
        f"(health {h}%, err {err}%), state what is verified vs unverified, and specify a safe next step or escalation/verification signal."
    )


def evaluate_checkin_defense(level, question, answer, evaluator=None, topic_key="", session_id=None):
    """Grade incident communication against authoritative state, or return ungraded self-check."""
    s = get_scenario(level)
    state = get_session_state(level, session_id=session_id)
    cleaned = (answer or "").strip()
    if not cleaned:
        return {
            "status": "rejected",
            "ungraded": False,
            "passed": False,
            "rubric": None,
            "feedback": "Provide a concise spoken or typed status update first.",
            "state": state,
        }
    words = _tokenize_words(cleaned)
    lowered = cleaned.lower()
    if _DISMISSIVE_RE.search(lowered) or len(words) < 3:
        msg = "Base your update on observed telemetry, open uncertainties, and safe next steps."
        if evaluator is not None:
            return {
                "status": "rejected",
                "ungraded": False,
                "passed": False,
                "rubric": {
                    "evidence_used": 1,
                    "technical_accuracy": 1,
                    "handling_uncertainty": 1,
                    "decision_safety": 2,
                    "communication_clarity": 2,
                },
                "feedback": msg,
                "state": state,
            }
        return {
            "status": "rejected",
            "ungraded": False,
            "passed": False,
            "rubric": None,
            "self_check": _checkin_self_check(s, state, topic_key),
            "feedback": msg,
            "state": state,
        }

    if evaluator is not None:
        try:
            res = evaluator(s, state, question, cleaned)
            rubric = res.get("rubric") or {}
            passed = bool(res.get("passed"))
            return {
                "status": "passed" if passed else "needs_work",
                "ungraded": False,
                "passed": passed,
                "rubric": rubric,
                "feedback": str(res.get("feedback", "")).strip(),
                "state": state,
            }
        except Exception as err:
            print("Check-in evaluator unavailable, returning ungraded:", err)

    return {
        "status": "ungraded",
        "ungraded": True,
        "passed": False,
        "rubric": None,
        "self_check": _checkin_self_check(s, state, topic_key),
        "feedback": "AI communication evaluator unavailable — marked ungraded. Compare your update against the self-check criteria.",
        "state": state,
    }


def check_interview_defense(level, fix, defense, grader=None, session_id=None):
    """Grade rollout defense with LLM interviewer, or return ungraded with self-check."""
    s = get_scenario(level)
    orig_fix = resolve_fix_index(level, fix, session_id=session_id)
    cleaned = (defense or "").strip()
    valid_syntax, syntax_msg = validate_defense_syntax(cleaned)
    if not valid_syntax:
        if grader is not None:
            return {
                "status": "rejected",
                "ungraded": False,
                "passed": False,
                "bonus": 0,
                "rubric": {"diagnosis": 1, "production_safety": 1, "communication": 2},
                "feedback": syntax_msg,
            }
        return offline_interview_grade(level, cleaned)

    if grader is not None:
        try:
            res = grader(s, s["fixes"][orig_fix], cleaned)
            passed = bool(res.get("passed"))
            return {
                "status": "passed" if passed else "rejected",
                "ungraded": False,
                "passed": passed,
                "bonus": int(res.get("bonus", 250 if passed else 0)) if passed else 0,
                "rubric": res.get("rubric"),
                "feedback": str(res.get("feedback", "")).strip(),
            }
        except Exception as err:
            print("Interview grader unavailable, returning ungraded:", err)

    return offline_interview_grade(level, cleaned)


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


def offline_consequence(level, fix, session_id=None):
    """Return realistic system side effects when a wrong fix is deployed."""
    s = get_scenario(level)
    state = get_session_state(level, session_id=session_id)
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
        "metrics": f"{state['metrics']}  |  Post-deploy: DEGRADED",
        "reaction": f"'{fix_label}' didn't stop the outage on {svc}—metrics are still degrading!",
        "health_delta": -15,
        "error_delta": 14,
    }


def check(level, fix, reason, judge=None, consequence=None, session_id=None):
    """Evaluate a proposed fix + explanation; return ungraded if LLM judge is unavailable."""
    s = get_scenario(level)
    orig_fix = resolve_fix_index(level, fix, session_id=session_id)
    right = orig_fix == s["answer"]
    if not right:
        cons = None
        if consequence is not None:
            try:
                cons = consequence(s, s["fixes"][orig_fix], orig_fix)
            except Exception as err:
                print("Consequence fallback:", err)
        if not cons:
            cons = offline_consequence(level, orig_fix, session_id=session_id)
        updated_state = apply_session_delta(
            level,
            session_id=session_id,
            health_delta=cons.get("health_delta", -15),
            error_delta=cons.get("error_delta", 14),
            extra_log=cons.get("log", ""),
            metrics=cons.get("metrics"),
            wrong_delta=1,
        )
        return {
            "right": False,
            "explained": False,
            "solved": False,
            "ungraded": False,
            "status": "wrong_fix",
            "judge": "none",
            "bonus": 0,
            "feedback": "",
            "consequence": cons,
            "state": updated_state,
        }

    cleaned = (reason or "").strip()
    if not cleaned:
        return {
            "right": True,
            "explained": False,
            "solved": False,
            "ungraded": False,
            "status": "needs_explanation",
            "judge": "none",
            "bonus": 0,
            "feedback": "Explain what caused the failure before applying the fix.",
            "state": get_session_state(level, session_id=session_id),
        }

    valid_syntax, syntax_msg = validate_explanation_syntax(cleaned)
    if judge is not None and not valid_syntax:
        return {
            "right": True,
            "explained": False,
            "solved": False,
            "ungraded": False,
            "status": "rejected",
            "judge": "preflight",
            "bonus": 0,
            "feedback": syntax_msg,
            "state": get_session_state(level, session_id=session_id),
        }

    if judge is not None:
        try:
            verdict = judge(s, s["fixes"][orig_fix], cleaned)
            explained = bool(verdict["explained"])
            feedback = str(verdict.get("feedback", "")).strip()
            if explained:
                svc = s.get("service", "prod-api")
                state_now = get_session_state(level, session_id=session_id)
                target_health = max(state_now["health"] + 34, 88)
                target_err = min(max(4, state_now["error_rate"] - 45), 12)
                updated_state = apply_session_delta(
                    level,
                    session_id=session_id,
                    health_delta=target_health - state_now["health"],
                    error_delta=target_err - state_now["error_rate"],
                    extra_log=f"INFO  remediation verified on {svc} — error rate recovering",
                    metrics=f"Status: RECOVERING  |  Health: {target_health}%  |  Error rate: {target_err}%",
                    solved=True,
                )
            else:
                updated_state = get_session_state(level, session_id=session_id)
            return {
                "right": True,
                "explained": explained,
                "solved": explained,
                "ungraded": False,
                "status": "passed" if explained else "rejected",
                "judge": "llm",
                "bonus": 0,
                "feedback": feedback,
                "state": updated_state,
            }
        except Exception as err:
            print("Judge unavailable, returning ungraded:", err)

    feedback = (
        f"AI judge unavailable — marked ungraded (no pass, no bonus). {syntax_msg}".strip()
        if not valid_syntax
        else "AI judge unavailable — marked ungraded (no pass, no bonus). Compare your explanation with the self-check answer."
    )
    return {
        "right": True,
        "explained": False,
        "solved": False,
        "ungraded": True,
        "status": "ungraded",
        "judge": "ungraded",
        "bonus": 0,
        "self_check": self_check_text(s),
        "feedback": feedback,
        "state": get_session_state(level, session_id=session_id),
    }


def _clean_client_id(client_id=None):
    clean = re.sub(r"[^a-zA-Z0-9_-]", "", str(client_id or "default"))[:64]
    return clean or "default"


def get_history(client_id=None, limit=12):
    """Fetch persisted shift history and category mastery for a user profile."""
    cid = _clean_client_id(client_id)
    with _DB_LOCK:
        with _connect() as conn:
            run_rows = conn.execute(
                """
                SELECT ts, title, category, category_label, mode, grade, verdict,
                       score, hints, wrong, elapsed, solved, breakdown
                FROM runs WHERE client_id = ? ORDER BY id DESC LIMIT ?
                """,
                (cid, max(1, min(50, int(limit)))),
            ).fetchall()
            mastery_rows = conn.execute(
                "SELECT category, label, attempts, passes, clean, best FROM mastery WHERE client_id = ?",
                (cid,),
            ).fetchall()

    runs = []
    for r in run_rows:
        try:
            breakdown = json.loads(r["breakdown"] or "[]")
        except Exception:
            breakdown = []
        runs.append(
            {
                "ts": r["ts"],
                "title": r["title"],
                "topic": r["title"],
                "category": r["category"],
                "categoryLabel": r["category_label"],
                "mode": r["mode"],
                "grade": r["grade"],
                "verdict": r["verdict"],
                "score": int(r["score"]),
                "hints": int(r["hints"]),
                "wrong": int(r["wrong"]),
                "elapsed": int(r["elapsed"]),
                "elapsed_s": int(r["elapsed"]),
                "solved": int(r["solved"]),
                "breakdown": breakdown,
            }
        )
    mastery = {
        r["category"]: {
            "label": r["label"] or r["category"],
            "attempts": int(r["attempts"]),
            "passes": int(r["passes"]),
            "clean": int(r["clean"]),
            "best": int(r["best"]),
        }
        for r in mastery_rows
    }
    return {"runs": runs, "mastery": mastery}


def _bounded_int(val, key, lo, hi, default=0):
    if val is None or val == "":
        return default
    if isinstance(val, bool):
        raise ValueError(f"Invalid numeric field: {key}")
    if isinstance(val, (int, float)):
        if isinstance(val, float) and val != val:
            raise ValueError(f"Invalid numeric field: {key}")
        parsed = int(val)
    else:
        try:
            parsed = int(val)
        except (TypeError, ValueError) as err:
            raise ValueError(f"Invalid numeric field: {key}") from err
    if parsed < lo or parsed > hi:
        raise ValueError(f"Field out of allowed range: {key}")
    return parsed


def record_run(client_id, payload):
    """Persist a validated completed shift run and/or update category mastery counters."""
    cid = _clean_client_id(client_id)
    if not isinstance(payload, dict):
        raise ValueError("Expected run object")
    ts = str(payload.get("ts", ""))[:40]
    title = str(payload.get("title", "Production Shift")).strip()[:120] or "Production Shift"
    category = re.sub(r"[^a-zA-Z0-9_-]", "", str(payload.get("category", "pool")))[:32] or "custom"
    category_label = str(payload.get("categoryLabel", category)).strip()[:64] or category
    mode = str(payload.get("mode", "shift")).strip()[:32]
    if mode not in ALLOWED_MODES:
        raise ValueError(f"Unsupported run mode: {mode!r}")
    grade = str(payload.get("grade", "")).strip()[:16]
    if grade not in ALLOWED_GRADES:
        raise ValueError(f"Unsupported grade: {grade!r}")
    verdict = str(payload.get("verdict", "")).strip()[:32]
    if verdict not in ALLOWED_VERDICTS:
        raise ValueError(f"Unsupported verdict: {verdict!r}")
    score = _bounded_int(payload.get("score", 0), "score", 0, 50000, default=0)
    hints = _bounded_int(payload.get("hints", 0), "hints", 0, 500, default=0)
    wrong = _bounded_int(payload.get("wrong", 0), "wrong", 0, 500, default=0)
    elapsed = _bounded_int(payload.get("elapsed", payload.get("elapsed_s", 0)), "elapsed", 0, 86400, default=0)
    solved = _bounded_int(payload.get("solved", 0), "solved", 0, 25, default=0)
    raw_breakdown = payload.get("breakdown")
    if raw_breakdown is not None and not isinstance(raw_breakdown, list):
        raise ValueError("Breakdown must be a list")
    breakdown = []
    for item in (raw_breakdown or [])[:MAX_BREAKDOWN_ITEMS]:
        if isinstance(item, dict) and item.get("id"):
            breakdown.append(
                {
                    "id": re.sub(r"[^a-zA-Z0-9_-]", "", str(item["id"]))[:32],
                    "label": str(item.get("label") or item["id"]).strip()[:64],
                    "solved": bool(item.get("solved")),
                    "clean": bool(item.get("clean")),
                    "score": _bounded_int(item.get("score", 0), "breakdown.score", 0, 10000, default=0),
                }
            )
    mastery_only = bool(payload.get("mastery_only"))

    with _DB_LOCK:
        with _connect() as conn:
            if not mastery_only:
                conn.execute(
                    """
                    INSERT INTO runs (
                        client_id, ts, title, category, category_label, mode, grade, verdict,
                        score, hints, wrong, elapsed, solved, breakdown, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        cid,
                        ts,
                        title,
                        category,
                        category_label,
                        mode,
                        grade,
                        verdict,
                        score,
                        hints,
                        wrong,
                        elapsed,
                        solved,
                        json.dumps(breakdown),
                        time.time(),
                    ),
                )
                conn.execute(
                    """
                    DELETE FROM runs WHERE client_id = ? AND id NOT IN (
                        SELECT id FROM runs WHERE client_id = ? ORDER BY id DESC LIMIT ?
                    )
                    """,
                    (cid, cid, MAX_HISTORY_RUNS_PER_CLIENT),
                )
            cats = breakdown if breakdown else (
                [
                    {
                        "id": category,
                        "label": category_label,
                        "solved": solved > 0,
                        "clean": solved > 0 and hints == 0 and wrong == 0,
                        "score": score,
                    }
                ]
                if mastery_only
                else []
            )
            for item in cats:
                if not item.get("id"):
                    continue
                cat_id = item["id"]
                cat_label = str(item.get("label") or category_label or cat_id)[:64]
                cur = conn.execute(
                    "SELECT attempts, passes, clean, best FROM mastery WHERE client_id = ? AND category = ?",
                    (cid, cat_id),
                ).fetchone()
                attempts = (int(cur["attempts"]) if cur else 0) + 1
                passes = (int(cur["passes"]) if cur else 0) + (1 if item.get("solved") else 0)
                clean = (int(cur["clean"]) if cur else 0) + (1 if item.get("clean") else 0)
                best = max(int(cur["best"]) if cur else 0, int(item.get("score") or score))
                conn.execute(
                    """
                    INSERT INTO mastery (client_id, category, label, attempts, passes, clean, best)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(client_id, category) DO UPDATE SET
                        label = excluded.label,
                        attempts = excluded.attempts,
                        passes = excluded.passes,
                        clean = excluded.clean,
                        best = excluded.best
                    """,
                    (cid, cat_id, cat_label, attempts, passes, clean, best),
                )
    return get_history(cid)


def clear_history(client_id=None):
    """Delete persisted shift history and mastery for a user profile."""
    cid = _clean_client_id(client_id)
    with _DB_LOCK:
        with _connect() as conn:
            conn.execute("DELETE FROM runs WHERE client_id = ?", (cid,))
            conn.execute("DELETE FROM mastery WHERE client_id = ?", (cid,))
    return {"runs": [], "mastery": {}}


def _parse_ip_token(raw):
    text = str(raw or "").strip().strip('"').strip("'")
    if not text:
        return None
    if text.startswith("[") and "]" in text:
        text = text[1 : text.index("]")]
    elif text.count(":") == 1 and "." in text:
        text = text.split(":", 1)[0]
    try:
        return str(ipaddress.ip_address(text))
    except ValueError:
        return None


def _is_trusted_proxy_peer(peer_ip):
    parsed = _parse_ip_token(peer_ip)
    if not parsed:
        return False
    ip_obj = ipaddress.ip_address(parsed)
    return any(ip_obj in net for net in _TRUSTED_PROXY_NETS if net.version == ip_obj.version)


def extract_client_ip(headers, peer_ip):
    """Resolve real client IP safely behind hosting proxies without trusting client-spoofed left hops."""
    peer = _parse_ip_token(peer_ip) or str(peer_ip or "0.0.0.0")
    trust_mode = os.environ.get("BLACKBOX_TRUST_PROXY", "auto").strip().lower()
    if trust_mode in ("0", "false", "no", "off"):
        return peer
    if trust_mode not in ("1", "true", "yes", "on") and not _is_trusted_proxy_peer(peer):
        return peer

    try:
        hops = max(1, int(os.environ.get("BLACKBOX_PROXY_HOPS", "1")))
    except ValueError:
        hops = 1

    xff = headers.get("X-Forwarded-For", "") if headers else ""
    if xff:
        ips = [ip for part in xff.split(",") if (ip := _parse_ip_token(part))]
        if ips:
            return ips[-hops] if len(ips) >= hops else ips[0]

    for hdr in ("X-Real-IP", "CF-Connecting-IP", "Fly-Client-IP"):
        val = _parse_ip_token(headers.get(hdr, "") if headers else "")
        if val:
            return val
    return peer


def _env_int(name, default):
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        return max(0, int(raw))
    except ValueError:
        return default


def check_rate_limit(client_ip, cost=1, scope="default", now=None):
    """Enforce per-IP sliding window, daily cap, generation budget, and global daily cap."""
    ts = float(now if now is not None else time.time())
    ip_rpm = _env_int("BLACKBOX_IP_RPM", 60)
    ip_daily = _env_int("BLACKBOX_IP_DAILY", 250)
    global_daily = _env_int("BLACKBOX_GLOBAL_DAILY", 2000)
    gen_rpm = _env_int("BLACKBOX_GEN_RPM", 8)
    gen_daily = _env_int("BLACKBOX_GEN_DAILY", 30)

    day = time.strftime("%Y-%m-%d", time.gmtime(ts))
    retry_midnight = max(1, 86400 - (int(ts) % 86400))
    ip_scope = f"ip:{client_ip}"
    gen_scope = f"gen:{client_ip}"
    win_key = (str(_db_path()), client_ip)

    with _RATE_LOCK:
        dq = _IP_WINDOWS.setdefault(win_key, deque())
        gdq = _GEN_WINDOWS.setdefault(win_key, deque())
        cutoff = ts - 60.0
        while dq and dq[0] <= cutoff:
            dq.popleft()
        while gdq and gdq[0] <= cutoff:
            gdq.popleft()

        with _DB_LOCK:
            with _connect() as conn:
                g_row = conn.execute(
                    "SELECT count FROM daily_usage WHERE day = ? AND scope = '__global__'",
                    (day,),
                ).fetchone()
                ip_row = conn.execute(
                    "SELECT count FROM daily_usage WHERE day = ? AND scope = ?",
                    (day, ip_scope),
                ).fetchone()
                gen_row = (
                    conn.execute(
                        "SELECT count FROM daily_usage WHERE day = ? AND scope = ?",
                        (day, gen_scope),
                    ).fetchone()
                    if scope == "gen"
                    else None
                )
                g_used = int(g_row["count"]) if g_row else 0
                ip_used = int(ip_row["count"]) if ip_row else 0
                gen_used = int(gen_row["count"]) if gen_row else 0

                if g_used + cost > global_daily:
                    return False, "Daily service AI capacity reached. Please retry after UTC midnight or switch to offline mode.", retry_midnight
                if ip_used + cost > ip_daily:
                    return False, "Daily per-IP request limit reached. Please retry tomorrow (UTC).", retry_midnight
                if ip_rpm <= 0:
                    return False, "Rate limit exceeded for your IP.", 60
                if len(dq) >= ip_rpm:
                    retry_after = max(1, int(60.0 - (ts - dq[0])) + 1)
                    return False, f"Rate limit exceeded for your IP. Retry in {retry_after}s.", retry_after

                if scope == "gen":
                    if gen_used + cost > gen_daily:
                        return False, "Daily custom scenario generation limit reached for your IP.", retry_midnight
                    if gen_rpm <= 0:
                        return False, "Scenario generation rate limit exceeded.", 60
                    if len(gdq) >= gen_rpm:
                        retry_after = max(1, int(60.0 - (ts - gdq[0])) + 1)
                        return False, f"Generation rate limit reached. Retry in {retry_after}s.", retry_after

                conn.execute(
                    """
                    INSERT INTO daily_usage (day, scope, count) VALUES (?, '__global__', ?)
                    ON CONFLICT(day, scope) DO UPDATE SET count = count + excluded.count
                    """,
                    (day, cost),
                )
                conn.execute(
                    """
                    INSERT INTO daily_usage (day, scope, count) VALUES (?, ?, ?)
                    ON CONFLICT(day, scope) DO UPDATE SET count = count + excluded.count
                    """,
                    (day, ip_scope, cost),
                )
                if scope == "gen":
                    conn.execute(
                        """
                        INSERT INTO daily_usage (day, scope, count) VALUES (?, ?, ?)
                        ON CONFLICT(day, scope) DO UPDATE SET count = count + excluded.count
                        """,
                        (day, gen_scope, cost),
                    )
                    gdq.append(ts)
                dq.append(ts)
    return True, "", 0
