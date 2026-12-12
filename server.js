/**
 * ChronoNest backend - HackIgnite 1.0 PS03
 * Node.js + Express. Data is persisted to data.json (no database setup needed).
 */
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.text({ type: ['text/csv', 'text/plain'], limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public'))); // optional: put index.html in /public

const FILE = path.join(__dirname, 'data.json');
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const TIMES = ['9:00', '10:00', '11:15', '12:15', '2:00', '3:00'];
const S = TIMES.length;

/* ---------------------------- state & storage ---------------------------- */
const SAMPLE = `DSA,CSE-A,Dr. Rao,3,lecture,60
DBMS,CSE-A,Prof. Iyer,3,lecture
OS,CSE-A,Dr. Kulkarni,3,lecture
Maths,CSE-A,Prof. Nair,3,lecture
DSA Lab,CSE-A,Dr. Rao,2,lab
DSA,CSE-B,Dr. Rao,3,lecture,55
DBMS,CSE-B,Prof. Iyer,3,lecture
OS,CSE-B,Dr. Kulkarni,3,lecture
Maths,CSE-B,Prof. Nair,3,lecture
DBMS Lab,CSE-B,Prof. Iyer,2,lab
ML,AIML-A,Dr. Patil,3,lecture,50
AI,AIML-A,Dr. Desai,3,lecture
Maths,AIML-A,Prof. Nair,3,lecture
Python,AIML-A,Dr. Desai,3,lecture
Python Lab,AIML-A,Dr. Desai,2,lab`;

function addSub(st, code, batch, fac, hours, type, strength) {
  if (!st.fac.includes(fac)) st.fac.push(fac);
  st.subs.push({ code, batch, fac, h: hours || 1, type: /lab/i.test(type) ? 'lab' : 'lecture' });
  if (strength) st.str[batch] = strength;
  else if (!st.str[batch]) st.str[batch] = 50;
}

function parseCsv(st, text) {
  let n = 0;
  text.trim().split(/\r?\n/).forEach(line => {
    const f = line.split(',').map(v => v.trim());
    if (f.length < 4 || /^code$/i.test(f[0]) || !f[0] || !f[1] || !f[2]) return;
    addSub(st, f[0], f[1], f[2], +f[3], f[4] || '', +f[5]);
    n++;
  });
  return n;
}

function freshState() {
  const st = { subs: [], rooms: [], str: {}, fac: [], blk: [], tt: [] };
  parseCsv(st, SAMPLE);
  st.rooms = [
    { n: 'R101', c: 60, t: 'classroom' }, { n: 'R102', c: 60, t: 'classroom' },
    { n: 'R103', c: 50, t: 'classroom' }, { n: 'LAB-1', c: 60, t: 'lab' }, { n: 'LAB-2', c: 60, t: 'lab' }
  ];
  return st;
}

let st;
try { st = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { st = freshState(); }
const save = () => fs.writeFile(FILE, JSON.stringify(st, null, 2), () => {});

/* ------------------------------- solver ---------------------------------- */
// Returns a human-readable reason if placing e at (d,s,room) breaks a hard constraint, else null.
function check(e, d, s, room, ignoreId) {
  const rm = st.rooms.find(x => x.n === room);
  if (s + e.len > S) return 'Lab block would run past the last slot';
  for (let k = 0; k < e.len; k++) {
    const q = s + k;
    if (st.blk.includes(`f|${e.fac}|${d}|${q}`)) return `${e.fac} is unavailable ${DAYS[d]} ${TIMES[q]}`;
    if (st.blk.includes(`r|${room}|${d}|${q}`)) return `${room} is offline ${DAYS[d]} ${TIMES[q]}`;
    for (const o of st.tt) {
      if (o.id === ignoreId || o.d !== d || q < o.s || q >= o.s + o.len) continue;
      if (o.fac === e.fac) return `${e.fac} is already teaching ${o.sub}`;
      if (o.batch === e.batch) return `${e.batch} already has ${o.sub}`;
      if (o.room === room) return `${room} is already used by ${o.sub}`;
    }
  }
  if (!rm) return 'Unknown room';
  if (rm.c < st.str[e.batch]) return `${room} seats ${rm.c}, batch needs ${st.str[e.batch]}`;
  if ((e.type === 'lab') !== (rm.t === 'lab')) return e.type === 'lab' ? 'Labs need a lab room' : 'Lectures need a classroom';
  return null;
}

const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Backtracking constraint-satisfaction search with randomized restarts.
function generate() {
  const sessions = [];
  let id = 0;
  st.subs.forEach(s => {
    const lab = s.type === 'lab', n = lab ? Math.ceil(s.h / 2) : s.h;
    for (let i = 0; i < n; i++) sessions.push({ id: id++, sub: s.code, batch: s.batch, fac: s.fac, type: s.type, len: lab ? 2 : 1 });
  });
  for (let attempt = 0; attempt < 40; attempt++) {
    shuffle(sessions);
    sessions.sort((a, b) => b.len - a.len); // labs first
    st.tt = [];
    let steps = 0;
    const place = i => {
      if (i === sessions.length) return true;
      if (++steps > 600) return false;
      const e = sessions[i], cand = [];
      for (let d = 0; d < 5; d++) for (let s = 0; s < S; s++) for (const r of st.rooms)
        cand.push([d, s, r.n, st.tt.filter(o => o.batch === e.batch && o.sub === e.sub && o.d === d).length]);
      shuffle(cand);
      cand.sort((p, q) => p[3] - q[3]); // soft rule: spread a subject across days
      for (const [d, s, r] of cand) {
        if (!check(e, d, s, r)) {
          st.tt.push({ ...e, d, s, room: r });
          if (place(i + 1)) return true;
          st.tt.pop();
        }
      }
      return false;
    };
    if (place(0)) return true;
  }
  st.tt = [];
  return false;
}

const conflicting = () => st.tt.filter(o => check(o, o.d, o.s, o.room, o.id));

// Ranked minimal-disruption options for one class.
function options(e, limit = 3) {
  const out = [];
  for (let d = 0; d < 5; d++) for (let s = 0; s < S; s++) for (const m of st.rooms) {
    if (d === e.d && s === e.s && m.n === e.room) continue;
    if (!check(e, d, s, m.n, e.id))
      out.push({ day: d, dayName: DAYS[d], slot: s, time: TIMES[s], room: m.n,
        cost: Math.abs(d - e.d) * 3 + Math.abs(s - e.s) + (m.n !== e.room ? 1 : 0) });
  }
  return out.sort((a, b) => a.cost - b.cost).slice(0, limit);
}

/* -------------------------------- helpers -------------------------------- */
const fail = (res, msg, code = 400) => res.status(code).json({ error: msg });
const view = e => ({ ...e, dayName: DAYS[e.d], time: TIMES[e.s] });
const isDay = d => Number.isInteger(d) && d >= 0 && d < 5;

/* --------------------------------- routes -------------------------------- */
app.get('/api/health', (_, res) => res.json({ ok: true }));
app.get('/api/state', (_, res) => res.json({ ...st, days: DAYS, times: TIMES }));

// The website saves its whole state here after every change.
app.put('/api/state', (req, res) => {
  const b = req.body;
  const lists = ['subs', 'rooms', 'fac', 'blk', 'tt'];
  if (!b || !lists.every(k => Array.isArray(b[k])) || typeof b.str !== 'object' || b.str === null) return fail(res, 'Invalid state');
  st = { subs: b.subs, rooms: b.rooms, str: b.str, fac: b.fac, blk: b.blk, tt: b.tt };
  save();
  res.json({ ok: true });
});

app.get('/api/stats', (_, res) => {
  const used = st.tt.reduce((a, o) => a + o.len, 0);
  res.json({
    classes: st.tt.length,
    conflicts: conflicting().length,
    roomUsagePercent: Math.round((100 * used) / (st.rooms.length * 5 * S)) || 0,
    faculty: st.fac.length
  });
});

/* faculty (join / leave the college) */
app.get('/api/faculty', (_, res) =>
  res.json(st.fac.map(name => ({ name, subjects: st.subs.filter(s => s.fac === name) }))));

app.post('/api/faculty', (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return fail(res, 'name is required');
  if (st.fac.some(f => f.toLowerCase() === name.toLowerCase())) return fail(res, 'Teacher already exists', 409);
  st.fac.push(name); save();
  res.status(201).json({ name });
});

// DELETE /api/faculty/:name?handoverTo=Other Teacher  (omit handoverTo to delete their subjects too)
app.delete('/api/faculty/:name', (req, res) => {
  const f = req.params.name, to = req.query.handoverTo;
  if (!st.fac.includes(f)) return fail(res, 'Teacher not found', 404);
  if (to) {
    if (!st.fac.includes(to) || to === f) return fail(res, 'Invalid handoverTo teacher');
    st.subs.forEach(s => { if (s.fac === f) s.fac = to; });
    st.tt.forEach(o => { if (o.fac === f) o.fac = to; });
  } else {
    st.subs = st.subs.filter(s => s.fac !== f);
    st.tt = st.tt.filter(o => o.fac !== f);
  }
  st.blk = st.blk.filter(k => !k.startsWith(`f|${f}|`));
  st.fac = st.fac.filter(x => x !== f);
  save();
  res.json({ removed: f, handedOverTo: to || null, conflicts: conflicting().length });
});

/* rooms */
app.post('/api/rooms', (req, res) => {
  const { name, capacity, type } = req.body;
  if (!name || !(capacity > 0)) return fail(res, 'name and capacity are required');
  if (st.rooms.some(r => r.n === name)) return fail(res, 'Room already exists', 409);
  st.rooms.push({ n: name, c: +capacity, t: type === 'lab' ? 'lab' : 'classroom' }); save();
  res.status(201).json(st.rooms.at(-1));
});
app.delete('/api/rooms/:name', (req, res) => {
  if (!st.rooms.some(r => r.n === req.params.name)) return fail(res, 'Room not found', 404);
  st.rooms = st.rooms.filter(r => r.n !== req.params.name); save();
  res.json({ removed: req.params.name, conflicts: conflicting().length }); // classes left in it are flagged
});

/* subjects / data ingestion */
app.get('/api/subjects', (_, res) => res.json(st.subs));
app.post('/api/subjects', (req, res) => {
  const { code, batch, faculty, hours, type, strength } = req.body;
  if (!code || !batch || !faculty) return fail(res, 'code, batch and faculty are required');
  addSub(st, code, batch, faculty, +hours, type || '', +strength); save();
  res.status(201).json(st.subs.at(-1));
});
app.patch('/api/subjects/:i', (req, res) => {
  const s = st.subs[+req.params.i];
  if (!s) return fail(res, 'Subject not found', 404);
  if (!st.fac.includes(req.body.faculty)) return fail(res, 'Unknown faculty');
  st.tt.forEach(o => { if (o.sub === s.code && o.batch === s.batch) o.fac = req.body.faculty; });
  s.fac = req.body.faculty; save();
  res.json(s);
});
app.delete('/api/subjects/:i', (req, res) => {
  const s = st.subs[+req.params.i];
  if (!s) return fail(res, 'Subject not found', 404);
  st.subs.splice(+req.params.i, 1);
  st.tt = st.tt.filter(o => !(o.sub === s.code && o.batch === s.batch)); save();
  res.json({ removed: s });
});
// POST raw CSV text with Content-Type: text/csv  (columns: code,batch,faculty,hours,type,strength)
app.post('/api/subjects/upload', (req, res) => {
  if (typeof req.body !== 'string' || !req.body.trim()) return fail(res, 'Send CSV text as the request body (Content-Type: text/csv)');
  const n = parseCsv(st, req.body); save();
  res.json({ imported: n });
});

/* timetable */
app.post('/api/generate', (_, res) => {
  if (!st.subs.length) return fail(res, 'Add at least one subject first');
  if (!generate()) return fail(res, 'No valid schedule found. Add rooms or free up faculty time', 422);
  save();
  res.json({ placed: st.tt.length, conflicts: conflicting().length, timetable: st.tt.map(view) });
});

// GET /api/timetable?view=batch|fac|room&name=CSE-A
app.get('/api/timetable', (req, res) => {
  const { view: v, name } = req.query;
  const key = { batch: 'batch', fac: 'fac', faculty: 'fac', room: 'room' }[v];
  const bad = new Set(conflicting().map(o => o.id));
  let list = st.tt;
  if (key && name) list = list.filter(o => o[key] === name);
  res.json(list.map(o => ({ ...view(o), conflict: bad.has(o.id) })));
});

// Validate and apply a manual drag-and-drop move.
app.post('/api/timetable/move', (req, res) => {
  const { id, day, slot } = req.body;
  const e = st.tt.find(o => o.id === id);
  if (!e) return fail(res, 'Class not found', 404);
  const room = req.body.room || e.room;
  if (!isDay(day) || !Number.isInteger(slot)) return fail(res, 'day (0-4) and slot are required');
  const reason = check(e, day, slot, room, e.id);
  if (reason) return res.status(409).json({ ok: false, reason });
  e.d = day; e.s = slot; e.room = room; save();
  res.json({ ok: true, class: view(e) });
});

app.get('/api/export.csv', (_, res) => {
  const rows = ['day,time,batch,subject,faculty,room,slots'];
  [...st.tt].sort((a, b) => a.d - b.d || a.s - b.s).forEach(o =>
    rows.push([DAYS[o.d], TIMES[o.s], o.batch, o.sub, o.fac, o.room, o.len].map(v => `"${v}"`).join(',')));
  res.type('text/csv').attachment('timetable.csv').send(rows.join('\n'));
});

/* dynamic conflict & swap assistant */
// kind: "faculty" | "room", target: name, day: 0-4, slot: 0-5 or "all"
app.post('/api/disruptions', (req, res) => {
  const { kind, target, day, slot } = req.body;
  if (!['faculty', 'room'].includes(kind) || !target || !isDay(day)) return fail(res, 'kind, target and day (0-4) are required');
  if (kind === 'faculty' ? !st.fac.includes(target) : !st.rooms.some(r => r.n === target)) return fail(res, `Unknown ${kind}`, 404);
  const slots = slot === 'all' ? [...Array(S).keys()] : [slot];
  if (!slots.every(q => Number.isInteger(q) && q >= 0 && q < S)) return fail(res, 'slot must be 0-5 or "all"');
  slots.forEach(q => { const k = `${kind === 'faculty' ? 'f' : 'r'}|${target}|${day}|${q}`; if (!st.blk.includes(k)) st.blk.push(k); });
  save();
  res.status(201).json({ activeDisruptions: st.blk.length, affectedClasses: conflicting().length });
});
app.delete('/api/disruptions', (_, res) => { st.blk = []; save(); res.json({ cleared: true }); });
app.get('/api/disruptions', (_, res) => res.json(st.blk));

// Affected classes with ranked replacement options.
app.get('/api/conflicts', (_, res) =>
  res.json(conflicting().map(e => ({ class: view(e), reason: check(e, e.d, e.s, e.room, e.id), options: options(e) }))));

app.post('/api/conflicts/apply', (req, res) => {
  const { id, day, slot, room } = req.body;
  const e = st.tt.find(o => o.id === id);
  if (!e) return fail(res, 'Class not found', 404);
  const reason = check(e, day, slot, room, e.id);
  if (reason) return res.status(409).json({ ok: false, reason });
  e.d = day; e.s = slot; e.room = room; save();
  res.json({ ok: true, class: view(e), remainingConflicts: conflicting().length });
});

app.post('/api/reset', (_, res) => { st = freshState(); save(); res.json({ reset: true }); });

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`ChronoNest API running on http://localhost:${PORT}`));
