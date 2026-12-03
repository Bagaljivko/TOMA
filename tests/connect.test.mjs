// Povezivanja — danas i sutra: every item has a tier and a direction, every text exists in sr + en, and the screen never claims "no server" (sign-in uses a helper).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONNECTIONS, TIERS, DIRS, KEYS, byTier } from '../src/connect.js';
import { DICTS } from '../src/i18n.js';

test('every connection has a tier, a direction, a need and unique id', () => {
  assert.equal(new Set(CONNECTIONS.map((c) => c.id)).size, CONNECTIONS.length);
  for (const c of CONNECTIONS) { assert.ok(TIERS.includes(c.tier), c.id + ' tier'); assert.ok(DIRS.includes(c.dir), c.id + ' dir'); assert.ok(['none', 'key', 'acct', 'srv'].includes(c.needs), c.id + ' needs'); assert.ok(c.icon, c.id + ' icon'); }
});
test('every connection has its required texts (name, sub, story headline + story, what TOMA does, what it does not, next step, where the data goes) in Serbian and English', () => {
  for (const lang of ['sr', 'en']) for (const c of CONNECTIONS) for (const k of KEYS) assert.ok(DICTS[lang][`cn.${c.id}.${k}`], `${lang} cn.${c.id}.${k}`);
});
test('the agreed items sit in the agreed tiers (review corrections)', () => {
  const ids = (tier) => byTier(tier).map((c) => c.id);
  assert.deepEqual(ids('on'), ['drive', 'login', 'xls', 'forms', 'gem', 'link', 'osm', 'wiki', 'wx', 'etur', 'cal', 'msg', 'mail', 'nav'], 'Radi danas: 14');
  assert.deepEqual(ids('wait'), ['live', 'file', 'ips', 'mup'], 'Na čekanju: 4');
  assert.deepEqual(ids('idea'), ['gmail', 'auto', 'bank', 'book', 'nar', 'prog', 'osig', 'fly', 'eturista', 'consent', 'papers'], 'Ideje: 11 (no "eturd")');
  assert.deepEqual(KEYS, ['n', 's', 'pb', 'pt', 'tm', 'no', 'nx', 'd']);
  const by = Object.fromEntries(CONNECTIONS.map((c) => [c.id, c]));
  assert.deepEqual([by.link.dir, by.link.icon, by.link.needs], ['both', 'link', 'none']);
  assert.deepEqual([by.live.dir, by.live.icon, by.live.needs], ['both', 'bus', 'acct']);
  assert.deepEqual([by.file.dir, by.file.icon], ['out', 'upload']); assert.deepEqual([by.mup.dir, by.mup.icon], ['out', 'shield']);
  assert.deepEqual([by.nar.dir, by.nar.icon], ['out', 'bus']); assert.deepEqual([by.prog.dir, by.prog.icon], ['out', 'star']); assert.deepEqual([by.osig.dir, by.osig.icon], ['out', 'shield']);
  assert.equal(DICTS.sr['cn.gmail.n'], 'Gmail integracija'); assert.equal(DICTS.sr['cn.link.n'], 'Linkovi i QR za put'); assert.equal(DICTS.sr['cn.live.n'], 'Roditelji prate put');
});
test('no text claims TOMA has "no server" — it says no database of its own; the footer and the sources are exact', () => {
  for (const lang of ['sr', 'en']) {
    const all = Object.entries(DICTS[lang]).filter(([k]) => k.startsWith('cn.'));
    for (const [k, v] of all) assert.ok(!/\b(nema svoj server|no server|has no server)\b/i.test(String(v)), `${lang} ${k}`);
  }
  assert.match(DICTS.sr['cn.foot'], /nema svoju bazu .*Google-u, MET Norway-u, OpenStreetMap-u.*Wikimedia.*Microsoftu/);
  assert.match(DICTS.sr['cn.osm.d'], /OpenStreetMap/); assert.doesNotMatch(DICTS.sr['cn.osm.d'] + DICTS.sr['cn.wx.d'], /ODbL|OpenMapTiles|CC BY/);
  assert.match(DICTS.sr['cn.cal.d'], /TOMA ništa ne šalje — otvara kalendar.*Google i Outlook/); assert.match(DICTS.sr['cn.wiki.d'], /Naziv i grad hotela/); assert.match(DICTS.sr['cn.nav.d'], /stanice rute/); assert.match(DICTS.sr['cn.msg.d'], /TOMA ništa ne šalje — otvara/);
  assert.match(DICTS.sr['cn.gem.tm'], /fotografija, PDF ili nalepljen spisak/); assert.match(DICTS.sr['cn.gem.d'], /Google dobija samo ono što pošalješ/);
});

test('Povezivanja tells the truth (agency expert check): who sees the forecast and the calendar buttons, who registers guests, what a key is, what is exported, what navigation opens', () => {
  const sr = DICTS.sr, en = DICTS.en;
  assert.ok(/stranici za roditelje/.test(sr['cn.wx.tm']) && !/u planu/.test(sr['cn.wx.tm']), 'the forecast is on the parents’ page only');
  assert.ok(/stranici za roditelje/.test(sr['cn.cal.tm']) && /vozačevoj/.test(sr['cn.cal.tm']), 'the calendar buttons are for parents and the driver');
  assert.ok(/hotel/.test(sr['cn.etur.no']) && /ne TOMA/.test(sr['cn.etur.no']), 'the hotel registers guests in eTurista, not TOMA');
  assert.ok(/plaćanje/.test(sr['cn.gem.k']) && /besplatnom ključu/.test(sr['cn.gem.d']) && /Drive/.test(sr['cn.gem.d']), 'the key is not just "free"; speech is kept in Drive; a free key lets Google use it');
  assert.ok(/Google Maps/.test(sr['cn.nav.tm']) && /9 stanica/.test(sr['cn.nav.tm']) && /pregledaču na telefonu manje/.test(sr['cn.nav.tm']), 'the full route only in Google Maps, 9 stops, fewer in a phone browser');
  assert.ok(/pregledač/.test(sr['cn.foot']) && /GitHub Pages/.test(sr['cn.foot']) && /SMS nije šifrovan/.test(sr['cn.foot']) && /nema svoju bazu .*Google-u, MET Norway-u, OpenStreetMap-u.*Wikimedia.*Microsoftu/.test(sr['cn.foot']), 'the footer names the browser, GitHub Pages, and that SMS is not encrypted');
  assert.ok(/roditelje/.test(sr['cn.drive.tm']) && /vodiča/.test(sr['cn.drive.tm']), 'Drive also holds the parents’ page and the guide’s list');
  assert.ok(/Gmail/.test(sr['cn.gmail.n']) && /strogu bezbednosnu proveru/.test(sr['cn.gmail.tm'] + sr['cn.gmail.no'] + sr['cn.gmail.is']), 'Gmail: a draft needs Google\'s strict check too');
  assert.ok(/48 sati/.test(sr['cn.mup.is'] + sr['cn.mup.no']) && !/najmanje 3/.test(JSON.stringify(sr)), 'the police request: 48 hours, no guesses');
  for (const k of ['cn.wx.tm', 'cn.cal.tm', 'cn.etur.no', 'cn.gem.d', 'cn.nav.tm', 'cn.foot', 'cn.drive.tm']) assert.ok(en[k] && en[k] !== sr[k], 'en ' + k);
  assert.ok(/Google Maps/.test(en['cn.nav.tm']) && /GitHub Pages/.test(en['cn.foot']));
});

// ---- texts of the Povezivanja sheets (orchestrator review): no internal roadmap ids, no jargon, no doubled hedges
import srConn from '../src/i18n-conn.sr.js';
import enConn from '../src/i18n-conn.en.js';
import { test as ctest } from 'node:test';
import cassert from 'node:assert/strict';
const CT = [['sr', srConn], ['en', enConn]];
ctest('no cn.* / lp.* text shows an internal roadmap id (E34, E26 …)', () => {
  const bad = []; for (const [l, d] of CT) for (const [k, v] of Object.entries(d)) if (/^(cn|lp)\./.test(k) && /\bE\d{1,3}\b/.test(v)) bad.push(`${l} ${k}`);
  cassert.deepEqual(bad, []);
});
ctest('ZZPL is written out, "(treba proveriti)" is said once, no "(najmanje 3?)", the live-parents example is not a Feketić stop', () => {
  const bad = [];
  for (const [l, d] of CT) for (const [k, v] of Object.entries(d)) {
    if (!/^(cn|lp)\./.test(k)) continue;
    if (/ZZPL/.test(v)) bad.push(`${l} ${k}: ZZPL`);
    if ((v.match(/treba proveriti|to be checked|need checking|needs checking/g) || []).length > 1) bad.push(`${l} ${k}: hedge twice`);
    if (/najmanje 3\?|at least 3\?/.test(v)) bad.push(`${l} ${k}: (najmanje 3?)`);
    if (/Feketi/.test(v)) bad.push(`${l} ${k}: Feketić`);
  }
  cassert.deepEqual(bad, []);
});

// ---- explanation blocks: word limits (sr and en), tables, required texts, paths and pictures of the working ones
import { words, LIMITS, parseEx, WHERE } from '../src/connect.js';
import { existsSync, readFileSync as rf, statSync } from 'node:fs';
ctest('every block of every connection stays within its word limit, in sr and en', () => {
  const bad = [];
  for (const [l, d] of CT) for (const c of CONNECTIONS) for (const [f, max] of Object.entries(LIMITS)) { const v = d[`cn.${c.id}.${f}`]; if (v && words(v) > max) bad.push(`${l} cn.${c.id}.${f}: ${words(v)} > ${max}`); }
  cassert.deepEqual(bad, []);
});
ctest('the example tables: header + at most 3 rows × 5 columns, cells at most 3 words, same shape in sr and en; only the agreed items have one', () => {
  const bad = [], have = [];
  for (const c of CONNECTIONS) {
    const s = parseEx(srConn[`cn.${c.id}.ex`]), e = parseEx(enConn[`cn.${c.id}.ex`]); if (!s && !e) continue; have.push(c.id);
    if (!s || !e) { bad.push(`${c.id}: only one language`); continue; }
    for (const [l, x] of [['sr', s], ['en', e]]) { if (x.rows.length > 3 || x.head.length > 5) bad.push(`${c.id} ${l}: too big`); for (const r of [x.head, ...x.rows]) { if (r.length !== x.head.length) bad.push(`${c.id} ${l}: ragged`); for (const cell of r) if (words(cell) > 3) bad.push(`${c.id} ${l}: “${cell}” > 3 words`); } }
    if (s.rows.length !== e.rows.length || s.head.length !== e.head.length) bad.push(`${c.id}: sr/en shape differs`);
  }
  cassert.deepEqual(bad, []); cassert.deepEqual(have.sort(), ['bank', 'consent', 'etur', 'eturista', 'ips', 'mup', 'nar', 'osig', 'papers', 'prog', 'xls'].sort());
});
ctest('working connections have a path text and an address to open; the others do not', () => {
  for (const c of CONNECTIONS) { const on = c.tier === 'on'; for (const [l, d] of CT) cassert.equal(!!d[`cn.${c.id}.path`], on, `${l} path ${c.id}`); cassert.equal(!!WHERE[c.id], on, `WHERE ${c.id}`); if (on) cassert.match(WHERE[c.id], /^#\//); }
});
ctest('no explanation text shows a guess, jargon or a license name', () => {
  const bad = [];
  for (const [l, d] of CT) for (const [k, v] of Object.entries(d)) if (/^cn\./.test(k) && /treba proveriti|to be checked|need checking|CC BY|ODbL|Nominatim|OpenFreeMap|Apps Script|trajni ključ|osetljiv[ao] ovlašć|bezbednosnu procenu/i.test(v) && !/cn\.gmail\./.test(k)) bad.push(`${l} ${k}`);
  cassert.deepEqual(bad, []);
});
ctest('every working connection has its pictures (light and dark, sr and en), 472 px JPEGs of a sensible size', () => {
  const bad = [];
  for (const c of CONNECTIONS.filter((x) => x.tier === 'on')) for (const l of ['sr', 'en']) for (const th of ['l', 'd']) { const f = `img/explain/${c.id}-${th}-${l}.jpg`; if (!existsSync(f)) bad.push(`missing ${f}`); else { const n = statSync(f).size; if (n < 1500 || n > 60000) bad.push(`${f}: ${n} bytes`); } }
  cassert.deepEqual(bad, []);
});

// ---- "Preuzmi primer": every working card that names a document has a real sample made from the sample plan
import { SAMPLE_FILES, DOC_CARDS } from '../src/connect.js';
import { SAMPLES } from '../scripts/connect-samples.mjs';
ctest('every working card that names a document offers a sample, the generator makes exactly those files, and they are real, fictional files', () => {
  cassert.deepEqual(Object.keys(SAMPLE_FILES).sort(), [...DOC_CARDS].sort());
  for (const id of DOC_CARDS) cassert.deepEqual(SAMPLE_FILES[id].map((x) => x[0]), SAMPLES[id].map((x) => x.file), id);
  const bad = [];
  for (const [id, list] of Object.entries(SAMPLE_FILES)) for (const [f, label] of list) {
    const p = `img/explain/samples/${f}`; if (!existsSync(p)) { bad.push('missing ' + p); continue; }
    const buf = rf(p); if (buf.length < 200 || buf.length > 200000) bad.push(`${p}: ${buf.length} bytes`);
    if (f.endsWith('.pdf')) { const t = buf.toString('latin1'); if (!t.startsWith('%PDF-') || (t.match(/\/Type\s*\/Page[^s]/g) || []).length < 1) bad.push(p + ': not a pdf with pages'); }
    else if (f.endsWith('.xlsx')) { const head = buf.subarray(0, 4).toString('latin1'), names = buf.toString('latin1'); if (head !== 'PK\u0003\u0004' || !names.includes('xl/workbook.xml') || !names.includes('xl/worksheets/sheet1.xml')) bad.push(p + ': not an xlsx'); }
    else { const txt = buf.toString('utf8'); if (!/;/.test(txt) || txt.split('\n').length < 2) bad.push(p + ': not a csv'); if (/\d{11,}/.test(txt)) bad.push(p + ': a long number'); }
    if (!srConn[label] || !enConn[label]) bad.push('label ' + label);
  }
  cassert.deepEqual(bad, []);
});

import { factRows, PRE_GO } from '../src/connect.js';
ctest('fact rows: "Šta treba" only for a real requirement — no card renders a row that says Ništa / Nothing; a built-in feature shows "Pre ovoga"', () => {
  cassert.deepEqual(factRows({ needs: 'none', k: '', pre: '', d: 'x' }), { need: false, beforeText: '', where: true, needNote: '' });
  cassert.equal(factRows({ needs: 'none', k: 'Putnici raspoređeni po sobama.', d: '' }).need, false);
  cassert.equal(factRows({ needs: 'none', k: 'Putnici raspoređeni po sobama.', d: '' }).beforeText, 'Putnici raspoređeni po sobama.');
  cassert.equal(factRows({ needs: 'none', k: 'old', pre: 'explicit pre', d: '' }).beforeText, 'explicit pre');
  cassert.equal(factRows({ needs: 'key', k: 'Napraviš ga u AI Studio.', d: '' }).need, true);
  cassert.equal(factRows({ needs: 'key', k: 'note', d: '' }).beforeText, '');
  const bad = [];
  for (const [l, d] of CT) for (const c of CONNECTIONS) { const r = factRows({ needs: c.needs, k: d[`cn.${c.id}.k`] || '', pre: d[`cn.${c.id}.pre`] || '', d: d[`cn.${c.id}.d`] || '' }); if (r.need && /^(Ništa|Nothing)\b/.test(d[`cn.need.${c.needs}`])) bad.push(`${l} ${c.id}: need row says nothing`); if (/^(Ništa|Nothing)\b/i.test(r.beforeText) || /^(Ništa|Nothing)\b/i.test(r.needNote)) bad.push(`${l} ${c.id}`); }
  cassert.deepEqual(bad, []);
  for (const go of Object.values(PRE_GO)) cassert.match(go, /^#\//);
  for (const [l, d] of CT) cassert.ok(d['cn.hBefore'] && d['cn.hConsider'], l);
});

import { TEMPLATE_ROWS } from '../src/templaterows.js';
ctest('the import template rows: invented pupils with parents, 12 fields like the header, clearly fake phones, a PRIMER note on each row, no real-looking numbers', () => {
  const rows = TEMPLATE_ROWS.passengers; cassert.ok(rows.length >= 3);
  for (const r of rows) { cassert.equal(r.length, 12); cassert.match(r[7], /PRIMER/); cassert.match(r[10], /^060 000 0\d{3}$/); cassert.ok(Number(r[2]) >= 6 && Number(r[2]) <= 16, 'pupils'); cassert.ok(r[9], 'a parent'); }
  cassert.doesNotMatch(JSON.stringify(rows), /Zvezdara|Penzioner|\+381|\d{9,}/);
});

ctest('example tables show clearly fake phone numbers (060 000 0xxx) and a dummy account', () => {
  for (const [l, d] of CT) for (const [k, v] of Object.entries(d)) if (/\.ex$/.test(k)) { cassert.doesNotMatch(v, /\b0[6]\d \d{3} \d{4}\b(?<!060 000 \d{4})/, `${l} ${k}`); cassert.doesNotMatch(v, /\b265-\d{7}-\d{2}\b/, `${l} ${k}: a real-looking account`); }
});
