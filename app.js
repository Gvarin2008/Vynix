const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const DAY_SHORT = ["MON", "TUE", "WED", "THU", "FRI"];
const TIMES = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00"];
const batches = [
  { id: "cs-y2", name: "CS · Year 2", department: "Computer science", color: "cs", size: 32 },
  { id: "cs-y3", name: "CS · Year 3", department: "Computer science", color: "cs", size: 28 },
  { id: "ba-y2", name: "Business · Year 2", department: "Business", color: "business", size: 30 },
  { id: "eng-y2", name: "Engineering · Year 2", department: "Engineering", color: "engineering", size: 26 },
];
const rooms = [
  { id: "A101", type: "lecture", capacity: 40 }, { id: "A102", type: "lecture", capacity: 36 },
  { id: "A201", type: "lecture", capacity: 32 }, { id: "B101", type: "lecture", capacity: 30 },
  { id: "B102", type: "lecture", capacity: 28 }, { id: "C201", type: "lecture", capacity: 50 },
  { id: "Lab 1", type: "lab", capacity: 32 }, { id: "Lab 2", type: "lab", capacity: 28 },
  { id: "Studio 1", type: "studio", capacity: 34 },
];
const sessions = [
  { id: "cs201", course: "Data structures", code: "CS 201", batch: "cs-y2", faculty: "Dr. Maya Chen", type: "lecture" },
  { id: "cs202", course: "Database systems", code: "CS 202", batch: "cs-y2", faculty: "Prof. Oliver Grant", type: "lecture" },
  { id: "cs203", course: "Algorithms lab", code: "CS 203L", batch: "cs-y2", faculty: "Dr. Maya Chen", type: "lab" },
  { id: "cs204", course: "Discrete mathematics", code: "MATH 210", batch: "cs-y2", faculty: "Dr. Aisha Patel", type: "lecture" },
  { id: "cs205", course: "Computer networks", code: "CS 205", batch: "cs-y2", faculty: "Prof. Leo Park", type: "lecture" },
  { id: "cs301", course: "Machine learning", code: "CS 310", batch: "cs-y3", faculty: "Dr. Aisha Patel", type: "lecture" },
  { id: "cs302", course: "Operating systems", code: "CS 301", batch: "cs-y3", faculty: "Prof. Oliver Grant", type: "lecture" },
  { id: "cs303", course: "AI project studio", code: "CS 315S", batch: "cs-y3", faculty: "Dr. Maya Chen", type: "studio" },
  { id: "cs304", course: "Cloud computing", code: "CS 320", batch: "cs-y3", faculty: "Prof. Nina Shah", type: "lecture" },
  { id: "cs305", course: "Cybersecurity", code: "CS 325", batch: "cs-y3", faculty: "Prof. Leo Park", type: "lecture" },
  { id: "ba201", course: "Marketing strategy", code: "BUS 210", batch: "ba-y2", faculty: "Prof. Emma Lewis", type: "lecture" },
  { id: "ba202", course: "Financial accounting", code: "BUS 220", batch: "ba-y2", faculty: "Dr. James Wu", type: "lecture" },
  { id: "ba203", course: "Consumer insights", code: "BUS 230", batch: "ba-y2", faculty: "Prof. Emma Lewis", type: "studio" },
  { id: "ba204", course: "Business analytics", code: "BUS 240", batch: "ba-y2", faculty: "Dr. Aisha Patel", type: "lecture" },
  { id: "ba205", course: "Global economics", code: "ECON 205", batch: "ba-y2", faculty: "Dr. James Wu", type: "lecture" },
  { id: "en201", course: "Circuit design", code: "ENG 210", batch: "eng-y2", faculty: "Prof. Daniel Kim", type: "lab" },
  { id: "en202", course: "Thermodynamics", code: "ENG 220", batch: "eng-y2", faculty: "Prof. Sofia Rossi", type: "lecture" },
  { id: "en203", course: "Materials science", code: "ENG 230", batch: "eng-y2", faculty: "Prof. Daniel Kim", type: "lecture" },
  { id: "en204", course: "Engineering design", code: "ENG 240S", batch: "eng-y2", faculty: "Prof. Sofia Rossi", type: "studio" },
  { id: "en205", course: "Applied calculus", code: "MATH 220", batch: "eng-y2", faculty: "Dr. James Wu", type: "lecture" },
];

const state = { schedule: [], listView: false, activity: [], activeView: "overview" };
const $ = (selector) => document.querySelector(selector);
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const slotKey = (day, period) => `${day}-${period}`;
const getRoom = (id) => rooms.find((room) => room.id === id);
const getSession = (id) => sessions.find((session) => session.id === id);
const batchFor = (id) => batches.find((batch) => batch.id === id);

function isRoomSuitable(session, room) {
  return room.type === session.type && room.capacity >= batchFor(session.batch).size;
}

function assignmentsConflict(first, firstSession, second, secondSession) {
  if (first.day !== second.day || first.period !== second.period) return false;
  return first.room === second.room || firstSession.faculty === secondSession.faculty || firstSession.batch === secondSession.batch;
}

function canPlace(session, candidate, placed, excludedId = null) {
  const room = getRoom(candidate.room);
  if (!room || !isRoomSuitable(session, room)) return false;
  return placed.every((entry) => {
    if (entry.sessionId === excludedId) return true;
    return !assignmentsConflict(candidate, session, entry, getSession(entry.sessionId));
  });
}

function createCandidates(session, placed, excludedId = null) {
  const compatibleRooms = rooms.filter((room) => isRoomSuitable(session, room));
  const candidates = [];
  for (let day = 0; day < DAYS.length; day++) {
    for (let period = 0; period < TIMES.length; period++) {
      for (const room of compatibleRooms) {
        const candidate = { sessionId: session.id, day, period, room: room.id };
        if (canPlace(session, candidate, placed, excludedId)) candidates.push(candidate);
      }
    }
  }
  return candidates;
}

function placementCost(session, candidate, placed) {
  const sameBatchDay = placed.filter((entry) => entry.day === candidate.day && getSession(entry.sessionId).batch === session.batch).length;
  const sameFacultyDay = placed.filter((entry) => entry.day === candidate.day && getSession(entry.sessionId).faculty === session.faculty).length;
  const lateClass = candidate.period >= 5 ? (candidate.period - 4) * 1.4 : 0;
  return sameBatchDay * 4 + sameFacultyDay * 2 + lateClass + Math.random() * 0.4;
}

function generateSchedule() {
  const placed = [];
  const remaining = [...sessions];
  let visits = 0;

  function search() {
    if (remaining.length === 0) return true;
    visits++;
    if (visits > 25000) return false;

    let selectedIndex = -1;
    let selectedCandidates = null;
    for (let index = 0; index < remaining.length; index++) {
      const candidates = createCandidates(remaining[index], placed);
      if (candidates.length === 0) return false;
      if (!selectedCandidates || candidates.length < selectedCandidates.length) {
        selectedIndex = index;
        selectedCandidates = candidates;
      }
    }
    const [session] = remaining.splice(selectedIndex, 1);
    selectedCandidates.sort((a, b) => placementCost(session, a, placed) - placementCost(session, b, placed));
    for (const candidate of selectedCandidates) {
      placed.push(candidate);
      if (search()) return true;
      placed.pop();
    }
    remaining.splice(selectedIndex, 0, session);
    return false;
  }

  if (!search()) throw new Error("No conflict-free timetable exists for the current courses, rooms and constraints.");
  assertValidSchedule(placed);
  return placed;
}

function findConflicts(schedule) {
  const conflicts = [];
  for (let left = 0; left < schedule.length; left++) {
    for (let right = left + 1; right < schedule.length; right++) {
      const first = schedule[left];
      const second = schedule[right];
      if (assignmentsConflict(first, getSession(first.sessionId), second, getSession(second.sessionId))) {
        conflicts.push([first, second]);
      }
    }
  }
  return conflicts;
}

function assertValidSchedule(schedule) {
  const conflicts = findConflicts(schedule);
  const invalidRoom = schedule.find((entry) => !isRoomSuitable(getSession(entry.sessionId), getRoom(entry.room)));
  if (conflicts.length || invalidRoom) throw new Error("The generated timetable failed hard-constraint validation.");
}

function getRecommendations(sessionId, issueType, schedule) {
  const affected = schedule.find((entry) => entry.sessionId === sessionId);
  const session = getSession(sessionId);
  if (!affected || !session) throw new Error("The selected class is no longer in the timetable.");
  const blockedRoom = issueType === "room" ? affected.room : null;
  const blockedSlot = issueType === "faculty" ? slotKey(affected.day, affected.period) : null;
  const otherAssignments = schedule.filter((entry) => entry.sessionId !== sessionId);
  const options = [];
  const isBlocked = (entry) => (blockedRoom && entry.room === blockedRoom && slotKey(entry.day, entry.period) === slotKey(affected.day, affected.period))
    || (blockedSlot && slotKey(entry.day, entry.period) === blockedSlot);

  for (let day = 0; day < DAYS.length; day++) {
    for (let period = 0; period < TIMES.length; period++) {
      for (const room of rooms.filter((candidate) => isRoomSuitable(session, candidate))) {
        const candidate = { sessionId, day, period, room: room.id };
        if (isBlocked(candidate)) continue;
        if (canPlace(session, candidate, otherAssignments)) {
          options.push({ kind: "move", changes: [candidate], moved: 1, score: disruptionCost(affected, candidate, 1) });
        }
      }
    }
  }

  for (const displaced of otherAssignments) {
    if (slotKey(displaced.day, displaced.period) === slotKey(affected.day, affected.period)) continue;
    const displacedSession = getSession(displaced.sessionId);
    const target = { ...affected, day: displaced.day, period: displaced.period };
    const displacedTarget = { ...displaced, day: affected.day, period: affected.period };
    if (isBlocked(target) || (issueType === "room" && isBlocked(displacedTarget))) continue;
    const rest = schedule.filter((entry) => entry.sessionId !== sessionId && entry.sessionId !== displaced.sessionId);
    if (canPlace(session, target, rest) && canPlace(displacedSession, displacedTarget, rest)
      && !assignmentsConflict(target, session, displacedTarget, displacedSession)) {
      options.push({
        kind: "swap", changes: [target, displacedTarget], moved: 2,
        displacedId: displaced.sessionId, score: disruptionCost(affected, target, 2) + 35,
      });
    }
  }
  const rankedMoves = options.filter((option) => option.kind === "move").sort((a, b) => a.score - b.score);
  const bestSwap = options.filter((option) => option.kind === "swap").sort((a, b) => a.score - b.score)[0];
  return [...rankedMoves.slice(0, bestSwap ? 2 : 3), ...(bestSwap ? [bestSwap] : [])]
    .sort((a, b) => a.score - b.score || a.moved - b.moved);
}

function disruptionCost(original, candidate, movedCount) {
  const dayChange = Math.abs(original.day - candidate.day);
  const periodChange = Math.abs(original.period - candidate.period);
  const roomChange = original.room === candidate.room ? 0 : 1;
  return dayChange * 180 + periodChange * 55 + roomChange * 22 + (movedCount - 1) * 35;
}

function renderSchedule() {
  const filter = $("#batch-filter").value;
  const filtered = state.schedule.filter((entry) => filter === "all" || getSession(entry.sessionId).batch === filter);
  const container = $("#timetable");
  if (state.listView) {
    const sorted = filtered.slice().sort((a, b) => a.day - b.day || a.period - b.period);
    container.innerHTML = `<div class="timetable-list">${sorted.map((entry) => {
      const session = getSession(entry.sessionId);
      return `<div class="list-row"><span>${DAY_SHORT[entry.day]} · ${TIMES[entry.period]}</span><strong>${escapeHTML(session.course)}</strong><span>${escapeHTML(batchFor(session.batch).name)}</span><span>${escapeHTML(session.faculty)} · ${escapeHTML(entry.room)}</span></div>`;
    }).join("")}</div>`;
    container.className = "timetable";
    return;
  }

  const slots = new Map();
  for (const entry of filtered) {
    const key = slotKey(entry.day, entry.period);
    if (!slots.has(key)) slots.set(key, []);
    slots.get(key).push(entry);
  }
  let markup = '<div class="timetable-grid"><div class="day-head"></div>';
  for (const day of DAY_SHORT) markup += `<div class="day-head">${day}</div>`;
  for (let period = 0; period < TIMES.length; period++) {
    markup += `<div class="time-cell">${TIMES[period]}</div>`;
    for (let day = 0; day < DAYS.length; day++) {
      const entries = slots.get(slotKey(day, period)) || [];
      if (entries.length === 0) {
        markup += '<div class="slot-cell"></div>';
        continue;
      }
      const cards = entries.map((entry) => {
        const session = getSession(entry.sessionId);
        const batch = batchFor(session.batch);
        return `<button class="class-card ${batch.color}" data-session="${session.id}" title="${escapeHTML(session.course)} · ${escapeHTML(session.faculty)} · ${escapeHTML(batch.name)}"><span class="class-name">${escapeHTML(session.course)}</span><span class="class-detail">${escapeHTML(batch.name)} · ${escapeHTML(session.faculty)}</span><span class="class-room">${escapeHTML(entry.room)} · ${TIMES[entry.period]}</span></button>`;
      }).join("");
      markup += `<div class="slot-cell">${cards}</div>`;
    }
  }
  markup += "</div>";
  container.innerHTML = markup;
  container.className = "timetable";
}

function updateMetrics() {
  $("#metric-classes").textContent = String(state.schedule.length).padStart(2, "0");
  $("#metric-batches").textContent = String(batches.length).padStart(2, "0");
  const conflicts = findConflicts(state.schedule).length;
  $("#metric-conflicts").textContent = String(conflicts);
  $("#footer-conflict-count").textContent = `${conflicts} conflict${conflicts === 1 ? "" : "s"}`;
  if (conflicts === 0) $("#footer-conflict-count").parentElement.innerHTML = '<span class="footer-check">✓</span> <strong id="footer-conflict-count">0 conflicts</strong> across all batches';
  $("#schedule-description").textContent = `${state.schedule.length} classes · ${batches.length} batches · All hard constraints satisfied`;
  document.querySelector(".status-good").innerHTML = `<span></span>${conflicts === 0 ? "All constraints satisfied" : "Review conflicts"}`;
}

function addActivity(title, description) {
  state.activity.unshift({ title, description });
  const list = $("#activity-list");
  list.innerHTML = state.activity.slice(0, 3).map((item) => `<div class="activity-item"><span class="activity-avatar purple-bg">✳</span><div><strong>${escapeHTML(item.title)}</strong><p>${escapeHTML(item.description)}</p></div><time>Just now</time></div>`).join("");
}

function populateSelects() {
  $("#batch-filter").innerHTML = '<option value="all">All batches</option>' + batches.map((batch) => `<option value="${batch.id}">${escapeHTML(batch.name)}</option>`).join("");
  $("#disruption-class").innerHTML = sessions.map((session) => `<option value="${session.id}">${escapeHTML(session.course)} · ${escapeHTML(batchFor(session.batch).name)}</option>`).join("");
}

function openDisruptionModal(sessionId) {
  $("#recommendations").innerHTML = "";
  if (sessionId) $("#disruption-class").value = sessionId;
  $("#disruption-modal").classList.add("open");
  $("#disruption-modal").setAttribute("aria-hidden", "false");
}

function closeDisruptionModal() {
  $("#disruption-modal").classList.remove("open");
  $("#disruption-modal").setAttribute("aria-hidden", "true");
}

function recommendationMarkup(option, index) {
  const target = option.changes[0];
  const targetRoom = target.room;
  const targetTime = `${DAYS[target.day]} at ${TIMES[target.period]}`;
  const isSameTimeRoomSwap = target.day === state.schedule.find((entry) => entry.sessionId === target.sessionId)?.day
    && target.period === state.schedule.find((entry) => entry.sessionId === target.sessionId)?.period;
  const changeLabel = option.kind === "swap"
    ? `Swap slot with ${getSession(option.displacedId).course}`
    : isSameTimeRoomSwap ? `Keep ${targetTime}, move to ${targetRoom}` : `Move to ${targetTime} · ${targetRoom}`;
  const detail = option.kind === "swap"
    ? `Swap ${targetTime} with ${getSession(option.displacedId).course}'s ${DAYS[option.changes[1].day]} ${TIMES[option.changes[1].period]} slot; both placements stay conflict-free.`
    : option.moved === 1 ? "One class changes. No other batch, faculty member or room is affected." : "A low-impact alternative that keeps all hard constraints intact.";
  return `<article class="recommendation-card"><div class="recommendation-top"><span class="recommendation-title">${escapeHTML(changeLabel)}</span><span class="recommendation-score">${index === 0 ? "Best fit" : `Option ${index + 1}`}</span></div><p class="recommendation-detail">${escapeHTML(detail)}</p><button class="apply-recommendation" data-option="${index}">Apply recommendation</button></article>`;
}

function renderRecommendations(options) {
  const container = $("#recommendations");
  if (options.length === 0) {
    container.innerHTML = '<div class="empty-recommendations">No valid alternative was found. Review room capacities, course requirements, or add another suitable room.</div>';
    return;
  }
  container.innerHTML = `<div class="recommendation-heading">Recommended changes · ranked by disruption</div>${options.map(recommendationMarkup).join("")}`;
  container.querySelectorAll(".apply-recommendation").forEach((button) => {
    button.addEventListener("click", () => applyRecommendation(options[Number(button.dataset.option)]));
  });
}

function applyRecommendation(option) {
  const next = state.schedule.filter((entry) => !option.changes.some((change) => change.sessionId === entry.sessionId));
  next.push(...option.changes);
  assertValidSchedule(next);
  state.schedule = next;
  renderSchedule();
  updateMetrics();
  const description = option.kind === "swap" ? "Applied a conflict-free slot swap." : "Applied the lowest-disruption change.";
  addActivity("Disruption resolved", description);
  closeDisruptionModal();
  showToast(description);
}

let toastTimer;
function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

function setView(view) {
  const titles = { overview: "Overview", timetable: "Timetable", courses: "Courses & batches", faculty: "Faculty", rooms: "Rooms", disruptions: "Disruption planner", constraints: "Constraints" };
  state.activeView = view;
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
  $("#breadcrumb-current").textContent = titles[view] || "Overview";
  if (view === "disruptions") openDisruptionModal();
  else if (view === "constraints") showToast("All classes meet faculty, cohort, room and capacity constraints.");
  else if (view !== "overview" && view !== "timetable") showToast(`${titles[view]} are ready in this workspace.`);
  else if (view === "timetable") $("#schedule-panel").scrollIntoView({ behavior: "smooth", block: "start" });
}

function exportSchedule() {
  const headers = ["Day", "Start time", "Course", "Course code", "Batch", "Faculty", "Room"];
  const rows = state.schedule.slice().sort((a, b) => a.day - b.day || a.period - b.period).map((entry) => {
    const session = getSession(entry.sessionId);
    return [DAYS[entry.day], TIMES[entry.period], session.course, session.code, batchFor(session.batch).name, session.faculty, entry.room];
  });
  const csv = [headers, ...rows].map((row) => row.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "orbit-weekly-timetable.csv";
  link.click();
  URL.revokeObjectURL(url);
  showToast("Your timetable was exported as CSV.");
}

function bindEvents() {
  document.querySelectorAll(".nav-item").forEach((item) => item.addEventListener("click", () => setView(item.dataset.view)));
  $("#batch-filter").addEventListener("change", renderSchedule);
  $("#grid-view-button").addEventListener("click", () => {
    state.listView = false;
    $("#grid-view-button").classList.add("active");
    $("#list-view-button").classList.remove("active");
    renderSchedule();
  });
  $("#list-view-button").addEventListener("click", () => {
    state.listView = true;
    $("#list-view-button").classList.add("active");
    $("#grid-view-button").classList.remove("active");
    renderSchedule();
  });
  $("#timetable").addEventListener("click", (event) => {
    const card = event.target.closest(".class-card");
    if (card) openDisruptionModal(card.dataset.session);
  });
  $("#generate-button").addEventListener("click", () => {
    try {
      state.schedule = generateSchedule();
      renderSchedule();
      updateMetrics();
      addActivity("Schedule generated", `${state.schedule.length} classes placed with no hard-constraint conflicts.`);
      showToast("A conflict-free timetable is ready.");
    } catch (error) {
      showToast(error.message);
    }
  });
  $("#disruption-form").addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const options = getRecommendations($("#disruption-class").value, $("#disruption-type").value, state.schedule);
      renderRecommendations(options);
    } catch (error) {
      showToast(error.message);
    }
  });
  $("#close-modal").addEventListener("click", closeDisruptionModal);
  $("#disruption-modal").addEventListener("click", (event) => {
    if (event.target === $("#disruption-modal")) closeDisruptionModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeDisruptionModal();
  });
  $("#export-button").addEventListener("click", exportSchedule);
  $("#view-constraints-button").addEventListener("click", () => setView("constraints"));
  $("#room-insight-button").addEventListener("click", () => showToast("Room utilization: all scheduled rooms match class capacity and equipment requirements."));
  $("#help-button").addEventListener("click", () => showToast("Generate a schedule, then select any class to plan a disruption."));
  $("#activity-view-all").addEventListener("click", () => showToast("You’re viewing the latest schedule activity."));
  $("#schedule-menu").addEventListener("click", exportSchedule);
}

function init() {
  populateSelects();
  state.schedule = generateSchedule();
  renderSchedule();
  updateMetrics();
  bindEvents();
}

init();
