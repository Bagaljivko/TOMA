// Komunikacija (plan N3): templates for parents / guide, what is known and what says "javljamo naknadno", the emergency line, links, the log.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMessage, sendLinks, sentLog, lastSent, orphanComms, KINDS, AUDIENCES, EMERGENCY_PLACEHOLDER } from '../src/comms.js';
import { validate, SCHEMA } from '../src/schema.js';

const data = { trip: 'Tara — ekskurzija', date: '2027-01-10', returnDate: '2027-01-12', agency: 'Agencija Sunce', agencyPhone: '+381 11 123 4567', kind: 'school', group: '7a', hotel: 'Hotel Beli bor, Tara',
  stops: [{ place: 'Novi Sad, OŠ „Jovan Popović“', time: '05:30' }, { place: 'Novi Sad, Železnička stanica', time: '05:48' }], vehicles: ['V1 · Setra'], guide: { name: 'Marija Petrović', phone: '+381 64 123 4567' }, returnTime: '16:20', returnPlace: 'Novi Sad, Železnička stanica' };
const mk = (recs) => ({ get: (id) => recs.find((r) => r.id === id && !r.deleted) || null, all: (type, f) => recs.filter((r) => r.type === type && !r.deleted && (!f || f(r))) });

test('every kind × audience builds a text with facts only — no placeholders, undefined or NaN (the emergency line is the one marked blank)', () => {
  for (const k of KINDS) for (const a of AUDIENCES) {
    const m = buildMessage(k, a, data);
    assert.ok(m.length > 40 && !/undefined|null|NaN|\{|\}/.test(m), `${k}/${a}: ${m}`);
    assert.match(m, /Agencija Sunce, \+381 11 123 4567/);
  }
});

test('parents: confirmation lists the pickups, the hotel and asks for a reply; return says when and where; guide is greeted by first name', () => {
  const c = buildMessage('confirm', 'parents', data);
  assert.match(c, /• Novi Sad, OŠ „Jovan Popović“ — 05:30/); assert.match(c, /Hotel Beli bor, Tara/); assert.match(c, /Povratak: utorak, 12\. januar/); assert.match(c, /Potvrdite|potvrdite|Potvrđujem/);
  assert.match(buildMessage('return', 'parents', data), /16:20.*Železnička stanica/s);
  assert.match(buildMessage('dayBefore', 'guide', data), /^Zdravo Marija,/);
  assert.match(buildMessage('dayBefore', 'parents', data), /^Poštovani roditelji,/, 'parents keep the existing reminder text');
});

test('what is not known yet says so instead of guessing: no stops, no return time', () => {
  const none = { ...data, stops: [], returnTime: '', returnPlace: '', hotel: '' };
  assert.match(buildMessage('confirm', 'parents', none), /naknadno/);
  assert.match(buildMessage('return', 'parents', none), /naknadno/);
  assert.ok(!/—\s*—|undefined/.test(buildMessage('return', 'parents', none)));
});

test('emergency: one line for the planner to fill in (marked), the agency phone, never anything about a child', () => {
  const m = buildMessage('emergency', 'parents', data);
  assert.ok(m.includes(EMERGENCY_PLACEHOLDER) && /Hitno/i.test(m) && m.includes('+381 11 123 4567'));
  assert.ok(buildMessage('emergency', 'parents', data, { what: 'Autobus kasni oko 40 minuta.' }).includes('Autobus kasni oko 40 minuta.'));
});

test('links: the guide\'s own number opens the chat directly (Serbian 06x numbers become +381); parents get a forward with no recipient', () => {
  const g = sendLinks('Zdravo', '064 123 4567');
  assert.match(g.whatsapp, /^https:\/\/wa\.me\/381641234567\?text=Zdravo/); assert.match(g.viber, /number=%2B381641234567/); assert.match(g.sms, /^sms:\+381641234567/);
  const p = sendLinks('Zdravo ćao', '');
  assert.match(p.whatsapp, /^https:\/\/wa\.me\/\?text=Zdravo%20%C4%87ao/); assert.match(p.viber, /^viber:\/\/forward/);
  assert.match(sendLinks('x', '+381 64 1234567').whatsapp, /wa\.me\/381641234567/);
});

test('the log: newest first, per group, last time per kind and audience — and it holds no text', () => {
  const recs = [{ id: 'c1', type: 'comm', groupId: 'g', kind: 'dayBefore', audience: 'parents', channel: 'viber', at: 10 }, { id: 'c2', type: 'comm', groupId: 'g', kind: 'dayBefore', audience: 'parents', channel: 'sms', at: 30 },
    { id: 'c3', type: 'comm', groupId: 'h', kind: 'change', audience: 'guide', channel: 'copy', at: 20 }], db = mk(recs);
  assert.deepEqual(sentLog({ db }).map((x) => x.id), ['c2', 'c3', 'c1']); assert.deepEqual(sentLog({ groupId: 'g', db }).map((x) => x.id), ['c2', 'c1']); assert.equal(sentLog({ db, limit: 1 }).length, 1);
  assert.equal(lastSent('g', db).get('parents:dayBefore'), 30);
  const ok = { groupId: 'g', kind: 'change', audience: 'guide', channel: 'copy', at: 5 }, look = (id) => (id === 'g' ? { id: 'g', type: 'group' } : null);
  assert.deepEqual(validate('comm', ok, look), []);
  assert.ok(validate('comm', { ...ok, channel: 'fax' }, look).some((e) => e.field === 'channel')); assert.ok(validate('comm', { ...ok, kind: 'gossip' }, look).some((e) => e.field === 'kind'));
  assert.deepEqual(Object.keys(SCHEMA.comm).sort(), ['at', 'audience', 'channel', 'groupId', 'kind'], 'the record has no field that could hold text or a name');
});

// ---- fixes from the four reads (each fails on the code before them) ----
test('FIX: the closing line fits the message — "Hvala na razumevanju" only after a change or an urgent notice, a plain regards after a confirmation, a return notice or a note to the guide', () => {
  for (const [k, a, thanks] of [['change', 'guide', true], ['emergency', 'parents', true], ['confirm', 'parents', false], ['return', 'parents', false], ['dayBefore', 'guide', false], ['confirm', 'guide', false]]) {
    const m = buildMessage(k, a, data);
    assert.equal(/Hvala na razumevanju/.test(m), thanks, `${k}/${a}: ${m.split('\n').slice(-3).join(' | ')}`);
    if (!thanks) assert.match(m, /Srdačan pozdrav/);
  }
});

test('FIX: a guide without a name is greeted plainly — no "Zdravo ,"', () => {
  const m = buildMessage('dayBefore', 'guide', { ...data, guide: { name: '', phone: '' } });
  assert.match(m, /^Zdravo,\n/); assert.ok(!/Zdravo ,/.test(m));
});

test('FIX: phone numbers become the right chat number — "(0)", extensions, missing trunk zero, landlines, rubbish → no recipient', () => {
  const wa = (n) => sendLinks('x', n).whatsapp;
  assert.match(wa('+381 (0)64 123 4567'), /wa\.me\/381641234567\?/); assert.match(wa('064/123-4567 ext 2'), /wa\.me\/381641234567\?/); assert.match(wa('0038164 1234567'), /wa\.me\/381641234567\?/);
  assert.match(wa('64 123 4567'), /wa\.me\/381641234567\?/, 'no trunk zero: still Serbian'); assert.match(wa('011 123 4567'), /wa\.me\/381111234567\?/, 'a landline');
  for (const bad of ['+', '0', 'abc', '123']) assert.match(wa(bad), /^https:\/\/wa\.me\/\?text=/, `"${bad}" gives no recipient`);
  assert.ok(!/number=%2B(&|$)/.test(sendLinks('x', '+').viber));
});

test('FIX: log records of a group that no longer exists are found (deleted on another device, plan replaced)', () => {
  const recs = [{ id: 'g', type: 'group' }, { id: 'c1', type: 'comm', groupId: 'g' }, { id: 'c2', type: 'comm', groupId: 'gone' }, { id: 'c3', type: 'comm', groupId: 'g2' }, { id: 'g2', type: 'group', deleted: true }];
  assert.deepEqual(orphanComms(mk(recs)).map((x) => x.id).sort(), ['c2', 'c3']);
});
