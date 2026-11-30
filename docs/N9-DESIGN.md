# N9 — several trips + archive: design (2026-11-30)

Goal: more than one trip in the app, an archive for finished trips, a safe move for today's single-trip data.
Hard limits: sync file format and merge rules are GUARDED (src/sync.js `guard:sync-merge`, `guard:sync-file`) — N9 must not touch them.
Everything through `src/store.js`. Device-only choices go through `local`.

## Model (one database, a trip = a `plan` record + everything that carries its `planId`)
- Today: one `plan` record, every other record belongs to it implicitly; only some carry `planId` (group, route, leg).
- N9: every trip-owned record carries `planId`. **No rewrite of existing data.** A record with no `planId` belongs to the
  *home trip* = the oldest plan (by `order ?? 0`, then `createdAt`, then `id`) that is not marked as a later trip.
  Plans created by N9 are marked `trip: 1` and get `order = max + 1`; an unmarked plan other than the home plan is an
  empty duplicate made by a fresh old device and is hidden (never shown as a trip).
- `store.all(type)` is scoped to the current trip for every type except `config` (Gemini key record) — so the 46 call sites
  of `all('plan')[0]` and every `all('group')` keep working untouched. `all('plan')` returns `[currentPlan]`.
  New accessors: `trips()` (all trips, active + archived), `allTrips(type)` (unscoped, for sweeps / sync / analytics),
  `currentTrip()`, `setTrip(id)`.
- `create()` stamps `planId = current trip` when the record has none (so code from other sessions needs no change);
  `createMany()` keeps a `planId` it is given (opening a copy as a new trip).
- `get(id)` stays unscoped. `dump()`, `mine()`, `applyRemote()`, `reload()`, `outbox()` are unscoped (sync untouched).
- Current trip = `local` 'trip' (device-only: two devices may look at different trips). Missing / gone / archived → first active trip.
- Orphan sweeps (payments, comms, statuses in main.js) must look across trips (a payment of trip B is not an orphan of trip A).
- Links already sent carry `veh.plan` — the home trip keeps its id (`pln_main`), nothing changes for them.

## Archive
- `plan.archived = true` (+ `archivedAt`). Archived trips leave the daily list and the pickers, live under "Arhiva".
- Read-only: the store refuses create / update / remove of any record of an archived trip (one place), fires a `readonly`
  event → toast "Arhivirano putovanje je samo za čitanje — vrati ga iz arhive da menjaš". Unarchive = one tap.
- Never auto-archived. A suggestion "Završeno pre N dana — arhiviraj?" appears on the trips page only.

## Trips page (`#/putovanja`, header title opens it)
- Cards: name, destination, dates, groups / travelers, readiness. Actions: open, archive / restore, duplicate structure
  (= N7 template → new trip), delete (typed confirm, removes the trip's records as tombstones).
- New trip: blank · from this trip's structure (template) · from a `.toma` file (copy / template — opens as a NEW trip now,
  no more "replaces the plan", and no longer blocked while Drive sync is on).

## Old devices (the migration risk)
An old build has no notion of trips: it shows every record, picks `all('plan')[0]`. Mitigations without a format change:
1. later trips get a higher `order` → an old device still treats the home trip as "the plan";
2. each N9 device writes its own `device` record `{ appV, at }` (ordinary record, synced like any other); "Novo putovanje" /
   the trips page warns when the Drive folder lists a device file with no such record ("uređaj X još ima staru verziju");
3. nothing an old device does can delete or rewrite another trip's records except through its own Optimizuj / edit on the
   mixed view — documented, warned, not blocked. A guarded `SYNC_V` bump (old devices then skip files) would block it fully:
   **needs the user's typed OK — listed for them, NOT built.**

## Tests (migration first)
- Fixtures of older data: single-plan stores as written by older builds (no planId on most records), a sync file from an older
  device, newer types from other sessions (leg, payment, roomType.allot, room.slot, hotel.allotStatus/optionUntil, plan.startFrom,
  vehicle lockPax/lockOrder, status, comm, note, task). Loaded into the new store: one trip, nothing changed, nothing rewritten
  (no new revs, outbox empty), all screens' data identical.
- Two-trip data seen by an old build's logic: old code's `all('plan')[0]` is still the home trip.
- Sync: two N9 devices + one old-format device simulation (syncsim): trips travel as ordinary records, no record of another trip
  is touched, tombstones for a deleted trip merge like any others.
- e2e: update from a real older build (git archive) with real data → opens as the one trip, new trip, switch, archive, read-only, restore.
