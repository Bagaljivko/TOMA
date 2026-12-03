# Design note: SM, "sample as data" (session K, DRAFT 2026-12-03)

Owner words (relayed): "It shouldn't be demo environment ... just dummy data that's turned on and off ... All the other functionality should be the same." Decision relayed: sample records stay on this device only, never in Drive, never on other devices.

## Today (code facts)
- `demoMode()` = device pref `demo` (default true: a new device starts in the sample). It picks the database: `toma` (sample) or `toma-data` (real) (store.js:19-20), the audio DB `toma-audio-demo` / `toma-audio` (101), the text DB (117), `pageSpace` (72), the version stamp (60), and `initStore` seeds only in demo (193).
- 36 `demoMode()` call sites in 19 files. Sync has a separate `demo-` key space and a Drive folder "TOMA – Primer" (syncwire.js:9-11, 92-94). `setDemo(on)` closes the DB and `resetAll(seed)` wipes the sample space.
- Push reads `store.mine()` and `store.outbox()` (store.js:375, 390); sync.js:166 calls `store.mine()`. The guards are sync.js:22-53 (merge) and 169-172 (file format): the filter does NOT need to touch them.

## Target
One space, one database (`toma-data`, one audio DB, one text DB), one sync key space. The sample is ordinary records with `sample: true`, inserted and removed through store.js.

1. **Marker.** Every seeded record (all types: trips/plans, groups, passengers, vehicles, hotels, rooms, routes, places, notes, tasks, takes' records, ...) gets `sample: true`. An edit keeps it (patch merges fields). Audio, text and transcripts that belong to a sample record are tagged the same way (`sample` field on the kept row) so Off can delete them.
2. **On** = `seedSample()`: `seedAll()` records inserted via the normal write path with `sample: true`, ids from the seed (distinct from generated ids), `by: 'seed'`. Pref `sample-on` (device only) says the switch is on. **Off** = `removeSample()`: delete exactly the records with `sample: true` (hard delete from records/outbox/mine, NO tombstone, so nothing is ever synced), plus their audio/text/transcript rows. Everything else is untouched (test: byte-identical).
3. **Sync (device only).** `store.mine()` and `store.outbox()` skip `sample: true` (filter in store.js, guards untouched). The pull applies remote records by id; a remote record can never carry a local sample id, a remote tombstone cannot match one, so incoming sync never deletes a sample record. Switching on/off never writes tombstones, so no deletion reaches Drive. The old Drive folder "TOMA – Primer" is left alone (never trashed automatically); `clearSampleFolder` becomes an explicit user action only, or is removed.
4. **PRIMER marks** (demomark.js, exports, share links, J's lint): decided by "does this output include a record with `sample: true`", not by a global mode. API: `markName(name, recs)`, `markNote(recs)`, `markRows(rows, cols, recs)`. Mixed content gets the mark.
5. **Version stamp / drawing keep** (`stampNow`): `sample-on` replaces `demoMode()` in the stamp; `QUIET` unchanged.
6. **Visible tag:** a small "Primer" tag (existing `tag` component) on sample groups, trips and record rows. Entry points kept: Podešavanja switch, DEMO row on Pregled, shell menu "Isprobaj TOMA", "Vrati primer" (= Off then On, so edited sample records are restored), "Izađi iz primera" (= Off).
7. **Gemini / Reci Tomi / sync / key:** the `demoMode()` early returns (geminiOut, syncwire:36) are removed; behaviour is identical with the sample on. A take recorded while the sample is on is a normal record (see decision D1 for children of sample parents).

## Decisions I need confirmed (D1 is the important one)
- **D1. A new record whose parent is a sample record** (a traveler added to a sample group, a room in a sample trip, a note on a sample trip). Taken literally ("what you create stays") it would be left pointing at a deleted parent when the sample is turned off, and it would also go to Drive with no parent on the other devices. Proposal: a record created INSIDE a sample parent inherits `sample: true` (it is part of the demo, shows the tag, is removed with it, never syncs). A record created at the top level (a new trip, a new group not under a sample trip) is normal and stays. The Off confirmation says how many records of yours inside the sample will go too ("Primer ima i tvojih izmena: n"), so nothing is lost silently.
- **D2. A fresh device** starts with the sample ON as today (today's default `demo=true`), seeded once; an old device that chose real data stays Off.
- **D3. Singleton records** (agency config, hotel catalogue entries, stats, the Gemini key, language): the sample never overwrites a real singleton. The seed must insert only ids that do not exist; the catalogue hotels are `sample: true` copies with their own ids.
- **D4. "Vrati primer"** removes all sample records (including edited ones) and inserts a fresh seed; it keeps non-sample records.

## Migration (first start after the update, once, flag `sample-migrated`)
- Old `demo` pref false (real data): delete the databases `toma` (old sample), `toma-audio-demo`, `toma-text-demo`; delete `demo-sync-*` pref keys and `toma-sync-demo` channel state; set `sample-on` false.
- Old `demo` pref true (in the sample): open old `toma` (it holds sample + whatever was done in it); copy EVERY record into `toma-data` with `sample: true` (they all lived in the sample space, so they stay device-only), copy the audio/text rows with the sample tag, then delete the old databases; set `sample-on` true. The real `toma-data` of that device (normally empty or earlier real work) is untouched.
- Old Drive folder "TOMA – Primer": never touched. If the device had a connected sync pointing at the sample space, its `demo-sync-*` keys are dropped.
- A crash half-way: the flag is written last; the migration is idempotent (insert by id, delete old DB last).

## Tests (fail-first where it fixes behaviour)
Gemini/Reci Tomi with the sample on (key present); on then off leaves real records byte-identical (and audio/text rows of real calls); the fake Drive payload never holds `sample: true` (and no tombstone after on/off); a second fake device never receives them; PRIMER mark only when sample records are in the output (mixed too); migration from the old demo space (both prefs), idempotent after a crash; children of sample parents (D1); seed never overwrites a real singleton (D3); upgradeSeed only touches sample records; unit for `store.mine()/outbox()` filter.

## Risks for the review
- Records are read all over without a type filter: the "Primer" tag and Off must cover every record type, including ones created by features later (a lint/test lists the types in the seed and checks each carries `sample`).
- The trip context (trips.js `pickCurrent`) with sample trips and real trips side by side: which trip is current after Off.
- Undo journal (JR) and `purge`/erase-everywhere/archive on sample records; `mentionsOf` erase on a sample traveler.
- Audio/text DB rows keyed by take id: finding the sample ones to delete.
- The shared-origin rule: only `toma*` names; the old DB `toma` is also the NAME prefix, so migration must delete exactly `toma`, `toma-audio-demo`, `toma-text-demo`.
- The `toma-sampletest` flag, tour, samplewarn, preview.js and share.js paths that read `demoMode()`.

## Review result (toma-tech-privacy, 2026-12-03) and changes to the note
Corrections (section numbers refer to "Target"):
- **3 is wrong as written.** `remove()`/`removeMany()` (store.js:337-362) build tombstones without `sample`; seed ids are FIXED and equal on every device (`pln_zlatibor`, `pax_001`, `rte_*`, `rul_*`, ...), so a tombstone of a deleted sample record syncs and deletes the sample on a second device. Fix: tombstones copy `sample` (remove, removeMany, restore, touch) AND the filter also matches "id in the seed id set". Test: delete a sample traveler, fake Drive holds nothing, second device keeps its sample.
- **Home trip.** `pln_zlatibor` has no `trip:1`/`order` (demo.js:42) and would take the "home" slot (trips.js:25-50): records with no planId, and legacy real plans without `trip:1`, would land in or be hidden by the sample. Seed plans get `trip:1` and a high order (SEED_VERSION bump); test: legacy real plan + sample.
- **Other Drive/Google paths** (not only sync): recordings (`keep:` / uploadPending gated by `!demoMode()` at main.js:334, recs.js:39) need a per-take "trip is sample" check; hosted parents/guide files (groups.js:475/481, guideui.js:18, hosted.js) must never host a sample package (use `demoPkg`); `resetAll` in `onFolderGone` (syncwire.js:61-69) would wipe REAL data in one store: remove/rewrite. Gemini already receives any speech recorded on a sample trip: Off deletes only locally (said in the Off text).
- **Seed**: written with `persistQuiet` (no outbox/mine entries); `upgradeSeed` only while `sample-on`; Off resets `seeded`/`seedVersion`; Off clears the undo journal and broadcasts to other tabs (reuse the `toma-demo` storage-key reload pattern for `sample-on`).
- **Copies** (`createMany`, tripnew.js:14, hotelcatui.js:93): D5, a copy made from a sample trip/hotel drops `sample` and gets new ids. D6: contacts and catalogue hotels (UNSCOPED types) made from inside a sample trip stay real.
- **D1 rule**: sample = plan(pid).sample OR any REF_KEYS parent (groupId, paxId, vehicleId, hotelId, typeId, roomId + routeId/pickupId/familyId/wantsWith/stops[].ref) is sample; resolved in `insertMany` (store.js:279).
- **Migration**: keep the old DBs one release (delete in a later release); copy tombstones too, tagged sample; add-if-absent; `onblocked`/timeout on `deleteDatabase` (audio/text DBs have no onversionchange), never a startup blocker; rewrite the `demo` pref so old tabs reload; audio/text rows have no tag field: find sample rows via sample take/note ids and the `trip` field of text rows.
- **Counts and views**: sync adapter filters `dump()`/records so deletions()/massDelete 20% are not inflated; analytics, dashboard totals and the hotel catalogue UI exclude or mark sample records; samplewarn and the real-number warning become trip-aware (current trip is sample).
- Call-site list (36) is in the review: store.js:19/20/60/72/101/117/193/455, demomark (takes `recs`), main.js:281/313/334, preview.js:20/42, primer.js, tour.js:45/91/116, recovery.js:9/44, samplewarn.js:10, share.js:240, shell.js:42, transcripts.js:42, analyticsui.js:62, dashboard.js:47/65/70, groups.js:475/481/523/536, guideui.js:18, recui.js:25/35, settings.js:49-56/153/251, syncwire.js:5/9/36/51/66.
Effort: M for the filters + tombstone flag, L overall.
