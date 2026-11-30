// Kontingent (plan 6.3): the rooms a hotel holds for the trip, per room type, before room numbers exist.
// The planner types "10× dvokrevetna, 6× trokrevetna"; TOMA keeps that many rooms of each type — rooms without a number yet
// are called "Dvokrevetna 3" and take guests like any other room — and the numbers are typed in when the hotel sends them.
// Everything here is plain logic over records (db = { all, get }), unit-tested; the screens are in views/allotui.js.
import { live } from './cancel.js';
import { all, get } from './store.js';
import { t, tn } from './i18n.js';
import { assignRooms } from './rooming.js';

/** Room kinds offered when a hotel has no type with that many beds. */
export const STANDARD = [['single', 1], ['double', 2], ['triple', 3], ['quad', 4]];
export const MAX_ROOMS = 200; // per room type — a typing slip must not create thousands of rooms

const noNo = (r) => !String(r?.number ?? '').trim();

/** What a room is called everywhere: its number, or — until the hotel sends numbers — "Dvokrevetna 3". */
export function roomNo(r, db = { get }) {
  if (!r) return '';
  if (!noNo(r)) return String(r.number).trim();
  const kind = db.get(r.typeId)?.kind;
  return [kind ? t('roomKind.' + kind) : t('pax.room'), r.slot].filter((x) => x != null && x !== '').join(' ');
}
export const hasNumber = (r) => !noNo(r);

/**
 * The hotel's table: per room type how many rooms the hotel holds, how many have guests, how many are still free.
 * A type without a typed allotment counts the rooms that exist (older plans, imported rooming lists).
 */
export function allotment(hotelId, db = { all, get }) {
  const rooms = db.all('room', (r) => r.hotelId === hotelId);
  const taken = new Set(db.all('passenger', live()).map((p) => p.roomId).filter(Boolean));
  const types = db.all('roomType', (x) => x.hotelId === hotelId).sort((a, b) => a.beds - b.beds || (a.order ?? 0) - (b.order ?? 0));
  const rows = types.map((type) => {
    const rs = rooms.filter((r) => r.typeId === type.id), used = rs.filter((r) => taken.has(r.id)).length;
    const held = Number.isInteger(type.allot) ? type.allot : rs.length;
    return { type, held, rooms: rs.length, used, free: held - used };
  });
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  return { rows, held: sum('held'), used: sum('used'), free: sum('free'), beds: rows.reduce((s, r) => s + r.held * r.type.beds, 0),
    over: rows.filter((r) => r.used > r.held), rooms: rooms.length, pending: rooms.filter(noNo).length };
}

/** The rows of the Kontingent sheet: the hotel's own types, plus the standard kinds it has no type for (count 0). */
export function allotmentRows(hotelId, db = { all, get }) {
  const a = allotment(hotelId, db);
  const rows = a.rows.map((r) => ({ typeId: r.type.id, kind: r.type.kind, beds: r.type.beds, price: r.type.pricePerBed, board: r.type.board, n: r.held }));
  for (const [kind, beds] of STANDARD) if (!rows.some((r) => r.beds === beds)) rows.push({ typeId: null, kind, beds, price: null, board: '', n: 0 });
  return rows.sort((x, y) => x.beds - y.beds);
}

/**
 * What saving the sheet does. counts: [{ typeId | null, kind, beds, n }].
 * → { newTypes: [{ kind, beds, allot }], typePatches: [[id, { allot }]], newRooms: [{ typeId | kind, beds, slot }], removeRooms: [id] }
 * More rooms wanted → rooms without a number are added. Fewer → empty rooms go (those without a number first); a room with
 * guests is never removed — the table then shows more rooms in use than the hotel holds.
 */
export function allotmentChanges(hotelId, counts, db = { all, get }) {
  const rooms = db.all('room', (r) => r.hotelId === hotelId);
  const taken = new Set(db.all('passenger', live()).map((p) => p.roomId).filter(Boolean));
  const out = { newTypes: [], typePatches: [], newRooms: [], removeRooms: [] };
  for (const c of counts) {
    const n = Math.max(0, Math.min(MAX_ROOMS, Math.round(Number(c.n)) || 0));
    const type = c.typeId ? db.get(c.typeId) : null;
    if (!type) { if (n) { out.newTypes.push({ kind: c.kind, beds: c.beds, allot: n }); for (let i = 1; i <= n; i++) out.newRooms.push({ kind: c.kind, beds: c.beds, slot: i }); } continue; }
    if (type.allot !== n) out.typePatches.push([type.id, { allot: n }]);
    const rs = rooms.filter((r) => r.typeId === type.id);
    if (n > rs.length) {
      let slot = Math.max(0, ...rs.map((r) => r.slot || 0));
      for (let i = rs.length; i < n; i++) out.newRooms.push({ typeId: type.id, beds: type.beds, slot: ++slot });
    } else if (n < rs.length) {
      const empty = rs.filter((r) => !taken.has(r.id)).sort((a, b) => (noNo(b) - noNo(a)) || (b.slot || 0) - (a.slot || 0) || (b.order ?? 0) - (a.order ?? 0));
      out.removeRooms.push(...empty.slice(0, rs.length - n).map((r) => r.id));
    }
  }
  return out;
}

/** "201, 202; 203\n204" → ['201', '202', '203', '204'] — the list a hotel sends, in any common shape. */
export const parseNumbers = (text) => String(text ?? '').split(/[\s,;]+/).map((x) => x.trim().slice(0, 8)).filter(Boolean);
/** 214 → 2, 1203 → 12; anything else has no floor we can read from the number. */
export const floorOf = (number) => { const m = /^(\d{3,4})[A-Za-z]?$/.exec(String(number).trim()); return m ? Math.floor(Number(m[1]) / 100) : null; };

/**
 * A starting allotment from who travels: families get a room their size, adults go in doubles, children in the largest
 * room on offer (up to four beds); groups and — from 12 years on — genders are not mixed, as in the automatic assignment.
 * The result is then checked with that same assignment: rooms are added until everyone has a bed, and rooms it leaves
 * empty are dropped. travelers: [{ id, groupId, familyId, gender, age, wantsWith, tags }] · sizes: beds on offer, e.g. [2, 3, 4]
 * → Map(beds → rooms)
 */
export function suggestAllotment({ travelers, sizes, maxAge = 12 }) {
  const S = [...new Set(sizes)].filter((b) => b > 0).sort((a, b) => a - b);
  const want = new Map(S.map((b) => [b, 0]));
  if (!S.length || !travelers.length) return want;
  const big = S[S.length - 1];
  const fit = (n) => S.find((b) => b >= n) ?? big;
  const add = (b) => want.set(b, want.get(b) + 1);
  const fam = new Map(), pools = new Map();
  const into = (m, k, p) => { if (!m.has(k)) m.set(k, []); m.get(k).push(p); };
  for (const p of travelers) { if (p.familyId) into(fam, p.familyId, p); else into(pools, `${p.groupId}|${p.gender}`, p); }
  for (const m of fam.values()) { const parts = Math.ceil(m.length / big); let left = m.length; for (let i = 0; i < parts; i++) { const k = Math.ceil(left / (parts - i)); add(fit(k)); left -= k; } }
  for (const pool of pools.values()) {
    const kids = pool.filter((p) => p.age < 18).length * 2 > pool.length;
    const pref = kids ? (S.filter((b) => b <= 4).pop() ?? S[0]) : (S.find((b) => b >= 2) ?? S[0]);
    let n = pool.length;
    for (; n >= pref; n -= pref) add(pref);
    if (n) add(fit(n));
  }
  const people = travelers.map((p) => ({ ...p, hotelId: 'h', roomId: null }));
  for (let tries = 0; tries < 60; tries++) {
    const rooms = [];
    for (const [beds, n] of want) for (let i = 0; i < n; i++) rooms.push({ id: `${beds}-${i}`, hotelId: 'h', beds, floor: 1, number: `${beds}-${i}` });
    const res = assignRooms({ rooms, travelers: people, options: { maxAge } });
    if (!res.unassigned.length) {
      const used = new Set(res.assign.values()), outMap = new Map(S.map((b) => [b, 0]));
      for (const r of rooms) if (used.has(r.id)) outMap.set(r.beds, outMap.get(r.beds) + 1);
      return outMap;
    }
    add(fit(Math.min(res.unassigned.length, 2)));
  }
  return want;
}

/** The request for the hotel as plain text (no names — only room counts, dates, guests). */
export function allotmentText(hotelId, counts, { when = '', db = { all, get } } = {}) {
  const h = db.get(hotelId) || {}, plan = db.all('plan')[0] || {};
  const rows = counts.filter((c) => c.n > 0), rooms = rows.reduce((s, c) => s + c.n, 0), beds = rows.reduce((s, c) => s + c.n * c.beds, 0);
  const guests = db.all('passenger', live((p) => db.get(p.groupId)?.hotelId === hotelId)).length;
  const L = [t('al.msgTitle', { hotel: h.name || '' }), [plan.name, when].filter(Boolean).join(' · '), ''];
  for (const c of rows) L.push(`${c.n} × ${t('roomKind.' + c.kind)} (${tn('al.bedsN', c.beds)})`);
  L.push('', t('al.msgTotal', { rooms, beds, guests }), '', t('al.msgAsk'));
  const sign = [plan.agency, plan.agencyPhone].filter(Boolean).join(' · ');
  if (sign) L.push('', sign);
  return L.filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
}
