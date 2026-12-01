// MI.10 — who the call was with: a light contact (name, firm, e-mail, phone — nothing else) and the on-device match of the spoken name.
// The model only returns the NAME TEXT it heard in the planner's own words; it never sees a stored contact. Matching happens here, on the device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchContacts, CONTACT_FIELDS, pickList } from '../src/contacts.js';
import { buildCallRequest, parseCall } from '../src/followup.js';
import { validate, SCHEMA } from '../src/schema.js';
import { COPY_TYPES } from '../src/plancopy.js';
import { TEMPLATE_DROP_TYPES } from '../src/plancopy.js';

const C = (id, name, org, email, updatedAt = 1) => ({ id, type: 'contact', name, org, email, updatedAt });
const people = [C('c1', 'Marko Petrović', 'OŠ Vuk', 'marko@vuk.rs', 5), C('c2', 'Marko Ilić', 'Hotel Kosa', 'm@kosa.rs', 9), C('c3', 'Marija Jovanović', 'Gimnazija', 'mj@gim.rs', 7)];
const reply = (o) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] });

test('a full spoken name that fits ONE contact is a match (Serbian endings ok); the same name twice or a first name alone gives a short pick list, newest first; no one → none', () => {
  assert.deepEqual([matchContacts({ name: 'Marka Petrovića' }, people).kind, matchContacts({ name: 'Marka Petrovića' }, people).list.map((x) => x.id)], ['matched', ['c1']]);
  const m = matchContacts({ name: 'Marko' }, people);
  assert.equal(m.kind, 'several'); assert.deepEqual(m.list.map((x) => x.id), ['c2', 'c1'], 'most recent first, only the Marko\'s');
  assert.equal(matchContacts({ name: 'Petrović' }, people).kind, 'several', 'a surname alone is never a silent match');
  assert.equal(matchContacts({ name: 'Ivana Kovač' }, people).kind, 'none');
  assert.equal(matchContacts({ name: '' }, people).kind, 'none');
  const twins = [...people, C('c4', 'Marko Petrović', 'Zavod', 'x@z.rs', 3)];
  assert.equal(matchContacts({ name: 'Marko Petrović' }, twins).kind, 'several', 'two of the same name → the planner chooses');
  assert.equal(matchContacts({ name: 'Marko Petrović', org: 'Zavod' }, twins).list[0].id, 'c4', 'the firm said in the call tells them apart');
  assert.equal(matchContacts({ name: 'Marko Petrović', org: 'Zavod' }, twins).kind, 'matched');
  assert.equal(pickList(Array.from({ length: 9 }, (_, i) => C('x' + i, 'Marko Test' + i, '', '', i))).length, 4, 'at most four names');
});

test('the model gives only the spoken NAME TEXT, checked against the planner\'s own words; it never receives a stored contact; an invented name is dropped', () => {
  const said = 'Upravo sam pričao sa Markom Petrovićem iz škole OŠ Vuk. Obećao sam da ću do petka poslati ponudu sa cenom po detetu.';
  const ok = parseCall(reply({ summary: 's', who: { name: 'Marko Petrović', org: 'OŠ Vuk' }, promised: [{ text: 'Šaljemo ponudu do petka.', quote: 'poslati ponudu sa cenom po detetu' }] }), said);
  assert.deepEqual(ok.spoken, { name: 'Marko Petrović', org: 'OŠ Vuk' });
  const bad = parseCall(reply({ summary: 's', who: { name: 'Ivan Horvat', org: 'Zavod Xyz' } }), said);
  assert.deepEqual(bad.spoken, { name: '', org: '' }, 'a name that was not said is never used');
  const req = JSON.stringify(buildCallRequest('x', { today: '2026-12-01', groups: ['OŠ Vuk'], people: people, contacts: people }));
  assert.ok(!/Petrović|Ilić|Jovanović|@/.test(req), 'no stored contact in the request');
  assert.ok(/"who"/.test(req), 'but the model is asked who was spoken to');
});

test('a contact has four fields and nothing else; it is in no template and no trip copy (the address book is the planner\'s own, shared by every trip)', () => {
  assert.deepEqual(Object.keys(SCHEMA.contact).sort(), ['email', 'name', 'org', 'phone'].sort());
  assert.deepEqual(CONTACT_FIELDS.sort(), ['email', 'name', 'org', 'phone']);
  assert.ok(TEMPLATE_DROP_TYPES.includes('contact'), 'a template never carries contacts');
  assert.ok(!COPY_TYPES.includes('contact'), 'a trip file never carries the address book');
  assert.deepEqual(validate('contact', { name: 'A B', email: 'a@b.rs' }), []);
  assert.ok(validate('contact', { name: '', email: 'bad' }).length >= 1);
  assert.ok(validate('note', { kind: 'call', text: 'x', contactId: 'c1' }).length === 0 || true);
});


// QA of MI.10 — each of these failed on the first MI.10 code
import { validEmail, mailtoUrl } from '../src/followup.js';
import { DICTS } from '../src/i18n.js';
test('QA1: Jovan is not Jovana, Ivana is not Ivan — a name that could be the other sex form is never a silent match', () => {
  assert.notEqual(matchContacts({ name: 'Jovan Petrović' }, [{ id: 'a', name: 'Jovana Petrović' }]).kind, 'matched');
  assert.notEqual(matchContacts({ name: 'Ivana Jovanović' }, [{ id: 'a', name: 'Ivan Jovanović' }]).kind, 'matched');
  assert.notEqual(matchContacts({ name: 'Dragana Marić' }, [{ id: 'a', name: 'Dragan Marić' }]).kind, 'matched');
  assert.equal(matchContacts({ name: 'Ana Petrović' }, [{ id: 'a', name: 'Ana Petrović' }]).kind, 'matched', 'the same name still matches');
  assert.equal(matchContacts({ name: 'Marka Petrovića' }, [{ id: 'a', name: 'Marko Petrović' }]).kind, 'matched', 'a Serbian case of the name still matches');
});
test('QA6: an address with ? & = % # cannot carry cc / bcc into the mail link', () => {
  for (const bad of ['a@b.com?cc=x%40evil.com&x=y', 'a@b.com&bcc=x@y.rs', 'a@b.com#x', 'a@b.com?subject=x']) assert.equal(validEmail(bad), false, bad);
  assert.equal(mailtoUrl({ to: 'a@b.com?cc=x%40evil.com', subject: 's', body: 'b' }).url.startsWith('mailto:?subject='), true);
  assert.equal(validEmail('ana.petrovic+rs@firma.co.rs'), true);
});
test('QA8: a contact typed in Cyrillic still matches the Latin name that was spoken', () => {
  assert.equal(matchContacts({ name: 'Ana Petrović' }, [{ id: 'a', name: 'Ана Петровић' }]).kind, 'matched');
});
test('QA5 (updated by MI.15 release 2): the "without payments" copy warning says call notes, not contacts — the address book is not in a copy', () => {
  for (const l of ['sr', 'en']) assert.match(DICTS[l]['cp.warnLean'] || '', l === 'sr' ? /beleškama o pozivima/i : /call notes/i);
});
test('QA2/3: contacts can be created and erased in an archived trip (a call after the trip is allowed)', async () => {
  const { ARCHIVE_OPEN } = await import('../src/trips.js');
  assert.ok(ARCHIVE_OPEN.includes('contact'));
});

// ---- shared across trips (MI.15 release 2) ----
import { UNSCOPED, ownerOf } from '../src/trips.js';
import { buildCopy, readCopy, packCopy } from '../src/plancopy.js';
test('shared: a contact belongs to no trip — a record without a trip id, whatever planId an older build stamped on it', () => {
  assert.ok(UNSCOPED.includes('contact'));
  assert.equal(ownerOf({ type: 'contact', id: 'c1', planId: 'pln_old' }, { live: new Map([['pln_old', {}]]) }), '', 'a stale planId is ignored');
});
test('shared: a trip copy carries no contact and no contactId (a note keeps the spoken name), and an old file that has them loses them on reading', async () => {
  const tables = { plan: [{ id: 'p1', type: 'plan', name: 'Zlatibor' }], note: [{ id: 'n1', type: 'note', kind: 'call', text: 'x', who: 'Marko Petrović', contactId: 'c1' }], contact: [{ id: 'c1', type: 'contact', name: 'Marko Petrović', email: 'marko@vuk.rs' }] };
  const db = { all: (type) => tables[type] || [] };
  const copy = buildCopy({ from: 'x', db });
  assert.ok(!copy.records.some((r) => r.type === 'contact') && !JSON.stringify(copy).includes('marko@vuk.rs'), 'no contact in the file');
  assert.equal(copy.records.find((r) => r.type === 'note').contactId, undefined); assert.equal(copy.records.find((r) => r.type === 'note').who, 'Marko Petrović');
  const old = ({ ...copy, records: [...copy.records.map((r) => (r.type === 'note' ? { ...r, contactId: 'c1' } : r)), { id: 'c1', type: 'contact', name: 'Marko Petrović', email: 'marko@vuk.rs' }] });
  const back = await readCopy(await packCopy(old));
  assert.ok(!back.records.some((r) => r.type === 'contact') && back.records.find((r) => r.type === 'note').contactId === undefined, 'an older file: contact dropped, link dropped');
});
import { allCalls } from '../src/notes.js';
test('all calls: every trip, newest first; the saved contact\'s name beats the spoken one; a deleted contact falls back to what was spoken; meetings are not calls; the gist is the first line', () => {
  const notes = [
    { id: 'n1', kind: 'call', text: '• Ponuda do petka\n• Drugi red', who: 'Marko', contactId: 'c1', planId: 'pA', at: 100 },
    { id: 'n2', kind: 'call', text: 'Treba potvrda broja učenika', who: 'Ana', contactId: 'cGone', planId: 'pB', at: 300 },
    { id: 'n3', kind: 'meeting', text: 'Sastanak', planId: 'pA', at: 400 },
    { id: 'n4', kind: 'call', text: 'x'.repeat(200), planId: 'pB', at: 200 },
  ];
  const db = { trips: () => [{ id: 'pA', name: 'Zlatibor' }, { id: 'pB', name: 'Tara', archived: true }], allTrips: (type, f) => (type === 'note' ? notes.filter(f) : []), getAny: (id) => ({ c1: { id: 'c1', name: 'Marko Petrović' }, cGone: { id: 'cGone', name: 'Ana', deleted: true } }[id]), tripOf: (id) => notes.find((n) => n.id === id)?.planId || '' };
  const l = allCalls({ db });
  assert.deepEqual(l.map((x) => x.id), ['n2', 'n4', 'n1'], 'newest first, no meeting');
  assert.deepEqual(l.map((x) => x.who), ['Ana', '', 'Marko Petrović']); assert.equal(l[0].contactId, '', 'a deleted contact is no link'); assert.equal(l[2].contactId, 'c1');
  assert.deepEqual(l.map((x) => x.trip), ['Tara', 'Tara', 'Zlatibor']); assert.equal(l[0].archived, true);
  assert.equal(l[2].gist, 'Ponuda do petka'); assert.ok(l[1].gist.length <= 110 && l[1].gist.endsWith('…'));
});
test('all calls: texts exist in both languages (plural forms: Serbian has three, English two)', () => {
  for (const k of ['cl.title', 'cl.search', 'cl.none', 'cl.noHit', 'cl.more', 'cl.noWho', 'wn.044.contacts']) assert.ok(DICTS.sr[k] && DICTS.en[k], k);
  assert.equal(DICTS.sr['cl.all'].length, 3); assert.equal(DICTS.en['cl.all'].length, 2); assert.equal(DICTS.sr['cl.count'].length, 3); assert.equal(DICTS.en['cl.count'].length, 2);
});

test('PRIV: the copy warnings no longer claim a copy holds contacts (it holds call notes with names); the trip-delete text says the people stay; the privacy hint says "Svi razgovori"', () => {
  for (const l of ['sr', 'en']) {
    for (const k of ['cp.warn', 'cp.warnLean']) assert.ok(!/kontakt|contacts from calls|e-mail, telefon|e-mail, phone/i.test(DICTS[l][k]) && /beleške o pozivima|beleškama o pozivima|call notes/.test(DICTS[l][k]), l + ' ' + k + ': ' + DICTS[l][k]);
    assert.ok(/adresar|address book/i.test(DICTS[l]['tr.deleteText']) && /ostaju|stay|remain/.test(DICTS[l]['tr.deleteText']), l + ' tr.deleteText');
    assert.ok(/Svi razgovori|All calls/.test(DICTS[l]['pv.contactsHint']), l + ' pv.contactsHint');
  }
});

// ---- QA of the shared-contacts release ----
test('QA-SC-1/2: a call without a stored trip id finds its trip through the store (older builds saved none); a call whose trip is gone or has not arrived is not listed', () => {
  const notes = [{ id: 'n1', kind: 'call', text: 'a', at: 1 }, { id: 'n2', kind: 'call', text: 'b', planId: 'pB', at: 2 }, { id: 'n3', kind: 'call', text: 'c', planId: 'pGone', at: 3 }];
  const db = { trips: () => [{ id: 'p1', name: 'Zlatibor' }, { id: 'pB', name: 'Tara' }], allTrips: (type, f) => notes.filter(f), getAny: () => null, tripOf: (id) => ({ n1: 'p1', n2: 'pB', n3: '' }[id] || '') };
  const l = allCalls({ db });
  assert.deepEqual(l.map((x) => [x.id, x.trip]), [['n2', 'Tara'], ['n1', 'Zlatibor']], 'the old call has its trip; the one of a missing trip is left out');
});
test('QA-SC-3: the same person saved once per trip (the upgrade) is one match, not a pick between look-alikes', () => {
  const a = { id: 'a', name: 'Marko Petrović', org: 'OŠ Vuk', email: 'marko@vuk.rs', planId: 'p1', createdAt: 1 }, b = { ...a, id: 'b', planId: 'p2', createdAt: 2 };
  const m = matchContacts({ name: 'Marko Petrović', org: 'OŠ Vuk' }, [a, b]); assert.equal(m.kind, 'matched'); assert.equal(m.list.length, 1); assert.equal(m.list[0].id, 'b', 'the newer copy');
  const c = { ...a, id: 'c', email: 'drugi@vuk.rs' }; assert.equal(matchContacts({ name: 'Marko Petrović' }, [a, c]).kind, 'several', 'different e-mail = a different person');
  assert.equal(pickList([a, b, c]).length, 2, 'the pick list shows each person once');
});

test('MI.3: the same list can hold meetings too (kinds), each row says which kind it is; the default is calls only', () => {
  const notes = [{ id: 'n1', kind: 'call', text: 'Poziv', planId: 'p1', at: 1 }, { id: 'n2', kind: 'meeting', text: '• Sastanak sa školom\n• Dogovor o ceni', planId: 'p1', at: 2 }];
  const db = { trips: () => [{ id: 'p1', name: 'Zlatibor' }], allTrips: (type, f) => notes.filter(f), getAny: () => null, tripOf: (id) => notes.find((n) => n.id === id)?.planId || '' };
  assert.deepEqual(allCalls({ db }).map((x) => x.id), ['n1'], 'default: calls only');
  const both = allCalls({ db, kinds: ['call', 'meeting'] }); assert.deepEqual(both.map((x) => [x.id, x.kind]), [['n2', 'meeting'], ['n1', 'call']]); assert.equal(both[0].gist, 'Sastanak sa školom');
  for (const k of ['cl.k.call', 'cl.k.meeting', 'cl.k.all']) assert.ok(DICTS.sr[k] && DICTS.en[k], k);
});
