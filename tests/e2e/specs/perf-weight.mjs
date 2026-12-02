// Weight gate (user, 2026-12-02: "Best to be light weight and look good and work well"): on the BUILT copy — bytes on the first load, the service worker's precache, shipped images and vendor libraries
// stay at or under the ceilings in tests/e2e/perf-budgets.json. A release that grows past one needs a stated reason (the 'why' of that budget). No retries.
import { t, expect } from '../lib.mjs';
import { BUDGETS, firstLoad, precache, laterCache, images, vendorFiles, record } from '../perf-lib.mjs';

await t('weight gate: first-load bytes and the service worker precache stay under their ceilings; a release that grows needs a stated reason in perf-budgets.json', { builtOnly: true }, async () => {
  const W = BUDGETS.weight, fl = firstLoad(), pc = precache(), lt = laterCache();
  record({ test: 'weight', first_load_gzip_bytes: fl.gzip, first_load_raw_bytes: fl.raw, first_load_files: fl.files, precache_raw_bytes: pc.raw, precache_gzip_bytes: pc.gzip, precache_files: pc.files, later_raw_bytes: lt.raw, later_files: lt.files });
  const bad = [
    fl.gzip > W.first_load_gzip_bytes.max && `first load ${fl.gzip} bytes gzipped > ${W.first_load_gzip_bytes.max}`,
    fl.files > W.first_load_files.max && `first load ${fl.files} files > ${W.first_load_files.max}`,
    pc.raw > W.precache_raw_bytes.max && `precache ${pc.raw} bytes > ${W.precache_raw_bytes.max}`,
    pc.files > W.precache_files.max && `precache ${pc.files} files > ${W.precache_files.max}`,
  ].filter(Boolean);
  expect(!bad.length, 'too heavy — ' + bad.join('; ') + ' (state the reason in perf-budgets.json if the growth is intended)');
});

await t('weight gate: images are in a web format, within the size and dimension limits (the few big photos are listed, and may not grow)', { builtOnly: true }, async () => {
  const W = BUDGETS.weight, bad = [];
  for (const i of images()) {
    const ext = i.file.split('.').pop().toLowerCase(), allow = W.image_allow[i.file];
    if (!['png', 'jpg', 'jpeg', 'webp', 'svg', 'ico'].includes(ext)) bad.push(`${i.file}: ${ext} is not a web format`);
    if (i.bytes > (allow?.max_bytes ?? W.image_max_bytes.max)) bad.push(`${i.file}: ${i.bytes} bytes > ${allow?.max_bytes ?? W.image_max_bytes.max}`);
    if (Math.max(i.w, i.h) > W.image_max_side.max) bad.push(`${i.file}: ${i.w}x${i.h} > ${W.image_max_side.max} px`);
  }
  expect(!bad.length, bad.join('; '));
});

await t('weight gate: no new library without a size note — every file under vendor/ is in the budget list at no more than its listed size', { builtOnly: true }, async () => {
  const list = BUDGETS.weight.vendor.files, bad = [];
  const have = vendorFiles(); const names = new Set(have.map((f) => f.file));
  for (const f of have) { if (!(f.file in list)) bad.push(`${f.file}: new (${f.bytes} bytes) — add it to perf-budgets.json with a size note and a line in PROGRESS`); else if (f.bytes > list[f.file]) bad.push(`${f.file}: ${f.bytes} > ${list[f.file]}`); }
  for (const f of Object.keys(list)) if (!names.has(f)) bad.push(`${f}: listed but gone — remove it from perf-budgets.json`);
  expect(!bad.length, bad.join('; '));
});

