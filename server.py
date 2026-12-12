"""HTTP server and REST API for the Algorithmic Academic Scheduling Platform."""

from __future__ import annotations

import json
import mimetypes
import os
import sys
import threading
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"

if __package__ in (None, ""):
    _backend_dir = Path(__file__).resolve().parent
    if str(BASE_DIR) not in sys.path:
        sys.path.insert(0, str(BASE_DIR))
    try:
        from backend.models import Batch, Course, Faculty, Institution, Room, SessionAssignment, TimeConfig, verify_schedule
    except ModuleNotFoundError:
        import importlib.util

        _spec = importlib.util.spec_from_file_location(
            "backend",
            str(_backend_dir / "__init__.py"),
            submodule_search_locations=[str(_backend_dir)],
        )
        if _spec and _spec.loader:
            _pkg = importlib.util.module_from_spec(_spec)
            sys.modules["backend"] = _pkg
            _spec.loader.exec_module(_pkg)
        from backend.models import Batch, Course, Faculty, Institution, Room, SessionAssignment, TimeConfig, verify_schedule
    from backend.presets import PRESETS
    from backend.recommender import recommend_swaps
    from backend.solver import TimetableSolver
else:
    from .models import Batch, Course, Faculty, Institution, Room, SessionAssignment, TimeConfig, verify_schedule
    from .presets import PRESETS
    from .recommender import recommend_swaps
    from .solver import TimetableSolver


class SchedulerAppState:
    """Thread-safe in-memory state with undo history for the scheduling workspace."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.institution: Institution = PRESETS["engineering_campus"]["builder"]()
        self.active_preset: str = "engineering_campus"
        self.assignments: List[SessionAssignment] = []
        self.last_telemetry: Dict[str, Any] = {}
        self.undo_stack: List[Dict[str, Any]] = []
        self._solve_initial()

    def _solve_initial(self) -> None:
        res = TimetableSolver(self.institution, seed=42).solve()
        if res["success"]:
            self.assignments = [SessionAssignment.from_dict(a) for a in res["assignments"]]
            self.last_telemetry = res["telemetry"]

    def push_undo(self, label: str) -> None:
        self.undo_stack.append(
            {
                "label": label,
                "institution": self.institution.to_dict(),
                "assignments": [a.to_dict() for a in self.assignments],
                "telemetry": dict(self.last_telemetry),
            }
        )
        if len(self.undo_stack) > 20:
            self.undo_stack.pop(0)

    def snapshot(self) -> Dict[str, Any]:
        verif = verify_schedule(self.institution, self.assignments)
        return {
            "active_preset": self.active_preset,
            "institution": self.institution.to_dict(),
            "assignments": [a.to_dict() for a in self.assignments],
            "verification": verif,
            "telemetry": self.last_telemetry,
            "undo_count": len(self.undo_stack),
            "undo_top_label": self.undo_stack[-1]["label"] if self.undo_stack else None,
            "presets": [
                {"id": k, "name": v["name"], "description": v["description"]}
                for k, v in PRESETS.items()
            ],
        }


APP_STATE = SchedulerAppState()


class SchedulerHandler(BaseHTTPRequestHandler):
    server_version = "AcademicScheduler/1.0"

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        # Keep console output concise
        return

    def _send_json(self, status: int, payload: Dict[str, Any]) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        body = self.rfile.read(length)
        return json.loads(body.decode("utf-8"))

    def _serve_static(self, rel_path: str) -> None:
        if rel_path in ("", "/"):
            rel_path = "index.html"
        else:
            rel_path = rel_path.lstrip("/")

        target = (FRONTEND_DIR / rel_path).resolve()
        if not str(target).startswith(str(FRONTEND_DIR.resolve())) or not target.is_file():
            self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Not found: {rel_path}"})
            return

        ctype, _ = mimetypes.guess_type(str(target))
        if not ctype:
            ctype = "application/octet-stream"
        data = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", f"{ctype}; charset=utf-8" if ctype.startswith("text/") or "javascript" in ctype else ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            self._send_json(HTTPStatus.OK, {"status": "ok"})
            return

        if path == "/api/state":
            with APP_STATE.lock:
                self._send_json(HTTPStatus.OK, APP_STATE.snapshot())
            return

        if path == "/api/presets":
            self._send_json(
                HTTPStatus.OK,
                {
                    "presets": [
                        {"id": k, "name": v["name"], "description": v["description"]}
                        for k, v in PRESETS.items()
                    ]
                },
            )
            return

        self._serve_static(path)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        try:
            body = self._read_json()
        except Exception as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": f"Invalid JSON: {exc}"})
            return

        try:
            if path == "/api/presets/load":
                preset_id = str(body.get("preset_id", "engineering_campus"))
                if preset_id not in PRESETS:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": f"Unknown preset: {preset_id}"})
                    return
                with APP_STATE.lock:
                    APP_STATE.push_undo(f"Load preset {preset_id}")
                    APP_STATE.institution = PRESETS[preset_id]["builder"]()
                    APP_STATE.active_preset = preset_id
                    res = TimetableSolver(APP_STATE.institution, seed=42).solve()
                    APP_STATE.assignments = (
                        [SessionAssignment.from_dict(a) for a in res["assignments"]]
                        if res["success"]
                        else []
                    )
                    APP_STATE.last_telemetry = res.get("telemetry", {})
                    snap = APP_STATE.snapshot()
                    snap["solve_result"] = {"success": res["success"], "error": res.get("error")}
                self._send_json(HTTPStatus.OK, snap)
                return

            if path == "/api/solve":
                seed = body.get("seed")
                optimize_soft = bool(body.get("optimize_soft", True))
                keep_pinned = bool(body.get("keep_pinned", True))
                with APP_STATE.lock:
                    pinned = [a for a in APP_STATE.assignments if a.pinned] if keep_pinned else []
                    res = TimetableSolver(
                        APP_STATE.institution,
                        seed=int(seed) if seed is not None else None,
                        optimize_soft=optimize_soft,
                    ).solve(pinned_assignments=pinned)
                    if res["success"]:
                        APP_STATE.push_undo("Regenerate timetable")
                        APP_STATE.assignments = [
                            SessionAssignment.from_dict(a) for a in res["assignments"]
                        ]
                        APP_STATE.last_telemetry = res["telemetry"]
                        snap = APP_STATE.snapshot()
                        snap["solve_success"] = True
                        self._send_json(HTTPStatus.OK, snap)
                    else:
                        self._send_json(
                            HTTPStatus.UNPROCESSABLE_ENTITY,
                            {
                                "solve_success": False,
                                "error": res.get("error", "Solver failed"),
                                "telemetry": res.get("telemetry", {}),
                            },
                        )
                return

            if path == "/api/assignments/pin":
                sid = str(body.get("session_id", ""))
                pinned = bool(body.get("pinned", True))
                with APP_STATE.lock:
                    found = False
                    for a in APP_STATE.assignments:
                        if a.session_id == sid:
                            a.pinned = pinned
                            found = True
                            break
                    if not found:
                        self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Session {sid} not found"})
                        return
                    snap = APP_STATE.snapshot()
                self._send_json(HTTPStatus.OK, snap)
                return

            if path == "/api/recommend-swaps":
                event = body.get("event") or body
                top_k = int(body.get("top_k", 6))
                max_moves = int(body.get("max_total_moves", 4))
                with APP_STATE.lock:
                    result = recommend_swaps(
                        APP_STATE.institution,
                        APP_STATE.assignments,
                        event,
                        top_k=top_k,
                        max_total_moves=max_moves,
                    )
                self._send_json(HTTPStatus.OK, result)
                return

            if path == "/api/apply-repair":
                updated_assignments_raw = body.get("updated_assignments")
                updated_institution_raw = body.get("updated_institution")
                label = str(body.get("label", "Apply minimal-disruption swap"))
                if not isinstance(updated_assignments_raw, list):
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": "updated_assignments list is required"})
                    return

                with APP_STATE.lock:
                    cand_inst = (
                        Institution.from_dict(updated_institution_raw)
                        if updated_institution_raw
                        else APP_STATE.institution.clone()
                    )
                    cand_assigns = [SessionAssignment.from_dict(a) for a in updated_assignments_raw]
                    verif = verify_schedule(cand_inst, cand_assigns)
                    if not verif["valid"]:
                        self._send_json(
                            HTTPStatus.UNPROCESSABLE_ENTITY,
                            {"error": "Repair plan failed verification", "verification": verif},
                        )
                        return
                    APP_STATE.push_undo(label)
                    APP_STATE.institution = cand_inst
                    APP_STATE.assignments = cand_assigns
                    snap = APP_STATE.snapshot()
                self._send_json(HTTPStatus.OK, snap)
                return

            if path == "/api/undo":
                with APP_STATE.lock:
                    if not APP_STATE.undo_stack:
                        self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Nothing to undo"})
                        return
                    prev = APP_STATE.undo_stack.pop()
                    APP_STATE.institution = Institution.from_dict(prev["institution"])
                    APP_STATE.assignments = [
                        SessionAssignment.from_dict(a) for a in prev["assignments"]
                    ]
                    APP_STATE.last_telemetry = prev.get("telemetry", {})
                    snap = APP_STATE.snapshot()
                self._send_json(HTTPStatus.OK, snap)
                return

            if path == "/api/institution/entity":
                entity_type = str(body.get("entity_type", ""))
                action = str(body.get("action", "upsert"))
                data = body.get("data", {})
                target_id = str(body.get("id") or data.get("id") or "")

                with APP_STATE.lock:
                    APP_STATE.push_undo(f"{action} {entity_type} {target_id}")
                    inst = APP_STATE.institution
                    if entity_type == "batch":
                        if action == "delete":
                            inst.batches.pop(target_id, None)
                            inst.courses = {k: c for k, c in inst.courses.items() if c.batch_id != target_id}
                            APP_STATE.assignments = [a for a in APP_STATE.assignments if a.batch_id != target_id]
                        else:
                            b = Batch.from_dict(data)
                            inst.batches[b.id] = b
                    elif entity_type == "faculty":
                        if action == "delete":
                            inst.faculty.pop(target_id, None)
                            inst.courses = {k: c for k, c in inst.courses.items() if c.faculty_id != target_id}
                            APP_STATE.assignments = [a for a in APP_STATE.assignments if a.faculty_id != target_id]
                        else:
                            f = Faculty.from_dict(data)
                            inst.faculty[f.id] = f
                    elif entity_type == "room":
                        if action == "delete":
                            inst.rooms.pop(target_id, None)
                            APP_STATE.assignments = [a for a in APP_STATE.assignments if a.room_id != target_id]
                        else:
                            r = Room.from_dict(data)
                            inst.rooms[r.id] = r
                    elif entity_type == "course":
                        if action == "delete":
                            inst.courses.pop(target_id, None)
                            APP_STATE.assignments = [a for a in APP_STATE.assignments if a.course_id != target_id]
                        else:
                            c = Course.from_dict(data)
                            inst.courses[c.id] = c
                    else:
                        APP_STATE.undo_stack.pop()
                        self._send_json(HTTPStatus.BAD_REQUEST, {"error": f"Unknown entity_type: {entity_type}"})
                        return

                    snap = APP_STATE.snapshot()
                self._send_json(HTTPStatus.OK, snap)
                return

            if path == "/api/institution/import":
                inst_raw = body.get("institution")
                if not inst_raw:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": "institution object required"})
                    return
                with APP_STATE.lock:
                    APP_STATE.push_undo("Import institution JSON")
                    APP_STATE.institution = Institution.from_dict(inst_raw)
                    APP_STATE.active_preset = "custom"
                    assigns_raw = body.get("assignments")
                    if isinstance(assigns_raw, list) and assigns_raw:
                        APP_STATE.assignments = [SessionAssignment.from_dict(a) for a in assigns_raw]
                    else:
                        res = TimetableSolver(APP_STATE.institution, seed=42).solve()
                        APP_STATE.assignments = (
                            [SessionAssignment.from_dict(a) for a in res["assignments"]]
                            if res["success"]
                            else []
                        )
                        APP_STATE.last_telemetry = res.get("telemetry", {})
                    snap = APP_STATE.snapshot()
                self._send_json(HTTPStatus.OK, snap)
                return

            if path == "/api/institution/time-config":
                with APP_STATE.lock:
                    APP_STATE.push_undo("Update time config")
                    APP_STATE.institution.time_config = TimeConfig.from_dict(body)
                    snap = APP_STATE.snapshot()
                self._send_json(HTTPStatus.OK, snap)
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown endpoint: {path}"})
        except Exception as exc:
            self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(exc)})


def run_server(host: str = "127.0.0.1", port: int = 8765) -> None:
    httpd = ThreadingHTTPServer((host, port), SchedulerHandler)
    print(f"Chronos Academic Scheduler listening on http://{host}:{port}", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    env_port = int(os.environ.get("PORT", "8765"))
    run_server(port=env_port)
