// Hotel from the internet (plans 4.2–4.4) — groundwork: OSM fields, web gap-fill only with sources, never AI coordinates,
// conflicts shown both ways, free Commons photo with author + licence. No real network: every fetch is fake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { osmFields, groundedFields, mergeFields, commonsPhoto, groundedPrompt } from '../src/hotellookup.js';

const osm = { name: 'Hotel Palisad', street: 'Naselje Palisad bb', city: 'Zlatibor', lat: 43.7268, lng: 19.7007, kind: 'hotel', tags: { stars: '4', phone: '+381 31 841 151', email: 'not-an-email', website: 'https://palisad.rs' } };
const gem = (json, uris = ['https://www.palisad.rs/kontakt']) => ({ candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify(json) + '\n```' }] }, groundingMetadata: { groundingChunks: uris.map((uri) => ({ web: { uri } })) } }] });

test('OSM fields: address, location, stars, phone; a malformed e-mail is dropped, never shown', () => {
  const f = osmFields(osm);
  assert.deepEqual(f.map((x) => x.key), ['address', 'location', 'stars', 'phone', 'website']);
  assert.deepEqual(f.find((x) => x.key === 'location').value, { lat: 43.7268, lng: 19.7007 });
  assert.ok(f.every((x) => x.src === 'OSM'));
});

test('web gap-fill: only values with a grounding source, formats checked, coordinates from AI ignored, Cyrillic made Latin', () => {
  const g = groundedFields(gem({ checkIn: '14:00', checkOut: '11:00', email: 'info@palisad.rs', phone: 'call us', lat: 1, lng: 2, location: '1,2', description: 'Хотел уз језеро' }));
  assert.deepEqual(g.map((x) => x.key), ['checkIn', 'checkOut', 'email', 'description']);
  assert.ok(g.every((x) => x.src === 'palisad.rs' && x.url.startsWith('https://')));
  assert.equal(g.find((x) => x.key === 'description').value, 'Hotel uz jezero');
  assert.deepEqual(groundedFields(gem({ checkIn: '14:00' }, [])), [], 'no source → nothing (shown as "nije pronađeno")');
  assert.deepEqual(groundedFields({ candidates: [{ content: { parts: [{ text: 'nije pronađeno' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: 'https://x.rs' } }] } }] }), []);
  assert.match(groundedPrompt('Hotel Palisad', 'Zlatibor', ['checkIn', 'email']), /Never give coordinates/);
});

test('merge: OSM first, the web fills gaps, a different value from each side is offered as a choice', () => {
  const m = mergeFields(osmFields(osm), groundedFields(gem({ phone: '+381 31 999 000', checkIn: '14:00' })));
  const phone = m.find((x) => x.key === 'phone');
  assert.ok(phone.options && phone.options[0].src === 'OSM' && phone.options[1].src === 'palisad.rs', 'both phones offered');
  assert.ok(m.find((x) => x.key === 'checkIn')?.value === '14:00', 'gap filled from the web');
  assert.ok(!m.some((x) => x.key === 'location' && x.src !== 'OSM'));
});

test('Commons photo: first free-licensed image with author and licence; non-free or no result → none', async () => {
  const page = (title, licence, url = 'https://upload.wikimedia.org/a/b/X.jpg') => ({ title, index: 1, imageinfo: [{ url, thumburl: url.replace('/a/', '/thumb/a/'), descriptionurl: 'https://commons.wikimedia.org/wiki/' + title, extmetadata: { Artist: { value: '<a href="#">Јован Петровић</a>' }, LicenseShortName: { value: licence } } }] });
  const fake = (pages) => async (url) => { assert.match(url, /commons\.wikimedia\.org\/w\/api\.php/); assert.match(url, /origin=\*/); return { ok: true, json: async () => ({ query: { pages } }) }; };
  const p = await commonsPhoto('Hotel Palisad Zlatibor', { fetchFn: fake({ 1: page('File:Palisad.jpg', 'CC BY-SA 4.0') }) });
  assert.equal(p.author, 'Jovan Petrović'); assert.equal(p.licence, 'CC BY-SA 4.0'); assert.match(p.url, /thumb/);
  assert.equal(await commonsPhoto('x', { fetchFn: fake({ 1: page('File:X.jpg', 'All rights reserved') }) }), null, 'non-free refused');
  assert.equal(await commonsPhoto('x', { fetchFn: async () => { throw new Error('offline'); } }), null);
});

test('web source name: Gemini grounding links are Google redirect addresses — the source shown is the site named in the chunk title, never the redirect host', () => {
  const resp = { candidates: [{ content: { parts: [{ text: '{"checkIn":"14:00"}' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AbC123', title: 'palisad.rs' } }] } }] };
  const [f] = groundedFields(resp);
  assert.equal(f.src, 'palisad.rs'); assert.match(f.url, /^https:\/\/vertexaisearch/);
  const plain = groundedFields({ candidates: [{ content: { parts: [{ text: '{"checkIn":"14:00"}' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: 'https://www.hotel-x.rs/kontakt', title: 'Kontakt — Hotel X' } }] } }] });
  assert.equal(plain[0].src, 'hotel-x.rs', 'a title that is not a site name falls back to the link host');
});
