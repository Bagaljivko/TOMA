// UI text: Serbian (Latin script, default) and English. Data (names, places, hotels) is never translated.
// Plural keys hold arrays — sr: [one, few, many] (1 putnik / 2 putnika / 5 putnika), en: [one, other].
import { local } from './store.js';

const sr = {
  'html.lang': 'sr-Latn',
  'nav.data': 'Podaci', 'nav.groups': 'Grupe i putnici', 'nav.groupsShort': 'Grupe', 'nav.routes': 'Rute', 'nav.rooms': 'Sobe', 'nav.settings': 'Podešavanja',
  'common.close': 'Zatvori', 'common.cancel': 'Otkaži', 'common.actions': 'Radnje', 'common.resize': 'Prevuci za promenu širine · dvoklik vraća', 'common.undo': 'Poništi', 'common.stage2': 'Stiže u sledećoj fazi — ovo je prikaz ekrana.', 'common.soon': 'Uskoro', 'common.back': 'Nazad', 'common.edit': 'Izmeni', 'common.save': 'Sačuvaj', 'common.saved': 'Sačuvano', 'common.remove': 'Ukloni', 'common.delete': 'Obriši', 'common.noResults': 'Nema rezultata.', 'common.ok': 'U redu',
  'fmt.hm': '{h} h {m} min', 'fmt.m': '{m} min',
  'ago.now': 'upravo sada', 'ago.min': 'pre {n} min', 'ago.h': 'pre {n} h',
  'pax.count': ['{n} putnik', '{n} putnika', '{n} putnika'],
  'sync.off': 'Samo na ovom uređaju', 'sync.local': 'Drive povezan', 'sync.reconnect': 'Poveži ponovo',
  'store.error': 'Čuvanje na uređaju nije uspelo. Proveri slobodan prostor.',

  'routes.fit': 'Prikaži sve', 'routes.optimize': 'Optimizuj', 'routes.map': 'Mapa ruta', 'routes.optimizing': 'Računam rute…', 'routes.optimizingSub': '{v} vozila · {p} putnika · kapaciteti i vremena', 'routes.optimizedDemo': 'Prikaz: rute su iz primera plana. Pravi proračun stiže u sledećoj fazi.', 'routes.list': 'Vozila i stanice',
  'routes.tab.vehicles': 'Vozila', 'routes.tab.stops': 'Stanice', 'routes.tab.groups': 'Grupe',
  'routes.kpi.km': 'Ukupno km', 'routes.kpi.time': 'Vreme vožnje', 'routes.kpi.lastArrival': 'poslednji dolazak {time}', 'routes.kpi.vehicles': 'Vozila', 'routes.kpi.seats': '{n} mesta', 'routes.kpi.pax': 'Putnici u vozilima', 'routes.kpi.unserved': 'Bez prevoza',
  'routes.all': 'Sva vozila', 'routes.vehicles': 'Vozila', 'routes.vehiclesUsed': '{n} od {of} u upotrebi', 'routes.reserve': 'rezerva — nije u planu', 'routes.stopsOf': 'Stanice — {v}',
  'routes.restMin': 'pauza {n} min', 'routes.arrival': 'dolazak', 'routes.departs': 'polazak {time}', 'routes.loadAfter': 'Putnika u vozilu posle stanice', 'routes.loadShort': '{n}/{of} u vozilu',
  'routes.unservedTitle': 'Putnici bez prevoza', 'routes.unservedHint': 'Nema mesta u vozilu koje prolazi kroz njihovo polazište. Dodeli ih vozilu ili uključi rezervno vozilo.', 'routes.unservedAt': '{n} bez prevoza · {city}', 'routes.groups': 'Grupe u planu',
  'routes.m.showRoute': 'Prikaži rutu', 'routes.m.vehicle': 'Podaci o vozilu', 'routes.m.callDriver': 'Pozovi vozača', 'routes.m.exclude': 'Isključi iz plana', 'routes.m.showOnMap': 'Prikaži na mapi', 'routes.m.paxAtStop': 'Putnici na stanici', 'routes.m.up': 'Pomeri ranije', 'routes.m.down': 'Pomeri kasnije', 'routes.m.assign': 'Dodeli vozilu…', 'routes.m.openGroup': 'Otvori grupu',
  'routes.reordered': 'Redosled stanica je promenjen — vremena su preračunata.', 'routes.noVehicle': 'Nije dodeljen', 'routes.assignTitle': 'Vozilo za: {name}', 'routes.freeSeats': 'slobodno mesta: {n}', 'routes.full': 'Puno', 'routes.assignHint': 'Prikazana su vozila čija ruta prolazi kroz polazište putnika.', 'routes.noRouteHere': 'Nijedna ruta ne prolazi kroz polazište ovog putnika.', 'routes.assigned': '{name} → {v}',
  'vehicle.kind.bus': 'autobus', 'vehicle.kind.minibus': 'minibus', 'vehicle.kind.van': 'kombi', 'vehicle.kind.midibus': 'midibus', 'vehicle.seats': 'Mesta', 'vehicle.driver': 'Vozač', 'vehicle.depot': 'Garaža',

  'rooms.undo': 'Poništi poslednje premeštanje', 'rooms.rules': 'Pravila', 'rooms.sub': '{used} od {beds} kreveta zauzeto · {rooms} soba', 'rooms.noRoom': 'Bez sobe', 'rooms.hotelInfo': 'Hotel i tipovi soba', 'rooms.issues': 'Upozorenja', 'rooms.allGroups': 'Sve grupe', 'rooms.onlyIssues': 'Samo sobe sa problemom', 'rooms.roomN': 'Soba {n}', 'rooms.free': 'Slobodna', 'rooms.bedsOf': '{n} od {beds} kreveta', 'rooms.floor': '{n}. sprat', 'rooms.noIssues': 'Nema prekršenih pravila.', 'rooms.allPlaced': 'Svi putnici imaju sobu.',
  'rooms.dragHint': 'Prevuci putnika u sobu. Desni klik za više opcija.', 'rooms.dragHintTouch': 'Pritisni i drži putnika, pa ga prevuci u sobu.',
  'rooms.moved': '{who} → soba {room}', 'rooms.unassigned': '{who} — bez sobe', 'rooms.nothingToUndo': 'Nema šta da se poništi.', 'rooms.undone': 'Poništeno',
  'rooms.m.moveTo': 'Premesti u sobu…', 'rooms.m.moveFamily': 'Premesti celu porodicu…', 'rooms.m.unassign': 'Ukloni iz sobe', 'rooms.m.details': 'Podaci o putniku', 'rooms.m.emptyRoom': 'Isprazni sobu', 'rooms.m.showIssues': 'Prikaži upozorenja',
  'rooms.moveN': 'Premesti {n} putnika', 'rooms.moveWho': 'Premesti: {who}', 'rooms.freeN': 'slobodno {n}', 'rooms.full': 'puna',
  'sev.errors': 'Greške', 'sev.warns': 'Upozorenja', 'sev.infos': 'Napomene', 'sev.error': 'Greška', 'sev.warn': 'Upozorenje', 'sev.info': 'Napomena',
  'roomKind.single': 'Jednokrevetna', 'roomKind.double': 'Dvokrevetna', 'roomKind.triple': 'Trokrevetna', 'roomKind.family': 'Porodični apartman', 'roomKind.quad': 'Četvorokrevetna',
  'hotel.checkInOut': 'Prijava od {in} · odjava do {out}', 'hotel.type': 'Tip sobe', 'hotel.rooms': 'Sobe', 'hotel.beds': 'Kreveti', 'hotel.taken': 'Zauzeto',
  'rules.intro': 'Pravila za raspored su za sada probna: možeš ih uključiti, isključiti i odrediti koliko su važna. Nova pravila stižu kasnije.', 'rules.severity': 'Važnost', 'rules.maxAge': 'do godina:', 'rules.add': 'Novo pravilo',
  'rule.capacity.name': 'Kapacitet sobe', 'rule.capacity.desc': 'U sobi ne sme biti više putnika nego kreveta.', 'rule.capacity.issue': 'Soba {room}: {n} putnika na {beds} kreveta',
  'rule.familyTogether.name': 'Porodica zajedno', 'rule.familyTogether.desc': 'Članovi iste porodice spavaju u istoj sobi.', 'rule.familyTogether.issue': 'Porodica {family} je razdvojena (sobe {rooms})',
  'rule.kidsWithAdult.name': 'Deca uz odraslu osobu', 'rule.kidsWithAdult.desc': 'Dete do {maxAge} godina mora imati odraslu osobu u sobi.', 'rule.kidsWithAdult.issue': 'Soba {room}: dete do {age} god. bez odrasle osobe',
  'rule.genderSeparate.name': 'Odvojeno po polu', 'rule.genderSeparate.desc': 'Muškarci i žene koji nisu porodica ne dele sobu (od 12 godina).', 'rule.genderSeparate.issue': 'Soba {room}: mešoviti pol, nisu porodica',
  'rule.groupsSeparate.name': 'Grupe se ne mešaju', 'rule.groupsSeparate.desc': 'U sobi su putnici iz iste grupe.', 'rule.groupsSeparate.issue': 'Soba {room}: putnici iz različitih grupa',
  'rule.wantsWith.name': '„Želi sa“', 'rule.wantsWith.desc': 'Putnici koji su tražili da budu zajedno dobijaju istu sobu.', 'rule.wantsWith.issue': '{a} i {b} žele zajedno, a u različitim su sobama',
  'rule.seniorsLowFloor.name': 'Stariji na nižem spratu', 'rule.seniorsLowFloor.desc': 'Putnici od {age}+ godina ili sa otežanim kretanjem — prizemlje ili 1. sprat.',
  'rule.groupSameFloor.name': 'Grupa na istom spratu', 'rule.groupSameFloor.desc': 'Sobe jedne grupe su na istom spratu, jedna do druge.',
  'rule.teacherNearPupils.name': 'Nastavnik blizu učenika', 'rule.teacherNearPupils.desc': 'Bar jedan nastavnik na svakom spratu sa učenicima.',

  'rooms.hotels': 'Hoteli', 'hotel.stars': ['{n} zvezdica', '{n} zvezdice', '{n} zvezdica'], 'hotel.bedsTaken': 'Zauzeto kreveta',
  'groups.all': 'Sve grupe', 'groups.trip': 'Plan putovanja', 'groups.departures': 'POLASCI', 'groups.f.warn': 'Upozorenja', 'groups.f.noGuide': 'Bez vodiča',
  'groups.hotels': ['{n} hotel', '{n} hotela', '{n} hotela'], 'groups.vehicles': ['{n} vozilo', '{n} vozila', '{n} vozila'],
  'groups.kpi.groups': ['grupa', 'grupe', 'grupa'], 'groups.kpi.pax': ['putnik', 'putnika', 'putnika'], 'groups.kpi.warn': ['upozorenje', 'upozorenja', 'upozorenja'],
  'groups.col.code': 'KOD', 'groups.col.group': 'GRUPA', 'groups.col.dep': 'POLAZAK', 'groups.col.pax': 'PUTNIKA', 'groups.col.vehicle': 'VOZILO', 'groups.col.hotel': 'HOTEL', 'groups.col.guide': 'VODIČ', 'groups.col.status': 'STATUS',
  'groups.st.ok': 'Spremno', 'groups.st.noGuide': 'Bez vodiča', 'groups.st.noRoom': ['{n} bez sobe', '{n} bez sobe', '{n} bez sobe'], 'groups.st.noBus': ['{n} bez prevoza', '{n} bez prevoza', '{n} bez prevoza'],
  'groups.newPax': 'Novi putnik', 'groups.new': 'Nova grupa', 'groups.search': 'Pretraži grupe i putnike', 'groups.sub': '{g} grupa · {p} putnika', 'groups.pick': 'Izaberi grupu sa leve strane.', 'groups.pickPax': 'Izaberi putnika', 'groups.pickPaxHint': 'Ovde menjaš podatke, oznake, porodicu i „želi sa“.',
  'groups.kids': ['{n} dete', '{n} deteta', '{n} dece'], 'groups.families': ['{n} porodica', '{n} porodice', '{n} porodica'],
  'groups.stat.pax': 'putnika', 'groups.stat.kids': 'dece', 'groups.stat.families': 'porodica', 'groups.stat.avgAge': 'prosek god.', 'groups.stat.noRoom': 'bez sobe', 'groups.stat.noBus': 'bez prevoza',
  'groups.pickups': 'Polazišta', 'groups.destination': 'Smeštaj', 'groups.nights': '{n} noćenja', 'groups.searchPax': 'Pretraži putnike', 'groups.paxAdded': 'Dodat putnik: {name}', 'groups.created': 'Grupa je napravljena',
  'groups.m.open': 'Otvori grupu', 'groups.m.addPax': 'Dodaj putnika', 'groups.m.delete': 'Obriši grupu', 'groups.deleteText': 'Grupa „{name}“ i njeni putnici biće uklonjeni iz plana.', 'groups.m.inRooms': 'Prikaži u sobama', 'groups.m.call': 'Pozovi',
  'group.kind': 'Vrsta grupe', 'group.kind.school': 'Škola', 'group.kind.seniors': 'Penzioneri', 'group.kind.families': 'Porodice', 'group.kind.company': 'Kompanija', 'group.kind.individual': 'Individualni',
  'group.name': 'Naziv grupe', 'group.namePh': 'npr. Gimnazija Kraljevo — ekskurzija', 'group.nights': 'Noćenja', 'group.contact': 'Kontakt osoba', 'group.edit': 'Izmeni grupu',
  'filter.all': 'Svi', 'filter.family': 'Porodice', 'filter.child': 'Deca', 'filter.m': 'Muški', 'filter.f': 'Ženski', 'filter.wants': 'Želi sa', 'filter.tags': 'Napomene', 'filter.noRoom': 'Bez sobe',
  'tag.child': 'Dete', 'tag.childAge': '{n} god.', 'tag.family': 'Porodica',
  'pax.name': 'Ime i prezime', 'pax.firstName': 'Ime', 'pax.lastName': 'Prezime', 'pax.age': 'Godine', 'pax.ageShort': 'God.', 'pax.gender': 'Pol', 'pax.genderShort': 'Pol', 'pax.gender.f': 'Ženski', 'pax.gender.m': 'Muški', 'pax.g.f': 'Ž', 'pax.g.m': 'M', 'pax.f1': 'Ž', 'pax.m1': 'M',
  'pax.phone': 'Telefon', 'pax.pickup': 'Polazište', 'pax.room': 'Soba', 'pax.vehicle': 'Vozilo', 'pax.vehicleShort': 'Vozilo', 'pax.tags': 'Oznake', 'pax.wantsWith': 'Želi da bude sa', 'pax.note': 'Napomena',
  'pax.family': 'Porodica', 'pax.noFamily': 'Nije u porodici', 'pax.familyOf': 'Porodica {name}', 'pax.newFamily': '+ Nova porodica', 'pax.addWants': '+ Dodaj osobu', 'pax.noWants': 'Nema želja', 'pax.newTag': 'Nova oznaka (npr. bez laktoze)',
  'meta.changed': 'Izmenio/la {who}, {when}', 'meta.created': 'uneo/la {who}', 'meta.import': 'uvoz iz fajla', 'meta.planner': 'Planer',

  'data.sub': 'Uvezi vozni park, spiskove putnika i rooming liste — proveri pre nego što uđu u plan.',
  'data.kind.fleet': 'Vozni park', 'data.kind.passengers': 'Spisak putnika', 'data.kind.rooming': 'Rooming lista',
  'data.desc.fleet': 'Vozila, tablice, broj mesta i vozači.', 'data.desc.passengers': 'Ime, godine, pol, telefon, polazište i grupa.', 'data.desc.rooming': 'Hoteli, sobe i ko je u kojoj sobi.',
  'data.count.fleet': ['{n} vozilo u planu', '{n} vozila u planu', '{n} vozila u planu'], 'data.count.pax': ['{n} putnik u planu', '{n} putnika u planu', '{n} putnika u planu'], 'data.count.rooming': '{h} hotela · {r} soba u planu',
  'data.drop': 'Prevuci fajl ovde', 'data.dropTouch': 'Izaberi fajl ili fotografiši spisak', 'data.photo': 'fotografija', 'data.chooseFile': 'Izaberi fajl', 'data.takePhoto': 'Fotografiši', 'data.trySample': 'Primer', 'data.template': 'Preuzmi šablon (CSV)',
  'data.history': 'Istorija uvoza', 'data.h.file': 'Fajl', 'data.h.kind': 'Vrsta', 'data.h.rows': 'Redova', 'data.h.when': 'Kada', 'data.h.by': 'Ko',
  'data.sampleFile.fleet': 'primer — vozni park.xlsx', 'data.sampleFile.passengers': 'primer — novi putnici.xlsx', 'data.sampleFile.rooming': 'primer — rooming lista.jpg',
  'data.reading': 'Čitam fajl', 'data.step1': 'Prepoznajem kolone…', 'data.step2': 'Proveravam redove…', 'data.readFailed': 'Fajl nije moguće pročitati.', 'data.sample': 'primer',
  'data.review': 'Proveri pre uvoza', 'data.discard': 'Odbaci', 'data.import': 'Uvezi', 'data.importN': 'Uvezi {n}', 'data.photoHint': 'Uporedi prepoznate redove sa fotografijom.', 'data.stage1Note': 'Faza 1: Excel i fotografije još se ne čitaju — prikazani su primer prepoznatih redova. CSV fajlovi se čitaju stvarno.',
  'data.show.all': 'Svi redovi', 'data.show.issues': 'Za proveru', 'data.show.off': 'Isključeni', 'data.rows': 'Redova u fajlu', 'data.willImport': 'Biće uvezeno', 'data.toCheck': 'Za proveru',
  'data.column': 'Kolona', 'data.skipCol': '— preskoči —', 'data.rowN': 'Red {n}', 'data.all': 'Svi redovi', 'data.ok': 'U redu', 'data.nothing': 'Nijedan red nije izabran.', 'data.imported': 'Uvezeno {n} redova. (Faza 1: zapisano u istoriju, plan se ne menja.)',
  'field.name': 'Vozilo', 'field.kind': 'Tip', 'field.plate': 'Tablice', 'field.seats': 'Mesta', 'field.driver': 'Vozač', 'field.phone': 'Telefon', 'field.firstName': 'Ime', 'field.lastName': 'Prezime', 'field.age': 'Godine', 'field.gender': 'Pol', 'field.pickup': 'Polazište', 'field.group': 'Grupa', 'field.note': 'Napomena', 'field.hotel': 'Hotel', 'field.room': 'Soba', 'field.roomType': 'Tip sobe', 'field.guest1': 'Gost 1', 'field.guest2': 'Gost 2', 'field.guest3': 'Gost 3', 'field.guest4': 'Gost 4', 'field.skip': 'preskočeno',
  'issue.missingPhone': 'Nedostaje telefon', 'issue.ocrPlate': 'Proveri tablice („O“ ili „0“?)', 'issue.ocrNumber': 'Broj nije jasno pročitan', 'issue.missingDriver': 'Nedostaje vozač', 'issue.notOwnFleet': 'Vozilo nije u našem voznom parku', 'issue.overCapacity': 'Više gostiju nego kreveta', 'issue.unknownGuest': 'Gost nije na spisku putnika', 'issue.groupMismatch': 'Dete u grupi penzionera?', 'issue.unknownPickup': 'Nepoznato polazište — „Zvezdara“?', 'issue.missingAge': 'Nedostaju godine', 'issue.duplicate': 'Mogući duplikat (red 8)', 'issue.missingValue': 'Prazno polje',

  'about.title': 'O aplikaciji', 'about.acr': 'Turistički Optimizator Maršruta i Aranžmana', 'about.replay': 'Pusti uvodnu animaciju', 'about.hint': 'Dodirni ikonicu za uvodnu animaciju',
  'about.stage': 'Faza 1 · primer podataka', 'about.lead': 'Planiranje grupnih putovanja na jednom mestu: ko putuje, kojim vozilom, kojim redom i u kojoj sobi.',
  'about.f.groups': 'Grupe i putnici', 'about.f.groupsD': 'Ko putuje, sa kim i šta želi', 'about.f.routes': 'Rute', 'about.f.routesD': 'Vozila, stanice i redosled na mapi', 'about.f.rooms': 'Sobe', 'about.f.roomsD': 'Raspored po sobama uz upozorenja', 'about.f.data': 'Podaci', 'about.f.dataD': 'Uvoz spiskova i dokumenata',
  'about.offline': 'Radi bez interneta, osim mape', 'about.local': 'Podaci na uređaju, Google Drive po izboru', 'about.langs': 'Srpski i engleski',
  'about.wn': 'Šta je novo u {v}', 'about.credits': 'Mapa: OpenFreeMap, © OpenMapTiles, © OpenStreetMap saradnici · Leaflet · MapLibre · font Geist (SIL OFL)',
  'wn.title': 'Šta je novo', 'wn.02.icon': 'Nova ikonica i paleta Mastilo', 'wn.02.intro': 'Kratka uvodna animacija sa značenjem imena TOMA', 'wn.02.about': 'Nova strana „O aplikaciji“',
  'wn.01.google': 'Google prijava jednom, posle ostaješ prijavljen', 'wn.01.privacy': 'Politika privatnosti na srpskom i engleskom', 'wn.01.screens': 'Prvi ekrani: Podaci, Grupe, Rute, Sobe, Podešavanja',
  'set.sub': 'Jezik, izgled, Google Drive i tim', 'set.general': 'Opšte', 'set.language': 'Jezik', 'set.languageHint': 'Jezik aplikacije na ovom uređaju', 'set.theme': 'Izgled', 'set.themeHint': 'Svetla, tamna ili kao na uređaju', 'set.ts': 'Veličina teksta', 'set.tsHint': 'Sistem prati podešavanje telefona ili računara · Ctrl/⌘ + i −', 'set.ts.system': 'Sistem', 'set.ts.s': 'Mala', 'set.ts.m': 'Normalna', 'set.ts.l': 'Velika', 'set.ts.xl': 'Najveća', 'set.ts.toast': 'Veličina teksta: {v}',
  'set.intro': 'Uvodna animacija', 'set.introHint': 'Kratko, jednom pri pokretanju', 'set.on': 'Uključeno', 'set.off': 'Isključeno',
  'set.theme.system': 'Sistem', 'set.theme.light': 'Svetla', 'set.theme.dark': 'Tamna',
  'set.drive': 'Google Drive', 'set.drive.connected': 'Povezano', 'set.drive.off': 'Nije povezano', 'set.drive.offHint': 'Poveži jednom — TOMA posle sam obnavlja pristup, bez ponovne prijave.', 'set.drive.connect': 'Poveži Google Drive', 'set.drive.connecting': 'Povezivanje…', 'set.drive.disconnect': 'Prekini vezu', 'set.drive.disconnectText': 'TOMA više neće imati pristup tvom Google Drive-u na ovom uređaju. Podaci na uređaju ostaju.', 'set.drive.disconnected': 'Veza sa Google Drive-om je prekinuta.', 'set.drive.done': 'Google Drive je povezan.',
  'set.drive.reconnect': 'Pristup je istekao', 'set.drive.reconnectBtn': 'Poveži ponovo', 'set.drive.stays': 'Ostaješ prijavljen', 'set.drive.short': 'Kratkotrajan pristup',
  'set.drive.note': 'Faza 1: podaci su samo na ovom uređaju. Sinhronizacija preko Drive-a (fascikla „TOMA“) i rad više članova tima stižu u sledećoj fazi.',
  'set.team': 'Tim', 'set.you': 'ti', 'set.agency': '{a}', 'set.myName': 'Moje ime (vidi se uz izmene)', 'set.invite': 'Pozovi člana tima', 'set.inviteHint': 'Koordinatori, vodiči i vozači sa svojim pravima.',
  'role.planner': 'Planer', 'role.planner.d': 'Pravi planove, rute i raspored soba.', 'role.coordinator': 'Koordinator', 'role.coordinator.d': 'Menja grupe i putnike.', 'role.guide': 'Vodič', 'role.guide.d': 'Vidi svoju grupu, spiskove i sobe.', 'role.driver': 'Vozač', 'role.driver.d': 'Vidi svoju rutu i stanice.',
  'set.app': 'Aplikacija', 'set.install': 'Instaliraj TOMA', 'set.installHint': 'Kao prava aplikacija: na početnom ekranu ili u svom prozoru, radi i bez interneta.', 'set.installIos': 'Safari → Deli → Dodaj na početni ekran', 'set.installed': 'TOMA je instalirana', 'set.installedHint': 'Radi i bez interneta (osim mape).',
  'set.privacy': 'Politika privatnosti', 'set.privacyHint': 'Koji se podaci čuvaju, gde, i kako ih obrisati', 'set.update': 'Proveri ažuriranja', 'set.version': 'Verzija {v}', 'set.shortcuts': 'Prečice na tastaturi', 'set.shortcutsHint': '1–5 ekrani · {mod}+K pretraga · ? pomoć', 'set.reset': 'Vrati primer plana', 'set.resetHint': 'Briše izmene na ovom uređaju i ponovo učitava primer.', 'set.resetText': 'Sve izmene na ovom uređaju biće obrisane i učitaće se primer plana „Zlatibor — zimski vikend“.', 'set.resetOk': 'Vrati primer', 'set.resetDone': 'Primer plana je ponovo učitan.',

  'update.ready': 'Nova verzija je spremna.', 'update.reload': 'Osveži', 'update.loading': 'Učitavam…', 'update.updating': 'Učitavam novu verziju…', 'update.latest': 'Imaš najnoviju verziju.', 'update.offline': 'Nema interneta.', 'update.unsupported': 'Provera nije dostupna u ovom pregledaču.',
  'install.bar': 'Instaliraj TOMA', 'install.barSub': 'Brže otvaranje, ceo ekran, radi i bez interneta', 'install.btn': 'Instaliraj', 'install.done': 'TOMA je instalirana.', 'install.why': 'Na početnom ekranu, preko celog ekrana, radi i bez interneta.',
  'install.inApp': 'Otvori ovu stranicu u Safariju (iPhone) ili Chrome-u (Android) — iz ove aplikacije instalacija nije moguća.',
  'install.ios1': 'Dodirni dugme Deli (kvadrat sa strelicom) u Safariju.', 'install.ios2': 'Izaberi „Dodaj na početni ekran“.', 'install.ios3': 'Dodirni „Dodaj“ i otvori TOMA sa početnog ekrana.',
  'install.and1': 'Otvori meni pregledača (⋮).', 'install.and2': 'Izaberi „Instaliraj aplikaciju“.', 'install.and3': 'Potvrdi — TOMA se otvara u svom prozoru.',
  'kbd.general': 'Opšte', 'kbd.screens': 'Prelazak na ekran', 'kbd.palette': 'Brza pretraga i komande', 'kbd.help': 'Ova pomoć', 'kbd.esc': 'Zatvori prozor ili meni', 'kbd.vehicle': 'Prethodno / sledeće vozilo', 'kbd.fit': 'Prikaži sve na mapi', 'kbd.optimize': 'Optimizuj rute', 'kbd.hotel': 'Sledeći hotel', 'kbd.move': 'Premesti izabranog putnika', 'kbd.unassign': 'Ukloni iz sobe', 'kbd.undo': 'Poništi premeštanje', 'kbd.rightClick': 'Desni klik', 'kbd.menu': 'Meni sa opcijama', 'kbd.newGroup': 'Nova grupa', 'kbd.search': 'Pretraga', 'kbd.rows': 'Kretanje kroz putnike', 'kbd.import': 'Uvezi proverene redove',
  'pal.title': 'Pretraga', 'pal.ph': 'Ekran, grupa, putnik ili komanda…', 'pal.short': 'Pretraga', 'pal.screen': 'Ekran', 'pal.group': 'Grupa', 'pal.action': 'Komanda', 'pal.theme': 'Promeni izgled (sistem / svetla / tamna)',
  'auth.e.offline': 'Nema interneta.', 'auth.e.load': 'Google prijava se nije učitala. Proveri internet.', 'auth.e.stuck': 'Google nije odgovorio. Pokušaj ponovo.', 'auth.e.denied': 'Pristup nije odobren.', 'auth.e.failed': 'Povezivanje sa Google-om nije uspelo.', 'auth.e.cancelled': 'Prijava je otkazana.', 'auth.e.popup': 'Pregledač je blokirao Google prozor — dozvoli iskačuće prozore.', 'auth.e.expired': 'Pristup Google Drive-u je istekao — poveži ponovo.',
};

const en = {
  'html.lang': 'en',
  'nav.data': 'Data', 'nav.groups': 'Groups & passengers', 'nav.groupsShort': 'Groups', 'nav.routes': 'Routes', 'nav.rooms': 'Rooms', 'nav.settings': 'Settings',
  'common.close': 'Close', 'common.cancel': 'Cancel', 'common.actions': 'Actions', 'common.resize': 'Drag to resize · double-click to reset', 'common.undo': 'Undo', 'common.stage2': 'Coming in the next stage — this is a screen preview.', 'common.soon': 'Soon', 'common.back': 'Back', 'common.edit': 'Edit', 'common.save': 'Save', 'common.saved': 'Saved', 'common.remove': 'Remove', 'common.delete': 'Delete', 'common.noResults': 'No results.', 'common.ok': 'OK',
  'fmt.hm': '{h} h {m} min', 'fmt.m': '{m} min',
  'ago.now': 'just now', 'ago.min': '{n} min ago', 'ago.h': '{n} h ago',
  'pax.count': ['{n} passenger', '{n} passengers'],
  'sync.off': 'This device only', 'sync.local': 'Drive connected', 'sync.reconnect': 'Reconnect',
  'store.error': 'Saving on this device failed. Check free space.',

  'routes.fit': 'Show all', 'routes.optimize': 'Optimize', 'routes.map': 'Route map', 'routes.optimizing': 'Calculating routes…', 'routes.optimizingSub': '{v} vehicles · {p} passengers · capacities and times', 'routes.optimizedDemo': 'Preview: routes come from the sample plan. Real optimization arrives in the next stage.', 'routes.list': 'Vehicles and stops',
  'routes.tab.vehicles': 'Vehicles', 'routes.tab.stops': 'Stops', 'routes.tab.groups': 'Groups',
  'routes.kpi.km': 'Total km', 'routes.kpi.time': 'Driving time', 'routes.kpi.lastArrival': 'last arrival {time}', 'routes.kpi.vehicles': 'Vehicles', 'routes.kpi.seats': '{n} seats', 'routes.kpi.pax': 'Passengers seated', 'routes.kpi.unserved': 'Unserved',
  'routes.all': 'All vehicles', 'routes.vehicles': 'Vehicles', 'routes.vehiclesUsed': '{n} of {of} in use', 'routes.reserve': 'reserve — not in plan', 'routes.stopsOf': 'Stops — {v}',
  'routes.restMin': '{n} min break', 'routes.arrival': 'arrival', 'routes.departs': 'departs {time}', 'routes.loadAfter': 'Passengers on board after the stop', 'routes.loadShort': '{n}/{of} on board',
  'routes.unservedTitle': 'Passengers without transport', 'routes.unservedHint': 'No free seat in a vehicle that passes their pickup. Assign them to a vehicle or add the reserve vehicle.', 'routes.unservedAt': '{n} unserved · {city}', 'routes.groups': 'Groups in this plan',
  'routes.m.showRoute': 'Show route', 'routes.m.vehicle': 'Vehicle details', 'routes.m.callDriver': 'Call driver', 'routes.m.exclude': 'Exclude from plan', 'routes.m.showOnMap': 'Show on map', 'routes.m.paxAtStop': 'Passengers at this stop', 'routes.m.up': 'Move earlier', 'routes.m.down': 'Move later', 'routes.m.assign': 'Assign to vehicle…', 'routes.m.openGroup': 'Open group',
  'routes.reordered': 'Stop order changed — times recalculated.', 'routes.noVehicle': 'Not assigned', 'routes.assignTitle': 'Vehicle for: {name}', 'routes.freeSeats': 'free seats: {n}', 'routes.full': 'Full', 'routes.assignHint': 'Showing vehicles whose route passes the passenger\'s pickup.', 'routes.noRouteHere': 'No route passes this passenger\'s pickup.', 'routes.assigned': '{name} → {v}',
  'vehicle.kind.bus': 'coach', 'vehicle.kind.minibus': 'minibus', 'vehicle.kind.van': 'van', 'vehicle.kind.midibus': 'midibus', 'vehicle.seats': 'Seats', 'vehicle.driver': 'Driver', 'vehicle.depot': 'Depot',

  'rooms.undo': 'Undo last move', 'rooms.rules': 'Rules', 'rooms.sub': '{used} of {beds} beds taken · {rooms} rooms', 'rooms.noRoom': 'No room', 'rooms.hotelInfo': 'Hotel & room types', 'rooms.issues': 'Warnings', 'rooms.allGroups': 'All groups', 'rooms.onlyIssues': 'Only rooms with problems', 'rooms.roomN': 'Room {n}', 'rooms.free': 'Empty', 'rooms.bedsOf': '{n} of {beds} beds', 'rooms.floor': 'Floor {n}', 'rooms.noIssues': 'No rules broken.', 'rooms.allPlaced': 'Everyone has a room.',
  'rooms.dragHint': 'Drag a passenger into a room. Right-click for more.', 'rooms.dragHintTouch': 'Press and hold a passenger, then drag into a room.',
  'rooms.moved': '{who} → room {room}', 'rooms.unassigned': '{who} — no room', 'rooms.nothingToUndo': 'Nothing to undo.', 'rooms.undone': 'Undone',
  'rooms.m.moveTo': 'Move to room…', 'rooms.m.moveFamily': 'Move whole family…', 'rooms.m.unassign': 'Remove from room', 'rooms.m.details': 'Passenger details', 'rooms.m.emptyRoom': 'Empty room', 'rooms.m.showIssues': 'Show warnings',
  'rooms.moveN': 'Move {n} passengers', 'rooms.moveWho': 'Move: {who}', 'rooms.freeN': '{n} free', 'rooms.full': 'full',
  'sev.errors': 'Errors', 'sev.warns': 'Warnings', 'sev.infos': 'Notes', 'sev.error': 'Error', 'sev.warn': 'Warning', 'sev.info': 'Note',
  'roomKind.single': 'Single', 'roomKind.double': 'Double', 'roomKind.triple': 'Triple', 'roomKind.family': 'Family suite', 'roomKind.quad': 'Quad',
  'hotel.checkInOut': 'Check-in from {in} · check-out by {out}', 'hotel.type': 'Room type', 'hotel.rooms': 'Rooms', 'hotel.beds': 'Beds', 'hotel.taken': 'Taken',
  'rules.intro': 'Room rules are placeholders for now: switch them on or off and set how important they are. Custom rules come later.', 'rules.severity': 'Importance', 'rules.maxAge': 'up to age:', 'rules.add': 'New rule',
  'rule.capacity.name': 'Room capacity', 'rule.capacity.desc': 'No more passengers than beds in a room.', 'rule.capacity.issue': 'Room {room}: {n} passengers for {beds} beds',
  'rule.familyTogether.name': 'Families together', 'rule.familyTogether.desc': 'Members of one family sleep in the same room.', 'rule.familyTogether.issue': 'The {family} family is split (rooms {rooms})',
  'rule.kidsWithAdult.name': 'Children with an adult', 'rule.kidsWithAdult.desc': 'A child up to {maxAge} needs an adult in the room.', 'rule.kidsWithAdult.issue': 'Room {room}: child up to {age} without an adult',
  'rule.genderSeparate.name': 'Separate by gender', 'rule.genderSeparate.desc': 'Men and women who aren\'t family don\'t share a room (from age 12).', 'rule.genderSeparate.issue': 'Room {room}: mixed gender, not family',
  'rule.groupsSeparate.name': 'Groups don\'t mix', 'rule.groupsSeparate.desc': 'A room holds passengers from one group.', 'rule.groupsSeparate.issue': 'Room {room}: passengers from different groups',
  'rule.wantsWith.name': '"Wants to be with"', 'rule.wantsWith.desc': 'Passengers who asked to be together get the same room.', 'rule.wantsWith.issue': '{a} and {b} want to be together but are in different rooms',
  'rule.seniorsLowFloor.name': 'Seniors on lower floors', 'rule.seniorsLowFloor.desc': 'Passengers {age}+ or with reduced mobility — ground or first floor.',
  'rule.groupSameFloor.name': 'Group on one floor', 'rule.groupSameFloor.desc': 'A group\'s rooms are on the same floor, next to each other.',
  'rule.teacherNearPupils.name': 'Teacher near pupils', 'rule.teacherNearPupils.desc': 'At least one teacher on every floor with pupils.',

  'rooms.hotels': 'Hotels', 'hotel.stars': ['{n} star', '{n} stars'], 'hotel.bedsTaken': 'Beds taken',
  'groups.all': 'All groups', 'groups.trip': 'Trip plan', 'groups.departures': 'DEPARTURES', 'groups.f.warn': 'Warnings', 'groups.f.noGuide': 'No guide',
  'groups.hotels': ['{n} hotel', '{n} hotels'], 'groups.vehicles': ['{n} vehicle', '{n} vehicles'],
  'groups.kpi.groups': ['group', 'groups'], 'groups.kpi.pax': ['traveler', 'travelers'], 'groups.kpi.warn': ['warning', 'warnings'],
  'groups.col.code': 'CODE', 'groups.col.group': 'GROUP', 'groups.col.dep': 'DEPARTS', 'groups.col.pax': 'TRAVELERS', 'groups.col.vehicle': 'VEHICLE', 'groups.col.hotel': 'HOTEL', 'groups.col.guide': 'GUIDE', 'groups.col.status': 'STATUS',
  'groups.st.ok': 'Ready', 'groups.st.noGuide': 'No guide', 'groups.st.noRoom': ['{n} without a room', '{n} without a room'], 'groups.st.noBus': ['{n} without transport', '{n} without transport'],
  'groups.newPax': 'New passenger', 'groups.new': 'New group', 'groups.search': 'Search groups and passengers', 'groups.sub': '{g} groups · {p} passengers', 'groups.pick': 'Pick a group on the left.', 'groups.pickPax': 'Pick a passenger', 'groups.pickPaxHint': 'Edit details, tags, family and "wants to be with" here.',
  'groups.kids': ['{n} child', '{n} children'], 'groups.families': ['{n} family', '{n} families'],
  'groups.stat.pax': 'passengers', 'groups.stat.kids': 'children', 'groups.stat.families': 'families', 'groups.stat.avgAge': 'avg. age', 'groups.stat.noRoom': 'no room', 'groups.stat.noBus': 'no transport',
  'groups.pickups': 'Pickups', 'groups.destination': 'Accommodation', 'groups.nights': '{n} nights', 'groups.searchPax': 'Search passengers', 'groups.paxAdded': 'Passenger added: {name}', 'groups.created': 'Group created',
  'groups.m.open': 'Open group', 'groups.m.addPax': 'Add passenger', 'groups.m.delete': 'Delete group', 'groups.deleteText': 'The group "{name}" and its passengers will be removed from the plan.', 'groups.m.inRooms': 'Show in rooms', 'groups.m.call': 'Call',
  'group.kind': 'Group type', 'group.kind.school': 'School', 'group.kind.seniors': 'Seniors', 'group.kind.families': 'Families', 'group.kind.company': 'Company', 'group.kind.individual': 'Individual',
  'group.name': 'Group name', 'group.namePh': 'e.g. Kraljevo High School — excursion', 'group.nights': 'Nights', 'group.contact': 'Contact person', 'group.edit': 'Edit group',
  'filter.all': 'All', 'filter.family': 'Families', 'filter.child': 'Children', 'filter.m': 'Male', 'filter.f': 'Female', 'filter.wants': 'Wants with', 'filter.tags': 'Notes', 'filter.noRoom': 'No room',
  'tag.child': 'Child', 'tag.childAge': 'age {n}', 'tag.family': 'Family',
  'pax.name': 'Name', 'pax.firstName': 'First name', 'pax.lastName': 'Last name', 'pax.age': 'Age', 'pax.ageShort': 'Age', 'pax.gender': 'Gender', 'pax.genderShort': 'Sex', 'pax.gender.f': 'Female', 'pax.gender.m': 'Male', 'pax.g.f': 'F', 'pax.g.m': 'M', 'pax.f1': 'F', 'pax.m1': 'M',
  'pax.phone': 'Phone', 'pax.pickup': 'Pickup', 'pax.room': 'Room', 'pax.vehicle': 'Vehicle', 'pax.vehicleShort': 'Vehicle', 'pax.tags': 'Tags', 'pax.wantsWith': 'Wants to be with', 'pax.note': 'Note',
  'pax.family': 'Family', 'pax.noFamily': 'Not in a family', 'pax.familyOf': '{name} family', 'pax.newFamily': '+ New family', 'pax.addWants': '+ Add person', 'pax.noWants': 'No requests', 'pax.newTag': 'New tag (e.g. lactose-free)',
  'meta.changed': 'Changed by {who}, {when}', 'meta.created': 'created by {who}', 'meta.import': 'file import', 'meta.planner': 'Planner',

  'data.sub': 'Import the fleet, passenger lists and rooming lists — check them before they enter the plan.',
  'data.kind.fleet': 'Fleet', 'data.kind.passengers': 'Passenger list', 'data.kind.rooming': 'Rooming list',
  'data.desc.fleet': 'Vehicles, plates, seats and drivers.', 'data.desc.passengers': 'Name, age, gender, phone, pickup and group.', 'data.desc.rooming': 'Hotels, rooms and who sleeps where.',
  'data.count.fleet': ['{n} vehicle in the plan', '{n} vehicles in the plan'], 'data.count.pax': ['{n} passenger in the plan', '{n} passengers in the plan'], 'data.count.rooming': '{h} hotels · {r} rooms in the plan',
  'data.drop': 'Drop a file here', 'data.dropTouch': 'Choose a file or take a photo of a list', 'data.photo': 'photo', 'data.chooseFile': 'Choose file', 'data.takePhoto': 'Take photo', 'data.trySample': 'Sample', 'data.template': 'Download template (CSV)',
  'data.history': 'Import history', 'data.h.file': 'File', 'data.h.kind': 'Type', 'data.h.rows': 'Rows', 'data.h.when': 'When', 'data.h.by': 'By',
  'data.sampleFile.fleet': 'sample — fleet.xlsx', 'data.sampleFile.passengers': 'sample — new passengers.xlsx', 'data.sampleFile.rooming': 'sample — rooming list.jpg',
  'data.reading': 'Reading file', 'data.step1': 'Detecting columns…', 'data.step2': 'Checking rows…', 'data.readFailed': 'The file could not be read.', 'data.sample': 'sample',
  'data.review': 'Review before import', 'data.discard': 'Discard', 'data.import': 'Import', 'data.importN': 'Import {n}', 'data.photoHint': 'Compare the detected rows with the photo.', 'data.stage1Note': 'Stage 1: Excel files and photos are not read yet — sample detected rows are shown. CSV files are read for real.',
  'data.show.all': 'All rows', 'data.show.issues': 'To check', 'data.show.off': 'Excluded', 'data.rows': 'Rows in file', 'data.willImport': 'Will be imported', 'data.toCheck': 'To check',
  'data.column': 'Column', 'data.skipCol': '— skip —', 'data.rowN': 'Row {n}', 'data.all': 'All rows', 'data.ok': 'OK', 'data.nothing': 'No rows selected.', 'data.imported': 'Imported {n} rows. (Stage 1: recorded in history, the plan is unchanged.)',
  'field.name': 'Vehicle', 'field.kind': 'Type', 'field.plate': 'Plate', 'field.seats': 'Seats', 'field.driver': 'Driver', 'field.phone': 'Phone', 'field.firstName': 'First name', 'field.lastName': 'Last name', 'field.age': 'Age', 'field.gender': 'Gender', 'field.pickup': 'Pickup', 'field.group': 'Group', 'field.note': 'Note', 'field.hotel': 'Hotel', 'field.room': 'Room', 'field.roomType': 'Room type', 'field.guest1': 'Guest 1', 'field.guest2': 'Guest 2', 'field.guest3': 'Guest 3', 'field.guest4': 'Guest 4', 'field.skip': 'skipped',
  'issue.missingPhone': 'Phone missing', 'issue.ocrPlate': 'Check plate ("O" or "0"?)', 'issue.ocrNumber': 'Number not read clearly', 'issue.missingDriver': 'Driver missing', 'issue.notOwnFleet': 'Vehicle not in our fleet', 'issue.overCapacity': 'More guests than beds', 'issue.unknownGuest': 'Guest not on the passenger list', 'issue.groupMismatch': 'Child in the seniors group?', 'issue.unknownPickup': 'Unknown pickup — "Zvezdara"?', 'issue.missingAge': 'Age missing', 'issue.duplicate': 'Possible duplicate (row 8)', 'issue.missingValue': 'Empty field',

  'about.title': 'About', 'about.acr': 'Tour Optimization and Management Assistant', 'about.replay': 'Replay the intro', 'about.hint': 'Tap the icon to replay the intro',
  'about.stage': 'Stage 1 · sample data', 'about.lead': 'Group travel planning in one place: who travels, in which vehicle, in what order and in which room.',
  'about.f.groups': 'Groups and travelers', 'about.f.groupsD': 'Who travels, with whom and what they want', 'about.f.routes': 'Routes', 'about.f.routesD': 'Vehicles, stops and order on the map', 'about.f.rooms': 'Rooms', 'about.f.roomsD': 'Room plan with live warnings', 'about.f.data': 'Data', 'about.f.dataD': 'Import lists and documents',
  'about.offline': 'Works offline, except the map', 'about.local': 'Data on this device, Google Drive if you choose', 'about.langs': 'Serbian and English',
  'about.wn': "What's new in {v}", 'about.credits': 'Map: OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors · Leaflet · MapLibre · Geist font (SIL OFL)',
  'wn.title': "What's new", 'wn.02.icon': 'New icon and the Mastilo palette', 'wn.02.intro': 'A short intro showing what the name TOMA stands for', 'wn.02.about': 'New About page',
  'wn.01.google': 'Sign in to Google once, then stay signed in', 'wn.01.privacy': 'Privacy policy in Serbian and English', 'wn.01.screens': 'First screens: Data, Groups, Routes, Rooms, Settings',
  'set.sub': 'Language, appearance, Google Drive and team', 'set.general': 'General', 'set.language': 'Language', 'set.languageHint': 'App language on this device', 'set.theme': 'Appearance', 'set.themeHint': 'Light, dark or follow the device', 'set.ts': 'Text size', 'set.tsHint': 'System follows your phone or computer setting · Ctrl/⌘ + and −', 'set.ts.system': 'System', 'set.ts.s': 'Small', 'set.ts.m': 'Normal', 'set.ts.l': 'Large', 'set.ts.xl': 'Largest', 'set.ts.toast': 'Text size: {v}',
  'set.intro': 'Intro animation', 'set.introHint': 'Short, once per start', 'set.on': 'On', 'set.off': 'Off',
  'set.theme.system': 'System', 'set.theme.light': 'Light', 'set.theme.dark': 'Dark',
  'set.drive': 'Google Drive', 'set.drive.connected': 'Connected', 'set.drive.off': 'Not connected', 'set.drive.offHint': 'Connect once — TOMA then renews access by itself, no signing in again.', 'set.drive.connect': 'Connect Google Drive', 'set.drive.connecting': 'Connecting…', 'set.drive.disconnect': 'Disconnect', 'set.drive.disconnectText': 'TOMA will no longer access your Google Drive on this device. Data on the device stays.', 'set.drive.disconnected': 'Google Drive disconnected.', 'set.drive.done': 'Google Drive connected.',
  'set.drive.reconnect': 'Access expired', 'set.drive.reconnectBtn': 'Reconnect', 'set.drive.stays': 'You stay signed in', 'set.drive.short': 'Short-lived access',
  'set.drive.note': 'Stage 1: data lives on this device only. Sync through Drive (a "TOMA" folder) and team collaboration arrive in the next stage.',
  'set.team': 'Team', 'set.you': 'you', 'set.agency': '{a}', 'set.myName': 'My name (shown next to changes)', 'set.invite': 'Invite a team member', 'set.inviteHint': 'Coordinators, guides and drivers with their own permissions.',
  'role.planner': 'Planner', 'role.planner.d': 'Builds plans, routes and room layouts.', 'role.coordinator': 'Coordinator', 'role.coordinator.d': 'Edits groups and passengers.', 'role.guide': 'Guide', 'role.guide.d': 'Sees their group, lists and rooms.', 'role.driver': 'Driver', 'role.driver.d': 'Sees their route and stops.',
  'set.app': 'App', 'set.install': 'Install TOMA', 'set.installHint': 'Like a real app: on the home screen or in its own window, works offline.', 'set.installIos': 'Safari → Share → Add to Home Screen', 'set.installed': 'TOMA is installed', 'set.installedHint': 'Works offline (except the map).',
  'set.privacy': 'Privacy policy', 'set.privacyHint': 'What data is kept, where, and how to delete it', 'set.update': 'Check for updates', 'set.version': 'Version {v}', 'set.shortcuts': 'Keyboard shortcuts', 'set.shortcutsHint': '1–5 screens · {mod}+K search · ? help', 'set.reset': 'Restore sample plan', 'set.resetHint': 'Clears changes on this device and reloads the sample.', 'set.resetText': 'All changes on this device will be deleted and the sample plan "Zlatibor — zimski vikend" reloaded.', 'set.resetOk': 'Restore sample', 'set.resetDone': 'Sample plan reloaded.',

  'update.ready': 'A new version is ready.', 'update.reload': 'Reload', 'update.loading': 'Loading…', 'update.updating': 'Loading the new version…', 'update.latest': 'You have the latest version.', 'update.offline': 'No internet connection.', 'update.unsupported': 'Not available in this browser.',
  'install.bar': 'Install TOMA', 'install.barSub': 'Opens faster, full screen, works offline', 'install.btn': 'Install', 'install.done': 'TOMA is installed.', 'install.why': 'On your home screen, full screen, works offline.',
  'install.inApp': 'Open this page in Safari (iPhone) or Chrome (Android) — installing isn\'t possible from inside this app.',
  'install.ios1': 'Tap the Share button (square with an arrow) in Safari.', 'install.ios2': 'Choose "Add to Home Screen".', 'install.ios3': 'Tap "Add" and open TOMA from your home screen.',
  'install.and1': 'Open the browser menu (⋮).', 'install.and2': 'Choose "Install app".', 'install.and3': 'Confirm — TOMA opens in its own window.',
  'kbd.general': 'General', 'kbd.screens': 'Go to screen', 'kbd.palette': 'Quick search and commands', 'kbd.help': 'This help', 'kbd.esc': 'Close dialog or menu', 'kbd.vehicle': 'Previous / next vehicle', 'kbd.fit': 'Show everything on the map', 'kbd.optimize': 'Optimize routes', 'kbd.hotel': 'Next hotel', 'kbd.move': 'Move selected passenger', 'kbd.unassign': 'Remove from room', 'kbd.undo': 'Undo move', 'kbd.rightClick': 'Right-click', 'kbd.menu': 'Options menu', 'kbd.newGroup': 'New group', 'kbd.search': 'Search', 'kbd.rows': 'Move through passengers', 'kbd.import': 'Import checked rows',
  'pal.title': 'Search', 'pal.ph': 'Screen, group, passenger or command…', 'pal.short': 'Search', 'pal.screen': 'Screen', 'pal.group': 'Group', 'pal.action': 'Command', 'pal.theme': 'Change appearance (system / light / dark)',
  'auth.e.offline': 'No internet connection.', 'auth.e.load': 'Google sign-in did not load. Check your connection.', 'auth.e.stuck': 'Google did not respond. Try again.', 'auth.e.denied': 'Access was not granted.', 'auth.e.failed': 'Connecting to Google failed.', 'auth.e.cancelled': 'Sign-in cancelled.', 'auth.e.popup': 'The browser blocked Google\'s window — allow pop-ups.', 'auth.e.expired': 'Google Drive access expired — reconnect.',
};

export const DICTS = { sr, en };
let lang = 'sr';
const listeners = new Set();
export function initLang() { const l = local.get('lang'); lang = l === 'en' ? 'en' : 'sr'; }
export const getLang = () => lang;
export function setLang(l) { if (l === lang || !DICTS[l]) return; lang = l; local.set('lang', l); listeners.forEach((f) => f(l)); }
export const onLang = (f) => { listeners.add(f); return () => listeners.delete(f); };

const fill = (s, vars) => (vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)) : s);
export function t(key, vars) {
  let v = DICTS[lang][key] ?? sr[key];
  if (v == null) { if (globalThis.location?.hostname === 'localhost') console.warn('i18n missing', key); return key; }
  if (Array.isArray(v)) v = v[v.length - 1];
  return fill(v, vars);
}
/** Plural: tn('pax.count', 5) → "5 putnika" / "5 passengers". */
export function tn(key, n, vars = {}) {
  const v = DICTS[lang][key] ?? sr[key];
  if (!Array.isArray(v)) return t(key, { n, ...vars });
  let i;
  if (lang === 'sr') { const a = n % 10, b = n % 100; i = a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 1 : 2; }
  else i = n === 1 ? 0 : 1;
  return fill(v[Math.min(i, v.length - 1)], { n, ...vars });
}
