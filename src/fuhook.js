// FU.2 — the personal lines of the follow-up: a short TOPIC of the call ("ekskurziji na Zlatarsko jezero") and the ONE thing the client is asked to confirm ("da li je april ili maj").
// They open the e-mail and make the chat message friendlier. By the user's own request (2026-12-04) a chat message may now carry the topic and that one question — and nothing else.
// This is the guard that decides what may travel (the model's words are verified against the planner's own words first, in followup.parseCall — that proves they were SAID, not that they are
// harmless, so this deny-list is the real gate and is deliberately strict: a false rejection only means the generic text is used):
//   NEVER: a price or any number (no digit, no cardinal in words), a person's name (known travelers / contacts incl. short first names, two capitalised words), health / allergy / diet words
//          (stems, and every word of this call's own 'important' items), an e-mail address, a link, a phone / ID number, a non-Latin script.
// Pure: no store, no DOM. The same guard runs when the hook is stored on the take AND again when the chat text is built.
const fold = (x) => String(x ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj').replace(/\s+/g, ' ').trim();
const HEALTH = /(alerg|gluten|celijak|dijabet|diabet|laktoz|vegetarij|vegan|bolest|invalid|hendik|smetnj|asistent|kolic|epilep|astm|dijet|ishran|zdravst|operacij|trudn|terapij|lekov|lijek|hran|obrok|obroc|ne jede|ne sme|ne podnosi|posn|halal|kosher|orah|kikiriki|stomak|ne vidi|sluh|autiz|adhd|meso|svinjetin|mlecn|jaj|poseban|posebn)/;
const CARDINAL = /\b(nula|jedan|jedna|jedno|dva|dve|tri|cetiri|pet|sest|sedam|osam|devet|deset|jedanaest|dvanaest|trinaest|petnaest|dvadeset|trideset|cetrdeset|pedeset|sezdeset|sedamdeset|osamdeset|devedeset|sto|stotinu|stotine|stotina|hiljadu|hiljada|hiljade|milion|miliona)\b/;
const CONTACT = /\b(at|majmun|tacka|dot|jmbg|telefon|mejl|e-?mail|imejl|viber|whatsapp|vajber|sms)\b/;
const PRICEWORD = /\b(cen\w*|popust\w*|doplat\w*|avans\w*|rat[ae]|ukupn\w*|uplat\w*|racun\w*|faktur\w*|novac|novc\w*)\b/;
const CURRENCY = /\b(eur\w*|evr(?:a|o|i|u|ima|om)?|dinar\w*|rsd|usd|dolar\w*|kun(?:a|e|i))\b|€/;
const WORDS = (t) => String(t || '').match(/[\p{L}]+/gu) || [];
const PLACE_PREP = /^(u|na|iz|do|ka|prema|oko|preko|kroz|blizu)$/;
/** Two capitalised words side by side look like a person's name ("Marko Petrović", "Vuk Karadžić") — unless a place preposition stands before them ("u Sremske Karlovce", "na Zlatarsko jezero" has one capital only). */
const looksLikeName = (t) => { const w = String(t || '').split(/\s+/).map((x) => x.replace(/[^\p{L}]/gu, '')).filter(Boolean); for (let i = 1; i < w.length; i++) { const a = w[i - 1], b = w[i]; if (/^\p{Lu}\p{Ll}+$/u.test(a) && /^\p{Lu}\p{Ll}+$/u.test(b) && !(i >= 2 && PLACE_PREP.test(fold(w[i - 2])))) return true; } return false; };
const tokensOf = (names) => [...new Set((names || []).flatMap((n) => (typeof n === 'string' ? n : `${n?.firstName || ''} ${n?.lastName || ''} ${n?.name || ''}`).split(/\s+/).map(fold).filter((x) => x.length >= 3)))];
/** A word names someone: a token of 5+ letters by its first five letters ("Marka" ← "Marko"), a short one (Ana, Vuk, Ivo) as the whole word or with a case ending of up to 3 letters ("Anom"). */
const namesWord = (w, toks) => toks.some((t) => { if (t.length >= 5) return w.startsWith(t.slice(0, 5)); const stem = /[aeio]$/.test(t) ? t.slice(0, -1) : t; return w === t || (w.startsWith(stem) && w.length <= stem.length + 3); }); /* "Ana" → Anom / Anu / Ane, "Vuk" → Vuka / Vukom */

/** → the cleaned line when it may travel, '' when anything in it must not. names: strings or { firstName, lastName } of the people the planner knows (travelers, contacts).
 *  loose: only for the e-mail (not the chat): price words allowed, amounts and currencies still not.
 *  block: texts (this call's own health / diet / allergy items): a line that shares a word with any of them never travels. */
export function safeLine(text, { names = [], block = [], max = 140, min = 4, loose = false } = {}) {
  const t = String(text ?? '').normalize('NFKC').replace(/\s+/g, ' ').replace(/[.!\s]+$/, '').trim(); // NFKC: full-width digits and look-alike letters become plain ones
  if (t.length < min || t.length > max) return '';
  if (/[^\p{Script=Latin}\p{N}\p{P}\p{Z}\p{S}]/u.test(t)) return ''; // Cyrillic or any other script: the Latin-only guard cannot read it
  if (/\d/.test(t)) return ''; // a price, a date, a count, a phone / ID number: never in a chat line
  if (/@|https?:|www\.|\.(?:com|rs|net|org)\b/i.test(t)) return '';
  const f = fold(t);
  if (HEALTH.test(f) || CARDINAL.test(f) || CONTACT.test(f) || CURRENCY.test(f) || (!loose && PRICEWORD.test(f))) return ''; /* loose (the e-mail's own closing, whose body already lists the promise): price WORDS may stay, an amount or currency never */
  if (looksLikeName(t)) return '';
  const ws = WORDS(t).map(fold), toks = tokensOf(names);
  if (toks.length && ws.some((w) => namesWord(w, toks))) return '';
  const bl = [...new Set((block || []).flatMap((b) => WORDS(b).map(fold)).filter((w) => w.length >= 5).map((w) => w.slice(0, 5)))];
  if (bl.length && ws.some((w) => w.length >= 5 && bl.includes(w.slice(0, 5)))) return '';
  return t;
}
/** { topic, ask } from the verified model lines → only what the guard lets through. */
export const safeHook = (hook, opts = {}) => ({ topic: safeLine(hook?.topic, { ...opts, max: 90 }), ask: safeLine(hook?.ask, { ...opts, max: 100 }) });
export const hasHook = (h) => !!(h && (h.topic || h.ask));
