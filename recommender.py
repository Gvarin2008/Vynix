"""Minimal-disruption slot and room swap recommendation engine."""
from __future__ import annotations
import heapq
import time
from typing import Any, Dict, List, Optional, Set, Tuple
from .models import Institution, SessionAssignment, verify_schedule
Placement = Tuple[int, int, str]  # (day, start_slot, room_id)
def _static_domain(inst: Institution, a: SessionAssignment) -> List[Placement]:
    """All (day, start_slot, room_id) satisfying static unary constraints for session `a`."""
    tc = inst.time_config
    course = inst.courses[a.course_id]
    batch = inst.batches[a.batch_id]
    fac = inst.faculty[a.faculty_id]
    req_cap = max(batch.size, course.min_capacity or 0)
    batch_unavail = set(batch.unavailable_slots)
    fac_unavail = set(fac.unavailable_slots)
    compat_rooms = [
        r
        for r in inst.rooms.values()
        if r.room_type == course.required_room_type and r.capacity >= req_cap
    ]
    dom: List[Placement] = []
    for d in range(tc.num_days):
        for s in range(tc.num_slots):
            if not tc.can_span(s, a.duration_slots):
                continue
            covered = [(d, s + off) for off in range(a.duration_slots)]
            if any(c in batch_unavail or c in fac_unavail for c in covered):
                continue
            for r in compat_rooms:
                r_unavail = set(r.unavailable_slots)
                if any(c in r_unavail for c in covered):
                    continue
                dom.append((d, s, r.id))
    return dom
def _disruption_cost(
    orig_map: Dict[str, Placement],
    changed: Dict[str, Placement],
    impacted_set: Set[str],
    session_meta: Dict[str, SessionAssignment],
) -> Tuple[float, Dict[str, Any]]:
    """Compute transparent disruption score & stakeholder metrics for a set of changes."""
    total_cost = 0.0
    room_only_changes = 0
    same_day_time_changes = 0
    cross_day_changes = 0
    bystander_moves = 0
    affected_batches: Set[str] = set()
    affected_faculty: Set[str] = set()
    for sid, new_pl in changed.items():
        orig_pl = orig_map[sid]
        if new_pl == orig_pl:
            continue
        meta = session_meta[sid]
        affected_batches.add(meta.batch_id)
        affected_faculty.add(meta.faculty_id)
        od, os, orid = orig_pl
        nd, ns, nrid = new_pl
        room_changed = nrid != orid
        time_changed = (nd != od) or (ns != os)
        if not time_changed and room_changed:
            room_only_changes += 1
            total_cost += 1.0
        elif nd == od and ns != os:
            same_day_time_changes += 1
            total_cost += 2.2 + (0.3 if room_changed else 0.0)
        else:
            cross_day_changes += 1
            total_cost += 3.5 + (0.3 if room_changed else 0.0)
        if sid not in impacted_set:
            bystander_moves += 1
            total_cost += 1.2
    extra_batches = max(0, len(affected_batches) - len({session_meta[s].batch_id for s in impacted_set}))
    extra_faculty = max(0, len(affected_faculty) - len({session_meta[s].faculty_id for s in impacted_set}))
    total_cost += extra_batches * 0.4 + extra_faculty * 0.4
    metrics = {
        "sessions_moved": len(changed),
        "bystander_sessions_moved": bystander_moves,
        "room_only_changes": room_only_changes,
        "same_day_time_changes": same_day_time_changes,
        "cross_day_changes": cross_day_changes,
        "batches_affected": len(affected_batches),
        "faculty_affected": len(affected_faculty),
    }
    return round(total_cost, 2), metrics
def _build_occupancy(
    placed_ids: Set[str],
    placements: Dict[str, Placement],
    session_meta: Dict[str, SessionAssignment],
) -> Tuple[
    Dict[Tuple[str, int, int], str],
    Dict[Tuple[str, int, int], str],
    Dict[Tuple[str, int, int], str],
    Dict[Tuple[str, int], List[str]],
    Dict[str, int],
    Dict[Tuple[str, int], List[str]],
]:
    batch_occ: Dict[Tuple[str, int, int], str] = {}
    fac_occ: Dict[Tuple[str, int, int], str] = {}
    room_occ: Dict[Tuple[str, int, int], str] = {}
    fac_day_sessions: Dict[Tuple[str, int], List[str]] = {}
    fac_week_hrs: Dict[str, int] = {}
    course_day_sessions: Dict[Tuple[str, int], List[str]] = {}
    for sid in placed_ids:
        d, s, rid = placements[sid]
        m = session_meta[sid]
        for off in range(m.duration_slots):
            slot = s + off
            batch_occ[(m.batch_id, d, slot)] = sid
            fac_occ[(m.faculty_id, d, slot)] = sid
            room_occ[(rid, d, slot)] = sid
        fac_day_sessions.setdefault((m.faculty_id, d), []).append(sid)
        fac_week_hrs[m.faculty_id] = fac_week_hrs.get(m.faculty_id, 0) + m.duration_slots
        course_day_sessions.setdefault((m.course_id, d), []).append(sid)
    return batch_occ, fac_occ, room_occ, fac_day_sessions, fac_week_hrs, course_day_sessions
def _find_blockers(
    inst: Institution,
    sid: str,
    pl: Placement,
    placed_ids: Set[str],
    placements: Dict[str, Placement],
    session_meta: Dict[str, SessionAssignment],
    occ_tuple: Any,
) -> Optional[Set[str]]:
    """
    Return the set of currently placed session IDs that block `sid` from taking `pl`.
    Returns None if blocked by an un-ejectable hard limit (e.g. weekly cap or pinned blocker).
    """
    batch_occ, fac_occ, room_occ, fac_day_sessions, fac_week_hrs, course_day_sessions = occ_tuple
    d, s, rid = pl
    m = session_meta[sid]
    fac = inst.faculty[m.faculty_id]
    course = inst.courses[m.course_id]
    if fac_week_hrs.get(m.faculty_id, 0) + m.duration_slots > fac.max_hours_per_week:
        return None
    blockers: Set[str] = set()
    for off in range(m.duration_slots):
        slot = s + off
        if (m.batch_id, d, slot) in batch_occ:
            blockers.add(batch_occ[(m.batch_id, d, slot)])
        if (m.faculty_id, d, slot) in fac_occ:
            blockers.add(fac_occ[(m.faculty_id, d, slot)])
        if (rid, d, slot) in room_occ:
            blockers.add(room_occ[(rid, d, slot)])
    # Check faculty daily load cap (excluding sessions already in blockers)
    day_sids = fac_day_sessions.get((m.faculty_id, d), [])
    existing_day_hrs = sum(session_meta[x].duration_slots for x in day_sids if x not in blockers)
    if existing_day_hrs + m.duration_slots > fac.max_hours_per_day:
        # Could only make room by ejecting another session of this faculty on day d
        eligible = [x for x in day_sids if x not in blockers and not session_meta[x].pinned]
        if not eligible:
            return None
        # Add the shortest/easiest one as potential blocker if we have 0 blockers so far
        if not blockers:
            blockers.add(eligible[0])
        else:
            return None
    # Check course max_per_day cap
    c_day_sids = course_day_sessions.get((m.course_id, d), [])
    remaining_same_course = [x for x in c_day_sids if x not in blockers]
    if len(remaining_same_course) + 1 > course.max_per_day:
        eligible_c = [x for x in remaining_same_course if not session_meta[x].pinned]
        if not eligible_c or blockers:
            return None
        blockers.add(eligible_c[0])
    # Cannot eject pinned sessions
    if any(session_meta[b].pinned for b in blockers):
        return None
    return blockers
def apply_unavailability_event(
    institution: Institution,
    assignments: List[SessionAssignment],
    event: Dict[str, Any],
) -> Tuple[Institution, List[str], str]:
    """
    Clone `institution` and inject the ad-hoc unavailability `event`.
    Returns (updated_institution, impacted_session_ids, event_summary).
    """
    updated = institution.clone()
    ev_type = event.get("type", "faculty")
    target_id = str(event.get("target_id", ""))
    raw_slots = event.get("slots", [])
    slots = [(int(x[0]), int(x[1])) for x in raw_slots]
    tc = updated.time_config
    if ev_type == "faculty":
        fac = updated.faculty.get(target_id)
        if not fac:
            raise ValueError(f"Unknown faculty ID: {target_id}")
        existing = set(fac.unavailable_slots)
        for s in slots:
            if s not in existing:
                fac.unavailable_slots.append(s)
                existing.add(s)
        slot_set = set(slots)
        impacted = [
            a.session_id
            for a in assignments
            if a.faculty_id == target_id and any(cs in slot_set for cs in a.covered_slots())
        ]
        summary = f"Faculty {fac.name} unavailable for {len(slots)} slot(s)"
    elif ev_type == "room":
        room = updated.rooms.get(target_id)
        if not room:
            raise ValueError(f"Unknown room ID: {target_id}")
        existing = set(room.unavailable_slots)
        for s in slots:
            if s not in existing:
                room.unavailable_slots.append(s)
                existing.add(s)
        slot_set = set(slots)
        impacted = [
            a.session_id
            for a in assignments
            if a.room_id == target_id and any(cs in slot_set for cs in a.covered_slots())
        ]
        summary = f"Room {room.name} offline for {len(slots)} slot(s)"
    elif ev_type == "session":
        sid = str(event.get("session_id", target_id))
        target_a = next((a for a in assignments if a.session_id == sid), None)
        if not target_a:
            raise ValueError(f"Unknown session ID: {sid}")
        impacted = [sid]
        summary = f"Relocate {target_a.code} ({tc.days[target_a.day]} {tc.slots[target_a.start_slot]['label']})"
    else:
        raise ValueError(f"Unsupported disruption event type: {ev_type}")
    return updated, impacted, summary
def recommend_swaps(
    institution: Institution,
    assignments: List[SessionAssignment],
    event: Dict[str, Any],
    top_k: int = 6,
    max_total_moves: int = 4,
    time_limit_sec: float = 3.0,
) -> Dict[str, Any]:
    """
    Compute ranked minimal-disruption slot/room swap recommendations for an ad-hoc unavailability event.
    """
    t0 = time.perf_counter()
    updated_inst, impacted_ids, event_summary = apply_unavailability_event(
        institution, assignments, event
    )
    if not impacted_ids:
        return {
            "success": True,
            "event_summary": event_summary,
            "impacted_sessions": [],
            "recommendations": [],
            "message": "No scheduled sessions are impacted by this unavailability.",
            "search_ms": round((time.perf_counter() - t0) * 1000, 2),
        }
    session_meta: Dict[str, SessionAssignment] = {a.session_id: a for a in assignments}
    orig_placements: Dict[str, Placement] = {
        a.session_id: (a.day, a.start_slot, a.room_id) for a in assignments
    }
    impacted_set = set(impacted_ids)
    # Precompute static valid domains under the updated institution (with unavailability applied)
    domains: Dict[str, List[Placement]] = {}
    for a in assignments:
        dom = _static_domain(updated_inst, a)
        # If event was a direct session relocation, exclude its exact original placement
        if event.get("type") == "session" and a.session_id in impacted_set:
            orig_pl = orig_placements[a.session_id]
            dom = [pl for pl in dom if pl != orig_pl]
        domains[a.session_id] = dom
    for sid in impacted_ids:
        if not domains[sid]:
            m = session_meta[sid]
            return {
                "success": False,
                "event_summary": event_summary,
                "impacted_sessions": [session_meta[s].to_dict() for s in impacted_ids],
                "recommendations": [],
                "message": f"Session {m.code} has zero valid alternative slots/rooms under hard constraints.",
                "search_ms": round((time.perf_counter() - t0) * 1000, 2),
            }
    base_verif = verify_schedule(institution, assignments)
    base_quality = base_verif["metrics"]["quality_score"]
    # Best-First Search state:
    # (cost, tie_id, pending_tuple, placements_dict, changed_dict, moved_history_frozenset)
    initial_placements = dict(orig_placements)
    initial_pending = tuple(sorted(impacted_ids))
    # Priority queue ordered by exact disruption cost
    counter = 0
    pq: List[Tuple[float, int, Tuple[str, ...], Dict[str, Placement], Dict[str, Placement]]] = []
    heapq.heappush(pq, (0.0, counter, initial_pending, initial_placements, {}))
    seen_changed_signatures: Set[frozenset] = set()
    solutions: List[Dict[str, Any]] = []
    states_explored = 0
    max_states = 4500
    # Upper bound on moves adapts cleanly if multiple sessions were impacted simultaneously
    effective_max_moves = max(max_total_moves, len(impacted_ids) + 2)
    while pq and states_explored < max_states and (time.perf_counter() - t0) < time_limit_sec:
        cost, _, pending, placements, changed = heapq.heappop(pq)
        states_explored += 1
        if not pending:
            sig = frozenset(changed.items())
            if sig in seen_changed_signatures:
                continue
            seen_changed_signatures.add(sig)
            # Build full assignment list & run independent hard-constraint verifier
            cand_assignments = []
            for a in assignments:
                d, s, rid = placements[a.session_id]
                cand_assignments.append(
                    SessionAssignment(
                        session_id=a.session_id,
                        course_id=a.course_id,
                        code=a.code,
                        title=a.title,
                        batch_id=a.batch_id,
                        faculty_id=a.faculty_id,
                        room_id=rid,
                        day=d,
                        start_slot=s,
                        duration_slots=a.duration_slots,
                        pinned=a.pinned,
                        color=a.color,
                    )
                )
            verif = verify_schedule(updated_inst, cand_assignments)
            if not verif["valid"]:
                continue
            final_cost, metrics = _disruption_cost(
                orig_placements, changed, impacted_set, session_meta
            )
            quality_delta = round(verif["metrics"]["quality_score"] - base_quality, 1)
            # Label strategy clearly for UI
            if metrics["sessions_moved"] == len(impacted_ids) and metrics["same_day_time_changes"] == 0 and metrics["cross_day_changes"] == 0:
                strategy = "Direct Room Reassignment"
            elif metrics["bystander_sessions_moved"] == 0 and metrics["sessions_moved"] == 1:
                strategy = "Direct Single-Session Shift"
            elif metrics["bystander_sessions_moved"] == 0:
                strategy = f"Direct {metrics['sessions_moved']}-Session Shift"
            elif metrics["bystander_sessions_moved"] == 1:
                strategy = "1-Hop Cascade Swap"
            else:
                strategy = f"{metrics['bystander_sessions_moved']}-Hop Cascade Repair"
            tc = updated_inst.time_config
            operations = []
            for sid, new_pl in sorted(
                changed.items(),
                key=lambda kv: (0 if kv[0] in impacted_set else 1, kv[0]),
            ):
                od, os, orid = orig_placements[sid]
                nd, ns, nrid = new_pl
                m = session_meta[sid]
                operations.append(
                    {
                        "session_id": sid,
                        "code": m.code,
                        "title": m.title,
                        "batch_id": m.batch_id,
                        "batch_name": updated_inst.batches[m.batch_id].name,
                        "faculty_id": m.faculty_id,
                        "faculty_name": updated_inst.faculty[m.faculty_id].name,
                        "role": "impacted" if sid in impacted_set else "cascade_swap",
                        "from": {
                            "day": od,
                            "day_label": tc.days[od],
                            "start_slot": os,
                            "slot_label": tc.slots[os]["label"],
                            "room_id": orid,
                            "room_name": updated_inst.rooms[orid].name,
                        },
                        "to": {
                            "day": nd,
                            "day_label": tc.days[nd],
                            "start_slot": ns,
                            "slot_label": tc.slots[ns]["label"],
                            "room_id": nrid,
                            "room_name": updated_inst.rooms[nrid].name,
                        },
                    }
                )
            solutions.append(
                {
                    "plan_id": f"plan_{len(solutions) + 1}",
                    "strategy": strategy,
                    "disruption_score": final_cost,
                    "quality_delta": quality_delta,
                    "new_quality_score": verif["metrics"]["quality_score"],
                    "verified_conflict_free": True,
                    "metrics": metrics,
                    "operations": operations,
                    "updated_assignments": [a.to_dict() for a in cand_assignments],
                }
            )
            if len(solutions) >= top_k * 2:
                # Keep searching briefly only if cheaper plans might be in queue, else stop
                if pq and pq[0][0] > solutions[top_k - 1]["disruption_score"] + 0.5:
                    break
            continue
        # Expand the most-constrained pending session (MRV-style)
        pending_set = set(pending)
        placed_ids = set(placements.keys()) - pending_set
        occ_tuple = _build_occupancy(placed_ids, placements, session_meta)
        sid = pending[0]
        rest_pending = pending[1:]
        orig_pl = orig_placements[sid]
        # Rank candidate placements in static domain by local move cost
        def local_rank(pl: Placement) -> Tuple[int, int, int]:
            nd, ns, nrid = pl
            od, os, orid = orig_pl
            if nd == od and ns == os:
                return (0, 0, 0 if nrid != orid else 1)
            if nd == od:
                return (1, abs(ns - os), 0 if nrid == orid else 1)
            return (2, abs(nd - od), 0 if nrid == orid else 1)
        sorted_dom = sorted(domains[sid], key=local_rank)
        direct_candidates: List[Placement] = []
        cascade_candidates: List[Tuple[Placement, Set[str]]] = []
        for pl in sorted_dom:
            blockers = _find_blockers(
                updated_inst, sid, pl, placed_ids, placements, session_meta, occ_tuple
            )
            if blockers is None:
                continue
            if len(blockers) == 0:
                direct_candidates.append(pl)
            elif len(blockers) == 1:
                b_sid = next(iter(blockers))
                # Avoid infinite ping-pong: do not eject a session we already moved
                if b_sid not in changed and b_sid not in impacted_set:
                    cascade_candidates.append((pl, blockers))
        # Push direct valid placements (cap per node to keep branching tight & diverse)
        for pl in direct_candidates[:10]:
            new_changed = dict(changed)
            if pl != orig_pl:
                new_changed[sid] = pl
            if len(new_changed) > effective_max_moves:
                continue
            new_placements = dict(placements)
            new_placements[sid] = pl
            new_cost, _ = _disruption_cost(orig_placements, new_changed, impacted_set, session_meta)
            counter += 1
            heapq.heappush(pq, (new_cost, counter, rest_pending, new_placements, new_changed))
        # Push 1-blocker ejection / swap candidates if move budget permits
        if len(changed) + 2 <= effective_max_moves:
            for pl, blockers in cascade_candidates[:12]:
                b_sid = next(iter(blockers))
                new_changed = dict(changed)
                if pl != orig_pl:
                    new_changed[sid] = pl
                new_placements = dict(placements)
                new_placements[sid] = pl
                # Eject blocker to the front of pending so it resolves immediately next
                new_pending = (b_sid,) + rest_pending
                # Lower bound on cost includes +1.2 bystander penalty + at least 1.0 move
                base_cost, _ = _disruption_cost(orig_placements, new_changed, impacted_set, session_meta)
                est_cost = base_cost + 2.2
                counter += 1
                heapq.heappush(pq, (est_cost, counter, new_pending, new_placements, new_changed))
    solutions.sort(key=lambda r: (r["disruption_score"], -r["quality_delta"], r["metrics"]["sessions_moved"]))
    top_solutions = solutions[:top_k]
    for idx, sol in enumerate(top_solutions):
        sol["plan_id"] = f"plan_{idx + 1}"
    return {
        "success": len(top_solutions) > 0,
        "event_summary": event_summary,
        "updated_institution": updated_inst.to_dict(),
        "impacted_sessions": [session_meta[s].to_dict() for s in impacted_ids],
        "recommendations": top_solutions,
        "states_explored": states_explored,
        "search_ms": round((time.perf_counter() - t0) * 1000, 2),
        "message": (
            f"Found {len(top_solutions)} verified minimal-disruption repair plan(s)."
            if top_solutions
            else "No bounded-disruption repair found within move limit; try regenerating the timetable with updated constraints."
        ),
    }