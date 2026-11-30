// MI.4 (b) — dictation with the browser's speech recognition, driven by a FAKE engine (a browser test cannot use a real microphone).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDictation, flagsIn, polaToTime, appendSpoken, audioRecipient, speechCtor, MAX_DICTATION_MS } from '../src/dictation.js';

function fake() {
  const all = [];
  class SR { constructor() { all.push(this); this.started = 0; } start() { this.started = 1; setTimeout(() => this.onstart?.(), 0); } stop() { setTimeout(() => this.onend?.(), 0); } abort() { this.aborted = true; this.onend?.(); }
    say(parts) { const results = parts.map(([text, isFinal]) => Object.assign([{ transcript: text }], { isFinal })); this.onresult({ resultIndex: 0, results }); } }
  return { SR, all };
}
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

test('final text is Latin, interim text is shown but not final; the state goes listening → idle on stop', async () => {
  const { SR, all } = fake(), fin = [], inter = [], st = [];
  const d = createDictation({ ctor: SR, lang: 'sr-RS', onFinal: (x) => fin.push(x), onInterim: (x) => inter.push(x), onState: (x) => st.push(x) });
  d.start(); await tick();
  assert.equal(all[0].lang, 'sr-RS'); assert.ok(all[0].continuous && all[0].interimResults);
  all[0].say([['Разговарао сам са директорком', true], ['шаљем понуду', false]]);
  assert.deepEqual(fin, ['Razgovarao sam sa direktorkom']); assert.equal(inter.at(-1), 'šaljem ponudu');
  d.stop(); await tick();
  assert.deepEqual(st, ['listening', 'idle']);
});

test('Chrome ends recognition after a pause: it restarts while the planner has not stopped it, and not after', async () => {
  const { SR, all } = fake(), d = createDictation({ ctor: SR });
  d.start(); await tick();
  all[0].onend(); await tick(300);
  assert.equal(all.length, 2, 'a second session started by itself');
  d.stop(); await tick(); all[1].onend?.(); await tick(300);
  assert.equal(all.length, 2, 'no restart after stop');
});

test('errors stop it with a reason (no loop): denied, no microphone, network, language; silence is ignored; endless instant ends give up', async () => {
  for (const [err, code] of [['not-allowed', 'denied'], ['service-not-allowed', 'denied'], ['audio-capture', 'nomic'], ['network', 'network'], ['language-not-supported', 'lang']]) {
    const { SR, all } = fake(); let got = null;
    const d = createDictation({ ctor: SR, onError: (c) => { got = c; } }); d.start(); await tick();
    all[0].onerror({ error: err }); await tick(300);
    assert.equal(got, code, err); assert.equal(d.state, 'idle'); assert.equal(all.length, 1);
  }
  { const { SR, all } = fake(); let got = null; const d = createDictation({ ctor: SR, onError: (c) => { got = c; } }); d.start(); await tick(); all[0].onerror({ error: 'no-speech' }); await tick(); assert.equal(got, null); d.stop(); }
  { const { SR, all } = fake(); let got = null; const d = createDictation({ ctor: SR, onError: (c) => { got = c; } }); d.start();
    for (let i = 0; i < 12 && !got; i++) { await tick(); all.at(-1).onend?.(); await tick(270); }
    assert.equal(got, 'failed'); assert.ok(all.length <= 10); }
});

test('the 5-minute cap stops it; abort releases the engine; no engine → null', async () => {
  const { SR, all } = fake(); let t = 0, got = null;
  const d = createDictation({ ctor: SR, now: () => t, maxMs: 1000, onError: (c) => { got = c; } }); d.start(); await tick();
  t = 5000; all[0].onend(); await tick(300);
  assert.equal(got, 'max'); assert.equal(MAX_DICTATION_MS, 300000);
  const f2 = fake(), d2 = createDictation({ ctor: f2.SR }); d2.start(); await tick(); d2.abort(); assert.ok(f2.all[0].aborted && d2.state === 'idle');
  assert.equal(createDictation({ ctor: null }), null); assert.equal(speechCtor({}), null);
});

test('"pola tri" is 2:30, not 3:30 — and every number, time, amount, date and "pola X" is listed for the planner to check', () => {
  assert.equal(polaToTime('tri'), '2:30'); assert.equal(polaToTime('jedan'), '12:30'); assert.equal(polaToTime('3'), '2:30'); assert.equal(polaToTime('1'), '12:30'); assert.equal(polaToTime('xyz'), '');
  const f = flagsIn('Sastanak u pola tri, cena 12.000 dinara, avans dvanaest hiljada dinara, polazak u 15:30, do petka, 120 učenika, 5.12.');
  const has = (kind, text) => f.some((x) => x.kind === kind && x.text.toLowerCase().includes(text));
  assert.ok(f.find((x) => x.kind === 'pola' && x.note === '2:30'), 'pola tri → 2:30 shown');
  assert.ok(has('money', '12.000') && has('number', 'dvanaest hiljada') && has('time', '15:30') && has('date', 'do petka') && has('number', '120') && has('date', '5.12.'), JSON.stringify(f));
  assert.deepEqual(flagsIn('Nema nikakvih brojeva ovde.'), []);
  assert.ok(flagsIn('1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30').length <= 24, 'capped');
});

test('spoken pieces are joined with one space, Latin, nothing invented; the notice names who receives the audio', () => {
  assert.equal(appendSpoken('', ' Zdravo  svete '), 'Zdravo svete'); assert.equal(appendSpoken('Prvo.', 'Drugo'), 'Prvo. Drugo'); assert.equal(appendSpoken('Red\n', 'Dva'), 'Red\nDva'); assert.equal(appendSpoken('x', '   '), 'x'); assert.equal(appendSpoken('', 'Београд'), 'Beograd');
  const ua = {
    chromeAndroid: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36', edge: 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0',
    safari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0' };
  assert.deepEqual([audioRecipient(ua.chromeAndroid), audioRecipient(ua.edge), audioRecipient(ua.safari), audioRecipient(ua.firefox)], ['google', 'microsoft', 'apple', 'unknown']);
});
