# Orbit — Academic scheduling

Orbit is a lightweight academic scheduling prototype for generating conflict-free weekly timetables across multiple student batches. It also recommends low-disruption class moves or slot swaps when a faculty member or room becomes unavailable.

## Run it

Open `index.html` in a modern browser. The app is dependency-free and runs locally; no server or build step is required.

## Scheduling model

The generator uses a constraint-first backtracking search with a most-constrained-class-first ordering. It checks room type and capacity, batch collisions, faculty collisions, and room collisions before placing each class. Candidate placements are ranked with soft preferences to spread a faculty member's and a batch's classes across the week.

The disruption planner evaluates alternate rooms and free slots, then valid two-class slot swaps. Recommendations are ranked by the affected class's day, time, and room changes, with an additional cost for moving a second class. Applying a recommendation validates the complete timetable again before updating it.

The sample data is in `app.js`; edit the `batches`, `rooms`, and `sessions` arrays to try other institutional inputs. The interface supports batch filtering, grid/list views, and CSV export.

## Scope

This is a self-contained front-end demo with illustrative data. It does not include authentication, a backend, persistence, real calendar integrations, or institution-specific policy configuration.
