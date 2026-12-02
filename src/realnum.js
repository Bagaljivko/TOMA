// Does a typed value look like a real phone number or a JMBG? (the sample is not the place for real people's data)
const REAL = /\b\d{13}\b|(?:\+|00)?381[\s\-/]?\d[\d\s\-/]{7,}|\b0\d{1,2}[\s\-/]?\d{3}[\s\-]?\d{3,4}\b/;
export const looksReal = (v) => REAL.test(String(v || ''));
