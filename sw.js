// TOMA service worker: the whole app is cached and served from the cache (always one consistent version, works
// offline). A new version = new CACHE number (node scripts/update-sw.mjs); the app then shows "Reload".
// Only TOMA's own files are handled; map tiles and Google go straight to the network.
// Cache names start with "toma-" — the origin is shared with other apps (e.g. Gitara), whose caches are never touched.
const CACHE = "toma-v167";
const SHELL = [
  "./",
  "fonts/Geist-Variable.woff2",
  "fonts/GeistMono-Variable.woff2",
  "icons/apple-touch-icon.png",
  "icons/favicon-32.png",
  "icons/favicon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-192.png",
  "icons/icon-maskable-512.png",
  "icons/icon-maskable.svg",
  "icons/icon.svg",
  "img/people/men-32.jpg",
  "img/people/men-41.jpg",
  "img/people/men-75.jpg",
  "img/people/women-26.jpg",
  "img/people/women-44.jpg",
  "img/people/women-68.jpg",
  "index.html",
  "manifest.webmanifest",
  "privacy.html",
  "src/allotment.js",
  "src/analytics.js",
  "src/audio.js",
  "src/auth.js",
  "src/brand.js",
  "src/calendar.js",
  "src/cancel.js",
  "src/changes.js",
  "src/comms.js",
  "src/config.js",
  "src/connect.js",
  "src/consent.js",
  "src/contacts.js",
  "src/days.js",
  "src/demo.js",
  "src/demo2.js",
  "src/demomark.js",
  "src/diag.js",
  "src/dictation.js",
  "src/docs.js",
  "src/drive.js",
  "src/feedback.js",
  "src/fieldnotes.js",
  "src/fields.js",
  "src/followup.js",
  "src/gemini.js",
  "src/geo.js",
  "src/gzip-worker.js",
  "src/gzip.js",
  "src/health.js",
  "src/hosted.js",
  "src/hotelcat.js",
  "src/hotelhook.js",
  "src/hotellookup.js",
  "src/i18n-an.en.js",
  "src/i18n-an.sr.js",
  "src/i18n-conn.en.js",
  "src/i18n-conn.sr.js",
  "src/i18n-cx.en.js",
  "src/i18n-cx.sr.js",
  "src/i18n-fn.en.js",
  "src/i18n-fn.sr.js",
  "src/i18n-fu.en.js",
  "src/i18n-fu.sr.js",
  "src/i18n-hc.en.js",
  "src/i18n-hc.sr.js",
  "src/i18n-intake.en.js",
  "src/i18n-intake.sr.js",
  "src/i18n-rc.en.js",
  "src/i18n-rc.sr.js",
  "src/i18n-set.en.js",
  "src/i18n-set.sr.js",
  "src/i18n-tour.en.js",
  "src/i18n-tour.sr.js",
  "src/i18n-tpl.en.js",
  "src/i18n-tpl.sr.js",
  "src/i18n-trips.en.js",
  "src/i18n-trips.sr.js",
  "src/i18n.js",
  "src/important.js",
  "src/importer.js",
  "src/initials.js",
  "src/install.js",
  "src/intake.js",
  "src/intro.js",
  "src/links.js",
  "src/main.js",
  "src/map.js",
  "src/mapstyle.js",
  "src/missing.js",
  "src/model.js",
  "src/nav.js",
  "src/noautofill.js",
  "src/notes.js",
  "src/nudge.js",
  "src/optimize.js",
  "src/packing.js",
  "src/payments.js",
  "src/plancopy.js",
  "src/preview.js",
  "src/primer.js",
  "src/realnum.js",
  "src/recovery.js",
  "src/recs.js",
  "src/reminder.js",
  "src/rooming.js",
  "src/samplewarn.js",
  "src/schema.js",
  "src/seedupgrade.js",
  "src/share.js",
  "src/shareerr.js",
  "src/shell.js",
  "src/solver.js",
  "src/status.js",
  "src/store.js",
  "src/styles.css",
  "src/sync.js",
  "src/syncwire.js",
  "src/takes.js",
  "src/textsize.js",
  "src/tour.js",
  "src/transcripts.js",
  "src/translit.js",
  "src/tripnew.js",
  "src/trips.js",
  "src/ui.js",
  "src/update.js",
  "src/updategate.js",
  "src/version.js",
  "src/viewer.js",
  "src/views/allotui.js",
  "src/views/analyticsui.js",
  "src/views/askui.js",
  "src/views/callsui.js",
  "src/views/callui.js",
  "src/views/calui.js",
  "src/views/cancelui.js",
  "src/views/commsui.js",
  "src/views/connectui.js",
  "src/views/copyui.js",
  "src/views/danas.js",
  "src/views/dashboard.js",
  "src/views/data.js",
  "src/views/daysui.js",
  "src/views/docsui.js",
  "src/views/faqui.js",
  "src/views/fieldui.js",
  "src/views/gemconsent.js",
  "src/views/groups.js",
  "src/views/guideui.js",
  "src/views/hotelcatui.js",
  "src/views/hotelswitch.js",
  "src/views/hotelweb.js",
  "src/views/intakeui.js",
  "src/views/kitchenui.js",
  "src/views/locksui.js",
  "src/views/missingui.js",
  "src/views/navui.js",
  "src/views/notesui.js",
  "src/views/nudgeui.js",
  "src/views/payui.js",
  "src/views/privacy.js",
  "src/views/profiles.js",
  "src/views/reci.js",
  "src/views/recui.js",
  "src/views/rooms.js",
  "src/views/routes.js",
  "src/views/settings.js",
  "src/views/statusui.js",
  "src/views/tellui.js",
  "src/views/trip.js",
  "src/views/tripsui.js",
  "src/views/whoui.js",
  "src/wakelock.js",
  "src/weather.js",
  "src/whatsnew.js",
  "src/xlsx.js",
  "src/xlsxw.js",
  "v.html",
  "vendor/leaflet/images/layers-2x.png",
  "vendor/leaflet/images/layers.png",
  "vendor/leaflet/images/marker-icon-2x.png",
  "vendor/leaflet/images/marker-icon.png",
  "vendor/leaflet/images/marker-shadow.png",
  "vendor/leaflet/leaflet.css",
  "vendor/leaflet/leaflet.js",
  "vendor/qrcode/qrcode.js"
];
const LATER = {
  "img/places/kalemegdan-1200.webp": "1d9309b1",
  "img/places/kalemegdan-600.webp": "84580d4d",
  "img/places/kalemegdan.jpg": "52cb1786",
  "img/places/nis-tvrdjava-1200.webp": "fcd0c743",
  "img/places/nis-tvrdjava-600.webp": "29ee0634",
  "img/places/nis-tvrdjava.jpg": "6ace048c",
  "img/places/petrovaradin-1200.webp": "d010130d",
  "img/places/petrovaradin-600.webp": "894bd006",
  "img/places/petrovaradin.jpg": "6c62c01a",
  "img/places/zlatibor-borovi-1200.webp": "fa743568",
  "img/places/zlatibor-borovi-600.webp": "fb21ba72",
  "img/places/zlatibor-borovi.jpg": "758836bb",
  "img/places/zlatibor-panorama-1200.webp": "09e8e770",
  "img/places/zlatibor-panorama-600.webp": "676c193f",
  "img/places/zlatibor-panorama.jpg": "ce043aed",
  "img/places/zlatibor-tornik-1200.webp": "737fb829",
  "img/places/zlatibor-tornik-600.webp": "78d0fff5",
  "img/places/zlatibor-tornik.jpg": "58bcdca2",
  "img/places/zlatibor-vidikovac-1200.webp": "9da89550",
  "img/places/zlatibor-vidikovac-600.webp": "fb245572",
  "img/places/zlatibor-vidikovac.jpg": "9401a654",
  "img/places/zlatibor-visoravan-1200.webp": "c002afcc",
  "img/places/zlatibor-visoravan-600.webp": "acfae5b4",
  "img/places/zlatibor-visoravan.jpg": "e09dfabe",
  "vendor/maplibre/leaflet-maplibre-gl.js": "e79b564d",
  "vendor/maplibre/maplibre-gl.css": "7e27dfc9",
  "vendor/maplibre/maplibre-gl.js": "243f9a9b"
};
const fresh = (u) => new Request(u, { cache: "reload" });

let bgSwap = false;
self.addEventListener("install", (e) => {
  // First screen straight from the cache without waking the worker (Chrome 123+): no white screen after a long pause.
  try {
    if (e.addRoutes && self.URLPattern) {
      const scope = new URL(self.registration.scope);
      e.addRoutes({ condition: { requestMode: "navigate", urlPattern: new URLPattern({ protocol: scope.protocol.slice(0, -1), hostname: scope.hostname, pathname: scope.pathname, search: "" }) }, source: { cacheName: CACHE } });
    }
  } catch (_) {}
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL.map(fresh));
    if (!self.registration.active) { self.skipWaiting(); return; } // first install: take over right away
    // app in the background (no visible window): switch now, hidden windows reload quietly; visible window: "Reload" bar
    const allHidden = async () => { const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true }); return wins.length > 0 && !wins.some((w) => w.visibilityState === "visible"); };
    // a window that is only loading (a reload in progress) can look hidden for a moment: swap only when it is still hidden after a pause, never under someone who is looking
    if (await allHidden()) { await new Promise((r) => setTimeout(r, 1500)); if (await allHidden()) { bgSwap = true; self.skipWaiting(); } }
  })());
});
self.addEventListener("message", (e) => { if (e.data === "SKIP_WAITING") self.skipWaiting(); else if (e.data === "FILL_LATER") e.waitUntil(later()); }); // the app asks for the idle fill a few seconds after it has started (a worker alone has no reliable idle moment)
self.addEventListener("activate", (e) => {
  const claimed = self.clients.claim();
  e.waitUntil(claimed); // activation must be instant; cleanup happens later, in the background
  if (bgSwap) { bgSwap = false; claimed.then(async () => { for (const c of await self.clients.matchAll({ type: "window" })) if (c.visibilityState === "hidden") c.navigate(c.url).catch(() => {}); }); }
});
// The second half of the precache (LATER: sample photos, the map library): not needed for the first screen, so it is filled after the app has started, one file at a time.
// A file whose content hash is the same as in an older cache is COPIED from it (no download); only changed or new ones are fetched. Entries are stored as "<path>?h=<hash>" and found
// by the fetch handler with ignoreSearch. Best effort: not held open with waitUntil; it runs again after every worker restart and only does what is still missing.
let laterRun = null;
const later = () => laterRun || (laterRun = (async () => {
  const ver = (k) => { const m = /^toma-v(\d+)$/.exec(k); return m ? +m[1] : -1; }, mine = ver(CACHE);
  const cache = await caches.open(CACHE), olds = (await caches.keys()).filter((k) => ver(k) >= 0 && ver(k) < mine).sort((x, y) => ver(y) - ver(x));
  for (const [path, h] of Object.entries(LATER)) {
    const key = `${path}?h=${h}`;
    if (await cache.match(key)) continue;
    let done = false;
    for (const k of olds) { const hit = await (await caches.open(k)).match(key); if (hit) { await cache.put(key, hit); done = true; break; } }
    if (done) continue;
    try { const r = await fetch(new Request(path, { cache: "reload" })); if (r.ok) await cache.put(key, r); } catch (_) { laterRun = null; return; } // offline now: try again at the next start
  }
})().catch(() => { laterRun = null; }));
let cleaning = null;
const cleanup = () => cleaning || (cleaning = (async () => {
  const ver = (k) => { const m = /^toma-v(\d+)$/.exec(k); return m ? +m[1] : -1; }, mine = ver(CACHE);
  await later(); // the files copied from an older cache must be taken before that cache is deleted
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k.startsWith("toma-v") && ver(k) < mine).map((k) => caches.delete(k)));
})().catch(() => {}));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return; // tiles, Google APIs → network
  const scope = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scope)) return; // another app on the same origin
  if (!cleaning) setTimeout(cleanup, 4000); // (cleanup first fills LATER, then deletes the older caches) // best effort, NOT held open with waitUntil: a worker with a pending event delays the next version taking over (it re-runs after every restart)
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const isPage = e.request.mode === "navigate" && !/\/(privacy|v)\.html$/.test(url.pathname); // the policy and the driver's sheet are their own pages
    const hit = await cache.match(isPage ? "./" : e.request, { ignoreSearch: true }); // ?v= only busts the HTTP cache
    if (hit) return hit;
    if (url.pathname.startsWith(scope + "img/places/")) { // a photo not copied into the new cache yet (right after a release): the older cache has the same file — no download, no empty picture
      const ver = (k) => { const m = /^toma-v(\d+)$/.exec(k); return m ? +m[1] : -1; }, mine = ver(CACHE);
      for (const k of (await caches.keys()).filter((x) => ver(x) >= 0 && ver(x) < mine).sort((x, y) => ver(y) - ver(x))) { const old = await (await caches.open(k)).match(e.request, { ignoreSearch: true }); if (old) return old; }
    }
    try { return await fetch(e.request); }
    catch (err) { if (isPage) { const home = await cache.match("./"); if (home) return home; } throw err; }
  })());
});
