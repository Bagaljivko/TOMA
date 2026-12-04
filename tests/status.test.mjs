// Statusi sa puta (plan N4 / FA.2): prepared messages with a tag the office's TOMA can read back; nothing is "sent".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStatus, parseStatus, matchWho, statusText, latestStatus, orphanStatuses, hm, toMin, KINDS, LATE_MIN } from '../src/status.js';
import { validate } from '../src/schema.js';

const mk = (recs) => ({ get: (id) => recs.find((r) => r.id === id && !r.deleted) || null, all: (type, f) => recs.filter((r) => r.type === type && !r.deleted && (!f || f(r))) });
const base = { label: 'V1 · Setra S 516 HD', trip: 'Zlatibor — zimski vikend', who: 'V1', at: '06:10', plannedEnd: '10:02', place: 'Hotel Borova Kosa' };

test('each message says what happened in plain words and ends with a tag the office can read back', () => {
  for (const kind of KINDS) {
    const m = buildStatus({ ...base, kind, min: 20, reason: kind === 'problem' ? 'breakdown' : 'traffic' });
    assert.ok(m.startsWith('V1 · Setra S 516 HD · Zlatibor — zimski vikend:') && !/undefined|null|NaN|\{/.test(m), `${kind}: ${m}`);
    assert.match(m, /\[TOMA\/1 \w+ who=V1/); assert.equal(parseStatus(m).kind, kind);
  }
  const late = buildStatus({ ...base, kind: 'late', min: 20, reason: 'traffic' });
  assert.match(late, /kasnimo oko 20 min \(saobraćaj\)\. Nova procena/i, 'a full stop before the new estimate'); assert.match(late, /10:22/); assert.match(late, /min=20 eta=10:22 why=traffic dir=out\]/);
  assert.match(buildStatus({ ...base, kind: 'arrived' }), /Hotel Borova Kosa/); assert.match(buildStatus({ ...base, kind: 'left' }), /krenuli/i);
});

test('the problem message names a kind of trouble and asks for a call — never a name or a health detail', () => {
  const m = buildStatus({ ...base, kind: 'problem', reason: 'medical' });
  assert.match(m, /pozovite/i); assert.ok(!/ime|dete|alerg|dijagnoz/i.test(m.split('[TOMA')[0].replace(/zdravstven[a-z]* problem/i, '')), m);
});

test('reading it back: a valid tag is understood, anything else is refused — never half-read', () => {
  const p = parseStatus('Poruka od vozača\nV1: kasnimo.\n[TOMA/1 late who=V1 at=06:10 min=20 eta=10:22 why=traffic]\nhvala');
  assert.deepEqual(p, { kind: 'late', who: 'V1', at: '06:10', min: 20, eta: '10:22', why: 'traffic', dir: 'out' });
  for (const bad of ['', null, 'kasnimo 20 min', '[TOMA/2 late who=V1]', '[TOMA/1 explode who=V1]', '[TOMA/1 late at=06:10]', '[TOMA/1 late who=]']) assert.equal(parseStatus(bad), null, String(bad));
  const hostile = parseStatus('[TOMA/1 late who=V1 at=25:99 min=99999 eta=zzz why=<script>]');
  assert.equal(hostile.at, '', 'a bad time is dropped'); assert.equal(hostile.min, null, 'a silly delay is not trusted'); assert.equal(hostile.eta, ''); assert.ok(!/[<>]/.test(hostile.why));
  assert.equal(parseStatus('[TOMA/1 late who=V1 min=45]').min, 45);
});

test('who is it: V1 is the vehicle with that number, a group name is that group — an unclear name is not guessed', () => {
  const db = mk([{ id: 'v1', type: 'vehicle', order: 0 }, { id: 'v2', type: 'vehicle', order: 1 }, { id: 'g1', type: 'group', name: 'OŠ „Vuk Karadžić“ — ekskurzija' }, { id: 'g2', type: 'group', name: 'Osnovna škola Jovan Cvijić' }, { id: 'g3', type: 'group', name: 'Osnovna škola Jovan Duvač' }]);
  assert.deepEqual(matchWho('V2', db), { vehicleId: 'v2' }); assert.equal(matchWho('V9', db), null);
  assert.deepEqual(matchWho('OS_Vuk', db), { groupId: 'g1' }, 'the start of the name'); assert.deepEqual(matchWho('Vuk', db), null, 'a word that is not the start of the name');
  assert.deepEqual(matchWho('OŠ_Vuk_Karadžić', db), { groupId: 'g1' });
  assert.equal(matchWho('Osnovna_škola_Jovan', db), null, 'two groups fit → no guess'); assert.equal(matchWho('ab', db), null);
});

test('time helpers wrap past midnight; the delay chips are sensible', () => {
  assert.equal(hm(1440 + 5), '00:05'); assert.equal(hm(-10), '23:50'); assert.equal(toMin('06:10'), 370); assert.equal(toMin('24:00'), null);
  assert.equal(buildStatus({ ...base, kind: 'late', plannedEnd: '23:50', min: 30, reason: '' }).includes('eta=00:20'), true);
  assert.deepEqual(LATE_MIN, [...LATE_MIN].sort((a, b) => a - b));
});

test('what the planner sees, the latest current status, and the records that outlive their vehicle', () => {
  assert.match(statusText({ kind: 'late', min: 20, eta: '10:22', reportedAt: '06:10' }), /20 min.*10:22.*06:10/);
  const now = 1e12, db = mk([{ id: 'a', type: 'status', vehicleId: 'v1', kind: 'left', at: now - 5e6 }, { id: 'b', type: 'status', vehicleId: 'v1', kind: 'late', at: now - 1e6 }, { id: 'c', type: 'status', vehicleId: 'v1', kind: 'arrived', at: now - 40 * 3600e3 }, { id: 'd', type: 'status', vehicleId: 'gone', kind: 'left', at: now }, { id: 'v1', type: 'vehicle' }]);
  assert.equal(latestStatus({ vehicleId: 'v1', now, db }).id, 'b'); assert.equal(latestStatus({ vehicleId: 'zz', now, db }), null, 'nothing for another vehicle');
  assert.equal(latestStatus({ vehicleId: 'v1', now: now + 3 * 86400e3, db }), null, 'a status from days ago is not shown as current');
  assert.deepEqual(orphanStatuses(db).map((x) => x.id), ['d']);
});

test('schema: status validates; a bad kind, a silly delay and a made-up vehicle are refused', () => {
  const look = (id) => (id === 'v' ? { id: 'v', type: 'vehicle' } : null);
  assert.deepEqual(validate('status', { kind: 'late', vehicleId: 'v', at: 5, min: 20, eta: '10:22', reportedAt: '06:10', src: 'paste' }, look), []);
  assert.ok(validate('status', { kind: 'explode', at: 5 }, look).some((e) => e.field === 'kind')); assert.ok(validate('status', { kind: 'late', at: 5, min: 9999 }, look).some((e) => e.field === 'min'));
  assert.ok(validate('status', { kind: 'left', vehicleId: 'zz', at: 5 }, look).some((e) => e.field === 'vehicleId'));
});

// ---- fixes from the four reads (each fails on the code before them) ----
test('FIX: an exact group name wins over a longer one; two vehicles with the same number are not guessed', () => {
  const db = mk([{ id: 'a', type: 'group', name: 'Grupa A' }, { id: 'ab', type: 'group', name: 'Grupa AB' }, { id: 'v1', type: 'vehicle', order: 0 }, { id: 'v1b', type: 'vehicle', order: 0 }, { id: 'v2', type: 'vehicle', order: 1 }]);
  assert.deepEqual(matchWho('Grupa_A', db), { groupId: 'a' }); assert.deepEqual(matchWho('Grupa_AB', db), { groupId: 'ab' });
  assert.equal(matchWho('V1', db), null, 'two vehicles are "V1" — never a coin toss'); assert.deepEqual(matchWho('V2', db), { vehicleId: 'v2' });
});

test('FIX: a tag survives how Viber and phones mangle text — non-breaking spaces, a line break inside, quote marks, Windows line endings', () => {
  for (const m of ['[TOMA/1 late who=V1 at=06:10 min=20]', '[TOMA/1 late who=V1 at=06:10 min=20]', '[TOMA/1 late who=V1\nat=06:10 min=20]', '„[TOMA/1 late who=V1 at=06:10 min=20]“', 'x\r\n[TOMA/1 late who=V1 at=06:10\r\n min=20]\r\n']) {
    const p = parseStatus(m); assert.ok(p && p.kind === 'late' && p.who === 'V1' && p.min === 20 && p.at === '06:10', JSON.stringify(m));
  }
});

test('FIX: the way home is its own direction (dir=back in the tag, kept on the record), the latest is the latest REPORTED, text is capitalised and says what the trouble is', () => {
  const m = buildStatus({ ...base, kind: 'left', dir: 'back' });
  assert.match(m, / dir=back\]$/); assert.equal(parseStatus(m).dir, 'back'); assert.equal(parseStatus(buildStatus({ ...base, kind: 'left' })).dir, 'out');
  assert.match(m, /Krenuli smo u 06:10/); assert.match(buildStatus({ ...base, kind: 'arrived' }), /Stigli smo u 06:10/);
  assert.match(buildStatus({ ...base, kind: 'late', min: 20, reason: 'rest' }), /\(pauza\)/); assert.match(buildStatus({ ...base, kind: 'problem', reason: 'accident' }), /Pozovite me odmah/); assert.match(buildStatus({ ...base, kind: 'problem', reason: 'breakdown' }), /Pozovite me kad možete/);
  const now = new Date(2026, 11, 5, 12, 0).getTime(), day = (h, mi) => new Date(2026, 11, 5, h, mi).getTime();
  const db = mk([{ id: 'x', type: 'status', vehicleId: 'v', kind: 'arrived', at: day(11, 0), reportedAt: '09:00' }, { id: 'y', type: 'status', vehicleId: 'v', kind: 'left', at: day(11, 5), reportedAt: '06:00' }]);
  assert.equal(latestStatus({ vehicleId: 'v', now, db }).id, 'x', 'pasted later, reported earlier: not the latest');
  const db2 = mk([{ id: 'o', type: 'status', vehicleId: 'v', kind: 'left', at: now - 1e5, dir: 'out' }, { id: 'b', type: 'status', vehicleId: 'v', kind: 'left', at: now - 5e4, dir: 'back' }, { id: 'n', type: 'status', vehicleId: 'v', kind: 'arrived', at: now - 8e4 }]);
  assert.equal(latestStatus({ vehicleId: 'v', now, db: db2, dir: 'out' }).id, 'n', 'a status without a direction counts as the way out'); assert.equal(latestStatus({ vehicleId: 'v', now, db: db2, dir: 'back' }).id, 'b');
});

test('FIX: a late tag without minutes never shows a placeholder; a problem shows its kind; a repeated message is recognised', async () => {
  assert.ok(!/\{|undefined/.test(statusText({ kind: 'late', reportedAt: '06:10' }))); assert.match(statusText({ kind: 'problem', why: 'accident' }), /nezgoda/);
  const { isDuplicate } = await import('../src/status.js');
  const have = [{ kind: 'late', vehicleId: 'v', reportedAt: '06:10', min: 20, dir: 'out', at: 5 }];
  assert.equal(isDuplicate({ kind: 'late', vehicleId: 'v', reportedAt: '06:10', min: 20, dir: 'out' }, have), true);
  assert.equal(isDuplicate({ kind: 'late', vehicleId: 'v', reportedAt: '06:40', min: 20, dir: 'out' }, have), false); assert.equal(isDuplicate({ kind: 'late', vehicleId: 'w', reportedAt: '06:10', min: 20, dir: 'out' }, have), false);
});
