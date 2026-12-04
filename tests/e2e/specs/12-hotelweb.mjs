// Hotel "from the internet" (plans 4.2–4.4): in the hotel sheet, 'Sa interneta' looks the hotel up — OpenStreetMap for
// address / location / stars / phone, the planner's Gemini key with Google Search only for what is still missing (always
// with its source, never coordinates), a free Wikimedia Commons photo with author + licence — and the planner ticks what
// to take. Nothing is saved until the hotel itself is saved. Tests never touch the real services.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAHxcCAr7cPmcAAAAASUVORK5CYII=', 'base64');
const hotel = (name, lat, lon, road, city, extratags = {}) => ({ lat: String(lat), lon: String(lon), name, namedetails: { name }, address: { road, city }, type: 'hotel', extratags });
async function fakes(page, { osm, gem, photo = true }) {
  const log = { osm: [], gem: [], commons: [] };
  await page.route('https://nominatim.openstreetmap.org/**', (r) => { log.osm.push(decodeURIComponent(new URL(r.request().url()).searchParams.get('q') || '')); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(osm) }); });
  await page.route('https://generativelanguage.googleapis.com/**', (r) => {
    const req = r.request();
    if (req.method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) });
    log.gem.push(JSON.parse(req.postData()));
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify(gem) + '\n```' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/XyZ', title: 'palisad.rs' } }] } }] }) });
  });
  await page.route('https://commons.wikimedia.org/**', (r) => { log.commons.push(new URL(r.request().url()).searchParams.get('gsrsearch')); r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(photo ? { query: { pages: { 1: { title: 'File:Palisad.jpg', index: 1, imageinfo: [{ url: 'https://upload.wikimedia.org/a/b/Palisad.jpg', thumburl: 'https://upload.wikimedia.org/thumb/a/b/Palisad.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Palisad.jpg', extmetadata: { Artist: { value: '<a href="#">J. Petrović</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] } } } } : {}) }); });
  await page.route('https://upload.wikimedia.org/**', (r) => r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
  return log;
}

await t('hotel from the internet (4.2–4.4): every field with its source, AI coordinates ignored, the planner ticks what to take; nothing saved until the hotel is saved', { ...DESK }, async (page) => {
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-key', '"AIza-test-key-hotel"'); localStorage.setItem('toma-gemini-consent', '{"v":4,"at":1}'); });
  const log = await fakes(page, {
    osm: [hotel('Хотел Палисад', 43.7268, 19.7007, 'Насеље Палисад', 'Златибор', { stars: '4', phone: '+381 31 841 151' })],
    gem: { checkIn: '14:00', checkOut: '11:00', description: 'Hotel uz jezero, bazen i spa', lat: 1, lng: 2, email: 'nije adresa' },
  });
  await page.goto(srv.base + '#/podaci/profili/hoteli'); await page.waitForFunction(() => window.__toma);
  await page.locator('[data-prof-new=hotel]').click();
  const sh = page.locator('.sheet.pf-sheet');
  await sh.locator('[data-f=name]').fill('Hotel Palisad');
  await sh.locator('[data-web]').click();
  const hw = page.locator('.hw-sheet'); await hw.locator('[data-take]').first().waitFor();
  const row = (k) => hw.locator(`.hw-row[data-row="${k}"]`);
  expect(/Naselje Palisad, Zlatibor/.test(await row('address').innerText()) && /OSM/.test(await row('address').innerText()), 'address from OSM, in Latin: ' + await row('address').innerText());
  expect(/43\.7268/.test(await row('location').innerText()) && /OSM/.test(await row('location').innerText()) && !/palisad\.rs/.test(await row('location').innerText()), 'location only from OSM');
  expect(/14:00 \/ 11:00/.test(await row('checkInOut').innerText()) && /palisad\.rs/.test(await row('checkInOut').innerText()), 'check-in/out from the web with its source');
  expect(await row('checkInOut').locator('a[href^="https://"]').count() === 1, 'the source is a link');
  expect(/nije pronađeno/.test(await row('email').innerText()) && await row('email').locator('input').isDisabled(), 'a malformed e-mail is "not found", never shown');
  expect(/J\. Petrović/.test(await row('photo').innerText()) && /CC BY-SA 4\.0/.test(await row('photo').innerText()), 'photo with author and licence');
  // what left the device: only the hotel's name (and town)
  expect(log.osm.length === 1 && /Hotel Palisad/.test(log.osm[0]), 'OSM got the name only: ' + log.osm.join(' | '));
  const sent = log.gem.at(-1);
  expect(sent && /Never give coordinates/.test(sent.contents[0].parts[0].text) && !!sent.tools?.[0]?.google_search, 'Gemini asked with Google Search, told never to give coordinates');
  expect(!/phone/.test(sent.contents[0].parts[0].text.match(/keys if you find them[^:]*: ([^.]*)\./)[1]), 'not asked for what OSM already gave (phone)');
  // untick the phone, take the rest
  await row('phone').locator('input').uncheck();
  await hw.getByRole('button', { name: 'Preuzmi označeno' }).click();
  await hw.waitFor({ state: 'detached' });
  expect(await sh.locator('[data-f=address]').inputValue() === 'Naselje Palisad, Zlatibor' && await sh.locator('[data-f=stars]').inputValue() === '4', 'address + stars in the form');
  expect(await sh.locator('[data-f=phone]').inputValue() === '', 'unticked phone not taken');
  expect(await sh.locator('[data-f=checkIn]').inputValue() === '14:00' && await sh.locator('[data-f=checkOut]').inputValue() === '11:00' && (await sh.locator('[data-f=blurb]').inputValue()).includes('jezero'), 'times + description in the form');
  expect(/43\.72680/.test(await sh.locator('[data-pin-tag]').innerText()), 'pin set from OSM');
  expect(/J\. Petrović/.test(await sh.locator('[data-photo]').innerText()), 'photo preview with its credit');
  expect(await page.evaluate(() => window.__toma.store.all('hotel').filter((h) => h.name === 'Hotel Palisad').length) === 1, 'nothing saved yet (only the sample\'s own Hotel Palisad)');
  await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  const saved = await page.waitForFunction(() => window.__toma.store.all('hotel').find((h) => h.name === 'Hotel Palisad' && h.id !== 'htl_vrh')).then((h) => h.jsonValue());
  expect(saved.lat === 43.7268 && saved.stars === 4 && /^data:image\/|^https:\/\/upload\.wikimedia\.org\//.test(saved.photo) && /J\. Petrović · CC BY-SA 4\.0/.test(saved.photoCredit), 'saved with location, photo and credit: ' + JSON.stringify({ ...saved, photo: String(saved.photo).slice(0, 30) }));
});

await t('hotel from the internet without a Gemini key: OpenStreetMap + photo still work, Gemini is never called; several matches → the planner picks; values that would overwrite existing ones start unticked', { ...DESK }, async (page) => {
  const log = await fakes(page, { osm: [hotel('Hotel Mona', 43.72, 19.70, 'Miladina Pećinara 26', 'Zlatibor', { stars: '4' }), hotel('Hotel Mona Plaza', 44.82, 20.46, 'Cara Uroša 62', 'Beograd', { stars: '4' })], gem: {} });
  await page.goto(srv.base + '#/podaci/profili/hoteli'); await page.waitForFunction(() => window.__toma);
  const existing = await page.evaluate(() => { const h = window.__toma.store.all('hotel')[0]; return { id: h.id, name: h.name, address: h.address }; });
  await page.locator(`[data-prof="${existing.id}"]`).click();
  const sh = page.locator('.sheet.pf-sheet');
  await sh.locator('[data-web]').click();
  const hw = page.locator('.hw-sheet');
  await hw.locator('[data-cand]').nth(1).waitFor();
  expect(await hw.locator('[data-cand]:not(.quiet)').count() === 2 && await hw.locator('[data-cand].quiet').count() === 1, 'two matches to choose from, plus "none of these"');
  await hw.locator('[data-cand]').first().click();
  await hw.locator('.hw-row[data-row="address"] [data-take]').waitFor();
  expect(log.gem.length === 0, 'Gemini never called without a key');
  expect(/Gemini/.test(await hw.locator('.hw-note').innerText()), 'says what a key would add');
  expect(existing.address && !(await hw.locator('.hw-row[data-row="address"] [data-take]').isChecked()) && (await hw.locator('.hw-row[data-row="address"]').innerText()).includes(existing.address), 'existing address kept unless ticked, shown as "sada"');
  await hw.getByRole('button', { name: 'Otkaži' }).click();
  expect(await sh.locator('[data-f=address]').inputValue() === existing.address, 'cancel changes nothing');
});

await t('hotel from the internet on a phone: the review fits, rows are not cut off', { ...PHONE }, async (page) => {
  await fakes(page, { osm: [hotel('Hotel Palisad', 43.7268, 19.7007, 'Naselje Palisad', 'Zlatibor', { stars: '4', phone: '+381 31 841 151' })], gem: {} });
  await page.goto(srv.base + '#/podaci/profili/hoteli'); await page.waitForFunction(() => window.__toma);
  await page.locator('[data-prof-new=hotel]').click();
  const sh = page.locator('.sheet.pf-sheet');
  await sh.locator('[data-f=name]').fill('Hotel Palisad');
  await sh.locator('[data-web]').click();
  const hw = page.locator('.hw-sheet'); await hw.locator('[data-take]').first().waitFor();
  const fit = await hw.evaluate((s) => ({ vw: innerWidth, out: [...s.querySelectorAll('.hw-row, .hw-row *')].filter((x) => x.getBoundingClientRect().right > innerWidth + 1).length }));
  expect(fit.out === 0, 'fits: ' + JSON.stringify(fit));
});
