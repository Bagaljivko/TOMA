// Imports drive the plan: reviewed rows → records (create / update), validated by schema.js.
// planImport() is pure (data in, changes out) so it is unit-tested; applyImport() writes the changes through store.js.
import { validate } from './schema.js';
import { toLatin } from './translit.js';

// ---------------- matching helpers (diacritics-insensitive, tolerant of word endings) ----------------
const DIA = { š: 's', č: 'c', ć: 'c', ž: 'z', đ: 'dj' };
export const norm = (s) => toLatin(String(s ?? '')).toLowerCase().replace(/[šččćžđ]/g, (c) => DIA[c] || c).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = (s) => norm(s).split(' ').filter((w) => w.length >= 3 && !['doo', 'grupa', 'the'].includes(w));
const stem = (w) => w.slice(0, Math.max(4, Math.min(6, w.length - 1)));
/** Best record whose label(s) share the most word stems with `text` (at least half of the text's words). */
export function bestMatch(text, items, labels) {
  const want = tokens(text);
  if (!want.length) return null;
  let best = null;
  for (const it of items) {
    const have = labels(it).flatMap(tokens).map(stem);
    const score = want.filter((w) => have.includes(stem(w))).length;
    if (score >= Math.max(1, Math.ceil(want.length / 2)) && (!best || score > best.score)) best = { it, score };
  }
  return best?.it || null;
}
const KIND = { autobus: 'bus', bus: 'bus', coach: 'bus', minibus: 'minibus', kombi: 'van', van: 'van', midibus: 'midibus' };
const GENDER = (g) => { const x = norm(g); return /^(m|muski|male)$/.test(x) ? 'm' : /^(z|zenski|f|female|zz)$/.test(x) || String(g).trim().toUpperCase() === 'Ž' ? 'f' : ''; };
const TAGS = [[/vegetarij/, 'vegetarijanac'], [/otezano|kolica|mobilnost/, 'otežano kretanje'], [/sediste/, 'dečje sedište'], [/prizemlj/, 'prizemlje'], [/alergij/, 'alergija'], [/vodja|vodj/, 'vođa grupe']];
const plateKey = (p) => norm(p).replace(/ /g, '');
/** dd.mm.yyyy / d.m.yyyy / yyyy-mm-dd → yyyy-mm-dd ('' when it is not a date). Day first, as written in Serbia. */
export function isoDate(v) {
  const x = String(v ?? '').trim();
  const ok = (y, m, d) => { const dt = new Date(Date.UTC(y, m - 1, d)); return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : ''; };
  let m = /^(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4})\.?$/.exec(x);
  if (m) return ok(+m[3], +m[2], +m[1]);
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(x);
  if (m) return ok(+m[1], +m[2], +m[3]);
  if (/^\d{5}(\.\d+)?$/.test(x) && +x > 1 && +x < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+x) * 864e5).toISOString().slice(0, 10); // Excel serial day (xlsx keeps dates as numbers)
  return '';
}
/** Whole years on `ref` (yyyy-mm-dd, default today) for a yyyy-mm-dd birth date; null when it is not a usable date. */
export function ageOn(birth, ref = new Date().toISOString().slice(0, 10)) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth || '') || birth > ref) return null;
  const a = Number(ref.slice(0, 4)) - Number(birth.slice(0, 4));
  return ref.slice(5) < birth.slice(5) ? a - 1 : a;
}
const num = (v) => { const x = String(v ?? '').trim().replace(',', '.'); return x === '' ? null : Number(x); };

/**
 * @param {'fleet'|'passengers'|'rooming'} kind
 * @param {string[]} columns field names (FIELDS in data.js)
 * @param {string[][]} rows   only the rows to import
 * @param {object} ctx { vehicles, staff, places, groups, passengers, hotels, rooms, roomTypes, planId, importGroup? }
 * @returns {{ creates: {ref, type, fields}[], updates: [id, patch][], skipped: {row, reasons}[], links: {from, to}[] }}
 */
export function planImport(kind, columns, rows, ctx) {
  const col = (r, f) => { const j = columns.indexOf(f); return j < 0 ? '' : toLatin(String(r[j] ?? '').trim()); }; // Serbian Latin only: Cyrillic is transliterated before anything is matched or stored
  const out = { creates: [], updates: [], skipped: [], links: [], flags: [], dupes: [] };
  const known = new Map(); // id → record (existing + planned), for reference checks
  for (const list of Object.values(ctx)) if (Array.isArray(list)) for (const r of list) known.set(r.id, r);
  let seq = 0;
  const plan = (type, fields) => { const ref = `new:${type}:${++seq}`; out.creates.push({ ref, type, fields }); known.set(ref, { ...fields, id: ref, type }); return ref; };
  const lookup = (id) => known.get(id);
  const check = (type, rec, i) => { const errs = validate(type, rec, lookup); if (errs.length) out.skipped.push({ row: i, reasons: errs.map((e) => `${e.field}/${e.code}`) }); return !errs.length; };

  if (kind === 'fleet') {
    const staff = [...(ctx.staff || [])];
    rows.forEach((r, i) => {
      const driverName = col(r, 'driver');
      let driverId = null;
      if (driverName) {
        const d = staff.find((s) => s.role === 'driver' && norm(s.name) === norm(driverName));
        if (d) { driverId = d.id; if (col(r, 'phone') && !d.phone) out.updates.push([d.id, { phone: col(r, 'phone') }]); }
        else { const rec = { name: driverName, role: 'driver', phone: col(r, 'phone'), languages: ['sr'], license: 'D' }; if (!rec.phone) delete rec.phone; driverId = plan('staff', rec); staff.push({ ...rec, id: driverId }); }
      }
      const v = { name: col(r, 'name'), kind: KIND[norm(col(r, 'kind'))] || '', plate: col(r, 'plate').toUpperCase(), seats: num(col(r, 'seats')), driverId };
      if (!check('vehicle', v, i)) { if (driverId?.startsWith('new:')) { out.creates = out.creates.filter((c) => c.ref !== driverId); } return; }
      const cur = (ctx.vehicles || []).find((x) => plateKey(x.plate) === plateKey(v.plate));
      if (cur) out.updates.push([cur.id, v]); else plan('vehicle', { ...v, depot: '', features: [], order: (ctx.vehicles || []).length + i });
    });
  }

  if (kind === 'passengers') {
    const groups = [...(ctx.groups || [])], seen = new Map(), wants = [], newPlaces = new Map(); // seen: child key → what that row planned (a repeated row replaces it)
    // unknown pickup text → a new place without a location (never a guessed match); the planner pins it in Profili › Mesta polaska
    const pickupOf = (text) => {
      if (!text) return null;
      const hit = bestMatch(text, ctx.places || [], (x) => [x.name, x.city]);
      if (hit) return hit.id;
      const k = norm(text).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!newPlaces.has(k)) newPlaces.set(k, plan('place', { name: text.trim().slice(0, 80), kind: 'pickup' }));
      return newPlaces.get(k);
    };
    rows.forEach((r, i) => {
      const first = col(r, 'firstName'), last = col(r, 'lastName'), note = col(r, 'note');
      let groupId = null;
      const gName = col(r, 'group') || ctx.importGroup || ''; // no group column → one group named after the file
      if (gName) {
        const g = groups.find((x) => norm(x.name) === norm(gName) || (x.code && norm(x.code) === norm(gName))) || bestMatch(gName, groups, (x) => [x.name, x.code || '']); // a name we put in a form link matches exactly ('5-1' has no 3-letter word)
        if (g) groupId = g.id;
        else { groupId = plan('group', { name: gName, kind: 'individual', planId: ctx.planId, nights: 2, code: `NG-${String(groups.length + 1).padStart(2, '0')}`, order: groups.length }); groups.push({ id: groupId, name: gName }); }
      }
      const rawPickup = col(r, 'pickup');
      const pickupId = pickupOf(rawPickup);
      if (pickupId?.startsWith('new:')) out.flags.push({ row: i, field: 'pickup', code: 'new', level: 'warn' });
      const tags = TAGS.filter(([re]) => re.test(norm(note))).map(([, tg]) => tg);
      const rawBd = col(r, 'birthDate'), bd = isoDate(rawBd);
      if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(rawBd) && Number(rawBd.split('/')[0]) <= 12 && Number(rawBd.split('/')[1]) <= 12) out.flags.push({ row: i, field: 'birthDate', code: 'ambiguous', level: 'warn' }); // 3/5/2015: read day first — said, never silent
      const p = { firstName: first, lastName: last, age: num(col(r, 'age')) ?? (bd ? ageOn(bd, ctx.refDate) : null), gender: GENDER(col(r, 'gender')), phone: col(r, 'phone'), groupId, pickupId, vehicleId: null, roomId: null, familyId: null, wantsWith: [], tags, note };
      if (!p.phone) delete p.phone;
      const extra = { birthDate: bd, guardianName: col(r, 'guardianName'), guardianPhone: col(r, 'guardianPhone'), health: col(r, 'health') };
      for (const [k, v] of Object.entries(extra)) if (v) p[k] = v;
      if (rawBd && !bd) { out.skipped.push({ row: i, reasons: ['birthDate/date'] }); return; } // a date that does not exist (31.02.) is refused, never dropped silently
      if (!check('passenger', p, i)) return;
      // same person = same name + the same date of birth (or, without one on either side, the same age)
      const same = (x) => norm(x.firstName) === norm(first) && norm(x.lastName) === norm(last) && (p.birthDate && x.birthDate ? p.birthDate === x.birthDate : p.birthDate && p.age != null && x.age != null ? Math.abs(x.age - p.age) <= 1 : x.age === p.age); // an age worked out from a date of birth can differ by a year from the one typed earlier
      const key = `${groupId}|${norm(first)}|${norm(last)}|${p.birthDate || p.age}`;
      const prior = seen.get(key);
      if (prior) { // the same child twice in one file (a parent who sent the form again — the later answer is usually the correction): the later row wins
        out.creates = out.creates.filter((c) => c.ref !== prior.ref); out.updates = out.updates.filter((u) => u !== prior.update);
        out.dupes = out.dupes.filter((d) => d.row !== prior.row); out.flags = out.flags.filter((f) => f.row !== prior.row);
        for (let k = wants.length - 1; k >= 0; k--) if (wants[k][0] === prior.ref || (prior.update && wants[k][0] === prior.update[0])) wants.splice(k, 1);
        out.skipped = out.skipped.filter((x) => x.row !== prior.row); out.skipped.push({ row: prior.row, reasons: ['repeat'] }); out.flags.push({ row: prior.row, field: 'lastName', code: 'repeat', level: 'warn' });
      }
      const mine = { row: i, ref: null, update: null };
      seen.set(key, mine);
      const inGroup = (ctx.passengers || []).find((x) => same(x) && x.groupId === groupId);
      const elsewhere = inGroup ? null : (ctx.passengers || []).find((x) => same(x));
      let cur = inGroup, mode = 'add';
      const chosen = ctx.dupMode?.get(i) ?? (prior ? ctx.dupMode?.get(prior.row) : undefined); // a choice made on the replaced earlier row carries over
      if (inGroup) mode = chosen || 'update';
      else if (elsewhere) mode = chosen || 'skip'; // a possible twin / same name in another group is never merged without a decision
      if (inGroup || elsewhere) {
        out.dupes.push({ row: i, id: (inGroup || elsewhere).id, same: !!inGroup, groupId: (inGroup || elsewhere).groupId, mode });
        out.flags.push({ row: i, field: 'lastName', code: 'dupe', level: 'warn' });
        if (mode === 'update') cur = inGroup || elsewhere;
        else if (mode === 'skip') { out.skipped.push({ row: i, reasons: ['duplicate'] }); return; }
        else cur = null;
      }
      let id;
      if (cur) {
        id = cur.id;
        const patch = { pickupId: p.pickupId || cur.pickupId, note: p.note || cur.note, tags: [...new Set([...(cur.tags || []), ...tags])] };
        if (p.phone) patch.phone = p.phone;
        for (const k of Object.keys(extra)) if (p[k] && !cur[k]) patch[k] = p[k]; // new details only fill gaps, never overwrite a filled one
        if (cur.age == null && p.age != null) patch.age = p.age;
        mine.update = [cur.id, patch]; out.updates.push(mine.update);
      } else { id = plan('passenger', { ...p, order: (ctx.passengers || []).length + i }); mine.ref = id; }
      const m = /zeli sa\s*:?\s*(.+)$/.exec(norm(note));
      if (m) wants.push([id, m[1], groupId]);
    });
    { const used = new Set(out.creates.filter((c) => c.type === 'passenger').map((c) => c.fields.groupId)); out.creates = out.creates.filter((c) => c.type !== 'group' || used.has(c.ref)); } // a group made for rows that were all refused is not kept
    { const used = new Set([...out.creates.filter((c) => c.type === 'passenger').map((c) => c.fields.pickupId), ...out.updates.map(([, p]) => p.pickupId)]); out.creates = out.creates.filter((c) => c.type !== 'place' || used.has(c.ref)); out.flags = out.flags.filter((f) => !(f.field === 'pickup' && f.code === 'new' && out.skipped.some((x) => x.row === f.row && x.reasons.includes('repeat')))); } // a place made only for a replaced / refused row is not kept
    // "želi sa: Ime Prezime" → link both ways inside the same group
    const all = [...(ctx.passengers || []), ...out.creates.filter((c) => c.type === 'passenger').map((c) => ({ ...c.fields, id: c.ref }))];
    for (const [id, who, gid] of wants) { const q = all.find((x) => x.groupId === gid && x.id !== id && norm(`${x.firstName} ${x.lastName}`) === who.trim()); if (q) out.links.push({ from: id, to: q.id }); }
  }

  if (kind === 'rooming') {
    const rooms = [...(ctx.rooms || [])];
    const pax = ctx.passengers || [];
    rows.forEach((r, i) => {
      const hotel = bestMatch(col(r, 'hotel'), ctx.hotels || [], (x) => [x.name]);
      if (!hotel) { out.skipped.push({ row: i, reasons: ['hotel/ref'] }); return; }
      const number = col(r, 'room').replace(/o/gi, '0');
      let room = rooms.find((x) => x.hotelId === hotel.id && String(x.number) === number);
      if (!/^\d{2,4}$/.test(number)) { out.skipped.push({ row: i, reasons: ['room/number'] }); return; }
      if (!room) {
        const beds = Number((/(\d)/.exec(col(r, 'roomType')) || [])[1]) || 2;
        const type = (ctx.roomTypes || []).find((x) => x.hotelId === hotel.id && x.beds === beds);
        const id = plan('room', { hotelId: hotel.id, typeId: type?.id || null, number, floor: Math.floor(Number(number) / 100) || 0, beds, order: Number(number) });
        room = { id, hotelId: hotel.id, number, beds }; rooms.push(room);
      }
      const guests = ['guest1', 'guest2', 'guest3', 'guest4'].map((f) => col(r, f)).filter(Boolean);
      const reasons = [];
      guests.forEach((g, k) => {
        if (k >= room.beds) { reasons.push(`guest${k + 1}/overCapacity`); return; }
        const hits = pax.filter((x) => norm(`${x.firstName} ${x.lastName}`) === norm(g));
        if (hits.length === 1) out.updates.push([hits[0].id, { roomId: room.id }]); else reasons.push(`guest${k + 1}/${hits.length ? 'ambiguous' : 'unknown'}`);
      });
      if (reasons.length) out.skipped.push({ row: i, reasons, partial: true });
    });
  }
  for (const x of out.skipped) for (const r of x.reasons) { const [field, code] = r.split('/'); if (code && !out.flags.some((f) => f.row === x.row && f.field === field && f.code === code)) out.flags.push({ row: x.row, field, code, level: 'bad' }); }
  return out;
}

/** Writes a planned import through the store. `api` = { create, update } from store.js. Returns { created, updated }. */
export function applyImport(planned, api) {
  const idOf = new Map();
  const resolve = (v) => (typeof v === 'string' && idOf.has(v) ? idOf.get(v) : v);
  // create in dependency order: staff/groups/rooms first, then vehicles/passengers that point to them
  const orderOf = { staff: 0, group: 0, room: 0, place: 0, vehicle: 1, passenger: 1 };
  for (const c of [...planned.creates].sort((a, b) => (orderOf[a.type] ?? 2) - (orderOf[b.type] ?? 2))) {
    const fields = Object.fromEntries(Object.entries(c.fields).map(([k, v]) => [k, resolve(v)]));
    idOf.set(c.ref, api.create(c.type, fields).id);
  }
  for (const [id, patch] of planned.updates) api.update(id, Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, resolve(v)])));
  for (const { from, to } of planned.links) {
    const a = resolve(from), b = resolve(to), ra = api.get(a), rb = api.get(b);
    if (ra && rb) { api.update(a, { wantsWith: [...new Set([...(ra.wantsWith || []), b])] }); api.update(b, { wantsWith: [...new Set([...(rb.wantsWith || []), a])] }); }
  }
  return { created: planned.creates.length, updated: new Set(planned.updates.map(([id]) => id)).size };
}
