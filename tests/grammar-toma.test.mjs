// Serbian: TOMA is declined like the name Toma ("u TOMU", "Nazad u TOMU", "Instaliraj TOMU", "noviju verziju TOME", "u TOMI", "iz TOME") — never "u TOMA", "TOMA-u", "TOMA-i".
// The app itself stays feminine ("TOMA je instalirana"); the Reci Tomi persona is a different word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const srText = () => {
  const out = [];
  const main = readFileSync('src/i18n.js', 'utf8').split('\n'); const en = main.findIndex((l) => l.startsWith('const en = {'));
  out.push(['src/i18n.js', main.slice(0, en).join('\n')]);
  for (const f of readdirSync('src').filter((x) => /^i18n-.*\.sr\.js$/.test(x))) out.push([`src/${f}`, readFileSync(`src/${f}`, 'utf8')]);
  return out;
};
const BAD = [
  [/\bu TOMA\b(?![-\w/–])/, '"u TOMA" → "u TOMU" (to) / "u TOMI" (in)'],
  [/\bTOMA-(u|i|e|om)\b/, '"TOMA-u / TOMA-i / TOMA-e" → TOMI / TOMI / TOME'],
  [/\b(Instaliraj|Podeli|Ažuriraj|Isprobaj|Otvori) TOMA\b(?![-\w/])/, 'the verb takes "TOMU"'],
  [/\bverziju TOMA\b(?![-\w/])/, '"verziju TOME"'],
  [/\biz TOMA\b(?![-\w/])/, '"iz TOME"'],
  [/\b(na|za|sa|od|do|kroz|bez|protiv|ka|prema|uz|kod|preko|po|pre|posle|pored|oko|nakon) TOMA\b(?![-\w/])/i, 'a preposition takes TOME / TOMU / TOMI, never TOMA'],
  [/\b(razgledaš|razgledaj|otvaraš|instaliraš|deliš|pokreni|pokrećeš|koristiš|koristi|isprobaš|zaboravi|nadogradi|izbaci|povežeš|povežite) TOMA\b(?![-\w/])/i, 'a verb that takes an object needs "TOMU"'],
  [/\b(svom|ovom|tom|mom|tvom) TOM[AIU]\b/, 'the app is feminine: "u svojoj TOMI", not "u svom TOMI"'],
];
test('no sr string uses TOMA in the wrong case', () => {
  const bad = [];
  for (const [f, txt] of srText()) txt.split('\n').forEach((line, i) => { for (const [re, why] of BAD) { const m = re.exec(line); if (m) bad.push(`${f}:${i + 1}: “${line.slice(Math.max(0, m.index - 25), m.index + 35).trim()}” — ${why}`); } });
  assert.deepEqual(bad, []);
});
test('the feminine app and the Reci Tomi persona are left alone', () => {
  const all = srText().map((x) => x[1]).join('\n');
  assert.match(all, /TOMA je instalirana/);
  assert.match(all, /Reci Tomi/);
});

test('the static HTML pages (privacy, viewer, index) never use TOMA in the wrong Serbian case, inline scripts included', () => {
  const bad = [];
  for (const f of ['privacy.html', 'v.html', 'index.html']) readFileSync(f, 'utf8').split('\n').forEach((line, i) => { for (const [re, why] of BAD) { const m = re.exec(line); if (m) bad.push(`${f}:${i + 1}: “${line.slice(Math.max(0, m.index - 25), m.index + 35).trim()}” — ${why}`); } });
  assert.deepEqual(bad, []);
});
