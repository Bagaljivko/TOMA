// Povezivanja — danas i sutra: every item has a tier and a direction, every text exists in sr + en, and the screen never claims "no server" (sign-in uses a helper).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONNECTIONS, TIERS, DIRS, KEYS, byTier } from '../src/connect.js';
import { DICTS } from '../src/i18n.js';

test('every connection has a tier, a direction, a need and unique id', () => {
  assert.equal(new Set(CONNECTIONS.map((c) => c.id)).size, CONNECTIONS.length);
  for (const c of CONNECTIONS) { assert.ok(TIERS.includes(c.tier), c.id + ' tier'); assert.ok(DIRS.includes(c.dir), c.id + ' dir'); assert.ok(['none', 'key', 'acct'].includes(c.needs), c.id + ' needs'); assert.ok(c.icon, c.id + ' icon'); }
});
test('every connection has its five texts in Serbian and English', () => {
  for (const lang of ['sr', 'en']) for (const c of CONNECTIONS) for (const k of KEYS) assert.ok(DICTS[lang][`cn.${c.id}.${k}`], `${lang} cn.${c.id}.${k}`);
});
test('the agreed items sit in the agreed tiers (review corrections)', () => {
  const ids = (tier) => byTier(tier).map((c) => c.id);
  for (const id of ['login', 'wiki', 'nav', 'etur', 'forms', 'cal', 'msg', 'gem', 'wx', 'osm', 'drive', 'xls', 'mail']) assert.ok(ids('on').includes(id), id + ' works today');
  assert.deepEqual(ids('wait'), ['gmail']);
  for (const id of ['auto', 'bank', 'ips', 'book', 'eturd', 'fly']) assert.ok(ids('idea').includes(id), id + ' is an idea');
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
