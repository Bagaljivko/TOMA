// Made-up birth dates for the sample travellers: deterministic (a counter, never the sample's random stream — names and ids stay as they were) and consistent with the age on the trip's first day,
// so the rooming list's tourist-tax band (do 7 / 7–15 / 15+) agrees with the age shown everywhere.
const pad = (n) => String(n).padStart(2, '0');
export function bornOn(age, refIso, k) {
  const [y, m, d] = String(refIso).split('-').map(Number);
  const t = new Date(Date.UTC(y - age, m - 1, d) - (Math.abs(k) % 364) * 864e5); // 0–363 days after the birthday of that age: the age on `refIso` is exactly `age`
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
