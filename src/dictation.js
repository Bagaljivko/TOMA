// MI.4 (b) — dictation with the browser's own speech recognition (Web Speech API). TOMA never records or stores audio: the browser sends
// the sound to its vendor's recognition service (Chrome: Google, Edge: Microsoft, Safari: Apple — Firefox has none), and only TEXT comes back.
// Everything that can go wrong is handled so a wrong transcript cannot do harm: the text is shown live and stays editable, Cyrillic is made
// Latin, numbers / times / "pola tri" are listed for the planner to check, and nothing is done with the text until the planner confirms.
// The speech engine is injectable (tests use a fake — a browser test cannot use a real microphone). Pure parts are unit-tested.
import { toLatin } from './translit.js';

export const MAX_DICTATION_MS = 5 * 60 * 1000; // a call summary is 30 s – 3 min
export const DICT_LANGS = [['sr-RS', 'Srpski'], ['hr-HR', 'Hrvatski'], ['en-US', 'English']]; // Serbian first; Croatian is the fallback when sr-RS is weak on a device

/** The recognition constructor of this browser, or null (Firefox, old browsers). */
export const speechCtor = (win = globalThis) => win.SpeechRecognition || win.webkitSpeechRecognition || null;

/** Who receives the audio, for the notice: 'google' | 'microsoft' | 'apple' | 'unknown' (from the user agent; the notice names it). */
export function audioRecipient(ua = globalThis.navigator?.userAgent || '') {
  if (/Edg\//.test(ua)) return 'microsoft';
  if (/Chrome\/|Chromium\/|CriOS\/|SamsungBrowser\//.test(ua)) return 'google';
  if (/Safari\//.test(ua) && /Version\//.test(ua)) return 'apple';
  return 'unknown';
}

/** Add a finished piece of speech to the text: one space between, a capital never forced (the engine decides). */
export const appendSpoken = (text, piece) => {
  const p = toLatin(String(piece || '')).replace(/\s+/g, ' ').trim();
  if (!p) return text;
  return text && !/\s$/.test(text) ? `${text} ${p}` : text + p;
};

const HALF = { jedan: 12, jedne: 12, dva: 1, dve: 1, dvije: 1, tri: 2, 'četiri': 3, cetiri: 3, pet: 4, 'šest': 5, sest: 5, sedam: 6, osam: 7, devet: 8, deset: 9, jedanaest: 10, dvanaest: 11 };
/** "pola tri" is 2:30 (half WAY to three), not 3:30 — the classic Serbian trap. → '2:30' or '' when the number is not clear. */
export function polaToTime(word) {
  const w = String(word).toLowerCase(), n = /^\d{1,2}$/.test(w) ? Number(w) : HALF[w];
  if (!n && n !== 0) return '';
  const h = /^\d/.test(w) ? ((n + 10) % 12) + 1 : n;
  return `${h}:30`;
}

const NUMWORD = '(?:nula|jedan|jedna|jedno|dva|dve|dvije|tri|četiri|cetiri|pet|šest|sest|sedam|osam|devet|deset|jedanaest|dvanaest|trinaest|četrnaest|petnaest|šesnaest|sedamnaest|osamnaest|devetnaest|dvadeset|trideset|četrdeset|pedeset|šezdeset|sedamdeset|osamdeset|devedeset|sto|stotinu|dvesta|dve stotine|trista|četristo|petsto|šeststo|sedamsto|osamsto|devetsto|hiljadu|hiljade|hiljada|tisuću|tisuća)';
const DAYS = '(?:ponedeljka?|utork[au]|sredu?|srede|četvrtk[au]|petk[au]|subot[au]|nedelj[uie]|danas|sutra|prekosutra|kraja meseca|sledeće nedelje)';
/**
 * Numbers, times, amounts, dates and "pola X" found in a text, for the "proveri" chips: [{ kind, text, note? }]. They are shown, never changed.
 * A speech engine may return "15:30", "petnaest i trideset", "12.000" or "dvanaest hiljada" — all are listed so the planner reads each one.
 */
export function flagsIn(text) {
  const out = [], seen = new Set(), s = String(text || '');
  const add = (kind, t, note = '') => { const k = `${kind}|${t.toLowerCase()}`; if (!seen.has(k) && out.length < 24) { seen.add(k); out.push({ kind, text: t, ...(note ? { note } : {}) }); } };
  for (const m of s.matchAll(new RegExp(`\\bpola\\s+(\\d{1,2}|${Object.keys(HALF).join('|')})\\b`, 'gi'))) add('pola', m[0], polaToTime(m[1]));
  for (const m of s.matchAll(/\d[\d.,:]*\d(?:\s?(?:din(?:ara)?|rsd|evra|eur|€|%|odsto|km|kg))?|\d(?:\s?(?:din(?:ara)?|rsd|evra|eur|€|%|odsto|km|kg))?/gi)) add(/din|rsd|evra|eur|€/i.test(m[0]) ? 'money' : /:/.test(m[0]) ? 'time' : 'number', m[0].trim());
  for (const m of s.matchAll(new RegExp(`\\b${NUMWORD}(?:\\s+(?:i\\s+)?${NUMWORD})*(?:\\s+(?:din(?:ara)?|evra|eur|odsto|učenika|dece|putnika|nastavnika))?\\b`, 'gi'))) add('number', m[0].trim());
  for (const m of s.matchAll(new RegExp(`\\b(?:do|u|na|od)\\s+${DAYS}\\b|\\b${DAYS}\\b|\\b\\d{1,2}\\.\\s?\\d{1,2}\\.(?:\\s?\\d{2,4}\\.?)?`, 'gi'))) add('date', m[0].trim());
  return out;
}

/**
 * A dictation session. Chrome ends recognition after a pause, so it is restarted until the planner stops it (or MAX_DICTATION_MS).
 * onInterim(text) — the words being recognised right now (shown greyed, not yet part of the text); onFinal(text) — a finished piece, Latin;
 * onState('idle' | 'listening') ; onError(code) — 'denied' | 'nomic' | 'network' | 'lang' | 'failed' | 'max'.
 */
export function createDictation({ ctor = speechCtor(), lang = 'sr-RS', onInterim = () => {}, onFinal = () => {}, onState = () => {}, onError = () => {}, maxMs = MAX_DICTATION_MS, now = () => Date.now() } = {}) {
  if (!ctor) return null;
  let rec = null, wanted = false, startedAt = 0, quick = 0, state = 'idle';
  const set = (st) => { if (st !== state) { state = st; onState(st); } };
  const stopAll = (code) => { wanted = false; try { rec?.stop(); } catch { /* already stopped */ } set('idle'); onInterim(''); if (code) onError(code); };
  function begin() {
    rec = new ctor();
    rec.lang = lang; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
    rec.onstart = () => set('listening');
    rec.onresult = (e) => {
      quick = 0; // a result means it works: reset the restart-loop guard
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i], text = r[0]?.transcript || '';
        if (r.isFinal) onFinal(toLatin(text).replace(/\s+/g, ' ').trim()); else interim += text;
      }
      onInterim(toLatin(interim).trim());
    };
    rec.onerror = (e) => {
      const c = e?.error;
      if (c === 'not-allowed' || c === 'service-not-allowed') return stopAll('denied');
      if (c === 'audio-capture') return stopAll('nomic');
      if (c === 'language-not-supported') return stopAll('lang');
      if (c === 'network') return stopAll('network');
      if (c === 'aborted' || c === 'no-speech') return; // silence: onend restarts
      stopAll('failed');
    };
    rec.onend = () => {
      onInterim('');
      if (!wanted) return set('idle');
      if (now() - startedAt > maxMs) return stopAll('max');
      if (++quick > 8) return stopAll('failed'); // ends again and again at once → something is wrong; do not loop
      setTimeout(() => { if (wanted) { try { begin(); } catch { stopAll('failed'); } } }, 250);
    };
    rec.start();
  }
  return {
    get state() { return state; },
    start() { if (wanted) return; wanted = true; startedAt = now(); quick = 0; try { begin(); } catch { stopAll('failed'); } },
    stop() { stopAll(); },
    abort() { wanted = false; try { rec?.abort ? rec.abort() : rec?.stop(); } catch { /* ignore */ } set('idle'); onInterim(''); },
  };
}
