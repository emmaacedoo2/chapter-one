const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function journal() {
  const storage = new Map();
  const fields = new Map();
  const document = {
    addEventListener() {},
    getElementById(id) {
      if (!fields.has(id)) fields.set(id, { value: '', textContent: '' });
      return fields.get(id);
    }
  };
  const context = vm.createContext({
    document, confirm: () => true, console, URL,
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value)
    },
    TravelStorage: { active: false, loadPhotos() {} }
  });
  for (const file of ['our-travels-map.js', 'our-travels.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
  }
  const app = vm.runInContext('TravelApp', context);
  app.renderAll = () => {};
  app.closeModal = () => {};
  app.selectPlace = () => {};
  return { app, storage, document };
}

test('starter ownership and coordinates survive the transition to a geographic map', () => {
  const { app } = journal();
  const places = app.makeSeedPlaces();
  assert.equal(places.length, 25);
  assert.ok(places.every(place => app.hasCoordinates(place)));
  const find = name => places.find(place => place.place === name);
  assert.equal(find('Saint Petersburg').country, 'Russia');
  assert.ok(find('Saint Petersburg').longitude > 30);
  assert.equal(find('Naples').country, 'Italy');
  assert.ok(find('Naples').longitude > 14);
  assert.equal(app.getVisitorValue(find('Madrid')), 'together');
  assert.equal(app.getVisitorValue(find('Pittsburgh')), 'together');
  assert.equal(app.getVisitorValue(find('Naples')), 'emma');
  assert.equal(app.getVisitorValue(find('Florida')), 'together');
  const naplesFlorida = places.find(place => place.id === 'seed-naples-united-states');
  assert.equal(app.getVisitorValue(naplesFlorida), 'together');
  assert.equal(app.getPlaceLabel(naplesFlorida), 'Naples, Florida, United States');
  assert.notEqual(naplesFlorida.id, find('Naples').id);
  assert.ok(naplesFlorida.longitude < -81);
});

test('country counts deduplicate cities, preserve separate trips and include shared trips for both', () => {
  const { app } = journal();
  const seeds = app.makeSeedPlaces();
  assert.deepEqual({ ...app.countryCounts(seeds) }, { emma: 5, dom: 3, together: 2, combined: 6 });
  const locations = [
    ...seeds,
    { country: 'United States of America', visitedBy: ['dom'] },
    { country: 'España', countryCode: 'ES', sharedTrip: true },
    { country: 'France', sharedTrip: true },
    { country: 'Puerto Rico', countryCode: 'PR', sharedTrip: true }
  ];
  assert.deepEqual({ ...app.countryCounts(locations) }, { emma: 6, dom: 4, together: 3, combined: 7 });
  app.mapFilter = 'together';
  assert.equal(locations.filter(place => app.passesFilter(place)).length, 7);
  app.mapFilter = 'emma';
  assert.equal(app.passesFilter(locations.at(-2)), true);
  assert.equal(app.passesFilter(seeds.at(-1)), false);
});

test('local migration keeps prior coordinates, memories, wishlist and starter deletions', async () => {
  const { app, storage } = journal();
  const [madrid, galicia] = app.makeSeedPlaces();
  const original = { ...madrid, ...app.getVisitorMode('separately'), latitude: 40.4, notes: 'Saved memory' };
  delete original.ownershipVersion;
  const missing = { ...galicia, latitude: null, longitude: null };
  const idea = { id: 'old-idea', name: 'Saved idea', status: 'planning' };
  storage.set(app.STORAGE_KEY, JSON.stringify({ places: [original, missing], destinations: [idea] }));
  app.loadData();
  assert.equal(app.places.length, 3);
  assert.equal(app.places[0].latitude, 40.4);
  assert.equal(app.places[0].notes, 'Saved memory');
  assert.equal(app.getMarkerKind(app.places[0]), 'together');
  assert.deepEqual(Array.from(app.places[0].individualVisitedBy), ['emma', 'dom']);
  assert.ok(app.hasCoordinates(app.places[1]));
  assert.equal(app.destinations[0].name, 'Saved idea');
  assert.equal(await app.saveChange('places', original, true), true);
  app.loadData();
  assert.equal(app.places.length, 2);
});

test('legacy Florida and Naples records keep their coordinates, IDs and individual history', () => {
  const { app, storage } = journal();
  const florida = app.makeSeedPlaces().find(place => place.place === 'Florida');
  const naples = { id: 'my-naples', place: 'Naples', country: 'United States', latitude: 26.15,
    longitude: -81.8, notes: 'Saved memory', ...app.getVisitorMode('dom'), ownershipVersion: 2 };
  const before = [{ ...florida, ...app.getVisitorMode('separately'), ownershipVersion: 2 }, naples];
  storage.set(app.STORAGE_KEY, JSON.stringify({ schemaVersion: 1, places: before, destinations: [] }));
  app.loadData();
  assert.equal(app.places.length, 2);
  assert.equal(app.places[1].id, naples.id);
  assert.equal(app.places[1].longitude, naples.longitude);
  assert.equal(app.places[1].notes, naples.notes);
  assert.deepEqual(Array.from(app.places[1].individualVisitedBy), ['dom']);
  assert.ok(app.places.every(place => app.getMarkerKind(place) === 'together'));
});

test('destination form rejects a repeated pin and separates Italian and Florida locations', async () => {
  const { app, document } = journal();
  app.loadData();
  const field = (id, value) => { document.getElementById(id).value = value; };
  const [naples] = app.places.filter(place => place.place === 'Naples');
  field('place-visitors', 'emma');
  app.selectedLocation = { ...naples, name: 'Naples' };
  await app.savePlace({ preventDefault() {} });
  assert.match(document.getElementById('place-form-error').textContent, /already saved/);
  assert.equal(app.places.length, 25);
  app.selectedLocation = {
    name: 'Naples', country: 'United States', countryCode: 'US', latitude: 26.142, longitude: -81.795
  };
  await app.savePlace({ preventDefault() {} });
  assert.equal(app.places.length, 26);
  const added = app.places.at(-1);
  field('place-id', added.id);
  field('place-notes', 'A new note');
  await app.savePlace({ preventDefault() {} });
  app.loadData();
  assert.equal(app.places.at(-1).notes, 'A new note');
  assert.equal(app.countryCounts(app.places).together, 2);
});

test('one pin represents separate trips until a shared visit is explicitly added', async () => {
  const { app } = journal();
  app.loadData();
  const emma = app.places.find(place => place.place === 'London');
  const dom = { ...emma, id: 'london-dom', ...app.getVisitorMode('dom'), notes: 'Dom’s trip' };
  const shared = { ...emma, id: 'london-together', ...app.getVisitorMode('together') };
  const london = () => app.mapDestinations().filter(place => place.place === 'London');
  await app.saveChange('places', dom);
  assert.equal(london().length, 1);
  assert.equal(app.getMarkerKind(london()[0]), 'separate');
  await app.saveChange('places', shared);
  app.loadData();
  assert.equal(london().length, 1);
  assert.equal(london()[0].id, shared.id);
  assert.equal(app.getMarkerKind(london()[0]), 'together');
  assert.match(app.getPopupHtml(london()[0]), /Dom’s trip/);
  assert.match(app.getPopupHtml(london()[0]), /data-travel-edit="london-dom"/);
  assert.equal(app.countryCounts(app.places).together, 3);
  await app.saveChange('places', shared, true);
  app.loadData();
  assert.equal(app.getMarkerKind(london()[0]), 'separate');
  assert.equal(app.countryCounts(app.places).together, 2);
});

test('wishlist saves optional fields, offers a map pin on visit, and persists deletion', async () => {
  const { app, document } = journal();
  const edit = (id, value) => { document.getElementById('destination-edit-' + id).value = value; };
  edit('name', 'A future place');
  edit('country', 'France');
  edit('photo', 'https://example.org/postcard.jpg');
  edit('priority', 'high');
  edit('status', 'dreaming');
  await app.saveDestinationEdit({ preventDefault() {} });
  app.loadData();
  const destination = app.destinations[0];
  assert.equal(destination.country, 'France');
  assert.equal(destination.priority, 'high');
  assert.equal(destination.photoUrl, 'https://example.org/postcard.jpg');
  let offered;
  app.offerMapAdd = idea => { offered = idea.id; };
  await app.changeDestinationStatus(destination.id, 'visited');
  assert.equal(offered, destination.id);
  app.loadData();
  assert.equal(app.destinations[0].status, 'visited');
  app.deleteDestination(destination.id);
  app.loadData();
  assert.equal(app.destinations.length, 0);
});
