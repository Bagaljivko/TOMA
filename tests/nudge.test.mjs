// MI.5 — the short chat nudge: text, handoff per platform, same-day offer, quiet hours, the three steps (user decisions 2026-12-01).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nudgeText, askEmailText, nudgeHandoff, handoffMode, offerValid, quietHint, nudgeState, NUDGE_CHANNELS } from '../src/nudge.js';

const P = { name: 'Ana Marković', signer: 'Ilija', agency: 'Agencija X' };
test('the nudge (wording by the agency expert): neutral "Poštovani,", points to the e-mail and asks for a written confirmation, no "danas", spam hint, closing only with a signer, no call details', () => {
  const t = nudgeText(P);
  assert.equal(t, 'Poštovani, hvala Vam na razgovoru. Na Vašu e-mail adresu poslat je pregled svega što smo dogovorili. Molim Vas da ga pročitate i odgovorite kratkom potvrdom. Ako poruke nema u prijemnom sandučetu, proverite spam (neželjenu poštu).\nPozdrav, Ilija');
  assert.ok(!/Agencija X|Srdačan/.test(t), 'no agency, no "Srdačan pozdrav"'); assert.ok(nudgeText({ ...P, signer: 'Ilija Petrović' }).endsWith('\nPozdrav, Ilija'), 'first name only');
  assert.ok(nudgeText({ ...P, lang: 'en' }).endsWith('\nRegards, Ilija'));
  assert.ok(t.length < 420, 'short: ' + t.length); assert.doesNotMatch(t, /\d|€|evra|dec[aeu]|alerg|zdravl|cen[aeu]|ponud|danas/i, 'no number, price, child, health word or "today"');
  assert.equal(nudgeText({}), 'Poštovani, hvala Vam na razgovoru. Na Vašu e-mail adresu poslat je pregled svega što smo dogovorili. Molim Vas da ga pročitate i odgovorite kratkom potvrdom. Ako poruke nema u prijemnom sandučetu, proverite spam (neželjenu poštu).\nPozdrav,', 'no signer: just "Pozdrav,"');
  assert.match(nudgeText({ ...P, lang: 'en' }), /^Dear Sir or Madam, thank you for our conversation\./); assert.doesNotMatch(t, /mejl|gospođ|gospodin/i);
});
test('the message that asks for the e-mail address', () => {
  assert.equal(askEmailText(P), 'Poštovani, hvala Vam na razgovoru. Molim Vas da mi pošaljete Vašu e-mail adresu, kako bismo Vam poslali pisanu potvrdu svega što smo dogovorili.\nPozdrav, Ilija');
  assert.doesNotMatch(askEmailText({}), /Srdačan|Ilija/); assert.ok(askEmailText({}).endsWith('\nPozdrav,'));
});
test('handoff: Viber opens HER chat with the draft (Android), WhatsApp wa.me/<n>?text=, SMS sms:<n>?&body= (works on iPhone and Android); no phone → Viber forward / wa.me/?text= / sms:?&body=', () => {
  const t = 'Poštovani, hvala Vam. Šaljem e-mail & čekam odgovor.', q = encodeURIComponent(t), ph = '064 123 4567';
  assert.deepEqual(nudgeHandoff('viber', t, ph, 'android'), { url: `viber://chat?number=${encodeURIComponent('+381641234567')}&draft=${q}`, copy: false });
  assert.deepEqual(nudgeHandoff('whatsapp', t, ph, 'android'), { url: `https://wa.me/381641234567?text=${q}`, copy: false });
  assert.deepEqual(nudgeHandoff('sms', t, ph, 'android'), { url: `sms:+381641234567?&body=${q}`, copy: false });
  assert.equal(nudgeHandoff('sms', t, ph, 'ios').url, `sms:+381641234567?&body=${q}`, 'the same form works on iPhone');
  assert.deepEqual(nudgeHandoff('viber', t, ph, 'ios'), { url: `viber://chat?number=${encodeURIComponent('+381641234567')}`, copy: true }, 'iPhone Viber: the draft is unreliable — copy the text, open the chat');
  assert.equal(nudgeHandoff('viber', t, '', 'android').url, `viber://forward?text=${q}`); assert.equal(nudgeHandoff('whatsapp', t, '', 'ios').url, `https://wa.me/?text=${q}`); assert.equal(nudgeHandoff('sms', t, 'x', 'android').url, `sms:?&body=${q}`);
  assert.deepEqual(NUDGE_CHANNELS, ['viber', 'whatsapp', 'sms']); assert.equal(handoffMode('desktop'), 'share'); assert.equal(handoffMode('android'), 'app'); assert.equal(handoffMode('ios'), 'app');
});
test('the offer lasts until local midnight', () => {
  const at = new Date(2026, 11, 1, 18, 30).getTime();
  assert.equal(offerValid(at, new Date(2026, 11, 1, 23, 59).getTime()), true); assert.equal(offerValid(at, new Date(2026, 11, 2, 0, 1).getTime()), false); assert.equal(offerValid(0, at), false);
});
test('quiet hours: a soft hint before 08:00, from 20:00 and on Sundays; never otherwise', () => {
  const d = (h, day) => new Date(2026, 11, day, h, 0).getTime(); // 2026-12-01 is a Tuesday, 12-06 a Sunday
  assert.equal(quietHint(d(7, 1)), true); assert.equal(quietHint(d(8, 1)), false); assert.equal(quietHint(d(19, 1)), false); assert.equal(quietHint(d(20, 1)), true); assert.equal(quietHint(d(12, 6)), true); assert.equal(quietHint(d(12, 5)), false);
});
test('the three steps: e-mail → message → reply; no phone → no message; phone without e-mail → ask for it; a different day → no offer', () => {
  const now = new Date(2026, 11, 1, 19, 0).getTime(), sentAt = new Date(2026, 11, 1, 18, 0).getTime(), c = { email: 'a@b.rs', phone: '064 123 4567' };
  assert.deepEqual(nudgeState({}, c, now), { step: 'email', canNudge: false, askEmail: false });
  assert.deepEqual(nudgeState({}, { phone: '064 123 4567' }, now), { step: 'email', canNudge: false, askEmail: true }, 'a phone and no e-mail address');
  assert.deepEqual(nudgeState({}, { email: 'a@b.rs' }, now), { step: 'email', canNudge: false, askEmail: false }, 'no phone: no message button');
  assert.deepEqual(nudgeState({ sent: true, sentAt }, c, now), { step: 'message', canNudge: true, askEmail: false });
  assert.equal(nudgeState({ sent: true, sentAt }, { email: 'a@b.rs' }, now).canNudge, true, 'no phone: the nudge is still offered (the rep picks the chat in the app)');
  assert.equal(nudgeState({ sent: true, sentAt }, null, now).canNudge, true, 'no contact at all');
  assert.equal(nudgeState({ sent: true, sentAt }, c, new Date(2026, 11, 2, 9, 0).getTime()).canNudge, false, 'expired at midnight');
  assert.equal(nudgeState({ sent: true, sentAt, nudge: { ch: 'viber', at: now } }, c, now).step, 'reply');
  assert.equal(nudgeState({ sent: true, sentAt, nudge: { ch: 'viber', at: now }, replied: true }, c, now).step, 'done');
});

import { DICTS } from '../src/i18n.js';
test('wording (user): the card button says "E-mail", never "Otvori e-mail"; "E-mail nije ispravan." (masculine)', () => {
  assert.equal(DICTS.sr['rc.open'], 'E-mail'); assert.equal(DICTS.en['rc.open'], 'E-mail'); assert.equal(DICTS.sr['rc.c.badEmail'], 'E-mail nije ispravan.');
  for (const lang of ['sr', 'en']) for (const [k, v] of Object.entries(DICTS[lang])) assert.doesNotMatch(String(v), /Otvori e-mail|Open the e-mail/, lang + ' ' + k);
});

test('QA of MI.5: "Još ne" keeps the reply question open; only "Da" ends it', () => {
  const now = new Date(2026, 11, 1, 19, 0).getTime(), sentAt = now - 3600e3, c = { email: 'a@b.rs', phone: '064 123 4567' };
  assert.equal(nudgeState({ sent: true, sentAt, nudge: { ch: 'viber', at: now }, replied: 'no' }, c, now).step, 'reply'); assert.equal(nudgeState({ sent: true, sentAt, nudge: { ch: 'viber', at: now }, replied: true }, c, now).step, 'done');
});
test('QA of MI.5: Serbian says "otvoreno u Viberu / WhatsAppu / kao SMS" (locative per channel)', () => {
  assert.equal(DICTS.sr['mi5.opened.viber'], 'otvoreno u Viberu · {t}'); assert.equal(DICTS.sr['mi5.opened.whatsapp'], 'otvoreno u WhatsAppu · {t}'); assert.equal(DICTS.sr['mi5.opened.sms'], 'otvoreno kao SMS · {t}'); assert.equal(DICTS.sr['mi5.opened'], undefined);
});
