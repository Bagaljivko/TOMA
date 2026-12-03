// FU.2 — the personal lines of the follow-up: a short TOPIC of the call ("ekskurzija na Zlatarsko jezero za šesti, sedmi i osmi razred") and the ONE thing the client is asked to confirm
// ("da li je april ili maj"). They open the e-mail and make the chat message friendlier. By the user's own request (2026-12-04) a chat message may now carry the topic and that one
// question — and nothing else. This is the guard that decides what may travel (the model's words are verified against the planner's own words first, in followup.parseCall):
//   NEVER: a price or any number (no digit at all), a child's or other person's name, health / allergy / diet words, an e-mail address, a link, a phone number or ID number.
// Pure: no store, no DOM. The same guard runs when the hook is stored on the take AND again when the chat text is built.
const fold = (x) => String(x ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj').replace(/\s+/g, ' ').trim();
const HEALTH = /(alerg|gluten|celijak|dijabet|laktoz|vegetarij|vegan|bolest|bolestan|invalid|asistent|kolica|epilep|astm|dijet|ishran|zdravst|operacij|trudn|terapij|lekov|lijek|hrana|obrok)/;
const WORDS = (t) => String(t || '').match(/[\p{L}]+/gu) || [];
/** Two capitalised words side by side look like a person's name ("Marko Petrović", "Vuk Karadžić"): not allowed in a chat line. Single capitalised words (a place: "Zlatarsko jezero", "Beograd") are fine. */
const looksLikeName = (t) => { const w = String(t || '').split(/\s+/).map((x) => x.replace(/[^\p{L}]/gu, '')).filter(Boolean); for (let i = 1; i < w.length; i++) { const a = w[i - 1], b = w[i]; if (/^\p{Lu}\p{Ll}+$/u.test(a) && /^\p{Lu}\p{Ll}+$/u.test(b)) return true; } return false; };
const nameTokens = (names) => [...new Set((names || []).flatMap((n) => (typeof n === 'string' ? n : `${n?.firstName || ''} ${n?.lastName || ''} ${n?.name || ''}`).split(/\s+/).map(fold).filter((x) => x.length >= 4)))].map((x) => x.slice(0, 5));

/** → the cleaned line when it may travel, '' when anything in it must not. names: strings or { firstName, lastName } of the people the planner knows (travelers, contacts). */
export function safeLine(text, { names = [], max = 140, min = 4 } = {}) {
  const t = String(text ?? '').replace(/\s+/g, ' ').replace(/[.!\s]+$/, '').trim();
  if (t.length < min || t.length > max) return '';
  if (/\d/.test(t)) return ''; // a price, a date, a count, a phone / ID number: never in a chat line
  if (/@|https?:|www\.|\.(?:com|rs|net|org)\b/i.test(t)) return '';
  const f = fold(t);
  if (HEALTH.test(f)) return '';
  if (/\b(?:eur\w*|evr(?:a|o|i|u|ima|om)?|dinar\w*|rsd|usd|dolar\w*|kun(?:a|e|i))\b|€/.test(f)) return ''; /* an amount in words ("trista evra") carries no digit but is still a price */
  if (looksLikeName(t)) return '';
  const toks = nameTokens(names);
  if (toks.length && WORDS(t).some((w) => fold(w).length >= 4 && toks.includes(fold(w).slice(0, 5)))) return '';
  return t;
}
/** { topic, ask } from the verified model lines → only what the guard lets through. */
export const safeHook = (hook, opts = {}) => ({ topic: safeLine(hook?.topic, { ...opts, max: 110 }), ask: safeLine(hook?.ask, { ...opts, max: 100 }) });
export const hasHook = (h) => !!(h && (h.topic || h.ask));
