// Health decision 2026-12-01 (the user's own "ok" to change the locked consent text): the rep is no longer told "don't mention children or health"; the privacy page says call notes may hold important remarks shared with the team through Drive.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DICTS } from '../src/i18n.js';

test('the rep guidance and the consent no longer forbid health or children in notes and speech (sr + en)', () => {
  for (const lang of ['sr', 'en']) {
    const d = DICTS[lang];
    assert.doesNotMatch(d['nt.callHint'], /zdravstven|health/i, lang + ' nt.callHint');
    assert.doesNotMatch(d['gc.b4'], /zdravlje dece|children's health/i, lang + ' gc.b4');
    const consent = Object.entries(d).filter(([k, v]) => /^nt\./.test(k) && /(odgovoran|responsible for what you type)/i.test(v));
    assert.ok(consent.length >= 1, lang + ' summary consent found');
    for (const [k, v] of consent) assert.doesNotMatch(v, /podataka o deci|zdravstvenih|children's data|health data/i, lang + ' ' + k);
  }
});
test('privacy.html says that call notes may hold important remarks (allergies, diet) shared with the team through Drive (sr + en); the consent version is unchanged', () => {
  const html = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');
  assert.match(html, /Beleške o pozivima mogu sadržati važne napomene \(npr\. alergije, ishrana\); dele se sa timom preko Drive-a\./);
  assert.match(html, /Call notes may contain important remarks \(e\.g\. allergies, diet\); they are shared with the team through Drive\./);
  assert.doesNotMatch(html, /do not speak about children or health|ne govori o deci ni o zdravlju/);
  assert.match(readFileSync(new URL('../src/consent.js', import.meta.url), 'utf8'), /GEMINI_CONSENT_V = 4/);
});
