// Anything that leaves the sample (a file, a printout) says PRIMER, so invented data is never mistaken for a real trip (security review of 'Isprobaj TOMA').
import { demoMode } from './store.js';
import { t } from './i18n.js';
import { markOutText } from './outmark.js';
/** A text that leaves TOMA (copy, share, a chat app, mail): "PRIMER — …" in the sample, unchanged in a real space. */
export const markOut = (text) => markOutText(text, demoMode(), t('ex.markPrefix'));
/** A mail letter { subject, body } of the sample: the subject starts with "PRIMER — ". */
export const markLetter = (x) => (demoMode() ? { ...x, letter: { ...x.letter, subject: markOut(x.letter.subject) } } : x);
export const markNote = () => (demoMode() ? t('ex.markNote') : '');
/** A file name: "PRIMER - <name>" while the sample is on. */
export const markName = (name) => (demoMode() ? `PRIMER - ${name}` : name);
/** Rows of an exported sheet: a closing note row (the data rows stay exactly as they were). */
export const markRows = (rows, cols = 1) => (demoMode() ? [...rows, Array.from({ length: cols }, (_, i) => (i ? '' : t('ex.markNote')))] : rows);
