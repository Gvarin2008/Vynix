# 🪺 ChronoNest: Automated Academic Timetable & Room Conflict Resolution Engine

**HackIgnite 1.0 · Problem Statement PS03** (Web Application · Advanced · Constraint Solving & Institutional Operations)

ChronoNest builds clash-free weekly timetables for multiple student batches, shared laboratories and faculty, and finds the smallest possible change when a teacher is absent or a room goes offline.

---

## The problem

Constructing clash-free schedules across batches, labs, room capacities and faculty availability is a complex constraint-satisfaction challenge. Manual scheduling takes weeks, and a single absence or room outage triggers cascading conflicts across departments.

## Features (mapped to the must-have list)

| # | Mandatory feature | How ChronoNest delivers it |
|---|---|---|
| 1 | **Institutional data ingestion** | Form entry and CSV upload for subjects, weekly lecture/lab hours, batches and faculty. Rooms are added with capacity and type. Batch strengths are captured per batch. |
| 2 | **Constraint-satisfaction timetable generator** | Backtracking solver with randomized restarts. Produces a valid weekly schedule with zero double-bookings. |
| 3 | **Interactive multi-view timetable grid** | View by **batch**, **faculty** or **room**. Drag and drop (or tap-to-move) a class. Invalid moves are rejected immediately with the exact reason. |
| 4 | **Dynamic conflict and swap assistant** | Mark a faculty member unavailable or a room offline (a single slot or the whole day). Affected classes are listed with ranked replacement slots and rooms that cause minimal disruption. |

## Constraints enforced

**Hard constraints** (never violated by the generator, and checked on every manual move):

- A faculty member cannot teach two classes at the same time
- A room cannot host two classes at the same time
- A batch cannot attend two classes at the same time
- Room capacity must be at least the batch strength
- Labs must be in lab rooms, lectures in classrooms
- Lab sessions occupy **two consecutive slots** and cannot run past the last slot
- Faculty and rooms are never scheduled while marked unavailable or offline

**Soft preference:** repeats of the same subject for the same batch are spread across different days where possible.

## How it works

### Timetable generator
1. Each subject becomes sessions: one per weekly lecture hour, or one 2-slot block per 2 lab hours.
2. Lab blocks are placed first (they are the hardest to fit), the rest in random order.
3. For each session, every `(day, slot, room)` candidate is generated, shuffled, and sorted so days that do not already have that subject come first.
4. The first candidate passing all hard constraints is placed. If a later session cannot be placed, the solver backtracks.
5. If an attempt exceeds its step budget, it restarts with a new random order (up to 40 restarts).

The week has 5 days (Mon to Fri) and 6 slots per day (9:00, 10:00, 11:15, 12:15, 2:00, 3:00).

### Conflict and swap assistant
1. A disruption is stored as a blocked key for a faculty member or room at a day and slot.
2. Every scheduled class is re-validated. Classes that now violate a constraint are flagged.
3. For each affected class, all valid `(day, slot, room)` options are scored:

   ```
   disruption score = 3 × |day change| + |slot change| + (room changed ? 1 : 0)
   ```

4. The three lowest-score options are shown. Each option moves **only that class**, so no other class is affected. **Apply** commits it.

## CSV format

Header row is optional. Columns:

```
code,batch,faculty,hours,type,strength
DSA,CSE-A,Dr. Rao,3,lecture,60
DSA Lab,CSE-A,Dr. Rao,2,lab
```

- `type` is `lecture` or `lab`
- `strength` is the batch size and is optional. It defaults to 50 if never given for a batch.

## Run it

ChronoNest is a single static file with no build step and no dependencies.

1. Download `chrononest.html` (rename it to `index.html` if you want).
2. Open it in any modern browser.

**To deploy:** upload it to GitHub Pages, Netlify or Vercel as a static site.

## Demo walkthrough

1. Open **Data ingestion** and look at the preloaded sample college (3 batches, 5 rooms). Add a subject or upload a CSV.
2. Click **Generate timetable**. The stats show classes placed and 0 active conflicts.
3. In **Timetable grid**, switch between batch, faculty and room views. Drag a class onto an occupied or clashing slot and watch it get rejected with a reason.
4. Open **Conflict & swap**. Mark **Dr. Rao** unavailable on Monday (all day) and review the ranked fixes.
5. Click **Apply** on the best fix. The conflict count returns to zero.

## Tech stack

- HTML, CSS and vanilla JavaScript (no frameworks)
- HTML5 drag and drop, with click-to-move for touch devices
- Fonts: Fredoka and Nunito (Google Fonts, with system fallbacks)
- Pastel UI with animated gradients, floating blobs, transitions, light and dark mode, and reduced-motion support

## Known limitations and future work

- Data is held in memory, so a page refresh resets it to the sample data
- Fixed 5-day by 6-slot week
- The assistant moves one class at a time and does not yet propose two-class swaps
- Soft preferences (such as avoiding gaps in a batch's day) are minimal
- Planned: timetable export to CSV or PDF, saved data, per-faculty weekly load limits, multi-department views

## Team

- Team name: _add here_
- Members: _add here_

Built for **HackIgnite 1.0**, Jain College of Engineering and Technology, Hubballi.
