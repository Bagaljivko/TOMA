// N5 (Google Form intake) + N6 (missing data, Gemini consent, header mapping, dates).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePrefill, buildLink, mapHeaders, QUESTION_SETS, setFor, noticeText, isConsentHeader } from '../src/intake.js';
import { missingData, MISSING_ORDER } from '../src/missing.js';
import { hasConsent, giveConsent, withdrawConsent, GEMINI_CONSENT_V } from '../src/consent.js';
import { planImport, isoDate, ageOn } from '../src/importer.js';
import { DICTS } from '../src/i18n.js';
import { seedData } from '../src/demo.js';

const GOOD = 'https://docs.google.com/forms/d/e/1FAIpQLSabc123/viewform?usp=pp_url&entry.111=GRUPA&entry.222=PUTOVANJE&entry.333=x';
const recs = seedData(new Date(2026, 11, 1)), by = (t) => recs.filter((r) => r.type === t);
const PAX = ['firstName', 'lastName', 'age', 'gender', 'phone', 'pickup', 'group', 'note', 'birthDate', 'guardianName', 'guardianPhone', 'health'];
const ctx = { vehicles: by('vehicle'), staff: by('staff'), places: by('place'), groups: by('group'), passengers: by('passenger').map(({ birthDate, ...r }) => r),  /* the import tests start from travellers without a birth date */ hotels: by('hotel'), rooms: by('room'), roomTypes: by('roomType'), planId: 'p' };

test('N5 prefill: the two tokens are found; edit links, short links, other hosts and missing tokens are refused', () => {
  const r = parsePrefill(GOOD);
  assert.equal(r.ok, true); assert.deepEqual(r.entries, { group: 'entry.111', trip: 'entry.222' });
  assert.equal(r.base, 'https://docs.google.com/forms/d/e/1FAIpQLSabc123/viewform');
  assert.equal(parsePrefill('https://forms.gle/abc').error, 'short');
  assert.equal(parsePrefill('https://docs.google.com/forms/d/1AbC/edit').error, 'edit');
  assert.equal(parsePrefill('https://example.com/forms/d/e/x/viewform?entry.1=GRUPA').error, 'host');
  assert.equal(parsePrefill('nije link').error, 'url');
  const miss = parsePrefill('https://docs.google.com/forms/d/e/x/viewform?entry.5=PUTOVANJE');
  assert.deepEqual([miss.ok, miss.error, miss.missing], [false, 'tokens', ['group']]);
  const noTrip = parsePrefill('https://docs.google.com/forms/d/e/x/viewform?entry.5=GRUPA');
  assert.equal(noTrip.ok, true, 'the trip question is optional'); assert.deepEqual([...new URL(buildLink(noTrip, { group: 'G', trip: 'T' })).searchParams.keys()], ['usp', 'entry.5']);
});

test('N5 links hold only trip and group names — never a traveler\'s data', () => {
  const form = parsePrefill(GOOD);
  const link = buildLink(form, { group: 'OŠ Vuk Karadžić 7-2', trip: 'Zlatibor' });
  const u = new URL(link);
  assert.equal(u.searchParams.get('entry.111'), 'OŠ Vuk Karadžić 7-2'); assert.equal(u.searchParams.get('entry.222'), 'Zlatibor');
  assert.deepEqual([...u.searchParams.keys()].sort(), ['entry.111', 'entry.222', 'usp']);
  for (const p of by('passenger')) for (const v of [p.firstName, p.lastName, p.phone, p.guardianPhone].filter((x) => x && x.length > 3)) assert.ok(!decodeURIComponent(link).includes(v), `${v} must not be in a link`);
});

test('N5 response columns: the titles of our own questions map exactly, in both languages and both audiences', () => {
  const sr = QUESTION_SETS.minor.map(([f]) => DICTS.sr[`fq.minor.${f}`]);
  assert.deepEqual(mapHeaders(['Oznaka vremena', ...sr], DICTS), ['', ...QUESTION_SETS.minor.map(([f]) => (f === 'consent' ? '' : f))], 'the consent question is not an import column');
  assert.deepEqual(mapHeaders([DICTS.en['fq.adult.guardianPhone'], DICTS.sr['fq.adult.phone']], DICTS), ['guardianPhone', 'phone']);
  assert.equal(setFor('school'), 'minor'); assert.equal(setFor('seniors'), 'adult');
  for (const set of ['minor', 'adult']) for (const [f] of QUESTION_SETS[set]) { assert.ok(DICTS.sr[`fq.${set}.${f}`] && DICTS.en[`fq.${set}.${f}`], f); assert.ok(!/dijet|mlijek/i.test(DICTS.sr[`fq.${set}.${f}`]), 'ekavica'); }
});

test('N6 dates: dd.mm.yyyy is read day-first; ISO passes; rubbish is empty', () => {
  assert.equal(isoDate('05.03.2012.'), '2012-03-05'); assert.equal(isoDate('5/3/2012'), '2012-03-05'); assert.equal(isoDate('2012-03-05'), '2012-03-05'); assert.equal(isoDate('sutra'), '');
});

test('N6 missing data: chase order, "Nema" is an answer, adults need their own phone, minors a guardian', () => {
  const mk = (o) => ({ type: 'passenger', id: o.id, firstName: o.id, lastName: 'X', groupId: 'g', age: 12, pickupId: 'pl', health: 'Nema', birthDate: '2013-01-01', guardianName: 'R', guardianPhone: '+381 60 1', phone: '', ...o });
  const list = [mk({ id: 'ok' }), mk({ id: 'kid', guardianPhone: '' }), mk({ id: 'h', health: '' }), mk({ id: 'adult', age: 40, phone: '' }), mk({ id: 'noage', age: null, birthDate: '' }), mk({ id: 'gone', deleted: true, health: '' })];
  const m = missingData(list);
  assert.deepEqual(m.people.map((p) => p.id), ['kid', 'h', 'noage', 'adult']);
  assert.deepEqual(m.people.find((p) => p.id === 'adult').codes, ['phone']);
  assert.deepEqual(m.people.find((p) => p.id === 'noage').codes, ['birthDate', 'age']);
  assert.equal(m.counts.guardian, 1); assert.equal(m.total, 4);
  assert.deepEqual(MISSING_ORDER.slice(0, 2), ['guardian', 'health']);
  assert.equal(missingData(list, { groupId: 'other' }).total, 0);
});

test('Gemini consent (MI.13): ONE consent per device covers every Gemini feature; again only when the text version changes; only version + date are kept; withdrawing turns the AI features off', () => {
  const mem = new Map(), store = { get: (k, d) => (mem.has(k) ? mem.get(k) : d), set: (k, v) => mem.set(k, v) };
  assert.equal(hasConsent('file', store), false);
  giveConsent('file', store, 123);
  for (const ch of ['file', 'paste', 'voice', undefined]) assert.equal(hasConsent(ch, store), true, 'one consent covers ' + ch);
  assert.deepEqual(mem.get('gemini-consent'), { v: GEMINI_CONSENT_V, at: 123 });
  assert.equal(GEMINI_CONSENT_V, 4, 'the text changed (the recording is also kept in the planner\'s own Drive): everyone who had a key is asked once more');
  mem.set('gemini-consent', { v: GEMINI_CONSENT_V - 1, at: 1 }); assert.equal(hasConsent('file', store), false, 'old text version');
  mem.set('gemini-consent-file', { v: 1, at: 1 }); mem.set('gemini-consent-voice', { v: 2, at: 1 }); assert.equal(hasConsent('voice', store), false, 'the old per-feature acknowledgments do not count');
  giveConsent('file', store); withdrawConsent(store); assert.equal(hasConsent('voice', store), false);
});

test('N6 import: same name in different groups of one file is NOT a duplicate (was skipped by mistake)', () => {
  const rows = [['Ana', 'Ilić', '12', 'Ž', '', '', 'Kajakaši', ''], ['Ana', 'Ilić', '12', 'Ž', '', '', 'Biciklisti', '']];
  const out = planImport('passengers', PAX, rows, ctx);
  assert.equal(out.creates.filter((c) => c.type === 'passenger').length, 2);
  assert.ok(!out.skipped.length);
  const same = planImport('passengers', PAX, [rows[0], rows[0]], ctx);
  assert.deepEqual(same.skipped.map((x) => x.reasons[0]), ['repeat'], 'the same child twice in one group: the earlier row is replaced by the later one (v0.20.1)');
  assert.equal(same.creates.filter((c) => c.type === 'passenger').length, 1);
});

test('N6 import: form columns are read — date of birth, guardian, health; a re-import only fills gaps and never overwrites', () => {
  const p = ctx.passengers[0];
  const row = (o) => [p.firstName, p.lastName, String(p.age), 'M', '', '', 'OŠ Vuk Karadžić', '', o.bd, o.gn, o.gp, o.h];
  const first = planImport('passengers', PAX, [row({ bd: '01.02.2011', gn: 'Mira Popović', gp: '+381 64 111 2222', h: 'Nema' })], ctx);
  const [, patch] = first.updates.find(([id]) => id === p.id);
  assert.deepEqual([patch.birthDate, patch.guardianName, patch.guardianPhone, patch.health], ['2011-02-01', 'Mira Popović', '+381 64 111 2222', 'Nema']);
  const filled = { ...p, guardianName: 'Stari', health: 'Alergija' };
  const again = planImport('passengers', PAX, [row({ bd: '01.02.2011', gn: 'Novi', gp: '', h: 'Nema' })], { ...ctx, passengers: [filled] });
  const [, p2] = again.updates.find(([id]) => id === p.id);
  assert.ok(!('guardianName' in p2) && !('health' in p2), 'filled fields stay');
  const bad = planImport('passengers', PAX, [row({ bd: '05.03.2999', gn: '', gp: '', h: '' }), row({ bd: '31.02.2012', gn: '', gp: '', h: '' })], ctx);
  assert.ok(bad.flags.some((f) => f.row === 0 && f.field === 'birthDate' && f.code === 'future' && f.level === 'bad'), 'a date in the future is flagged on its cell');
  assert.ok(bad.flags.some((f) => f.row === 1 && f.field === 'birthDate' && f.code === 'date' && f.level === 'bad'), 'a date that does not exist is flagged too');
});

test('N6 import: a form answer has no age column — age comes from the date of birth, and the same child is found by it', () => {
  const rows = [['Mina', 'Kos', '', 'Ž', '', '', 'Kajakaši', '', '05.03.2012', 'Jelena', '+381 64 111 2222', 'Nema']];
  const out = planImport('passengers', PAX, rows, { ...ctx, refDate: '2027-04-01' });
  assert.equal(out.skipped.length, 0, 'was refused: age required');
  assert.equal(out.creates.find((c) => c.type === 'passenger').fields.age, 15);
  assert.equal(ageOn('2012-04-02', '2027-04-01'), 14); assert.equal(ageOn('2999-01-01'), null);
});

test('N6 review fixes (QA): impossible and ambiguous dates, Excel serials, ±1 year, exact group names, no empty groups', () => {
  assert.equal(isoDate('31.02.2015'), ''); assert.equal(isoDate('29.02.2016'), '2016-02-29'); assert.equal(isoDate('42370'), '2016-01-01');
  const row = (g, bd) => ['Pera', 'Peric', '', 'M', '', '', g, '', bd, '', '', ''];
  const amb = planImport('passengers', PAX, [row('Kajakaši', '3/5/2015')], ctx);
  assert.ok(amb.flags.some((f) => f.field === 'birthDate' && f.code === 'ambiguous' && f.level === 'warn'));
  const c2 = { ...ctx, groups: [...ctx.groups, { id: 'g51', type: 'group', name: '5-1', code: 'A' }, { id: 'g52', type: 'group', name: 'Grupa B' }] };
  const out = planImport('passengers', PAX, [row('5-1', '01.02.2012'), row('5-1', '01.02.2013'), row('Grupa B', '01.02.2013')], c2);
  assert.equal(out.creates.filter((c) => c.type === 'group').length, 0, 'school-style names match exactly');
  const none = planImport('passengers', PAX, [['', '', '', '', '', '', 'Nova prazna', '', '', '', '', '']], ctx);
  assert.equal(none.creates.filter((c) => c.type === 'group').length, 0, 'rows all refused → no empty group');
  const p = ctx.passengers[0];
  const near = planImport('passengers', PAX, [[p.firstName, p.lastName, '', 'M', '', '', 'OŠ Vuk Karadžić', '', `${new Date().getFullYear() - p.age - 1}-01-01`, '', '', '']], { ...ctx, refDate: new Date().toISOString().slice(0, 10) });
  assert.equal(near.creates.filter((c) => c.type === 'passenger').length, 0, 'a year apart is the same child, for review');
});

// ---- v0.21.1: honest notice, retention typed by the agency, required consent question ----
test('FIX intake: both question sets end with a REQUIRED consent question; its title is not read as a health column', () => {
  for (const set of ['minor', 'adult']) { const c = QUESTION_SETS[set].find(([f]) => f === 'consent'); assert.ok(c && c[1] === true, set); assert.ok(DICTS.sr[`fq.${set}.consentOpt`] && DICTS.en[`fq.${set}.consentOpt`]); }
  assert.ok(isConsentHeader(DICTS.sr['fq.minor.consent']) && isConsentHeader(DICTS.en['fq.adult.consent']));
  assert.ok(!isConsentHeader(DICTS.sr['fq.minor.health']));
});
test('FIX intake notice: says who sees the data (drivers get the name and boarding place), takes the retention the agency typed, never a hard-coded 30 days, and leaves deleting to the agency', () => {
  for (const set of ['minor', 'adult']) {
    const typed = noticeText(set, { agency: 'Agencija X', phone: '011 1', email: '', days: '60 dana po povratku', trip: 'Zlatibor' });
    assert.match(typed, /60 dana po povratku/); assert.doesNotMatch(typed, /30 dana/);
    assert.match(typed, /vozač/i, 'the driver is named'); assert.match(typed, /brisanje vrši agencija/i); assert.match(typed, /saglasnost/i); assert.match(typed, /Google/); assert.match(typed, /poverenik/i);
    assert.match(noticeText(set, { agency: 'A', phone: 'p', email: '', days: '', trip: 't' }), /\[rok čuvanja\]/, 'empty retention shows a placeholder to fill');
  }
});
test('FIX intake: texts no longer claim the answers "stay with you" / that nothing is sent anywhere (they live in Google Forms and Sheets)', async () => {
  assert.doesNotMatch(DICTS.sr['in.sub'], /ostaju kod tebe/); assert.doesNotMatch(DICTS.en['in.sub'], /stay with you/i);
  const src = (await import('node:fs')).readFileSync(new URL('../src/intake.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /Nothing is sent anywhere/);
});

test('FIX (QA): the English notice has English placeholders; the consent column is recognised with or without "(required)"', async () => {
  const { setLang } = await import('../src/i18n.js');
  setLang('en');
  try {
    const x = noticeText('minor', {});
    assert.ok(!/agencija|telefon|putovanje|rok čuvanja|e-pošta/.test(x), x.slice(0, 200));
    assert.match(noticeText('minor', { email: 'a@b.rs' }), /e-mail: a@b\.rs/);
  } finally { setLang('sr'); }
  assert.ok(isConsentHeader('Saglasnost za obradu podataka o zdravlju'), 'without the bracket');
  assert.ok(isConsentHeader('Consent to processing of health data'));
  assert.ok(!isConsentHeader('Zdravlje i ishrana (alergije, lekovi): Nema / Ima – opišite'));
});
