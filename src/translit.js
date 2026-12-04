// Serbian Cyrillic → Latin. Shared by the importer (matching + stored values), the address search and the hotel lookup.
// TOMA stores Serbian Latin only (user rule), so anything read from outside is transliterated before it is compared or saved.
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'đ', е: 'e', ж: 'ž', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'ć', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'č', џ: 'dž', ш: 'š' };
/** Serbian Cyrillic → Latin (Љ→Lj, Њ→Nj, Џ→Dž; all-caps words stay all caps). */
export function toLatin(s) {
  return String(s ?? '').replace(/[Ѐ-ӿ]+/g, (word) => {
    const caps = word.length > 1 && word === word.toUpperCase();
    return [...word].map((ch) => {
      const low = ch.toLowerCase(), lat = CYR[low];
      if (lat == null) return ch;
      if (ch === low) return lat;
      return caps ? lat.toUpperCase() : lat[0].toUpperCase() + lat.slice(1);
    }).join('');
  });
}
