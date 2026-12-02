// Povezivanja — danas i sutra: every item has a tier and a direction, every text exists in sr + en, and the screen never claims "no server" (sign-in uses a helper).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONNECTIONS, TIERS, DIRS, KEYS, byTier } from '../src/connect.js';
import { DICTS } from '../src/i18n.js';

test('every connection has a tier, a direction, a need and unique id', () => {
  assert.equal(new Set(CONNECTIONS.map((c) => c.id)).size, CONNECTIONS.length);
  for (const c of CONNECTIONS) { assert.ok(TIERS.includes(c.tier), c.id + ' tier'); assert.ok(DIRS.includes(c.dir), c.id + ' dir'); assert.ok(['none', 'key', 'acct'].includes(c.needs), c.id + ' needs'); assert.ok(c.icon, c.id + ' icon'); }
});
test('every connection has its eight texts (name, sub, what, needs, where, practice, how it works now, where else) in Serbian and English', () => {
  for (const lang of ['sr', 'en']) for (const c of CONNECTIONS) for (const k of KEYS) assert.ok(DICTS[lang][`cn.${c.id}.${k}`], `${lang} cn.${c.id}.${k}`);
});
test('the agreed items sit in the agreed tiers (review corrections)', () => {
  const ids = (tier) => byTier(tier).map((c) => c.id);
  assert.deepEqual(ids('on'), ['drive', 'login', 'xls', 'forms', 'gem', 'link', 'osm', 'wiki', 'wx', 'etur', 'cal', 'msg', 'mail', 'nav'], 'Radi danas: 14');
  assert.deepEqual(ids('wait'), ['live', 'file', 'ips', 'mup'], 'Na čekanju: 4');
  assert.deepEqual(ids('idea'), ['gmail', 'auto', 'bank', 'book', 'nar', 'prog', 'osig', 'fly'], 'Ideje: 8 (no "eturd")');
  assert.deepEqual(KEYS, ['n', 's', 'w', 'k', 'd', 'p', 'h', 'g']);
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
  assert.match(DICTS.sr['cn.osm.d'], /OpenFreeMap © OpenMapTiles © OpenStreetMap \(ODbL\)/);
  assert.match(DICTS.sr['cn.wx.d'], /CC BY 4\.0/);
  assert.match(DICTS.sr['cn.cal.d'], /TOMA ništa ne šalje — otvara tvoj kalendar.*Google i Outlook/); assert.match(DICTS.sr['cn.wiki.d'], /Naziv i grad hotela/); assert.match(DICTS.sr['cn.nav.d'], /sve stanice rute/); assert.match(DICTS.sr['cn.msg.d'], /TOMA ništa ne šalje — otvara/);
  assert.match(DICTS.sr['cn.gem.w'], /fotografije, PDF-ove i nalepljene spiskove/); assert.match(DICTS.sr['cn.gem.d'], /Samo delovi koje pošalješ/);
});

test('Povezivanja tells the truth (agency expert check of v0.66.0): who sees the forecast and the calendar buttons, who registers guests, what a key is, what is exported, what navigation opens', () => {
  const sr = DICTS.sr, en = DICTS.en;
  assert.ok(!/u planu/.test(sr['cn.wx.w']) && /roditelje/.test(sr['cn.wx.w']), 'the forecast is on the parents’ page only');
  assert.ok(!/^Polazak i povratak ubaciš/.test(sr['cn.cal.w']) && /roditelji i vozač/i.test(sr['cn.cal.w']), 'the calendar buttons are for parents and the driver');
  assert.ok(!/njihova|njenu/.test(sr['cn.cal.d']), 'no awkward "njihova veb strana … njenu adresu"');
  assert.ok(!/ti radiš sam/.test(sr['cn.etur.w']) && /hotel/.test(sr['cn.etur.w']) && /bez broja dokumenta/.test(sr['cn.etur.w']), 'the hotel registers guests; the list has no document number');
  assert.ok(!/\(besplatan,/.test(sr['cn.gem.k']) && /plać/.test(sr['cn.gem.k']), 'the key is not just "free"');
  assert.ok(/govor/.test(sr['cn.gem.d']) && /besplatnom ključu/.test(sr['cn.gem.d']) && /Drive/.test(sr['cn.gem.d']), 'speech goes to Gemini and is kept in Drive; a free key lets Google use it');
  assert.ok(!/uplate izvezi/.test(sr['cn.xls.w']) && /zbirove uplata/.test(sr['cn.xls.w']), 'payments: totals only');
  assert.ok(/Google Maps/.test(sr['cn.nav.d']) && /9 stanica/.test(sr['cn.nav.d']) && /sve stanice rute/.test(sr['cn.nav.d']), 'the full route only in Google Maps, 9 stops');
  assert.ok(!/mesta/.test(sr['cn.wiki.s']) && !/mesta/.test(sr['cn.wiki.w']), 'photos are looked up for hotels only');
  assert.ok(/pregledač/.test(sr['cn.foot']) && /nema svoju bazu .*Google-u, MET Norway-u, OpenStreetMap-u.*Wikimedia.*Microsoftu/.test(sr['cn.foot']), 'the footer names the browser’s speech recognition');
  assert.ok(/roditelje/.test(sr['cn.drive.w']) && /vodiča/.test(sr['cn.drive.w']), 'Drive also holds the parents’ page and the guide’s list');
  assert.ok(!/prodavac/.test(sr['cn.login.w']) && /Gmail/.test(sr['cn.gmail.n']));
  for (const k of ['cn.wx.w', 'cn.cal.w', 'cn.etur.w', 'cn.gem.d', 'cn.xls.w', 'cn.nav.d', 'cn.wiki.s', 'cn.foot', 'cn.drive.w']) assert.ok(en[k] && en[k] !== sr[k], 'en ' + k);
  assert.ok(!/in the plan and on/.test(en['cn.wx.w']) && /registers the guests/.test(en['cn.etur.w']) && /Google Maps/.test(en['cn.nav.d']) && !/hotels and places/.test(en['cn.wiki.w']));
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
