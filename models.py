"""Data models and independent hard/soft constraint verifier for academic scheduling."""
from __future__ import annotations
from dataclasses import dataclass, field, asdict
from typing import Any, Dict, List, Optional, Set, Tuple
SlotCoord = Tuple[int, int]  # (day_index, slot_index)
def _norm_slots(raw: Optional[List[Any]]) -> List[SlotCoord]:
    if not raw:
        return []
    out: List[SlotCoord] = []
    for item in raw:
        if isinstance(item, (list, tuple)) and len(item) == 2:
            out.append((int(item[0]), int(item[1])))
    return out
@dataclass
class TimeConfig:
    days: List[str] = field(default_factory=lambda: ["Mon", "Tue", "Wed", "Thu", "Fri"])
    slots: List[Dict[str, Any]] = field(
        default_factory=lambda: [
            {"index": 0, "label": "09:00 - 10:00"},
            {"index": 1, "label": "10:00 - 11:00"},
            {"index": 2, "label": "11:15 - 12:15"},
            {"index": 3, "label": "13:15 - 14:15"},
            {"index": 4, "label": "14:15 - 15:15"},
            {"index": 5, "label": "15:30 - 16:30"},
        ]
    )
    # Multi-slot sessions cannot cross a break placed immediately after these slot indices.
    # Default: lunch break after slot 2 (11:15-12:15 -> 13:15-14:15).
    break_after_slots: List[int] = field(default_factory=lambda: [2])
    @property
    def num_days(self) -> int:
        return len(self.days)
    @property
    def num_slots(self) -> int:
        return len(self.slots)
    def can_span(self, start_slot: int, duration: int) -> bool:
        if start_slot < 0 or start_slot + duration > self.num_slots:
            return False
        for offset in range(duration - 1):
            if (start_slot + offset) in self.break_after_slots:
                return False
        return True
    def to_dict(self) -> Dict[str, Any]:
        return {
            "days": list(self.days),
            "slots": [dict(s) for s in self.slots],
            "break_after_slots": list(self.break_after_slots),
        }
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "TimeConfig":
        return cls(
            days=list(data.get("days", ["Mon", "Tue", "Wed", "Thu", "Fri"])),
            slots=[dict(s) for s in data.get("slots", [])] or cls().slots,
            break_after_slots=[int(x) for x in data.get("break_after_slots", [2])],
        )
@dataclass
class Batch:
    id: str
    name: str
    department: str
    size: int
    unavailable_slots: List[SlotCoord] = field(default_factory=list)
    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "department": self.department,
            "size": self.size,
            "unavailable_slots": [[d, s] for d, s in self.unavailable_slots],
        }
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Batch":
        return cls(
            id=str(data["id"]),
            name=str(data["name"]),
            department=str(data.get("department", "General")),
            size=int(data["size"]),
            unavailable_slots=_norm_slots(data.get("unavailable_slots")),
        )
@dataclass
class Faculty:
    id: str
    name: str
    department: str
    max_hours_per_day: int = 4
    max_hours_per_week: int = 16
    unavailable_slots: List[SlotCoord] = field(default_factory=list)
    preferred_slots: List[SlotCoord] = field(default_factory=list)
    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "department": self.department,
            "max_hours_per_day": self.max_hours_per_day,
            "max_hours_per_week": self.max_hours_per_week,
            "unavailable_slots": [[d, s] for d, s in self.unavailable_slots],
            "preferred_slots": [[d, s] for d, s in self.preferred_slots],
        }
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Faculty":
        return cls(
            id=str(data["id"]),
            name=str(data["name"]),
            department=str(data.get("department", "General")),
            max_hours_per_day=int(data.get("max_hours_per_day", 4)),
            max_hours_per_week=int(data.get("max_hours_per_week", 16)),
            unavailable_slots=_norm_slots(data.get("unavailable_slots")),
            preferred_slots=_norm_slots(data.get("preferred_slots")),
        )
@dataclass
class Room:
    id: str
    name: str
    building: str
    capacity: int
    room_type: str  # "lecture" | "lab" | "seminar"
    unavailable_slots: List[SlotCoord] = field(default_factory=list)
    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "building": self.building,
            "capacity": self.capacity,
            "room_type": self.room_type,
            "unavailable_slots": [[d, s] for d, s in self.unavailable_slots],
        }
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Room":
        return cls(
            id=str(data["id"]),
            name=str(data["name"]),
            building=str(data.get("building", "Main")),
            capacity=int(data["capacity"]),
            room_type=str(data.get("room_type", "lecture")),
            unavailable_slots=_norm_slots(data.get("unavailable_slots")),
        )
@dataclass
class Course:
    id: str
    code: str
    title: str
    batch_id: str
    faculty_id: str
    sessions_per_week: int
    duration_slots: int = 1
    required_room_type: str = "lecture"
    min_capacity: Optional[int] = None
    max_per_day: int = 1
    color: str = "#2563eb"
    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "code": self.code,
            "title": self.title,
            "batch_id": self.batch_id,
            "faculty_id": self.faculty_id,
            "sessions_per_week": self.sessions_per_week,
            "duration_slots": self.duration_slots,
            "required_room_type": self.required_room_type,
            "min_capacity": self.min_capacity,
            "max_per_day": self.max_per_day,
            "color": self.color,
        }
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Course":
        return cls(
            id=str(data["id"]),
            code=str(data["code"]),
            title=str(data["title"]),
            batch_id=str(data["batch_id"]),
            faculty_id=str(data["faculty_id"]),
            sessions_per_week=int(data["sessions_per_week"]),
            duration_slots=int(data.get("duration_slots", 1)),
            required_room_type=str(data.get("required_room_type", "lecture")),
            min_capacity=int(data["min_capacity"]) if data.get("min_capacity") is not None else None,
            max_per_day=int(data.get("max_per_day", 1)),
            color=str(data.get("color", "#2563eb")),
        )
@dataclass
class SessionAssignment:
    session_id: str
    course_id: str
    code: str
    title: str
    batch_id: str
    faculty_id: str
    room_id: str
    day: int
    start_slot: int
    duration_slots: int = 1
    pinned: bool = False
    color: str = "#2563eb"
    def covered_slots(self) -> List[SlotCoord]:
        return [(self.day, self.start_slot + offset) for offset in range(self.duration_slots)]
    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "SessionAssignment":
        return cls(
            session_id=str(data["session_id"]),
            course_id=str(data["course_id"]),
            code=str(data["code"]),
            title=str(data["title"]),
            batch_id=str(data["batch_id"]),
            faculty_id=str(data["faculty_id"]),
            room_id=str(data["room_id"]),
            day=int(data["day"]),
            start_slot=int(data["start_slot"]),
            duration_slots=int(data.get("duration_slots", 1)),
            pinned=bool(data.get("pinned", False)),
            color=str(data.get("color", "#2563eb")),
        )
@dataclass
class Institution:
    name: str
    time_config: TimeConfig
    batches: Dict[str, Batch]
    faculty: Dict[str, Faculty]
    rooms: Dict[str, Room]
    courses: Dict[str, Course]
    def to_dict(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "time_config": self.time_config.to_dict(),
            "batches": [b.to_dict() for b in self.batches.values()],
            "faculty": [f.to_dict() for f in self.faculty.values()],
            "rooms": [r.to_dict() for r in self.rooms.values()],
            "courses": [c.to_dict() for c in self.courses.values()],
        }
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Institution":
        batches = {b["id"]: Batch.from_dict(b) for b in data.get("batches", [])}
        faculty = {f["id"]: Faculty.from_dict(f) for f in data.get("faculty", [])}
        rooms = {r["id"]: Room.from_dict(r) for r in data.get("rooms", [])}
        courses = {c["id"]: Course.from_dict(c) for c in data.get("courses", [])}
        return cls(
            name=str(data.get("name", "Academic Institution")),
            time_config=TimeConfig.from_dict(data.get("time_config", {})),
            batches=batches,
            faculty=faculty,
            rooms=rooms,
            courses=courses,
        )
    def clone(self) -> "Institution":
        return Institution.from_dict(self.to_dict())
def verify_schedule(
    institution: Institution,
    assignments: List[SessionAssignment],
) -> Dict[str, Any]:
    """
    Independently verify all hard institutional constraints and compute soft quality metrics.
    Returns a structured verification report.
    """
    violations: List[Dict[str, Any]] = []
    tc = institution.time_config
    batch_occ: Dict[Tuple[str, int, int], SessionAssignment] = {}
    faculty_occ: Dict[Tuple[str, int, int], SessionAssignment] = {}
    room_occ: Dict[Tuple[str, int, int], SessionAssignment] = {}
    faculty_daily_hours: Dict[Tuple[str, int], int] = {}
    faculty_weekly_hours: Dict[str, int] = {}
    course_daily_counts: Dict[Tuple[str, int], int] = {}
    course_total_counts: Dict[str, int] = {}
    batch_day_slots: Dict[Tuple[str, int], List[int]] = {}
    pref_hits = 0
    total_sessions = len(assignments)
    for a in assignments:
        batch = institution.batches.get(a.batch_id)
        fac = institution.faculty.get(a.faculty_id)
        room = institution.rooms.get(a.room_id)
        course = institution.courses.get(a.course_id)
        if not batch or not fac or not room or not course:
            violations.append(
                {
                    "type": "missing_entity",
                    "session_id": a.session_id,
                    "message": f"Session {a.session_id} references unknown batch/faculty/room/course.",
                }
            )
            continue
        if a.day < 0 or a.day >= tc.num_days or not tc.can_span(a.start_slot, a.duration_slots):
            violations.append(
                {
                    "type": "invalid_time_window",
                    "session_id": a.session_id,
                    "message": f"{a.code} ({a.session_id}) has invalid day/slot span ({a.day}, {a.start_slot}+{a.duration_slots}).",
                }
            )
            continue
        req_cap = max(batch.size, course.min_capacity or 0)
        if room.capacity < req_cap:
            violations.append(
                {
                    "type": "room_capacity",
                    "session_id": a.session_id,
                    "message": f"Room {room.name} (cap {room.capacity}) < required {req_cap} for {a.code}.",
                }
            )
        if room.room_type != course.required_room_type:
            violations.append(
                {
                    "type": "room_type",
                    "session_id": a.session_id,
                    "message": f"Room {room.name} is {room.room_type}, requires {course.required_room_type} for {a.code}.",
                }
            )
        batch_unavail = set(batch.unavailable_slots)
        fac_unavail = set(fac.unavailable_slots)
        room_unavail = set(room.unavailable_slots)
        fac_pref = set(fac.preferred_slots)
        for d, s in a.covered_slots():
            if (d, s) in batch_unavail:
                violations.append(
                    {
                        "type": "batch_unavailable",
                        "session_id": a.session_id,
                        "message": f"Batch {batch.name} is unavailable at ({tc.days[d]}, slot {s}).",
                    }
                )
            if (d, s) in fac_unavail:
                violations.append(
                    {
                        "type": "faculty_unavailable",
                        "session_id": a.session_id,
                        "message": f"Faculty {fac.name} is unavailable at ({tc.days[d]}, slot {s}).",
                    }
                )
            if (d, s) in room_unavail:
                violations.append(
                    {
                        "type": "room_unavailable",
                        "session_id": a.session_id,
                        "message": f"Room {room.name} is unavailable at ({tc.days[d]}, slot {s}).",
                    }
                )
            if (a.batch_id, d, s) in batch_occ:
                other = batch_occ[(a.batch_id, d, s)]
                violations.append(
                    {
                        "type": "batch_clash",
                        "session_id": a.session_id,
                        "message": f"Batch {batch.name} double-booked at ({tc.days[d]}, slot {s}): {a.code} vs {other.code}.",
                    }
                )
            else:
                batch_occ[(a.batch_id, d, s)] = a
            if (a.faculty_id, d, s) in faculty_occ:
                other = faculty_occ[(a.faculty_id, d, s)]
                violations.append(
                    {
                        "type": "faculty_clash",
                        "session_id": a.session_id,
                        "message": f"Faculty {fac.name} double-booked at ({tc.days[d]}, slot {s}): {a.code} vs {other.code}.",
                    }
                )
            else:
                faculty_occ[(a.faculty_id, d, s)] = a
            if (a.room_id, d, s) in room_occ:
                other = room_occ[(a.room_id, d, s)]
                violations.append(
                    {
                        "type": "room_clash",
                        "session_id": a.session_id,
                        "message": f"Room {room.name} double-booked at ({tc.days[d]}, slot {s}): {a.code} vs {other.code}.",
                    }
                )
            else:
                batch_occ[(a.batch_id, d, s)] = a
            if (a.faculty_id, d, s) in faculty_occ:
                other = faculty_occ[(a.faculty_id, d, s)]
                violations.append(
                    {
                        "type": "faculty_clash",
                        "session_id": a.session_id,
                        "message": f"Faculty {fac.name} double-booked at ({tc.days[d]}, slot {s}): {a.code} vs {other.code}.",
                    }
                )
            else:
                faculty_occ[(a.faculty_id, d, s)] = a
            if (a.room_id, d, s) in room_occ:
                other = room_occ[(a.room_id, d, s)]
                violations.append(
                    {
                        "type": "room_clash",
                        "session_id": a.session_id,
                        "message": f"Room {room.name} double-booked at ({tc.days[d]}, slot {s}): {a.code} vs {other.code}.",
                    }
                )
            else:
                room_occ[(a.room_id, d, s)] = a
                batch_day_slots.setdefault((a.batch_id, d), []).append(s)
            if (d, s) in fac_pref:
                pref_hits += 1
        faculty_daily_hours[(a.faculty_id, a.day)] = (
            faculty_daily_hours.get((a.faculty_id, a.day), 0) + a.duration_slots
        )
        faculty_weekly_hours[a.faculty_id] = faculty_weekly_hours.get(a.faculty_id, 0) + a.duration_slots
        course_daily_counts[(a.course_id, a.day)] = course_daily_counts.get((a.course_id, a.day), 0) + 1
        course_total_counts[a.course_id] = course_total_counts.get(a.course_id, 0) + 1
    # Check daily & weekly faculty load limits
    for (fid, d), hrs in faculty_daily_hours.items():
        fac = institution.faculty.get(fid)
        if fac and hrs > fac.max_hours_per_day:
            violations.append(
                {
                    "type": "faculty_daily_overload",
                    "faculty_id": fid,
                    "message": f"Faculty {fac.name} has {hrs}h on {tc.days[d]} (max {fac.max_hours_per_day}h).",
                }
            )
    for fid, hrs in faculty_weekly_hours.items():
        fac = institution.faculty.get(fid)
        if fac and hrs > fac.max_hours_per_week:
            violations.append(
                {
                    "type": "faculty_weekly_overload",
                    "faculty_id": fid,
                    "message": f"Faculty {fac.name} has {hrs}h/week (max {fac.max_hours_per_week}h).",
                }
            )
# Check per-day same-course spread and total course session completeness
    for (cid, d), cnt in course_daily_counts.items():
        course = institution.courses.get(cid)
        if course and cnt > course.max_per_day:
            violations.append(
                {
                    "type": "course_daily_cap",
                    "course_id": cid,
                    "message": f"Course {course.code} has {cnt} sessions on {tc.days[d]} (max {course.max_per_day}/day).",
                }
            )
    for cid, course in institution.courses.items():
        actual = course_total_counts.get(cid, 0)
        if actual != course.sessions_per_week:
            violations.append(
                {
                    "type": "course_session_count",
                    "course_id": cid,
                    "message": f"Course {course.code} has {actual} sessions scheduled, expected {course.sessions_per_week}.",
                }
            )
    # Compute soft quality metrics: batch idle gaps & daily load variance
    total_idle_gaps = 0
    balance_penalty = 0.0
    for bid in institution.batches:
        daily_counts = []
        for d in range(tc.num_days):
            slots = sorted(batch_day_slots.get((bid, d), []))
            daily_counts.append(len(slots))
            if len(slots) >= 2:
                span = slots[-1] - slots[0] + 1
                gaps = span - len(slots)
                # Subtract break boundary if span crosses lunch break? No, slot indices are teaching slots,
                # so consecutive teaching slots (e.g. 2 and 3) already have span-len == 0!
                total_idle_gaps += max(0, gaps)
        if daily_counts:
            mean = sum(daily_counts) / len(daily_counts)
            balance_penalty += sum((c - mean) ** 2 for c in daily_counts)
    total_room_slot_capacity = len(institution.rooms) * tc.num_days * tc.num_slots
    used_room_slots = sum(a.duration_slots for a in assignments)
    room_utilization_pct = (
        round((used_room_slots / total_room_slot_capacity) * 100.0, 1)
        if total_room_slot_capacity > 0
        else 0.0
    )
    quality_score = max(
        0.0,
        round(100.0 - (total_idle_gaps * 2.5) - (balance_penalty * 0.8) + (pref_hits * 0.5), 1),
    )
    return {
        "valid": len(violations) == 0,
        "hard_violations": len(violations),
        "violations": violations,
        "metrics": {
            "total_sessions": total_sessions,
            "total_teaching_hours": used_room_slots,
            "batch_idle_gaps": total_idle_gaps,
            "daily_balance_variance": round(balance_penalty, 2),
            "faculty_preference_hits": pref_hits,
            "room_utilization_pct": room_utilization_pct,
            "quality_score": quality_score,
        },
    }