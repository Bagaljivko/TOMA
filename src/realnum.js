// Does a typed value look like a real phone number or a JMBG? (the sample is not the place for real people's data)
// Only a value that IS a number is judged (a phone field, a JMBG field) — a bank account, a date or a sentence with digits in it is not.
export const looksReal = (v) => {
  const s = String(v || '').trim();
  if (/^\d{13}$/.test(s)) return true; // a JMBG: exactly 13 digits, nothing else
  if (!/^[+(]?[\d\s\-/().]{8,}$/.test(s)) return false;
  const d = s.replace(/\D/g, '');
  return d.length >= 8 && d.length <= 14 && (/^0\d/.test(d) || /^(00)?381/.test(d)) && !/^0\d{3}-?\d{2}-?\d{2}$/.test(s); // a Serbian number: national 0… or +381 / 00381 …
};
