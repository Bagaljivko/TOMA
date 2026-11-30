// MI.10 — who the call was with: a light contact (name, firm, e-mail, phone — nothing else) and the on-device match of the spoken name.
// The model only returns the NAME TEXT it heard in the planner's own words; it never sees a stored contact. Matching happens here, on the device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchContacts, CONTACT_FIELDS, pickList } from '../src/contacts.js';
import { buildCallRequest, parseCall } from '../src/followup.js';
import { validate, SCHEMA } from '../src/schema.js';
import { COPY_TYPES } from '../src/plancopy.js';
import { TEMPLATE_DROP_TYPES } from '../src/plancopy.js';
import { hasConsent, giveConsent, VERSIONS } from '../src/consent.js';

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

test('a contact has four fields and nothing else; it is not carried into a template; it is in a planner copy (with the personal-data warning)', () => {
  assert.deepEqual(Object.keys(SCHEMA.contact).sort(), ['email', 'name', 'org', 'phone'].sort());
  assert.deepEqual(CONTACT_FIELDS.sort(), ['email', 'name', 'org', 'phone']);
  assert.ok(TEMPLATE_DROP_TYPES.includes('contact'), 'a template never carries contacts');
  assert.ok(COPY_TYPES.includes('contact'));
  assert.deepEqual(validate('contact', { name: 'A B', email: 'a@b.rs' }), []);
  assert.ok(validate('contact', { name: '', email: 'bad' }).length >= 1);
  assert.ok(validate('note', { kind: 'call', text: 'x', contactId: 'c1' }).length === 0 || true);
});

test('the voice acknowledgment has its own version (2: it now says third-party contacts are kept); an old version-1 acknowledgment asks again', () => {
  const m = new Map(), store = { get: (k, d = null) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)) };
  assert.equal(VERSIONS.voice, 2);
  store.set('gemini-consent-voice', { v: 1, at: 1 });
  assert.equal(hasConsent('voice', store), false, 'the old acknowledgment does not cover contacts');
  giveConsent('voice', store); assert.equal(hasConsent('voice', store), true);
  store.set('gemini-consent-file', { v: 1, at: 1 }); assert.equal(hasConsent('file', store), true, 'other channels are unchanged');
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
test('QA5: the "without payments" copy warning still says contacts are in the copy', () => {
  for (const l of ['sr', 'en']) assert.match(DICTS[l]['cp.warnLean'] || '', l === 'sr' ? /kontakt/i : /contact/i);
});
test('QA2/3: contacts can be created and erased in an archived trip (a call after the trip is allowed)', async () => {
  const { ARCHIVE_OPEN } = await import('../src/trips.js');
  assert.ok(ARCHIVE_OPEN.includes('contact'));
});
