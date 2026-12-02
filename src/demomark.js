// Anything that leaves the sample (a file, a printout) says PRIMER, so invented data is never mistaken for a real trip (security review of 'Isprobaj TOMA').
import { demoMode } from './store.js';
import { t } from './i18n.js';
export const markNote = () => (demoMode() ? t('ex.markNote') : '');
/** A file name: "PRIMER - <name>" while the sample is on. */
export const markName = (name) => (demoMode() ? `PRIMER - ${name}` : name);
/** Rows of an exported sheet: a closing note row (the data rows stay exactly as they were). */
export const markRows = (rows, cols = 1) => (demoMode() ? [...rows, Array.from({ length: cols }, (_, i) => (i ? '' : t('ex.markNote')))] : rows);
