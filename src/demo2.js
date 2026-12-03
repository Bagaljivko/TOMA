// "Isprobaj TOMA" — three more fictional trips of the sample agency "Super Kamp", next to the Zlatibor sample (user decision 2026-12-01: "the honest version":
// nothing is faked, every feature works on sample data). Dates are always relative to today (departures in 5 / 12 / 20 days) so the sample is never stale.
// Every record goes through store.js like any other (the seed path); every record of a trip carries its planId. All names are invented.
// A few problems are placed on purpose, one per trip, so the first minutes have something to fix.

import { AGENCY } from './sampleagency.js';
import { bornOn } from './samplebirth.js';

function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const MALE = ['Luka', 'Stefan', 'Nikola', 'Mihailo', 'Vuk', 'Lazar', 'Filip', 'Andrej', 'Maksim', 'Danilo', 'Pavle', 'Jovan', 'Marko', 'Uroš', 'Ognjen', 'Dušan', 'Vladimir', 'Radomir', 'Branko', 'Milorad'];
const FEMALE = ['Mia', 'Sara', 'Anja', 'Teodora', 'Lena', 'Jana', 'Katarina', 'Nina', 'Višnja', 'Dunja', 'Iva', 'Tara', 'Milica', 'Jelena', 'Ružica', 'Zorica', 'Slavica', 'Vera', 'Mirjana', 'Dragana'];
const SURNAMES = ['Lazarević', 'Mitrović', 'Vasić', 'Knežević', 'Radovanović', 'Mihajlović', 'Pešić', 'Simić', 'Gavrilović', 'Tomić', 'Babić', 'Vuković', 'Savić', 'Krstić', 'Janković', 'Obradović', 'Stevanović', 'Matić', 'Filipović', 'Bogdanović'];
const pad = (n) => String(n).padStart(2, '0');

/** The three sample trips (plans, places, hotels, rooms, vehicles, groups, travelers, routes, rules, payments, calls, contacts, tasks) — dates relative to `now`. */
export function demoTrips(now = new Date()) {
  const r = rng(20261201), pick = (a) => a[Math.floor(r() * a.length)], between = (a, b) => a + Math.floor(r() * (b - a + 1));
  const phone = () => `+381 6${between(0, 6)} ${between(100, 999)} ${between(1000, 9999)}`;
  const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = (n) => { const d = new Date(day0.getFullYear(), day0.getMonth(), day0.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const hoursAgo = (h) => now.getTime() - h * 36e5;
  const out = [];
  const planStart = new Map(); // plan id → first day (the age of a traveller counts from it)
  const add = (type, o) => { const rec = { type, ...o }; if (type === 'plan') planStart.set(o.id, o.date); out.push(rec); return rec; }; // the pushed record itself, so a later change (a seat, a room) lands in it
  let pn = 0;
  const person = (planId, p, o) => add('passenger', { id: `${planId}_p${String(++pn).padStart(3, '0')}`, firstName: o.firstName || pick(o.gender === 'f' ? FEMALE : MALE), lastName: o.lastName || pick(SURNAMES), gender: o.gender, age: o.age, birthDate: bornOn(o.age, planStart.get(planId) || day(10), pn), phone: o.age >= 16 ? phone() : '', groupId: o.groupId, pickupId: o.pickupId, vehicleId: o.vehicleId || null, roomId: o.roomId || null, familyId: o.familyId || null, wantsWith: [], tags: o.tags || [], order: pn });
  const rules = (planId, extra = {}) => [
    ['capacity', 'error', true, false, {}], ['familyTogether', 'error', true, false, {}], ['kidsWithAdult', 'error', true, false, { maxAge: 12 }], ['genderSeparate', 'warn', true, false, {}],
    ['groupsSeparate', 'warn', true, false, {}], ['wantsWith', 'info', true, false, {}], ['seniorsLowFloor', 'warn', !!extra.low, !extra.low, { age: 75 }], ['groupSameFloor', 'info', false, true, {}], ['teacherNearPupils', 'info', false, true, {}],
  ].forEach(([key, severity, enabled, placeholder, params], i) => add('rule', { id: `${planId}_rul_${key}`, planId, key, severity, enabled, placeholder, params, order: i }));
  const fleet = (planId, list) => list.forEach(([id, name, kind, plate, seats, driver], i) => { const drv = `${planId}_drv${i}`; add('staff', { id: drv, planId, name: driver, role: 'driver', phone: phone(), license: 'D', languages: ['sr'], order: 100 + i }); add('vehicle', { id, planId, name, kind, plate, seats, driverId: drv, year: 2019 + (i % 4), features: ['ac', 'usb'], depot: 'Novi Sad, Autobuska stanica', order: i }); });
  const rooms = (planId, hotelId, defs) => { const made = []; defs.forEach(([typeId, kind, beds, from, to, floorOf]) => { add('roomType', { id: typeId, planId, hotelId, kind, beds, board: 'HB', order: made.length }); for (let n = from; n <= to; n++) { const id = `${planId}_rm${n}`; add('room', { id, planId, hotelId, typeId, number: String(n), floor: floorOf ? floorOf(n) : Math.floor(n / 100), beds, order: n }); made.push({ id, beds, n }); } }); return made; };
  const fillRooms = (roomList, people) => { let i = 0; for (const rm of roomList) { people.slice(i, i + rm.beds).forEach((p) => { p.roomId = rm.id; }); i += rm.beds; if (i >= people.length) break; } };
  const pay = (planId, p, groupId, amount, daysAgo, note) => add('payment', { id: `${planId}_pay${out.length}`, planId, paxId: p.id, groupId, kind: 'in', amount, date: day(-daysAgo), note: note || '' });

  // ===================================================== 1. School trip: OŠ „Lipa“, Novi Sad → Viminacijum → Srebrno jezero, 2 nights
  { const P = 'pln_lipa', G = 'grp_lipa';
    add('plan', { id: P, trip: 1, order: 901, name: 'Ekskurzija OŠ „Lipa“ — Srebrno jezero', ...AGENCY, date: day(5), returnDate: day(7), destination: 'Srebrno jezero', photo: 'img/places/petrovaradin.jpg', currency: 'RSD', startFrom: '06:30', returnTime: '17:00', returnPlace: 'Novi Sad, ispred škole' });
    [['l_skola', 'OŠ „Lipa“', 'Novi Sad', 'Školska 1', 45.2548, 19.8355, 'pickup'], ['l_stanica', 'Železnička stanica', 'Novi Sad', 'Bulevar Jaše Tomića 4', 45.2652, 19.8296, 'pickup'], ['l_vimi', 'Viminacijum', 'Kostolac', 'Arheološki park', 44.7289, 21.2272, 'rest']].forEach(([id, name, city, address, lat, lng, kind], i) => add('place', { id, planId: P, name, city, address, lat, lng, kind, order: i }));
    add('hotel', { id: 'l_hotel', planId: P, name: 'Hotel Danubia Park', stars: 4, address: 'Veliko Gradište', lat: 44.7625, lng: 21.5231, checkIn: '14:00', checkOut: '10:00', order: 0 });
    const rl = rooms(P, 'l_hotel', [['l_t4', 'quad', 4, 101, 124, null], ['l_t2', 'double', 2, 201, 203, null]]);
    fleet(P, [['l_bus1', 'Setra S 415 GT', 'bus', 'NS 2210-LP', 50, 'Milan Perić'], ['l_bus2', 'Neoplan Cityliner', 'bus', 'NS 3375-LP', 49, 'Zoran Bukvić']]);
    add('group', { id: G, planId: P, name: 'OŠ „Lipa“ — VII razred (ekskurzija)', kind: 'school', hotelId: 'l_hotel', contact: 'Dragana Lukić (direktorka)', contactPhone: phone(), nights: 2, code: 'LP-01', price: 11900, rates: [{ date: day(-25), amount: 3000 }, { date: day(-3), amount: 4000 }, { date: day(3), amount: 4900 }], order: 0 });
    const all = [], boys = [], girls = [];
    for (let i = 0; i < 95; i++) { const g = i % 2 ? 'f' : 'm', p = person(P, null, { gender: g, age: 13, groupId: G, pickupId: i % 5 === 4 ? 'l_stanica' : 'l_skola', vehicleId: null }); all.push(p); (g === 'f' ? girls : boys).push(p); }
    // 99 seats, 101 people: the last two children have no seat (the first thing to fix)
    const teachers = [['f', 47, 'Gordana', 'Lukić'], ['m', 52, 'Predrag', 'Stojić'], ['f', 36, 'Marija', 'Đukić'], ['m', 41, 'Saša', 'Rakić'], ['f', 39, 'Jasmina', 'Perić'], ['m', 44, 'Nenad', 'Vidić']].map(([g, age, fn, ln], i) => person(P, null, { gender: g, age, firstName: fn, lastName: ln, groupId: G, pickupId: 'l_skola', vehicleId: i < 3 ? 'l_bus1' : 'l_bus2', tags: i === 0 ? ['vođa grupe', 'nastavnik'] : ['nastavnik'] }));
    // seat counts: bus 1 = 50 (47 pupils + 3 teachers), bus 2 = 49 (46 pupils + 3 teachers)
    all.forEach((p, i) => { p.vehicleId = i < 47 ? 'l_bus1' : i < 93 ? 'l_bus2' : null; });
    girls[3].tags = ['alergija: orašasti plodovi']; boys[7].tags = ['vegetarijanac'];
    fillRooms(rl.filter((x) => x.beds === 4), boys.filter((p) => p.vehicleId)); fillRooms(rl.filter((x) => x.beds === 4).slice(12), girls.filter((p) => p.vehicleId));
    fillRooms(rl.filter((x) => x.beds === 2), teachers);
    add('route', { id: `${P}_r1`, planId: P, vehicleId: 'l_bus1', start: '06:30', stops: [{ ref: 'l_skola', kind: 'pickup', via: [] }, { ref: 'l_vimi', kind: 'rest', via: [] }, { ref: 'l_hotel', kind: 'drop', via: [] }], order: 0 });
    add('route', { id: `${P}_r2`, planId: P, vehicleId: 'l_bus2', start: '06:45', stops: [{ ref: 'l_stanica', kind: 'pickup', via: [] }, { ref: 'l_vimi', kind: 'rest', via: [] }, { ref: 'l_hotel', kind: 'drop', via: [] }], order: 1 });
    rules(P);
    // money: the akontacija of 14 children, 4 already the second installment, one the third; one refund
    all.slice(0, 14).forEach((p, i) => pay(P, p, G, 3000, 24 - (i % 6), 'akontacija'));
    all.slice(0, 4).forEach((p) => pay(P, p, G, 4000, 2, 'druga rata'));
    pay(P, all[1], G, 4900, 1, 'treća rata');
    add('payment', { id: `${P}_pay_refund`, planId: P, paxId: all[30].id, groupId: G, kind: 'refund', amount: 3000, date: day(-2), note: 'povraćaj — dete ne putuje' });
  }

  // ===================================================== 2. Family winter package: Kopaonik, Hotel Jelovac, 5 nights
  { const P = 'pln_jelovac', G = 'grp_jelovac';
    add('plan', { id: P, trip: 1, order: 902, name: 'Porodični zimski paket — Kopaonik', ...AGENCY, date: day(12), returnDate: day(17), destination: 'Kopaonik', photo: 'img/places/zlatibor-visoravan.jpg', currency: 'RSD', startFrom: '07:00', returnTime: '15:00', returnPlace: 'Beograd, Autokomanda' });
    [['k_slavija', 'Slavija', 'Beograd', 'Trg Slavija', 44.8026, 20.4668, 'pickup'], ['k_ak', 'Autokomanda', 'Beograd', 'Železnička 4', 44.8031, 20.4584, 'pickup'], ['k_ibar', 'Odmorište Ibarska magistrala', 'Kraljevo', 'Ibarska magistrala', 43.7227, 20.6872, 'rest']].forEach(([id, name, city, address, lat, lng, kind], i) => add('place', { id, planId: P, name, city, address, lat, lng, kind, order: i }));
    add('hotel', { id: 'k_hotel', planId: P, name: 'Hotel Grand Kopaonik', stars: 4, address: 'Kopaonik', lat: 43.2905, lng: 20.8143, checkIn: '14:00', checkOut: '11:00', order: 0 });
    add('hotel', { id: 'k_hotel2', planId: P, name: 'Hotel Putnik Kopaonik', stars: 4, address: 'Kopaonik', lat: 43.2889, lng: 20.8123, checkIn: '14:00', checkOut: '11:00', order: 1 });
    add('roomType', { id: 'k2_dbl', planId: P, hotelId: 'k_hotel2', kind: 'double', beds: 2, board: 'HB', order: 9 }); for (let n = 101; n <= 108; n++) add('room', { id: `${P}_pk${n}`, planId: P, hotelId: 'k_hotel2', typeId: 'k2_dbl', number: String(n), floor: 1, beds: 2, order: n });
    const rk = rooms(P, 'k_hotel', [['k_apt4', 'family', 4, 101, 106, null], ['k_apt6', 'family', 6, 107, 108, null], ['k_dbl', 'double', 2, 201, 203, null]]);
    fleet(P, [['k_van1', 'Mercedes Sprinter 519', 'minibus', 'BG 6120-KP', 19, 'Ivan Lukić'], ['k_van2', 'Mercedes Sprinter 516', 'minibus', 'BG 6121-KP', 19, 'Nenad Gavrilović']]);
    add('group', { id: G, planId: P, name: 'Porodice — „Zimska bajka“ Kopaonik', kind: 'families', hotelId: 'k_hotel', contact: 'Agencija — Jelena', contactPhone: phone(), nights: 5, code: 'KP-02', price: 46000, rates: [{ date: day(-30), amount: 12000 }, { date: day(-3), amount: 14000 }, { date: day(10), amount: 20000 }], order: 0 });
    const defs = [[['m', 41], ['f', 38], ['m', 11], ['f', 7]], [['m', 44], ['f', 42], ['f', 15], ['m', 12], ['m', 8]], [['m', 36], ['f', 35], ['f', 6]], [['f', 39], ['m', 10], ['f', 9]], [['m', 45], ['f', 43], ['m', 14], ['f', 12]], [['f', 33], ['m', 36], ['m', 5]], [['m', 49], ['f', 47], ['f', 16]]];
    const fams = defs.map((members, i) => { const ln = SURNAMES[i + 3]; return members.map(([g, age]) => person(P, null, { lastName: ln, gender: g, age, groupId: G, pickupId: i % 2 ? 'k_ak' : 'k_slavija', vehicleId: i < 4 ? 'k_van1' : 'k_van2', familyId: `${P}_f${i}` })); });
    fams[2][2].tags = ['dečje sedište']; fams[5][2].tags = ['dečje sedište'];
    // the family of five (fams[1]) is put in a 4-bed apartment: capacity error (the problem to fix)
    fams.forEach((f, i) => { const rm = rk.filter((x) => x.beds === 4 || x.beds === 6)[i]; f.forEach((p) => { p.roomId = rm.id; }); });
    fams[1].forEach((p) => { p.roomId = rk[1].id; });
    add('route', { id: `${P}_r1`, planId: P, vehicleId: 'k_van1', start: '07:00', stops: [{ ref: 'k_slavija', kind: 'pickup', via: [] }, { ref: 'k_ibar', kind: 'rest', via: [] }, { ref: 'k_hotel', kind: 'drop', via: [] }], order: 0 });
    add('route', { id: `${P}_r2`, planId: P, vehicleId: 'k_van2', start: '07:15', stops: [{ ref: 'k_ak', kind: 'pickup', via: [] }, { ref: 'k_ibar', kind: 'rest', via: [] }, { ref: 'k_hotel', kind: 'drop', via: [] }], order: 1 });
    rules(P);
    // first installment paid by every family, the second (due 3 days ago) only by three of them: the rest is late
    fams.forEach((f, i) => { pay(P, f[0], G, 12000 * f.length / 4 | 0, 28 - i, 'akontacija'); if (i < 3) pay(P, f[0], G, 14000 * f.length / 4 | 0, 4, 'druga rata'); });
    fams.slice(0, 2).forEach((f) => pay(P, f[1], G, 6000, 20, 'doplata za ski-pas'));
  }

  // ===================================================== 3. Seniors: Zvezdara pensioners' club to Sokobanja, midibus
  { const P = 'pln_soko', G = 'grp_soko';
    add('plan', { id: P, trip: 1, order: 903, name: 'Penzioneri Zvezdara — Sokobanja', ...AGENCY, date: day(20), returnDate: day(23), destination: 'Sokobanja', photo: 'img/places/kalemegdan.jpg', currency: 'RSD', startFrom: '08:00', returnTime: '14:00', returnPlace: 'Beograd, Vukov spomenik' });
    [['s_vuk', 'Vukov spomenik', 'Beograd', 'Bulevar kralja Aleksandra 77', 44.8056, 20.4788, 'pickup'], ['s_slavija', 'Slavija', 'Beograd', 'Trg Slavija', 44.8026, 20.4668, 'pickup'], ['s_para', 'Odmorište Paraćin', 'Paraćin', 'Auto-put', 43.8667, 21.4081, 'rest']].forEach(([id, name, city, address, lat, lng, kind], i) => add('place', { id, planId: P, name, city, address, lat, lng, kind, order: i }));
    add('hotel', { id: 's_hotel', planId: P, name: 'Hotel Moravica', stars: 3, address: 'Sokobanja', lat: 43.649, lng: 21.8687, checkIn: '14:00', checkOut: '10:00', order: 0 });
    add('hotel', { id: 's_hotel2', planId: P, name: 'Sokoterme Hotel', stars: 3, address: 'Sokobanja', lat: 43.6475, lng: 21.8745, checkIn: '14:00', checkOut: '10:00', order: 1 });
    add('roomType', { id: 's2_dbl', planId: P, hotelId: 's_hotel2', kind: 'double', beds: 2, board: 'HB', order: 9 }); for (let n = 101; n <= 106; n++) add('room', { id: `${P}_st${n}`, planId: P, hotelId: 's_hotel2', typeId: 's2_dbl', number: String(n), floor: 1, beds: 2, order: n });
    const rs = rooms(P, 's_hotel', [['s_dbl', 'double', 2, 101, 108, null], ['s_dbl2', 'double', 2, 201, 208, null], ['s_dbl3', 'double', 2, 301, 304, null]]);
    fleet(P, [['s_midi', 'Isuzu Novo Lux', 'midibus', 'BG 4411-SB', 31, 'Bojan Ćirić']]);
    add('group', { id: G, planId: P, name: 'Penzionerski klub „Zvezdara“', kind: 'seniors', hotelId: 's_hotel', contact: 'Radmila Perišić (predsednica kluba)', contactPhone: phone(), nights: 3, code: 'SB-03', price: 28500, rates: [{ date: day(-14), amount: 8000 }, { date: day(8), amount: 20500 }], order: 0 });
    const people = [];
    for (let i = 0; i < 12; i++) { const ln = SURNAMES[i + 2]; people.push(person(P, null, { lastName: ln, gender: 'm', age: between(64, 78), groupId: G, pickupId: i < 8 ? 's_vuk' : 's_slavija', vehicleId: 's_midi', familyId: `${P}_c${i}` }), person(P, null, { lastName: ln, gender: 'f', age: between(62, 77), groupId: G, pickupId: i < 8 ? 's_vuk' : 's_slavija', vehicleId: 's_midi', familyId: `${P}_c${i}` })); }
    const singles = [person(P, null, { gender: 'f', age: 80, firstName: 'Vera', lastName: 'Ranković', groupId: G, pickupId: 's_vuk', vehicleId: 's_midi', tags: ['otežano kretanje', 'prizemlje'] }), person(P, null, { gender: 'f', age: 71, groupId: G, pickupId: 's_slavija', vehicleId: 's_midi' })];
    const sorted = rs.slice();
    for (let i = 0; i < 12; i++) { const rm = sorted[i]; people.slice(i * 2, i * 2 + 2).forEach((p) => { p.roomId = rm.id; }); }
    singles[0].roomId = sorted.find((x) => x.n === 301).id; // an 80-year-old on the 3rd floor (the problem to fix: seniorsLowFloor)
    singles[1].roomId = sorted.find((x) => x.n === 302).id;
    add('route', { id: `${P}_r1`, planId: P, vehicleId: 's_midi', start: '08:00', stops: [{ ref: 's_vuk', kind: 'pickup', via: [] }, { ref: 's_slavija', kind: 'pickup', via: [] }, { ref: 's_para', kind: 'rest', via: [] }, { ref: 's_hotel', kind: 'drop', via: [] }], order: 0 });
    rules(P, { low: true });
    [...people, ...singles].slice(0, 8).forEach((p, i) => pay(P, p, G, i < 4 ? 28500 : 8000, 12 - (i % 5), i < 4 ? 'uplaćeno u celosti' : 'akontacija'));
  }

  // ===================================================== Zlatibor weekend: two more real hotels next to Palisad and Olimp (empty rooms — drag people in; the hotel switch shows four)
  { const P = 'pln_zlatibor';
    add('hotel', { id: 'htl_mona', planId: P, name: 'Hotel Mona Zlatibor', stars: 4, address: 'Zlatibor', lat: 43.7275, lng: 19.701, checkIn: '14:00', checkOut: '11:00', order: 2 });
    add('hotel', { id: 'htl_tornik', planId: P, name: 'Grand&Sky Hotel Tornik', stars: 5, address: 'Zlatibor', lat: 43.7335, lng: 19.685, checkIn: '14:00', checkOut: '11:00', order: 3 });
    add('roomType', { id: 'rty_mona_2', planId: P, hotelId: 'htl_mona', kind: 'double', beds: 2, board: 'HB', order: 20 }); add('roomType', { id: 'rty_tornik_2', planId: P, hotelId: 'htl_tornik', kind: 'double', beds: 2, board: 'HB', order: 21 });
    for (let n = 101; n <= 112; n++) add('room', { id: `rm_mona_${n}`, planId: P, hotelId: 'htl_mona', typeId: 'rty_mona_2', number: String(n), floor: 1, beds: 2, order: 2000 + n });
    for (let n = 201; n <= 210; n++) add('room', { id: `rm_tornik_${n}`, planId: P, hotelId: 'htl_tornik', typeId: 'rty_tornik_2', number: String(n), floor: 2, beds: 2, order: 3000 + n });
  }

  // ===================================================== earlier calls, contacts, promises (sample data, labelled as earlier calls — never a fake live recording)
  const C = { dir: 'ctc_lipa', hotel: 'ctc_jelovac', rep: 'ctc_roditelji', club: 'ctc_klub', lake: 'ctc_talas', bus: 'ctc_autoprevoz' };
  [[C.dir, 'Dragana Lukić', 'OŠ „Lipa“, direktorka', 'direktorka@lipa-primer.example', phone()], [C.hotel, 'Nenad Savić', 'Hotel Grand Kopaonik, recepcija', '', ''], [C.rep, 'Milica Vukašinović', 'Savet roditelja, VII razred', '', phone()], [C.club, 'Radmila Perišić', 'Penzionerski klub „Zvezdara“', '', phone()], [C.lake, 'Ivana Radić', 'Hotel Danubia Park', '', ''], [C.bus, 'Dragan Milić', 'Autoprevoz Lipa', '', phone()]]
    .forEach(([id, name, org, email, ph], i) => add('contact', { id, name, org, ...(email ? { email } : {}), ...(ph ? { phone: ph } : {}), order: i }));
  const notes = [
    ['note_lipa', 'Raniji razgovor (primer): direktorka Dragana Lukić — polazak je pomeren na 06:30; dve kasne prijave (dva deteta bez mesta u autobusu).', 'Dragana Lukić', C.dir, 'grp_lipa', 30],
    ['note_jelovac', 'Raniji razgovor (primer): Hotel Grand Kopaonik — tražili smo dodatni ležaj; za porodicu od petoro treba veći apartman.', 'Nenad Savić', C.hotel, 'grp_jelovac', 52],
    ['note_roditelji', 'Raniji razgovor (primer): predstavnica roditelja Milica Vukašinović — rate do 20. u mesecu; dete ima alergiju na orašaste plodove.', 'Milica Vukašinović', C.rep, 'grp_lipa', 76],
    ['note_klub', 'Raniji razgovor (primer): predsednica kluba Radmila Perišić — gospođa Vera ne može uz stepenice, treba joj soba u prizemlju.', 'Radmila Perišić', C.club, 'grp_soko', 100],
  ];
  notes.forEach(([id, text, who, contactId, groupId, h], i) => add('note', { id, kind: 'call', text, who, contactId, groupId, at: hoursAgo(h), order: i }));
  [['tsk_1', 'Poslati spisak dece direktorki', day(1), 'grp_lipa', 'note_lipa', C.dir, 'Dragana Lukić'], ['tsk_2', 'Potvrditi veći apartman za porodicu od petoro (i dodatni ležaj)', day(2), 'grp_jelovac', 'note_jelovac', C.hotel, 'Nenad Savić'], ['tsk_3', 'Javiti roditeljima rate do 20.', day(3), 'grp_lipa', 'note_roditelji', C.rep, 'Milica Vukašinović'], ['tsk_4', 'Premestiti gospođu Veru u prizemlje', day(4), 'grp_soko', 'note_klub', C.club, 'Radmila Perišić']]
    .forEach(([id, title, due, groupId, noteId, contactId, who], i) => add('task', { id, title, due, groupId, noteId, contactId, who, source: 'promise', order: i }));
  // the agency's hotel catalogue (unscoped, planId 'agency'): real hotel names + place + stars only; "Korišćen n×" comes from the trips' hotels. One possible duplicate on purpose.
  [['Hotel Palisad', 'Zlatibor', 4, 1], ['Hotel Olimp', 'Zlatibor', 4, 0], ['Hotel Mona Zlatibor', 'Zlatibor', 4, 1], ['Grand&Sky Hotel Tornik', 'Zlatibor', 4, 0], ['Hotel Grand Kopaonik', 'Kopaonik', 4, 1], ['Hotel Putnik Kopaonik', 'Kopaonik', 3, 0],
    ['Hotel Moravica', 'Sokobanja', 3, 0], ['Sokoterme Hotel', 'Sokobanja', 4, 1], ['Hotel Danubia Park', 'Veliko Gradište', 4, 0], ['Hotel Palisad Zlatibor', 'Zlatibor', 4, 0], ['Hotel Omorika Tara', 'Tara', 3, 0], ['Hotel Breza Vrnjačka Banja', 'Vrnjačka Banja', 4, 0]]
    .forEach(([name, city, st, fav], i) => add('hotelcat', { id: `hc_${i}`, planId: 'agency', name, city, stars: st, favorite: fav, source: 'manual' }));
  return out;
}
