// The two letters in the avatar of a call card: "Ana Marković" → "AM", "Ivana i Slađa" → "IS" (the joining words i / and / & / sa are skipped, so it never reads as a pause mark). '' when there is no name.
const SKIP = new Set(['i', 'and', '&', 'sa', 's', 'ili']);
export const initials = (s) => String(s || '').split(/\s+/).filter((w) => w && !SKIP.has(w.toLowerCase())).map((w) => [...w.replace(/^[^\p{L}\p{N}]+/u, '')][0] || '').join('').slice(0, 2).toUpperCase();
