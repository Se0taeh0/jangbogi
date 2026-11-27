"""산복도로 승강기 알림 — 시연용 서버 (FastAPI + SQLite).

실행:  cd app && python3 -m uvicorn server:app --host 127.0.0.1 --port 8765

- 시설 자료: ../data/facilities.json 이 있으면 그것을, 없으면 app/sample_facilities.json([예시])을 읽는다.
- 운행 상태는 실시간 센서가 아니라 안내원·담당자의 입력(events 테이블)으로만 정해진다.
- 로그인 없음. 시연용이므로 127.0.0.1 에만 바인딩해서 쓴다.
"""

import json
import os
import sqlite3
import threading
from contextlib import asynccontextmanager, closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal, Optional, Union

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

APP_DIR = Path(__file__).resolve().parent
STATIC_DIR = APP_DIR / "static"
REAL_DATA = APP_DIR.parent / "data" / "facilities.json"
SAMPLE_DATA = APP_DIR / "sample_facilities.json"
# 환경 변수로 DB·자료 경로를 바꿀 수 있다 (테스트에서 임시 DB 사용).
DB_PATH = os.environ.get("SANBOK_DB") or str(APP_DIR / "state.db")
DATA_OVERRIDE = os.environ.get("SANBOK_DATA")

STATUS_LABELS = {"running": "운행 중", "stopped": "멈춤", "maintenance": "점검 예정/점검 중"}
REPORT_WINDOW_MIN = 60   # 주민 신고를 세는 시간 창(분)
SUSPECT_THRESHOLD = 2    # 이 횟수 이상 신고되면 '멈춤 의심'
NOTE_MAX = 200

_lock = threading.Lock()          # 쓰기 직렬화
_cache = {"path": None, "mtime": None, "facilities": [], "is_sample": True}


# ───────────────────────── 시간 ─────────────────────────
def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat(timespec="milliseconds")


def parse_ts(s: str) -> datetime:
    dt = datetime.fromisoformat(s)
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


# ───────────────────────── 시설 자료 ─────────────────────────
def _to_float(v):
    try:
        f = float(v)
        return f if f == f else None  # NaN 제외
    except (TypeError, ValueError):
        return None


def _normalise(raw: dict, idx: int) -> dict:
    """빠진 항목이 있어도 화면이 깨지지 않도록 기본값을 채운다."""
    f = dict(raw) if isinstance(raw, dict) else {}
    f["id"] = str(f.get("id") or f"fac-{idx + 1}")
    f["name"] = str(f.get("name") or f["id"])
    f["type"] = f.get("type") or "경사형 엘리베이터"
    f["gu"] = f.get("gu") or ""
    f["dong"] = f.get("dong") or ""
    f["lat"] = _to_float(f.get("lat"))
    f["lng"] = _to_float(f.get("lng"))
    f["coord_confidence"] = f.get("coord_confidence") or "approx"
    for key in ("address", "coord_source", "lower_name", "upper_name", "stairs_count",
                "hours", "operator", "opened"):
        f.setdefault(key, None)
    for key in ("known_issues", "bus_stops", "sources"):
        v = f.get(key)
        f[key] = [x for x in v if isinstance(x, dict)] if isinstance(v, list) else []
    rs = f.get("reported_status")
    f["reported_status"] = rs if isinstance(rs, dict) and rs.get("status") in STATUS_LABELS else None
    return f


def _read_file(path: Path) -> list[dict]:
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    items = data.get("facilities") if isinstance(data, dict) else data
    if not isinstance(items, list) or not items:
        raise ValueError("facilities 목록이 비어 있음")
    out, seen = [], set()
    for i, raw in enumerate(items):
        f = _normalise(raw, i)
        if f["id"] in seen:          # id 중복 방지
            f["id"] = f"{f['id']}-{i + 1}"
        seen.add(f["id"])
        out.append(f)
    return out


def _pick_data_path() -> Path:
    if DATA_OVERRIDE:
        return Path(DATA_OVERRIDE)
    return REAL_DATA if REAL_DATA.exists() else SAMPLE_DATA


def get_facilities() -> list[dict]:
    """시설 목록. 파일이 바뀌면(다른 작업자가 data/를 채우는 중일 수 있음) 다시 읽는다."""
    path = _pick_data_path()
    try:
        mtime = path.stat().st_mtime
    except OSError:
        path, mtime = SAMPLE_DATA, SAMPLE_DATA.stat().st_mtime
    if _cache["path"] == str(path) and _cache["mtime"] == mtime:
        return _cache["facilities"]
    try:
        facs = _read_file(path)
    except (OSError, ValueError) as exc:
        if _cache["facilities"]:     # 쓰는 도중의 깨진 파일이면 기존 자료 유지
            return _cache["facilities"]
        print(f"[sanbok] {path} 읽기 실패({exc}) → 예시 자료 사용")
        path = SAMPLE_DATA
        mtime = path.stat().st_mtime
        facs = _read_file(path)
    _cache.update(path=str(path), mtime=mtime, facilities=facs,
                  is_sample=(path.resolve() == SAMPLE_DATA.resolve()))
    seed_missing(facs)
    return facs


# ───────────────────────── DB ─────────────────────────
def db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=5)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with closing(db()) as conn, conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS events(
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 facility_id TEXT NOT NULL,
                 ts TEXT NOT NULL,
                 kind TEXT NOT NULL CHECK(kind IN ('status','report')),
                 status TEXT,
                 note TEXT,
                 actor TEXT NOT NULL CHECK(actor IN ('staff','resident','seed')),
                 demo INTEGER NOT NULL DEFAULT 0)"""
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_events_fac ON events(facility_id, id)")


def add_event(conn, facility_id, kind, status, note, actor, demo=0, ts=None) -> dict:
    ts = ts or iso(now_utc())
    cur = conn.execute(
        "INSERT INTO events(facility_id, ts, kind, status, note, actor, demo) VALUES (?,?,?,?,?,?,?)",
        (facility_id, ts, kind, status, note, actor, int(demo)),
    )
    return {"id": cur.lastrowid, "facility_id": facility_id, "ts": ts, "kind": kind,
            "status": status, "note": note, "actor": actor, "demo": int(demo)}


def seed_missing(facs: list[dict]) -> int:
    """상태 기록이 하나도 없는 시설에 초기 상태를 넣는다.

    - reported_status(공개 자료에 나온 상태)가 있으면 그 상태로, demo=0.
    - 없으면 '운행 중'으로 가정, demo=1 (확인된 값이 아니라는 표시).
    """
    added = 0
    with _lock, closing(db()) as conn, conn:
        have = {r[0] for r in conn.execute(
            "SELECT DISTINCT facility_id FROM events WHERE kind='status'")}
        for f in facs:
            if f["id"] in have:
                continue
            rs = f.get("reported_status")
            if rs:
                src = " · ".join(str(x) for x in (rs.get("source"), rs.get("date")) if x)
                note = str(rs.get("note") or "").strip()
                if src:
                    note = f"{note} (출처: {src})".strip()
                add_event(conn, f["id"], "status", rs["status"], note[:NOTE_MAX], "seed", demo=0)
            else:
                add_event(conn, f["id"], "status", "running", "초기값 · 현장 확인 전", "seed", demo=1)
            added += 1
    return added


# ───────────────────────── 상태 계산 ─────────────────────────
def compute_state(events: list[sqlite3.Row], now: datetime) -> dict:
    """한 시설의 이벤트(오래된 것부터)로 현재 상태와 통계를 계산한다."""
    status, note, updated_at, changed_at = "running", "", None, None
    updated_by, updated_demo = None, 0
    last_status_id = 0
    stop_count, stopped_sec, stopped_since = 0, 0.0, None
    prev = None
    for e in events:
        if e["kind"] != "status":
            continue
        ts = parse_ts(e["ts"])
        new = e["status"]
        if new != prev:
            changed_at = e["ts"]
            if new == "stopped":                 # 멈춤으로 들어가는 전환
                stop_count += 1
                stopped_since = ts
            elif prev == "stopped" and stopped_since is not None:
                stopped_sec += max(0.0, (ts - stopped_since).total_seconds())
                stopped_since = None
        prev = status = new
        note = e["note"] or ""
        updated_at, updated_by, updated_demo = e["ts"], e["actor"], e["demo"]
        last_status_id = e["id"]
    if status == "stopped" and stopped_since is not None:   # 아직 멈춰 있는 시간 포함
        stopped_sec += max(0.0, (now - stopped_since).total_seconds())

    window_start = now - timedelta(minutes=REPORT_WINDOW_MIN)
    recent = [e for e in events if e["kind"] == "report" and parse_ts(e["ts"]) >= window_start]
    # 마지막 상태 입력 뒤에 들어온 신고만 '의심' 판단에 쓴다 → 상태를 입력하면 의심이 풀린다.
    fresh = [e for e in recent if e["id"] > last_status_id]
    suspected = status == "running" and len(fresh) >= SUSPECT_THRESHOLD
    ago = None
    if updated_at:
        ago = max(0, int((now - parse_ts(updated_at)).total_seconds()))
    return {
        "status": status,
        "status_label": STATUS_LABELS.get(status, status),
        "status_note": note,
        "updated_at": updated_at,
        "updated_ago_sec": ago,
        "updated_by": updated_by,
        "updated_demo": bool(updated_demo),
        "changed_at": changed_at,
        "reports_60m": len(recent),
        "reports_since_update": len(fresh),
        "last_report_at": recent[-1]["ts"] if recent else None,
        "suspected": suspected,
        "stats": {
            "stop_count": stop_count,
            "total_stopped_minutes": round(stopped_sec / 60, 1),
            "total_stopped_seconds": int(stopped_sec),
        },
    }


def build_list() -> list[dict]:
    facs = get_facilities()
    now = now_utc()
    with closing(db()) as conn:
        rows = conn.execute("SELECT * FROM events ORDER BY id").fetchall()
    by_fac: dict[str, list] = {}
    for r in rows:
        by_fac.setdefault(r["facility_id"], []).append(r)
    return [{**f, **compute_state(by_fac.get(f["id"], []), now)} for f in facs]


def one_facility(facility_id: str) -> dict:
    for item in build_list():
        if item["id"] == facility_id:
            return item
    raise HTTPException(status_code=404, detail="없는 시설입니다")


def require_facility(facility_id) -> str:
    fid = str(facility_id)
    if not any(f["id"] == fid for f in get_facilities()):
        raise HTTPException(status_code=404, detail="없는 시설입니다")
    return fid


# ───────────────────────── 앱 ─────────────────────────
@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    facs = get_facilities()   # 읽으면서 비어 있는 시설은 초기 상태를 넣는다
    seed_missing(facs)
    print(f"[sanbok] 시설 {len(facs)}곳 · 자료 {_cache['path']} · DB {DB_PATH}")
    yield


app = FastAPI(title="산복도로 승강기 알림 (시연용)", lifespan=lifespan, docs_url=None, redoc_url=None)


@app.middleware("http")
async def no_store(request, call_next):
    # 시연 중 예전 화면이 캐시에 남지 않도록 한다.
    resp = await call_next(request)
    resp.headers["Cache-Control"] = "no-store"
    return resp


class StatusIn(BaseModel):
    facility_id: Union[str, int]
    status: Literal["running", "stopped", "maintenance"]
    note: Optional[str] = Field(default=None, max_length=NOTE_MAX)


class ReportIn(BaseModel):
    facility_id: Union[str, int]


@app.get("/api/facilities")
def api_facilities():
    """시설 목록 + 현재 상태·신고 수·통계."""
    return build_list()


@app.get("/api/meta")
def api_meta():
    facs = get_facilities()
    return {
        "count": len(facs),
        "is_sample": _cache["is_sample"],
        "data_file": _cache["path"],
        "server_time": iso(now_utc()),
        "report_window_min": REPORT_WINDOW_MIN,
        "suspect_threshold": SUSPECT_THRESHOLD,
    }


@app.post("/api/status")
def api_status(body: StatusIn):
    """안내원·담당자의 상태 입력. 입력하면 '멈춤 의심'이 풀린다."""
    fid = require_facility(body.facility_id)
    note = (body.note or "").strip()
    with _lock, closing(db()) as conn, conn:
        ev = add_event(conn, fid, "status", body.status, note, "staff")
    return {"ok": True, "event": ev, "facility": one_facility(fid)}


@app.post("/api/report")
def api_report(body: ReportIn):
    """주민의 '멈췄어요' 신고."""
    fid = require_facility(body.facility_id)
    with _lock, closing(db()) as conn, conn:
        ev = add_event(conn, fid, "report", None, "멈췄어요", "resident")
    fac = one_facility(fid)
    return {"ok": True, "event": ev, "reports_60m": fac["reports_60m"],
            "suspected": fac["suspected"], "status": fac["status"]}


@app.get("/api/events")
def api_events(facility_id: Optional[str] = None, limit: int = Query(default=100, ge=1, le=1000)):
    """이력(최신순)."""
    names = {f["id"]: f["name"] for f in get_facilities()}
    sql, args = "SELECT * FROM events", []
    if facility_id:
        sql += " WHERE facility_id = ?"
        args.append(facility_id)
    sql += " ORDER BY id DESC LIMIT ?"
    args.append(limit)
    with closing(db()) as conn:
        rows = conn.execute(sql, args).fetchall()
    return [{**dict(r), "facility_name": names.get(r["facility_id"], r["facility_id"]),
             "status_label": STATUS_LABELS.get(r["status"]) if r["status"] else None}
            for r in rows]


@app.post("/api/demo/reset")
def api_demo_reset():
    """시연 연습용: 이력을 모두 지우고 초기 상태를 다시 넣는다."""
    with _lock, closing(db()) as conn, conn:
        deleted = conn.execute("DELETE FROM events").rowcount
    seeded = seed_missing(get_facilities())
    return {"ok": True, "deleted": deleted, "seeded": seeded}


# ───────────────────────── 화면 ─────────────────────────
def _page(name: str) -> FileResponse:
    return FileResponse(STATIC_DIR / name, media_type="text/html; charset=utf-8")


@app.get("/", include_in_schema=False)
def page_resident():
    return _page("index.html")


@app.get("/staff", include_in_schema=False)
def page_staff():
    return _page("staff.html")


@app.get("/admin", include_in_schema=False)
def page_admin():
    return _page("admin.html")


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
