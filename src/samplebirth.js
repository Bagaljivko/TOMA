// Made-up birth dates for the sample travellers: deterministic (a counter, never the sample's random stream — names and ids stay as they were) and consistent with the age on the trip's first day,
// so the rooming list's tourist-tax band (do 7 / 7–15 / 15+) agrees with the age shown everywhere.
const pad = (n) => String(n).padStart(2, '0');
export function bornOn(age, refIso, k) {
  const [y, m, d] = String(refIso).split('-').map(Number), off = Math.floor((((Math.imul(Math.abs(k) + 1, 2654435761) >>> 0) / 4294967296) * 364)); // a spread-out, repeatable day of the year (a counter would step one day per row)
  const t = new Date(Date.UTC(y - age, m - 1, d) - off * 864e5); // 0–363 days after the birthday of that age: the age on `refIso` is exactly `age`
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
