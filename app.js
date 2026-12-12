/* ChronosCSP Frontend Controller */

const state = {
  app: null,
  activeTab: "timetable",
  viewMode: "batch", // batch | faculty | room | master
  filterEntityId: null,
  editorEntity: "courses", // courses | faculty | rooms | batches
  disruptType: "faculty", // faculty | room | session
  disruptTargetId: null,
  selectedSlots: new Set(), // "d:s"
  swapResult: null,
  previewPlanId: null,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function showBanner(msg, type = "info") {
  const el = $("#alert-banner");
  el.className = `alert-banner ${type}`;
  el.innerHTML = `<span>${escapeHtml(msg)}</span><button class="link-btn" onclick="this.parentElement.classList.add('hidden')">Dismiss</button>`;
  el.classList.remove("hidden");
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function slotKey(d, s) {
  return `${d}:${s}`;
}

function parseSlotKey(k) {
  const [d, s] = k.split(":").map(Number);
  return [d, s];
}

/* ---------------- Initialization ---------------- */

async function loadState() {
  const data = await api("/api/state");
  applyAppState(data);
}

function applyAppState(data) {
  state.app = data;
  state.previewPlanId = null;
  $("#preview-banner").classList.add("hidden");

  // Populate presets dropdown
  const presetSel = $("#preset-select");
  presetSel.innerHTML = data.presets
    .map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === data.active_preset ? "selected" : ""}>${escapeHtml(p.name)}</option>`)
    .join("");

  $("#institution-name").textContent = data.institution.name;
  $("#btn-undo").disabled = data.undo_count === 0;
  $("#undo-count").textContent = data.undo_count;

  ensureValidFilterEntity();
  ensureValidDisruptTarget();
  renderKPIs();
  renderFilterSelect();
  renderTimetable();
  renderAudit();
  renderEditor();
  renderDisruptionControls();
}

function ensureValidFilterEntity() {
  const inst = state.app.institution;
  let list = [];
  if (state.viewMode === "batch") list = inst.batches;
  else if (state.viewMode === "faculty") list = inst.faculty;
  else if (state.viewMode === "room") list = inst.rooms;

  if (state.viewMode === "master") {
    state.filterEntityId = null;
    return;
  }
  if (!list.some((x) => x.id === state.filterEntityId)) {
    state.filterEntityId = list.length ? list[0].id : null;
  }
}

function ensureValidDisruptTarget() {
  const inst = state.app.institution;
  if (state.disruptType === "faculty") {
    if (!inst.faculty.some((f) => f.id === state.disruptTargetId)) {
      state.disruptTargetId = inst.faculty[0]?.id || null;
    }
  } else if (state.disruptType === "room") {
    if (!inst.rooms.some((r) => r.id === state.disruptTargetId)) {
      state.disruptTargetId = inst.rooms[0]?.id || null;
    }
  } else {
    if (!state.app.assignments.some((a) => a.session_id === state.disruptTargetId)) {
      state.disruptTargetId = state.app.assignments[0]?.session_id || null;
    }
  }
}

/* ---------------- KPI Strip ---------------- */

function renderKPIs() {
  const { verification, telemetry } = state.app;
  const m = verification.metrics;

  const valCard = $("#kpi-validity-card");
  valCard.classList.remove("valid", "invalid");
  valCard.classList.add(verification.valid ? "valid" : "invalid");

  $("#kpi-validity").textContent = verification.valid
    ? "0 Conflicts"
    : `${verification.hard_violations} Violation(s)`;
  $("#kpi-validity-sub").textContent = verification.valid
    ? "All hard constraints verified"
    : verification.violations[0]?.message || "Re-solve required";

  $("#kpi-sessions").textContent = `${m.total_sessions} Sessions`;
  $("#kpi-hours").textContent = `${m.total_teaching_hours} teaching hrs / week`;

  $("#kpi-gaps").textContent = `${m.batch_idle_gaps} Gaps`;
  $("#kpi-variance").textContent = `Daily variance: ${m.daily_balance_variance}`;

  $("#kpi-quality").textContent = `${m.quality_score} / 100`;
  $("#kpi-util").textContent = `${m.room_utilization_pct}% room utilization`;

  if (telemetry && telemetry.solve_ms !== undefined) {
    $("#kpi-solve-time").textContent = `${telemetry.solve_ms} ms`;
    $("#kpi-nodes").textContent = `${telemetry.nodes_explored} nodes • ${telemetry.backtracks} backtracks`;
  } else {
    $("#kpi-solve-time").textContent = "—";
    $("#kpi-nodes").textContent = "Manual / repaired";
  }
}

/* ---------------- Timetable Matrix ---------------- */

function renderFilterSelect() {
  const sel = $("#entity-filter");
  const inst = state.app.institution;
  if (state.viewMode === "master") {
    sel.classList.add("hidden");
    return;
  }
  sel.classList.remove("hidden");

  let items = [];
  if (state.viewMode === "batch") {
    items = inst.batches.map((b) => ({ id: b.id, label: `${b.name} (${b.size} students)` }));
  } else if (state.viewMode === "faculty") {
    items = inst.faculty.map((f) => ({ id: f.id, label: `${f.name} (max ${f.max_hours_per_day}h/d)` }));
  } else if (state.viewMode === "room") {
    items = inst.rooms.map((r) => ({ id: r.id, label: `${r.name} • ${r.room_type} (cap ${r.capacity})` }));
  }

  sel.innerHTML = items
    .map((it) => `<option value="${escapeHtml(it.id)}" ${it.id === state.filterEntityId ? "selected" : ""}>${escapeHtml(it.label)}</option>`)
    .join("");
}

function getActiveAssignments() {
  if (state.previewPlanId && state.swapResult) {
    const plan = state.swapResult.recommendations.find((p) => p.plan_id === state.previewPlanId);
    if (plan) return plan.updated_assignments;
  }
  return state.app.assignments;
}

function getMovedHighlightSets() {
  const impacted = new Set();
  const newlyPlaced = new Set();

  if (state.swapResult) {
    for (const s of state.swapResult.impacted_sessions || []) {
      impacted.add(s.session_id);
    }
    if (state.previewPlanId) {
      const plan = state.swapResult.recommendations.find((p) => p.plan_id === state.previewPlanId);
      if (plan) {
        for (const op of plan.operations) {
          newlyPlaced.add(op.session_id);
        }
      }
    }
  }
  return { impacted, newlyPlaced };
}

function renderTimetable() {
  const container = $("#timetable-container");
  const inst = state.app.institution;
  const tc = inst.time_config;
  const assignments = getActiveAssignments();
  const { impacted, newlyPlaced } = getMovedHighlightSets();

  const batchMap = Object.fromEntries(inst.batches.map((b) => [b.id, b]));
  const facMap = Object.fromEntries(inst.faculty.map((f) => [f.id, f]));
  const roomMap = Object.fromEntries(inst.rooms.map((r) => [r.id, r]));
  const courseMap = Object.fromEntries(inst.courses.map((c) => [c.id, c]));

  if (state.viewMode === "master") {
    container.innerHTML = inst.batches
      .map((b) => {
        const filtered = assignments.filter((a) => a.batch_id === b.id);
        return `
          <div class="master-grid-card">
            <div class="master-grid-title">
              <span>${escapeHtml(b.name)} — ${escapeHtml(b.department)}</span>
              <span class="muted">${b.size} students • ${filtered.reduce((acc, x) => acc + x.duration_slots, 0)} hrs/wk</span>
            </div>
            ${buildGridHtml(tc, filtered, new Set(b.unavailable_slots.map(([d, s]) => slotKey(d, s))), batchMap, facMap, roomMap, courseMap, impacted, newlyPlaced, "batch")}
          </div>
        `;
      })
      .join("");
    return;
  }

  let filtered = [];
  let unavailSet = new Set();
  if (state.viewMode === "batch" && state.filterEntityId) {
    filtered = assignments.filter((a) => a.batch_id === state.filterEntityId);
    const b = batchMap[state.filterEntityId];
    if (b) unavailSet = new Set(b.unavailable_slots.map(([d, s]) => slotKey(d, s)));
  } else if (state.viewMode === "faculty" && state.filterEntityId) {
    filtered = assignments.filter((a) => a.faculty_id === state.filterEntityId);
    const f = facMap[state.filterEntityId];
    if (f) unavailSet = new Set(f.unavailable_slots.map(([d, s]) => slotKey(d, s)));
  } else if (state.viewMode === "room" && state.filterEntityId) {
    filtered = assignments.filter((a) => a.room_id === state.filterEntityId);
    const r = roomMap[state.filterEntityId];
    if (r) unavailSet = new Set(r.unavailable_slots.map(([d, s]) => slotKey(d, s)));
  }

  container.innerHTML = buildGridHtml(
    tc,
    filtered,
    unavailSet,
    batchMap,
    facMap,
    roomMap,
    courseMap,
    impacted,
    newlyPlaced,
    state.viewMode
  );
}

function buildGridHtml(tc, assignments, unavailSet, batchMap, facMap, roomMap, courseMap, impacted, newlyPlaced, mode) {
  // Build lookup (day, slot) -> { assignment, isStart, isCovered }
  const cellMap = {};
  for (const a of assignments) {
    for (let off = 0; off < a.duration_slots; off++) {
      cellMap[slotKey(a.day, a.start_slot + off)] = {
        a,
        isStart: off === 0,
      };
    }
  }

  const breakSet = new Set(tc.break_after_slots || []);
  let html = `<table class="tt-table"><thead><tr><th>Time</th>`;
  for (const dLabel of tc.days) {
    html += `<th>${escapeHtml(dLabel)}</th>`;
  }
  html += `</tr></thead><tbody>`;

  for (let sIdx = 0; sIdx < tc.slots.length; sIdx++) {
    const slotObj = tc.slots[sIdx];
    html += `<tr><td class="time-cell">${escapeHtml(slotObj.label)}</td>`;

    for (let dIdx = 0; dIdx < tc.days.length; dIdx++) {
      const k = slotKey(dIdx, sIdx);
      const entry = cellMap[k];

      if (entry && !entry.isStart) {
        // Covered by rowspan from previous slot
        continue;
      }

      if (entry && entry.isStart) {
        const a = entry.a;
        const course = courseMap[a.course_id];
        const rType = course ? course.required_room_type : "lecture";
        const fac = facMap[a.faculty_id];
        const room = roomMap[a.room_id];
        const batch = batchMap[a.batch_id];

        const isImp = !state.previewPlanId && impacted.has(a.session_id);
        const isNew = state.previewPlanId && newlyPlaced.has(a.session_id);

        const subLeft = mode === "faculty" ? batch?.name : fac?.name;
        const subRight = mode === "room" ? batch?.name : room?.name;

        html += `
          <td rowspan="${a.duration_slots}">
            <div class="session-card type-${escapeHtml(rType)} ${a.pinned ? "is-pinned" : ""} ${isImp ? "is-impacted" : ""} ${isNew ? "is-preview-new" : ""}"
                 style="border-left-color: ${escapeHtml(a.color || "#2563eb")}">
              <div>
                <div class="session-top">
                  <span class="session-code">${escapeHtml(a.code)}</span>
                  <div class="session-badges">
                    ${a.duration_slots > 1 ? `<span class="dur-badge">${a.duration_slots}h</span>` : ""}
                  </div>
                </div>
                <div class="session-title" title="${escapeHtml(a.title)}">${escapeHtml(a.title)}</div>
              </div>
              <div>
                <div class="session-meta">
                  <span>${escapeHtml(subLeft || "")}</span>
                  <span class="mono">${escapeHtml(subRight || "")}</span>
                </div>
                <div class="session-actions">
                  <button class="mini-action ${a.pinned ? "pinned" : ""}" onclick="togglePin('${escapeHtml(a.session_id)}', ${!a.pinned})" title="Pin/unpin session during re-solve">
                    ${a.pinned ? "Pinned" : "Pin"}
                  </button>
                  <button class="mini-action" onclick="quickDisruptSession('${escapeHtml(a.session_id)}')" title="Simulate disruption on this session">
                    Disrupt
                  </button>
                </div>
              </div>
            </div>
          </td>
        `;
      } else if (unavailSet.has(k)) {
        html += `<td class="cell-unavailable"><div class="unavail-pill">Unavailable</div></td>`;
      } else {
        html += `<td></td>`;
      }
    }

    html += `</tr>`;
    if (breakSet.has(sIdx)) {
      html += `<tr class="break-row"><td colspan="${tc.days.length + 1}">Institutional Break Window (Multi-slot labs cannot span)</td></tr>`;
    }
  }

  html += `</tbody></table>`;
  return html;
}

window.togglePin = async function (sessionId, pinned) {
  try {
    const data = await api("/api/assignments/pin", {
      method: "POST",
      body: JSON.stringify({ session_id: sessionId, pinned }),
    });
    applyAppState(data);
  } catch (err) {
    showBanner(err.message, "error");
  }
};

window.quickDisruptSession = function (sessionId) {
  const a = state.app.assignments.find((x) => x.session_id === sessionId);
  if (!a) return;
  state.disruptType = "faculty";
  state.disruptTargetId = a.faculty_id;
  state.selectedSlots = new Set();
  for (let off = 0; off < a.duration_slots; off++) {
    state.selectedSlots.add(slotKey(a.day, a.start_slot + off));
  }
  renderDisruptionControls();
  computeSwaps();
};

/* ---------------- Disruption Sidebar & Swaps ---------------- */

function renderDisruptionControls() {
  const inst = state.app.institution;
  const tc = inst.time_config;

  // Toggle buttons
  $$("#disrupt-type-group .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.dtype === state.disruptType);
  });

  const targetSel = $("#disrupt-target");
  const slotsSec = $("#disrupt-slots-section");

  if (state.disruptType === "faculty") {
    $("#disrupt-target-label").textContent = "Select Faculty";
    slotsSec.classList.remove("hidden");
    targetSel.innerHTML = inst.faculty
      .map((f) => `<option value="${escapeHtml(f.id)}" ${f.id === state.disruptTargetId ? "selected" : ""}>${escapeHtml(f.name)} (${escapeHtml(f.department)})</option>`)
      .join("");
  } else if (state.disruptType === "room") {
    $("#disrupt-target-label").textContent = "Select Room";
    slotsSec.classList.remove("hidden");
    targetSel.innerHTML = inst.rooms
      .map((r) => `<option value="${escapeHtml(r.id)}" ${r.id === state.disruptTargetId ? "selected" : ""}>${escapeHtml(r.name)} (${r.room_type}, cap ${r.capacity})</option>`)
      .join("");
  } else {
    $("#disrupt-target-label").textContent = "Select Scheduled Session";
    slotsSec.classList.add("hidden");
    const batchMap = Object.fromEntries(inst.batches.map((b) => [b.id, b.name]));
    targetSel.innerHTML = state.app.assignments
      .map((a) => `<option value="${escapeHtml(a.session_id)}" ${a.session_id === state.disruptTargetId ? "selected" : ""}>${escapeHtml(a.code)} • ${escapeHtml(batchMap[a.batch_id] || "")} (${tc.days[a.day]} ${tc.slots[a.start_slot]?.label})</option>`)
      .join("");
  }

  // Quick day chips
  $("#quick-days").innerHTML = tc.days
    .map((d, idx) => `<button type="button" class="day-chip" onclick="selectWholeDay(${idx})">All ${escapeHtml(d)}</button>`)
    .join("");

  // Slot picker grid showing which slots the selected faculty/room is currently teaching in
  const occupiedKeys = new Set();
  for (const a of state.app.assignments) {
    const match =
      (state.disruptType === "faculty" && a.faculty_id === state.disruptTargetId) ||
      (state.disruptType === "room" && a.room_id === state.disruptTargetId);
    if (match) {
      for (let off = 0; off < a.duration_slots; off++) {
        occupiedKeys.add(slotKey(a.day, a.start_slot + off));
      }
    }
  }

  const gridCols = `68px repeat(${tc.days.length}, minmax(0, 1fr))`;
  let gridHtml = `<div class="picker-row" style="grid-template-columns: ${gridCols}"><div></div>`;
  for (const d of tc.days) {
    gridHtml += `<div style="text-align:center;font-size:11px;font-weight:700;color:#64748b">${escapeHtml(d)}</div>`;
  }
  gridHtml += `</div>`;

  for (let s = 0; s < tc.slots.length; s++) {
    const shortTime = tc.slots[s].label.split(" ")[0];
    gridHtml += `<div class="picker-row" style="grid-template-columns: ${gridCols}"><div class="picker-time">${escapeHtml(shortTime)}</div>`;
    for (let d = 0; d < tc.days.length; d++) {
      const k = slotKey(d, s);
      const isSel = state.selectedSlots.has(k);
      const hasCls = occupiedKeys.has(k);
      gridHtml += `<button type="button" class="picker-cell ${hasCls ? "has-class" : ""} ${isSel ? "selected" : ""}" onclick="toggleSlotPick('${k}')" title="${escapeHtml(tc.days[d])} ${escapeHtml(tc.slots[s].label)}">${hasCls ? "●" : ""}</button>`;
    }
    gridHtml += `</div>`;
  }

  $("#slot-picker-grid").innerHTML = gridHtml;
  $("#selected-slots-count").textContent = state.selectedSlots.size ? `(${state.selectedSlots.size} selected)` : "(click slots or a day)";
}

window.toggleSlotPick = function (k) {
  if (state.selectedSlots.has(k)) state.selectedSlots.delete(k);
  else state.selectedSlots.add(k);
  renderDisruptionControls();
};

window.selectWholeDay = function (dayIdx) {
  const numSlots = state.app.institution.time_config.slots.length;
  const allSelected = Array.from({ length: numSlots }, (_, s) => slotKey(dayIdx, s)).every((k) =>
    state.selectedSlots.has(k)
  );
  for (let s = 0; s < numSlots; s++) {
    const k = slotKey(dayIdx, s);
    if (allSelected) state.selectedSlots.delete(k);
    else state.selectedSlots.add(k);
  }
  renderDisruptionControls();
};

async function computeSwaps() {
  if (!state.disruptTargetId) return;
  if (state.disruptType !== "session" && state.selectedSlots.size === 0) {
    showBanner("Select at least one unavailable slot or day to simulate disruption.", "error");
    return;
  }

  const event = {
    type: state.disruptType,
    target_id: state.disruptTargetId,
    slots: Array.from(state.selectedSlots).map(parseSlotKey),
  };

  try {
    $("#btn-compute-swaps").disabled = true;
    $("#btn-compute-swaps").textContent = "Searching minimal swaps...";
    const res = await api("/api/recommend-swaps", {
      method: "POST",
      body: JSON.stringify({ event, top_k: 6, max_total_moves: 4 }),
    });
    state.swapResult = res;
    state.previewPlanId = res.recommendations?.[0]?.plan_id || null;
    renderSwapResults();
    updatePreviewBanner();
    renderTimetable();
  } catch (err) {
    showBanner(err.message, "error");
  } finally {
    $("#btn-compute-swaps").disabled = false;
    $("#btn-compute-swaps").textContent = "Compute Minimal-Disruption Swaps";
  }
}

function renderSwapResults() {
  const container = $("#swap-results");
  const res = state.swapResult;
  if (!res) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">⇄</div><p>Simulate a disruption above to inspect minimal-disruption swap plans.</p></div>`;
    return;
  }

  const tc = state.app.institution.time_config;
  let html = "";

  if (!res.impacted_sessions.length) {
    container.innerHTML = `<div class="impacted-box"><strong>No Conflict:</strong> ${escapeHtml(res.message)}</div>`;
    return;
  }

  html += `
    <div class="impacted-box">
      <div><strong>${escapeHtml(res.event_summary)}</strong></div>
      <div style="margin-top:4px">Impacted: ${res.impacted_sessions.map((s) => `<span class="mono">${escapeHtml(s.code)}</span> (${escapeHtml(tc.days[s.day])} ${escapeHtml(tc.slots[s.start_slot]?.label)})`).join(", ")}</div>
      <div class="muted" style="margin-top:3px">Search: ${res.states_explored ?? 0} states in ${res.search_ms} ms</div>
    </div>
  `;

  if (!res.recommendations.length) {
    html += `<div class="alert-banner error">${escapeHtml(res.message)}</div>`;
    container.innerHTML = html;
    return;
  }

  for (const plan of res.recommendations) {
    const isPreview = state.previewPlanId === plan.plan_id;
    const pm = plan.metrics;
    html += `
      <div class="rec-card ${isPreview ? "active-preview" : ""}">
        <div class="rec-header">
          <div class="rec-title">${escapeHtml(plan.strategy)}</div>
          <span class="score-pill">Disruption ${plan.disruption_score}</span>
        </div>
        <div class="rec-metrics">
          <span class="metric-chip">${pm.sessions_moved} moved</span>
          <span class="metric-chip">${pm.bystander_sessions_moved} cascade</span>
          <span class="metric-chip">${pm.batches_affected} batch(es)</span>
          <span class="metric-chip">Quality ${plan.quality_delta >= 0 ? "+" : ""}${plan.quality_delta}</span>
        </div>
        <div class="op-list">
          ${plan.operations
            .map(
              (op) => `
            <div class="op-item">
              <div class="op-head">
                <span>${escapeHtml(op.code)} • ${escapeHtml(op.batch_name)}</span>
                <span class="op-tag ${escapeHtml(op.role)}">${op.role === "impacted" ? "Impacted" : "Cascade Swap"}</span>
              </div>
              <div class="op-diff">
                ${escapeHtml(op.from.day_label)} ${escapeHtml(op.from.slot_label)} (${escapeHtml(op.from.room_name)})
                → <strong>${escapeHtml(op.to.day_label)} ${escapeHtml(op.to.slot_label)} (${escapeHtml(op.to.room_name)})</strong>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
        <div class="rec-actions">
          <button class="btn btn-secondary btn-sm" onclick="previewPlan('${escapeHtml(plan.plan_id)}')">
            ${isPreview ? "Previewing" : "Preview"}
          </button>
          <button class="btn btn-success btn-sm" onclick="applyRepairPlan('${escapeHtml(plan.plan_id)}')">
            Apply Swap
          </button>
        </div>
      </div>
    `;
  }

  container.innerHTML = html;
}

window.previewPlan = function (planId) {
  state.previewPlanId = state.previewPlanId === planId ? null : planId;
  renderSwapResults();
  updatePreviewBanner();
  renderTimetable();
};

function updatePreviewBanner() {
  const banner = $("#preview-banner");
  if (!state.previewPlanId || !state.swapResult) {
    banner.classList.add("hidden");
    return;
  }
  const plan = state.swapResult.recommendations.find((p) => p.plan_id === state.previewPlanId);
  if (!plan) {
    banner.classList.add("hidden");
    return;
  }
  $("#preview-banner-text").textContent = `${plan.strategy} (Disruption ${plan.disruption_score}, ${plan.metrics.sessions_moved} session(s) updated)`;
  banner.classList.remove("hidden");
}

window.applyRepairPlan = async function (planId) {
  const plan = state.swapResult?.recommendations.find((p) => p.plan_id === planId);
  if (!plan) return;

  try {
    const data = await api("/api/apply-repair", {
      method: "POST",
      body: JSON.stringify({
        updated_assignments: plan.updated_assignments,
        updated_institution: state.swapResult.updated_institution,
        label: `${plan.strategy}: ${state.swapResult.event_summary}`,
      }),
    });
    state.swapResult = null;
    state.selectedSlots.clear();
    applyAppState(data);
    renderSwapResults();
    showBanner(`Applied "${plan.strategy}" — schedule verified 0 conflicts.`, "success");
  } catch (err) {
    showBanner(err.message, "error");
  }
};

/* ---------------- Workload & Audit Tab ---------------- */

function renderAudit() {
  const inst = state.app.institution;
  const assigns = state.app.assignments;
  const verif = state.app.verification;

  // Faculty weekly load
  const facHours = {};
  for (const a of assigns) {
    facHours[a.faculty_id] = (facHours[a.faculty_id] || 0) + a.duration_slots;
  }
  const facBars = inst.faculty
    .map((f) => {
      const hrs = facHours[f.id] || 0;
      const pct = Math.min(100, Math.round((hrs / Math.max(1, f.max_hours_per_week)) * 100));
      return `
        <div class="bar-row">
          <div class="bar-label"><span>${escapeHtml(f.name)}</span><span class="mono">${hrs} / ${f.max_hours_per_week}h</span></div>
          <div class="bar-track"><div class="bar-fill ${pct > 90 ? "warn" : "ok"}" style="width:${pct}%"></div></div>
        </div>
      `;
    })
    .join("");

  // Room utilization
  const totalSlots = inst.time_config.days.length * inst.time_config.slots.length;
  const roomHours = {};
  for (const a of assigns) {
    roomHours[a.room_id] = (roomHours[a.room_id] || 0) + a.duration_slots;
  }
  const roomBars = inst.rooms
    .map((r) => {
      const hrs = roomHours[r.id] || 0;
      const pct = Math.min(100, Math.round((hrs / Math.max(1, totalSlots)) * 100));
      return `
        <div class="bar-row">
          <div class="bar-label"><span>${escapeHtml(r.name)} (${r.room_type}, cap ${r.capacity})</span><span class="mono">${hrs}/${totalSlots}h (${pct}%)</span></div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    })
    .join("");

  // Batch gaps & hours
  const batchHours = {};
  for (const a of assigns) {
    batchHours[a.batch_id] = (batchHours[a.batch_id] || 0) + a.duration_slots;
  }
  const batchBars = inst.batches
    .map((b) => {
      const hrs = batchHours[b.id] || 0;
      const pct = Math.min(100, Math.round((hrs / Math.max(1, totalSlots)) * 100));
      return `
        <div class="bar-row">
          <div class="bar-label"><span>${escapeHtml(b.name)} (${b.size} std)</span><span class="mono">${hrs}/${totalSlots}h</span></div>
          <div class="bar-track"><div class="bar-fill ok" style="width:${pct}%"></div></div>
        </div>
      `;
    })
    .join("");

  const violHtml = verif.violations.length
    ? verif.violations.map((v) => `<div class="op-item" style="background:#fef2f2;color:#991b1b">${escapeHtml(v.message)}</div>`).join("")
    : `<div class="op-item" style="background:#ecfdf5;color:#065f46">All 7 hard institutional constraint families passed with 0 violations.</div>`;

  $("#audit-container").innerHTML = `
    <div class="audit-card"><h3>Constraint Verification Report</h3>${violHtml}</div>
    <div class="audit-card"><h3>Faculty Weekly Load vs Cap</h3>${facBars}</div>
    <div class="audit-card"><h3>Room Weekly Utilization</h3>${roomBars}</div>
    <div class="audit-card"><h3>Batch Weekly Teaching Hours</h3>${batchBars}</div>
  `;
}

/* ---------------- Resources & Constraints Editor ---------------- */

function renderEditor() {
  const inst = state.app.institution;
  $$("#editor-subtabs .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.entity === state.editorEntity);
  });

  const batchMap = Object.fromEntries(inst.batches.map((b) => [b.id, b.name]));
  const facMap = Object.fromEntries(inst.faculty.map((f) => [f.id, f.name]));

  let html = "";
  if (state.editorEntity === "courses") {
    html = `<table class="editor-table"><thead><tr><th>Code</th><th>Title</th><th>Batch</th><th>Faculty</th><th>Freq</th><th>Room Type</th><th>Actions</th></tr></thead><tbody>`;
    for (const c of inst.courses) {
      html += `<tr>
        <td class="mono"><strong>${escapeHtml(c.code)}</strong></td>
        <td>${escapeHtml(c.title)}</td>
        <td>${escapeHtml(batchMap[c.batch_id] || c.batch_id)}</td>
        <td>${escapeHtml(facMap[c.faculty_id] || c.faculty_id)}</td>
        <td>${c.sessions_per_week}× ${c.duration_slots}h</td>
        <td>${escapeHtml(c.required_room_type)}</td>
        <td>
          <button class="btn btn-ghost btn-sm" onclick="openEntityModal('course', '${escapeHtml(c.id)}')">Edit</button>
          <button class="btn btn-danger-ghost btn-sm" onclick="deleteEntity('course', '${escapeHtml(c.id)}')">Delete</button>
        </td>
      </tr>`;
    }
    html += `</tbody></table>`;
  } else if (state.editorEntity === "faculty") {
    html = `<table class="editor-table"><thead><tr><th>Name</th><th>Dept</th><th>Max Day</th><th>Max Week</th><th>Blocked Slots</th><th>Actions</th></tr></thead><tbody>`;
    for (const f of inst.faculty) {
      html += `<tr>
        <td><strong>${escapeHtml(f.name)}</strong></td>
        <td>${escapeHtml(f.department)}</td>
        <td>${f.max_hours_per_day}h</td>
        <td>${f.max_hours_per_week}h</td>
        <td>${f.unavailable_slots.length}</td>
        <td>
          <button class="btn btn-ghost btn-sm" onclick="openEntityModal('faculty', '${escapeHtml(f.id)}')">Edit</button>
          <button class="btn btn-danger-ghost btn-sm" onclick="deleteEntity('faculty', '${escapeHtml(f.id)}')">Delete</button>
        </td>
      </tr>`;
    }
    html += `</tbody></table>`;
  } else if (state.editorEntity === "rooms") {
    html = `<table class="editor-table"><thead><tr><th>Room</th><th>Building</th><th>Type</th><th>Capacity</th><th>Blocked Slots</th><th>Actions</th></tr></thead><tbody>`;
    for (const r of inst.rooms) {
      html += `<tr>
        <td><strong>${escapeHtml(r.name)}</strong></td>
        <td>${escapeHtml(r.building)}</td>
        <td>${escapeHtml(r.room_type)}</td>
        <td>${r.capacity}</td>
        <td>${r.unavailable_slots.length}</td>
        <td>
          <button class="btn btn-ghost btn-sm" onclick="openEntityModal('room', '${escapeHtml(r.id)}')">Edit</button>
          <button class="btn btn-danger-ghost btn-sm" onclick="deleteEntity('room', '${escapeHtml(r.id)}')">Delete</button>
        </td>
      </tr>`;
    }
    html += `</tbody></table>`;
  } else if (state.editorEntity === "batches") {
    html = `<table class="editor-table"><thead><tr><th>Batch</th><th>Department</th><th>Size</th><th>Blocked Slots</th><th>Actions</th></tr></thead><tbody>`;
    for (const b of inst.batches) {
      html += `<tr>
        <td><strong>${escapeHtml(b.name)}</strong></td>
        <td>${escapeHtml(b.department)}</td>
        <td>${b.size}</td>
        <td>${b.unavailable_slots.length}</td>
        <td>
          <button class="btn btn-ghost btn-sm" onclick="openEntityModal('batch', '${escapeHtml(b.id)}')">Edit</button>
          <button class="btn btn-danger-ghost btn-sm" onclick="deleteEntity('batch', '${escapeHtml(b.id)}')">Delete</button>
        </td>
      </tr>`;
    }
    html += `</tbody></table>`;
  }

  $("#editor-list").innerHTML = html;
}

window.deleteEntity = async function (entityType, id) {
  try {
    const data = await api("/api/institution/entity", {
      method: "POST",
      body: JSON.stringify({ entity_type: entityType, action: "delete", id }),
    });
    applyAppState(data);
    showBanner(`Deleted ${entityType} ${id}. Click "Generate Timetable" to re-optimize if needed.`, "info");
  } catch (err) {
    showBanner(err.message, "error");
  }
};

window.openEntityModal = function (entityType, existingId = null) {
  const inst = state.app.institution;
  const form = $("#entity-form");
  $("#modal-title").textContent = `${existingId ? "Edit" : "Add"} ${entityType.charAt(0).toUpperCase() + entityType.slice(1)}`;

  let item = {};
  if (existingId) {
    const map = { course: inst.courses, faculty: inst.faculty, room: inst.rooms, batch: inst.batches };
    item = map[entityType].find((x) => x.id === existingId) || {};
  }

  const uid = existingId || `${entityType[0]}_${Date.now().toString(36)}`;
  let fields = `<input type="hidden" name="id" value="${escapeHtml(uid)}" />`;

  if (entityType === "course") {
    fields += `
      <div class="form-grid-2">
        <div><label class="field-label">Course Code</label><input class="text-input full" name="code" required value="${escapeHtml(item.code || "CS401")}" /></div>
        <div><label class="field-label">Room Type</label>
          <select class="select-input full" name="required_room_type">
            ${["lecture", "lab", "seminar"].map((t) => `<option value="${t}" ${item.required_room_type === t ? "selected" : ""}>${t}</option>`).join("")}
          </select>
        </div>
      </div>
      <div><label class="field-label">Course Title</label><input class="text-input full" name="title" required value="${escapeHtml(item.title || "")}" /></div>
      <div class="form-grid-2">
        <div><label class="field-label">Batch</label>
          <select class="select-input full" name="batch_id">
            ${inst.batches.map((b) => `<option value="${escapeHtml(b.id)}" ${item.batch_id === b.id ? "selected" : ""}>${escapeHtml(b.name)}</option>`).join("")}
          </select>
        </div>
        <div><label class="field-label">Faculty</label>
          <select class="select-input full" name="faculty_id">
            ${inst.faculty.map((f) => `<option value="${escapeHtml(f.id)}" ${item.faculty_id === f.id ? "selected" : ""}>${escapeHtml(f.name)}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="form-grid-2">
        <div><label class="field-label">Sessions / Week</label><input type="number" min="1" max="6" class="text-input full" name="sessions_per_week" value="${item.sessions_per_week ?? 3}" /></div>
        <div><label class="field-label">Duration (Slots)</label><input type="number" min="1" max="3" class="text-input full" name="duration_slots" value="${item.duration_slots ?? 1}" /></div>
      </div>
      <div class="form-grid-2">
        <div><label class="field-label">Max / Day</label><input type="number" min="1" max="3" class="text-input full" name="max_per_day" value="${item.max_per_day ?? 1}" /></div>
        <div><label class="field-label">Color</label><input type="color" class="text-input full" name="color" value="${escapeHtml(item.color || "#2563eb")}" /></div>
      </div>
    `;
  } else if (entityType === "faculty") {
    fields += `
      <div><label class="field-label">Faculty Name</label><input class="text-input full" name="name" required value="${escapeHtml(item.name || "")}" /></div>
      <div><label class="field-label">Department</label><input class="text-input full" name="department" required value="${escapeHtml(item.department || "CSE")}" /></div>
      <div class="form-grid-2">
        <div><label class="field-label">Max Hours / Day</label><input type="number" min="1" max="8" class="text-input full" name="max_hours_per_day" value="${item.max_hours_per_day ?? 4}" /></div>
        <div><label class="field-label">Max Hours / Week</label><input type="number" min="1" max="30" class="text-input full" name="max_hours_per_week" value="${item.max_hours_per_week ?? 14}" /></div>
      </div>
    `;
  } else if (entityType === "room") {
    fields += `
      <div class="form-grid-2">
        <div><label class="field-label">Room Name</label><input class="text-input full" name="name" required value="${escapeHtml(item.name || "")}" /></div>
        <div><label class="field-label">Building</label><input class="text-input full" name="building" required value="${escapeHtml(item.building || "Academic Block")}" /></div>
      </div>
      <div class="form-grid-2">
        <div><label class="field-label">Room Type</label>
          <select class="select-input full" name="room_type">
            ${["lecture", "lab", "seminar"].map((t) => `<option value="${t}" ${item.room_type === t ? "selected" : ""}>${t}</option>`).join("")}
          </select>
        </div>
        <div><label class="field-label">Capacity</label><input type="number" min="10" max="500" class="text-input full" name="capacity" value="${item.capacity ?? 60}" /></div>
      </div>
    `;
  } else if (entityType === "batch") {
    fields += `
      <div><label class="field-label">Batch Name</label><input class="text-input full" name="name" required value="${escapeHtml(item.name || "")}" /></div>
      <div class="form-grid-2">
        <div><label class="field-label">Department</label><input class="text-input full" name="department" required value="${escapeHtml(item.department || "CSE")}" /></div>
        <div><label class="field-label">Student Count</label><input type="number" min="5" max="300" class="text-input full" name="size" value="${item.size ?? 55}" /></div>
      </div>
    `;
  }

  fields += `
    <div class="modal-footer">
      <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button type="submit" class="btn btn-primary">Save</button>
    </div>
  `;

  form.innerHTML = fields;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const payload = Object.fromEntries(fd.entries());
    // Preserve existing unavailable_slots if editing
    if (item.unavailable_slots) payload.unavailable_slots = item.unavailable_slots;
    if (item.preferred_slots) payload.preferred_slots = item.preferred_slots;

    try {
      const data = await api("/api/institution/entity", {
        method: "POST",
        body: JSON.stringify({ entity_type: entityType, action: "upsert", data: payload }),
      });
      closeModal();
      applyAppState(data);
      showBanner(`Saved ${entityType}. Click "Generate Timetable" to compute a fresh conflict-free schedule.`, "info");
    } catch (err) {
      showBanner(err.message, "error");
    }
  };

  $("#entity-modal").classList.remove("hidden");
};

window.closeModal = function () {
  $("#entity-modal").classList.add("hidden");
};

/* ---------------- Global Event Listeners ---------------- */

function bindEvents() {
  $$(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeTab = btn.dataset.tab;
      $$(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
      $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${state.activeTab}`));
      $("#timetable-controls").classList.toggle("hidden", state.activeTab !== "timetable");
    });
  });

  $$("#view-mode-group .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.viewMode = btn.dataset.view;
      $$("#view-mode-group .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      ensureValidFilterEntity();
      renderFilterSelect();
      renderTimetable();
    });
  });

  $("#entity-filter").addEventListener("change", (e) => {
    state.filterEntityId = e.target.value;
    renderTimetable();
  });

  $$("#editor-subtabs .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.editorEntity = btn.dataset.entity;
      renderEditor();
    });
  });

  $("#btn-add-entity").addEventListener("click", () => {
    const map = { courses: "course", faculty: "faculty", rooms: "room", batches: "batch" };
    openEntityModal(map[state.editorEntity]);
  });

  $("#btn-close-modal").addEventListener("click", closeModal);

  $("#btn-load-preset").addEventListener("click", async () => {
    const presetId = $("#preset-select").value;
    try {
      const data = await api("/api/presets/load", {
        method: "POST",
        body: JSON.stringify({ preset_id: presetId }),
      });
      state.swapResult = null;
      state.selectedSlots.clear();
      applyAppState(data);
      renderSwapResults();
      showBanner(`Loaded preset "${presetId}" and generated a conflict-free timetable.`, "success");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("#btn-solve").addEventListener("click", async () => {
    const btn = $("#btn-solve");
    btn.disabled = true;
    btn.textContent = "Solving...";
    try {
      const seed = Math.floor(Math.random() * 10000);
      const data = await api("/api/solve", {
        method: "POST",
        body: JSON.stringify({ seed, optimize_soft: true, keep_pinned: true }),
      });
      state.swapResult = null;
      applyAppState(data);
      renderSwapResults();
      showBanner(
        `Solved in ${data.telemetry.solve_ms} ms (${data.telemetry.nodes_explored} nodes, ${data.telemetry.backtracks} backtracks) with 0 hard violations.`,
        "success"
      );
    } catch (err) {
      showBanner(`Solver blocked: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<span class="btn-icon">⚡</span> Generate Timetable`;
    }
  });

  $("#btn-undo").addEventListener("click", async () => {
    try {
      const data = await api("/api/undo", { method: "POST", body: "{}" });
      state.swapResult = null;
      applyAppState(data);
      renderSwapResults();
      showBanner("Restored previous schedule state.", "info");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("#btn-export").addEventListener("click", () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            institution: state.app.institution,
            assignments: state.app.assignments,
          },
          null,
          2
        ),
      ],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "chronos_schedule.json";
    a.click();
    URL.revokeObjectURL(url);
  });

  $("#file-import").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const data = await api("/api/institution/import", {
        method: "POST",
        body: JSON.stringify(parsed),
      });
      state.swapResult = null;
      applyAppState(data);
      renderSwapResults();
      showBanner("Imported institutional JSON and verified schedule.", "success");
    } catch (err) {
      showBanner(`Import failed: ${err.message}`, "error");
    } finally {
      e.target.value = "";
    }
  });

  $$("#disrupt-type-group .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.disruptType = btn.dataset.dtype;
      state.selectedSlots.clear();
      ensureValidDisruptTarget();
      renderDisruptionControls();
    });
  });

  $("#disrupt-target").addEventListener("change", (e) => {
    state.disruptTargetId = e.target.value;
    state.selectedSlots.clear();
    renderDisruptionControls();
  });

  $("#btn-clear-slots").addEventListener("click", () => {
    state.selectedSlots.clear();
    renderDisruptionControls();
  });

  $("#btn-compute-swaps").addEventListener("click", computeSwaps);

  $("#btn-cancel-preview").addEventListener("click", () => {
    state.previewPlanId = null;
    updatePreviewBanner();
    renderSwapResults();
    renderTimetable();
  });

  $("#btn-apply-preview").addEventListener("click", () => {
    if (state.previewPlanId) window.applyRepairPlan(state.previewPlanId);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  loadState().catch((err) => showBanner(`Failed to connect: ${err.message}`, "error"));
});
