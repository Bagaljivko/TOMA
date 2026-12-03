// Anything that leaves the app (a file, a printout, a text, a letter) says PRIMER when it contains SAMPLE records, so invented data is never mistaken for a real trip (security review of 'Isprobaj TOMA').
// SM ("sample as data"): decided by the records in the output, not by a global switch. `recs` = the records the output is made from (a list, or a single record); left out = the open trip.
import { isSample, currentTrip } from './store.js';
import { t } from './i18n.js';
import { markOutText } from './outmark.js';
const marked = (recs) => { if (recs === undefined) { try { return isSample(currentTrip()); } catch { return false; } } return (Array.isArray(recs) ? recs : [recs]).some(isSample); };
/** A text that leaves TOMA (copy, share, a chat app, mail): "PRIMER — …" when it is made from sample records, unchanged otherwise. */
export const markOut = (text, recs) => markOutText(text, marked(recs), t('ex.markPrefix'));
/** A mail letter { subject, body } made from sample records: the subject starts with "PRIMER — ". */
export const markLetter = (x, recs) => (marked(recs) ? { ...x, letter: { ...x.letter, subject: markOut(x.letter.subject, recs) } } : x);
export const markNote = (recs) => (marked(recs) ? t('ex.markNote') : '');
/** A file name: "PRIMER - <name>" when the output holds sample records. */
export const markName = (name, recs) => (marked(recs) ? `PRIMER - ${name}` : name);
/** Rows of an exported sheet: a closing note row (the data rows stay exactly as they were). */
export const markRows = (rows, cols = 1, recs) => (marked(recs) ? [...rows, Array.from({ length: cols }, (_, i) => (i ? '' : t('ex.markNote')))] : rows);
