// Sample plan for stage 1 (mockups): agency "Super Kamp", winter weekend on Zlatibor.
// 6 vehicles, 120 passengers in 5 groups, 2 hotels. Deterministic (seeded), so screenshots and tests are stable.
// A few rule problems are placed on purpose so the room board has something to warn about.
// Everything returned here goes through store.js like any other record (id, createdBy, updatedBy, updatedAt…).

import { demoTrips } from './demo2.js';
import { AGENCY } from './sampleagency.js';
import { bornOn } from './samplebirth.js';
import { key as hotelKey } from './hotelcat.js';
import { UNSCOPED } from './trips.js';

function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const MALE = ['Marko', 'Nikola', 'Stefan', 'Luka', 'Milan', 'Nemanja', 'Aleksa', 'Lazar', 'Vuk', 'Uroš', 'Filip', 'Dušan', 'Petar', 'Jovan', 'Đorđe', 'Miloš', 'Vladimir', 'Dragan', 'Zoran', 'Goran', 'Dejan', 'Branko', 'Miroslav', 'Slobodan', 'Radomir', 'Bogdan', 'Ognjen', 'Veljko', 'Mihajlo', 'Andrija', 'Pavle', 'Strahinja', 'Vasilije', 'Igor', 'Saša'];
const FEMALE = ['Ana', 'Milica', 'Jelena', 'Marija', 'Jovana', 'Teodora', 'Sara', 'Katarina', 'Ivana', 'Nevena', 'Tamara', 'Dragana', 'Snežana', 'Gordana', 'Ljiljana', 'Vesna', 'Mirjana', 'Biljana', 'Zorica', 'Danica', 'Mila', 'Sofija', 'Lena', 'Dunja', 'Iva', 'Tijana', 'Anđela', 'Kristina', 'Nina', 'Vera', 'Olivera', 'Branka'];
const SURNAMES = ['Petrović', 'Jovanović', 'Nikolić', 'Marković', 'Đorđević', 'Stojanović', 'Ilić', 'Stanković', 'Pavlović', 'Milošević', 'Popović', 'Todorović', 'Kostić', 'Ristić', 'Lazić', 'Simić', 'Mitrović', 'Živković', 'Tomić', 'Radovanović', 'Vasić', 'Obradović', 'Savić', 'Lukić', 'Filipović', 'Janković', 'Babić', 'Kovačević', 'Stevanović', 'Božić', 'Gajić', 'Matić', 'Pešić', 'Antić', 'Cvetković', 'Radić', 'Vuković', 'Milenković', 'Đukić', 'Bogdanović'];

export const PLAN_ID = 'pln_zlatibor';
/** Bump when the sample plan gains something devices with the old sample should get (store.js upgrades unedited records). */
export const SEED_VERSION = 9; // 9: the sample's plans are trips (trip: 1) with a high order and every record names its trip, so they never take the home-trip slot of real data · 8: the sample agency is Super Kamp (name, logo, colour, contact) · 7: the agency's hotel catalogue · 2: photos, guides, group codes, drivers as staff, amenities · 3: real Serbian places (Wikimedia Commons) · 4: edited sample records that still pointed at deleted photos get the new ones · 5: the trip's dates are relative to today (departure in 10 days), not fixed · 6: merged with the other sample change (both had bumped to 5)

// Approximate road shapes (no routing engine in stage 1): highway waypoints so lines follow real corridors.
const TRUNK_A = [[44.655, 20.205], [44.455, 20.075], [44.37, 20.16]]; // Obrenovac → Ub → Lajkovac (A2)
const LJIG = [44.229, 20.237];
const TRUNK_B = [[44.1, 20.3], [43.93, 20.4], [43.875, 20.2], [43.848, 20.04], [43.858, 19.845], [43.755, 19.715]]; // Ljig → Preljina → Požega → Užice → Čajetina

/** The sample trip leaves 10 days from `today` and lasts two nights (local dates, so the sample never ages into the past). */
export const sampleDates = (today = new Date()) => { const iso = (n) => { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }; return { date: iso(10), returnDate: iso(12) }; };

/** The sample the app starts with: the Zlatibor weekend plus the three 'Isprobaj TOMA' trips of the same fictional agency (src/demo2.js). Unit tests keep using seedData(today) alone. */
/** The sample catalogue entries get the pin of the sample trip hotel of the same name (approximate places of real hotels; the rest stay without a location, honestly). */
const withPins = (list) => { const pins = new Map(list.filter((r) => r.type === 'hotel' && Number.isFinite(r.lat) && Number.isFinite(r.lng)).map((h) => [hotelKey(h.name), [h.lat, h.lng]])); return list.map((r) => (r.type === 'hotelcat' && pins.has(hotelKey(r.name)) ? { ...r, lat: pins.get(hotelKey(r.name))[0], lng: pins.get(hotelKey(r.name))[1] } : r)); };
export const seedAll = (today = new Date()) => (classicForTests() ? seedData(today) : withPins([...seedData(today), ...demoTrips(today)]));
/** Automated browsers keep the classic one-trip sample (the ~300 older tests were written for it) unless a test asks for the full one with localStorage 'toma-sample-full' = '1'. */
function classicForTests() { try { return !!navigator.webdriver && localStorage.getItem('toma-sample-full') !== '1'; } catch { return false; } }
export function seedData(today = new Date()) {
  const r = rng(20261211), noon = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12).getTime(); // timestamps are whole days: the sample is the same all day
  const pick = (a) => a[Math.floor(r() * a.length)];
  const between = (a, b) => a + Math.floor(r() * (b - a + 1));
  const phone = () => `+381 6${pick([0, 1, 2, 3, 4, 5, 6])} ${between(100, 999)} ${between(1000, 9999)}`;
  const out = [];
  const add = (type, o) => { out.push({ type, ...o }); return o; };

  // ---------------- plan, places, hotels ----------------
  add('plan', { id: PLAN_ID, trip: 1, order: 900, name: 'Zlatibor — zimski vikend', ...AGENCY, ...sampleDates(today), destination: 'Zlatibor', photo: 'img/places/zlatibor-tornik.jpg', optimizedAt: noon - 4 * 864e5, objective: 'minKm' });

  const places = [
    ['plc_ns_skola', 'OŠ „Vuk Karadžić“', 'Novi Sad', 'Bulevar oslobođenja 54', 45.2551, 19.8361],
    ['plc_ns_zs', 'Železnička stanica', 'Novi Sad', 'Bulevar Jaše Tomića 4', 45.2652, 19.8296],
    ['plc_bg_zvezdara', 'Vukov spomenik', 'Beograd', 'Bulevar kralja Aleksandra 77', 44.8056, 20.4788],
    ['plc_bg_slavija', 'Slavija', 'Beograd', 'Trg Slavija', 44.8026, 20.4668],
    ['plc_bg_banjica', 'Banjica, tržni centar', 'Beograd', 'Crnotravska 7', 44.7712, 20.4733],
    ['plc_bg_ac', 'Airport City', 'Novi Beograd', 'Omladinskih brigada 88', 44.8193, 20.3905],
    ['plc_zemun', 'Kej oslobođenja', 'Zemun', 'Kej oslobođenja 2', 44.845, 20.4127],
    ['plc_pancevo', 'Autobuska stanica', 'Pančevo', 'Žarka Zrenjanina 1', 44.8703, 20.6447],
    ['plc_kg', 'Autobuska stanica', 'Kragujevac', 'Kneza Miloša 25', 44.0151, 20.9071],
    ['plc_nis', 'Trg kralja Milana', 'Niš', 'Trg kralja Milana', 43.321, 21.8958],
    ['plc_ljig', 'Odmorište Ljig (A2)', 'Ljig', 'Autoput Miloš Veliki', ...LJIG, 'rest'],
  ];
  places.forEach(([id, name, city, address, lat, lng, kind], i) => add('place', { id, name, city, address, lat, lng, kind: kind || 'pickup', order: i }));

  add('hotel', { id: 'htl_vrh', name: 'Hotel Palisad', stars: 4, address: 'Zlatibor', lat: 43.7262, lng: 19.7024, checkIn: '14:00', checkOut: '11:00', photo: 'img/places/zlatibor-panorama.jpg', order: 0 });
  add('hotel', { id: 'htl_kosa', name: 'Hotel Olimp', stars: 4, address: 'Zlatibor', lat: 43.7288, lng: 19.6992, checkIn: '13:00', checkOut: '10:00', photo: 'img/places/zlatibor-visoravan.jpg', order: 1 });

  const types = [
    ['rty_vrh_1', 'htl_vrh', 'single', 1, 64], ['rty_vrh_2', 'htl_vrh', 'double', 2, 48], ['rty_vrh_3', 'htl_vrh', 'triple', 3, 44], ['rty_vrh_4', 'htl_vrh', 'family', 4, 42],
    ['rty_kosa_2', 'htl_kosa', 'double', 2, 39], ['rty_kosa_3', 'htl_kosa', 'triple', 3, 35], ['rty_kosa_4', 'htl_kosa', 'quad', 4, 32],
  ];
  types.forEach(([id, hotelId, kind, beds], i) => add('roomType', { id, hotelId, kind, beds, board: 'HB', order: i })); // real hotel names are labels only: no prices
  const beds = Object.fromEntries(types.map((t) => [t[0], t[3]]));

  const rooms = {};
  const room = (hotelId, typeId, number) => { const id = `rm_${hotelId.slice(4)}_${number}`; rooms[id] = add('room', { id, hotelId, typeId, number: String(number), floor: Math.floor(number / 100), beds: beds[typeId], order: number + (hotelId === 'htl_kosa' ? 1000 : 0) }); return id; };
  for (let n = 101; n <= 106; n++) room('htl_vrh', 'rty_vrh_1', n);
  for (let n = 107; n <= 112; n++) room('htl_vrh', 'rty_vrh_2', n);
  for (let n = 201; n <= 210; n++) room('htl_vrh', 'rty_vrh_2', n);
  for (let n = 211; n <= 216; n++) room('htl_vrh', 'rty_vrh_3', n);
  for (let n = 301; n <= 305; n++) room('htl_vrh', 'rty_vrh_4', n);
  for (let n = 101; n <= 112; n++) room('htl_kosa', 'rty_kosa_2', n);
  for (let n = 201; n <= 208; n++) room('htl_kosa', 'rty_kosa_3', n);
  for (let n = 301; n <= 306; n++) room('htl_kosa', 'rty_kosa_4', n);
  const V = (n) => `rm_vrh_${n}`, K = (n) => `rm_kosa_${n}`;

  // ---------------- fleet ----------------
  const fleet = [
    ['veh_1', 'Setra S 516 HD', 'bus', 'BG 2147-PT', 50, 'Dragan Milić'],
    ['veh_2', 'MAN Lion\'s Coach', 'bus', 'BG 3388-PT', 49, 'Zoran Pejić'],
    ['veh_3', 'Mercedes Sprinter 519', 'minibus', 'BG 5521-PT', 19, 'Ivan Lukić'],
    ['veh_4', 'Mercedes Sprinter 516', 'minibus', 'BG 5522-PT', 19, 'Nenad Gavrilović'],
    ['veh_5', 'VW Transporter T6', 'van', 'BG 7710-PT', 8, 'Saša Mladenović'],
    ['veh_6', 'Isuzu Novo Lux', 'midibus', 'BG 9034-PT', 31, 'Bojan Ćirić'],
  ];
  const FEAT = { bus: ['wc', 'wifi', 'ac', 'usb', 'fridge'], midibus: ['ac', 'usb', 'wifi'], minibus: ['ac', 'usb'], van: ['ac'] };
  fleet.forEach(([id, name, kind, plate, seats, driver], i) => {
    const driverId = `stf_drv_${id.slice(4)}`;
    add('staff', { id: driverId, name: driver, role: 'driver', phone: phone(), license: 'D', languages: ['sr'], order: 100 + i });
    add('vehicle', { id, name, kind, plate, seats, driverId, year: [2019, 2021, 2018, 2022, 2020, 2016][i], features: FEAT[kind], depot: 'Beograd, Autokomanda', order: i });
  });

  // ---------------- groups ----------------
  // ---------------- staff (guides) ----------------
  const staff = [
    ['stf_marko', 'Marko Ilić', 'guide', 'img/people/men-32.jpg', ['sr', 'en']],
    ['stf_vesna', 'Vesna Kostić', 'guide', 'img/people/women-68.jpg', ['sr', 'ru']],
    ['stf_jelena', 'Jelena Pavlović', 'guide', 'img/people/women-44.jpg', ['sr', 'en', 'de']],
    ['stf_nemanja', 'Nemanja Simić', 'guide', 'img/people/men-41.jpg', ['sr', 'en']],
    ['stf_dragoljub', 'Dragoljub Savić', 'guide', 'img/people/men-75.jpg', ['sr']],
  ];
  staff.forEach(([id, name, role, photo, languages], i) => add('staff', { id, name, role, photo, languages, phone: phone(), order: i }));

  const groups = [
    ['grp_skola', 'OŠ „Vuk Karadžić“ — ekskurzija VIII razred', 'school', 'htl_kosa', 'Gordana Ilić (razredna)', 'ŠK-01', 'stf_marko', 'img/places/petrovaradin.jpg'],
    ['grp_penz', 'Udruženje penzionera Zvezdara', 'seniors', 'htl_vrh', 'Radomir Stanković', 'PZ-02', 'stf_vesna', 'img/places/kalemegdan.jpg'],
    ['grp_por', 'Porodični paket „Zimska bajka“', 'families', 'htl_vrh', 'Agencija — Jelena', 'PP-03', 'stf_jelena', 'img/places/zlatibor-vidikovac.jpg'],
    ['grp_nord', 'Nordtek d.o.o. — team building', 'company', 'htl_vrh', 'Tijana Marković (HR)', 'NT-04', 'stf_nemanja', 'img/places/zlatibor-borovi.jpg'],
    ['grp_ind', 'Individualni putnici — jug', 'individual', 'htl_kosa', 'Agencija — Miloš', 'IN-05', null, 'img/places/nis-tvrdjava.jpg'],
  ];
  groups.forEach(([id, name, kind, hotelId, contact, code, guideId, photo], i) => add('group', { id, name, kind, hotelId, contact, contactPhone: phone(), planId: PLAN_ID, nights: 2, code, guideId, photo, order: i }));

  // ---------------- passengers ----------------
  let n = 0;
  const pax = [];
  const person = (o) => {
    const female = o.gender === 'f';
    const p = { id: `pax_${String(++n).padStart(3, '0')}`, firstName: o.firstName || pick(female ? FEMALE : MALE), lastName: o.lastName || pick(SURNAMES), gender: o.gender, age: o.age, birthDate: bornOn(o.age, sampleDates(today).date, n), phone: o.age >= 16 ? phone() : '', groupId: o.groupId, pickupId: o.pickupId, vehicleId: o.vehicleId ?? null, roomId: null, familyId: o.familyId || null, wantsWith: [], tags: o.tags || [], note: '', order: n };
    pax.push(p); return p;
  };
  const sexes = (k) => Array.from({ length: k }, (_, i) => (i % 2 ? 'f' : 'm'));

  // School: 38 pupils (age 14) + 4 teachers, Novi Sad → bus 1
  const boys = [], girls = [], teachers = [];
  for (let i = 0; i < 19; i++) boys.push(person({ gender: 'm', age: 14, groupId: 'grp_skola', pickupId: 'plc_ns_skola', vehicleId: 'veh_1' }));
  for (let i = 0; i < 19; i++) girls.push(person({ gender: 'f', age: 14, groupId: 'grp_skola', pickupId: 'plc_ns_skola', vehicleId: 'veh_1' }));
  teachers.push(person({ firstName: 'Gordana', lastName: 'Ilić', gender: 'f', age: 47, groupId: 'grp_skola', pickupId: 'plc_ns_skola', vehicleId: 'veh_1', tags: ['vođa grupe', 'nastavnik'] }));
  teachers.push(person({ gender: 'f', age: 36, groupId: 'grp_skola', pickupId: 'plc_ns_zs', vehicleId: 'veh_1', tags: ['nastavnik'] }));
  teachers.push(person({ gender: 'm', age: 52, groupId: 'grp_skola', pickupId: 'plc_ns_skola', vehicleId: 'veh_1', tags: ['nastavnik'] }));
  teachers.push(person({ gender: 'm', age: 41, groupId: 'grp_skola', pickupId: 'plc_ns_zs', vehicleId: 'veh_1', tags: ['nastavnik'] }));
  girls[3].tags = ['alergija: orašasti plodovi']; boys[7].tags = ['vegetarijanac']; girls[11].tags = ['alergija: gluten'];
  const pair = (a, b) => { a.wantsWith.push(b.id); b.wantsWith.push(a.id); };
  pair(boys[0], boys[1]); pair(boys[4], boys[5]); pair(girls[0], girls[1]); pair(girls[6], girls[7]); pair(girls[12], girls[13]);
  pair(boys[14], boys[18]); // broken on purpose (18 ends up without a room)

  // Seniors: 8 couples + 12 singles, Zvezdara 16 / Slavija 12 → bus 2
  const couples = [], singles = [];
  for (let i = 0; i < 8; i++) {
    const ln = pick(SURNAMES), fam = `fam_p${i}`, pk = i < 5 ? 'plc_bg_zvezdara' : 'plc_bg_slavija';
    couples.push([person({ lastName: ln, gender: 'm', age: between(64, 79), groupId: 'grp_penz', pickupId: pk, vehicleId: 'veh_2', familyId: fam }), person({ lastName: ln, gender: 'f', age: between(62, 76), groupId: 'grp_penz', pickupId: pk, vehicleId: 'veh_2', familyId: fam })]);
  }
  for (let i = 0; i < 12; i++) singles.push(person({ gender: i < 7 ? 'f' : 'm', age: between(63, 81), groupId: 'grp_penz', pickupId: i < 6 ? 'plc_bg_zvezdara' : 'plc_bg_slavija', vehicleId: 'veh_2' }));
  singles[1].tags = ['otežano kretanje']; singles[9].tags = ['otežano kretanje', 'prizemlje']; couples[2][0].tags = ['dijabetičar'];
  pair(singles[0], singles[2]);

  // Families: 6 families (22), Banjica → bus 2, Zemun + Pančevo → minibus 4
  const famDefs = [
    ['plc_bg_banjica', 'veh_2', [['m', 41], ['f', 38], ['m', 11], ['f', 7]]],
    ['plc_bg_banjica', 'veh_2', [['m', 44], ['f', 42], ['f', 15], ['m', 12], ['m', 8]]],
    ['plc_zemun', 'veh_4', [['m', 36], ['f', 35], ['f', 6], ['m', 3]]],
    ['plc_zemun', 'veh_4', [['f', 39], ['m', 10], ['f', 9]]],
    ['plc_pancevo', 'veh_4', [['m', 45], ['f', 43], ['m', 14]]],
    ['plc_pancevo', 'veh_4', [['f', 33], ['f', 61], ['m', 5]]],
  ];
  const fams = famDefs.map(([pk, veh, members], i) => { const ln = pick(SURNAMES); return members.map(([g, age]) => person({ lastName: ln, gender: g, age, groupId: 'grp_por', pickupId: pk, vehicleId: veh, familyId: `fam_f${i}` })); });
  fams[2][3].tags = ['dečje sedište']; fams[5][2].tags = ['dečje sedište'];

  // Company: 18 colleagues, Airport City → minibus 3
  const nord = sexes(18).map((g, i) => person({ gender: g, age: between(24, 52), groupId: 'grp_nord', pickupId: 'plc_bg_ac', vehicleId: 'veh_3', tags: i === 0 ? ['vođa grupe'] : [] }));
  nord[0].firstName = 'Tijana'; nord[0].gender = 'f'; nord[0].lastName = 'Marković'; nord[1].gender = 'm';
  pair(nord[2], nord[4]); pair(nord[5], nord[9]); // 5 & 9 not together on purpose (info)

  // Individuals: Niš 6 (one couple), Kragujevac 4 → van 5 (8 seats: 2 left without transport)
  const indCouple = [person({ lastName: 'Cvetković', gender: 'm', age: 58, groupId: 'grp_ind', pickupId: 'plc_nis', vehicleId: 'veh_5', familyId: 'fam_i0' }), person({ lastName: 'Cvetković', gender: 'f', age: 55, groupId: 'grp_ind', pickupId: 'plc_nis', vehicleId: 'veh_5', familyId: 'fam_i0' })];
  const ind = [...indCouple];
  ['m', 'f', 'f', 'm'].forEach((g, i) => ind.push(person({ gender: g, age: between(22, 66), groupId: 'grp_ind', pickupId: 'plc_nis', vehicleId: i === 3 ? null : 'veh_5' })));
  ['f', 'm', 'm', 'f'].forEach((g, i) => ind.push(person({ gender: g, age: between(25, 60), groupId: 'grp_ind', pickupId: 'plc_kg', vehicleId: i === 3 ? null : 'veh_5' })));

  // ---------------- rooms ----------------
  const put = (roomId, people) => people.forEach((p) => { p.roomId = roomId; });
  const fill = (roomIds, people) => { let i = 0; for (const id of roomIds) { const cap = rooms[id].beds; put(id, people.slice(i, i + cap)); i += cap; } };
  // Planinski Vrh
  put(V(301), fams[0]);
  put(V(302), fams[1].slice(0, 4)); put(V(213), [...fams[3], fams[1][4]]); // family split + triple over capacity (on purpose)
  put(V(303), fams[2]); put(V(304), fams[4]); put(V(305), fams[5]);
  [107, 108, 109, 110, 111, 112, 201, 202].forEach((nr, i) => put(V(nr), couples[i]));
  const sf = singles.filter((p) => p.gender === 'f'), sm = singles.filter((p) => p.gender === 'm');
  fill([101, 102, 103, 104, 105, 106].map(V), [sf[1], sm[4], sf[5], sf[6], sm[0], sm[1]]);
  put(V(203), [sf[0], sf[2]]); put(V(204), [sf[3], sf[4]]);
  put(V(205), [sm[2], sm[3]]);
  const nf = nord.filter((p) => p.gender === 'f'), nm = nord.filter((p) => p.gender === 'm');
  fill([206, 207, 208].map(V), [nf[0], nf[1], nf[2], nf[3], nf[4], nf[5]]);
  put(V(211), nf.slice(6, 9));
  fill([209, 210].map(V), [nm[0], nm[1], nm[2], nm[3]]);
  put(V(212), nm.slice(4, 7)); put(V(214), nm.slice(7, 9));
  // Hotel Olimp
  put(K(101), teachers.filter((p) => p.gender === 'f')); put(K(102), teachers.filter((p) => p.gender === 'm'));
  fill([301, 302, 303, 201, 202].map(K), boys.slice(0, 18)); // boys[18] has no room yet
  fill([304, 305, 306, 204, 205].map(K), girls.slice(0, 18)); put(K(206), [girls[18]]);
  put(K(103), indCouple);
  const io = ind.slice(2), iof = io.filter((p) => p.gender === 'f'), iom = io.filter((p) => p.gender === 'm');
  put(K(104), iof.slice(0, 2)); put(K(105), iof.slice(2, 4)); put(K(106), iom.slice(0, 2)); put(K(107), iom.slice(2, 4));

  pax.forEach((p) => add('passenger', p));

  // ---------------- routes (result of the "optimizer" — sample) ----------------
  const routes = [
    ['veh_1', '05:30', [['plc_ns_skola', 'pickup', []], ['plc_ns_zs', 'pickup', [[45.259, 19.833]]], ['plc_ljig', 'rest', [[45.2, 19.93], [45.13, 20.07], [45.0, 20.16], [44.92, 20.27], [44.83, 20.22], [44.76, 20.22], ...TRUNK_A]], ['htl_kosa', 'drop', TRUNK_B]]],
    ['veh_2', '06:30', [['plc_bg_zvezdara', 'pickup', []], ['plc_bg_slavija', 'pickup', [[44.804, 20.472]]], ['plc_bg_banjica', 'pickup', [[44.79, 20.47]]], ['plc_ljig', 'rest', [[44.75, 20.42], [44.72, 20.33], [44.68, 20.25], ...TRUNK_A]], ['htl_vrh', 'drop', TRUNK_B]]],
    ['veh_3', '07:00', [['plc_bg_ac', 'pickup', []], ['htl_vrh', 'drop', [[44.8, 20.33], [44.76, 20.25], ...TRUNK_A, LJIG, ...TRUNK_B]]]],
    ['veh_4', '06:15', [['plc_pancevo', 'pickup', []], ['plc_zemun', 'pickup', [[44.86, 20.58], [44.83, 20.5], [44.82, 20.45]]], ['htl_vrh', 'drop', [[44.8, 20.33], [44.76, 20.25], ...TRUNK_A, LJIG, ...TRUNK_B]]]],
    ['veh_5', '06:00', [['plc_nis', 'pickup', []], ['plc_kg', 'pickup', [[43.45, 21.78], [43.56, 21.7], [43.74, 21.42], [43.98, 21.26], [44.03, 21.05]]], ['htl_kosa', 'drop', [[43.99, 20.75], [43.93, 20.55], [43.93, 20.4], [43.875, 20.2], [43.848, 20.04], [43.858, 19.845], [43.755, 19.715]]]]],
  ];
  routes.forEach(([vehicleId, start, stops], i) => add('route', { id: `rte_${vehicleId.slice(4)}`, planId: PLAN_ID, vehicleId, start, stops: stops.map(([ref, kind, via]) => ({ ref, kind, via })), order: i }));

  // ---------------- room rules (placeholders the planner can edit later) ----------------
  const rules = [
    ['capacity', 'error', true, false, {}],
    ['familyTogether', 'error', true, false, {}],
    ['kidsWithAdult', 'error', true, false, { maxAge: 12 }],
    ['genderSeparate', 'warn', true, false, {}],
    ['groupsSeparate', 'warn', true, false, {}],
    ['wantsWith', 'info', true, false, {}],
    ['seniorsLowFloor', 'warn', false, true, { age: 75 }],
    ['groupSameFloor', 'info', false, true, {}],
    ['teacherNearPupils', 'info', false, true, {}],
  ];
  rules.forEach(([key, severity, enabled, placeholder, params], i) => add('rule', { id: `rul_${key}`, key, severity, enabled, placeholder, params, order: i }));

  // ---------------- import history ----------------
  add('import', { id: 'imp_1', kind: 'fleet', file: 'Vozni park.csv', rows: 6, accepted: 6, at: noon - 6 * 864e5, order: 0 });
  add('import', { id: 'imp_2', kind: 'passengers', file: 'Spisak putnika Zlatibor.xlsx', rows: 121, accepted: 120, at: noon - 5 * 864e5, order: 1 });
  add('import', { id: 'imp_3', kind: 'rooming', file: 'rooming-hotel-olimp.jpg', rows: 26, accepted: 24, at: noon - 4 * 864e5, order: 2 });

  return out.map((r) => (r.type === 'plan' || UNSCOPED.includes(r.type) || r.planId ? r : { ...r, planId: PLAN_ID })); // every record names its trip: the plan is a trip (trip: 1) now, not the 'home' plan older records fall back to
}

/** Rows "extracted" from an uploaded file in stage 1 (no real parsing / OCR yet). */
export function sampleExtraction(kind) {
  if (kind === 'fleet') return {
    columns: ['name', 'kind', 'plate', 'seats', 'driver', 'phone'],
    rows: [
      ['Setra S 516 HD', 'autobus', 'BG 2147-PT', '50', 'Dragan Milić', '+381 63 412 7781'],
      ['MAN Lion\'s Coach', 'autobus', 'BG 3388-PT', '49', 'Zoran Pejić', '+381 64 220 1934'],
      ['Mercedes Sprinter 519', 'minibus', 'BG 5521-PT', '19', 'Ivan Lukić', '+381 65 118 4402'],
      ['Mercedes Sprinter 516', 'minibus', 'BG 5522-PT', '19', 'Nenad Gavrilović', ''],
      ['VW Transporter T6', 'kombi', 'BG 7710-PT', '8', 'Saša Mladenović', '+381 60 771 0045'],
      ['Isuzu Novo Lux', 'midibus', 'BG 9O34-PT', '3l', 'Bojan Ćirić', '+381 62 903 4410'],
      ['Mercedes Tourismo', 'autobus', 'NS 118-KL', '53', '', ''],
    ],
    issues: { 3: [['phone', 'missingPhone']], 5: [['plate', 'ocrPlate'], ['seats', 'ocrNumber']], 6: [['driver', 'missingDriver'], ['plate', 'notOwnFleet']] },
  };
  if (kind === 'rooming') return {
    columns: ['hotel', 'room', 'roomType', 'guest1', 'guest2', 'guest3', 'guest4'],
    rows: [
      ['Hotel Olimp', '301', '4-krevetna', 'Luka Petrović', 'Stefan Ilić', 'Aleksa Simić', 'Vuk Tomić'],
      ['Hotel Olimp', '302', '4-krevetna', 'Marko Lazić', 'Uroš Savić', 'Filip Babić', 'Pavle Gajić'],
      ['Hotel Olimp', '201', '3-krevetna', 'Milica Kostić', 'Sara Ristić', 'Dunja Matić', 'Lena Pešić'],
      ['Hotel Olimp', '204', '3-krevetna', 'Teodora Vasić', 'Iva Antić', 'Mila Radić', ''],
      ['Hotel Olimp', '101', '2-krevetna', 'Gordana Ilić', 'Jelena Lukić', '', ''],
      ['Hotel Olimp', '102', '2-krevetna', 'Goran Đukić', 'Dejan Janković', '', ''],
      ['Hotel Olimp', '11O', '2-krevetna', 'Nina Cvetković', 'Pera Cvetković', '', ''],
      ['Hotel Olimp', '206', '3-krevetna', 'Sofija Milenković', '', '', ''],
    ],
    issues: { 2: [['guest4', 'overCapacity']], 6: [['room', 'ocrNumber'], ['guest2', 'unknownGuest']] },
  };
  return {
    columns: ['firstName', 'lastName', 'age', 'gender', 'phone', 'pickup', 'group', 'note'],
    rows: [
      ['Milena', 'Stojanović', '34', 'Ž', '+381 64 551 2290', 'Slavija', 'Penzioneri Zvezdara', ''],
      ['Vladimir', 'Stojanović', '37', 'M', '+381 64 551 2291', 'Slavija', 'Penzioneri Zvezdara', 'suprug'],
      ['Teodor', 'Stojanović', '6', 'M', '', 'Slavija', 'Penzioneri Zvezdara', 'dete, sedište'],
      ['Jovana', 'Marić', '29', 'Ž', '+381 63 908 1123', 'Zemun', 'Nordtek', ''],
      ['Nikola', 'Đurić', '45', 'M', '', 'Zvezdra', 'Penzioneri Zvezdara', ''],
      ['Sanja', 'Kovač', '', 'Ž', '+381 65 330 4471', 'Airport City', 'Nordtek', 'vegetarijanka'],
      ['Petar', 'Nikolić', '71', 'M', '+381 11 245 6789', 'Vukov spomenik', 'Penzioneri Zvezdara', 'otežano kretanje'],
      ['Ana', 'Petrović', '14', 'Ž', '', 'NS Bulevar', 'OŠ Vuk Karadžić', ''],
      ['Ana', 'Petrović', '14', 'Ž', '', 'NS Bulevar', 'OŠ Vuk Karadžić', ''],
      ['Dušan', 'Ilić', '52', 'M', '+381 62 117 0045', 'Niš', 'Individualni', ''],
      ['Marija', 'Ilić', '49', 'Ž', '+381 62 117 0046', 'Niš', 'Individualni', 'želi sa: Dušan Ilić'],
      ['Strahinja', 'Pavlović', '27', 'M', '+381 60 225 8810', 'Kragujevac', 'Individualni', ''],
    ],
    issues: { 2: [['group', 'groupMismatch']], 4: [['phone', 'missingPhone'], ['pickup', 'unknownPickup']], 5: [['age', 'missingAge']], 8: [['firstName', 'duplicate']] },
  };
}
