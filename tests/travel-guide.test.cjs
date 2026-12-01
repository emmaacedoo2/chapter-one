'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

class Element {
  children = [];
  attributes = {};
  listeners = {};
  style = {};
  dataset = {};
  classList = { add() {}, toggle() {} };
  addEventListener(type, listener) { this.listeners[type] = listener; }
  setAttribute(key, value) { this.attributes[key] = value; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  querySelectorAll() { return this.children; }
  querySelector() { return new Element(); }
  focus() {}
  set innerHTML(value) { this.html = value; this.children = []; }
  get innerHTML() { return this.html; }
}

function page() {
  const elements = new Map();
  const data = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const context = vm.createContext({
    document: { createElement: () => new Element(), getElementById: get,
      querySelector: get, querySelectorAll: () => [], addEventListener() {} },
    Option: class { constructor(text, value) { Object.assign(this, { text, value }); } },
    localStorage: { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) }
  });
  const run = code => vm.runInContext(code, context);
  const load = path => run(fs.readFileSync(path, 'utf8'));
  return { get, data, run, load };
}

test('Spain and Pittsburgh mount, preserve independent progress and run ten-question quizzes', () => {
  const pgh = page();
  const spain = page();
  const oldKey = 'chapter_one_pittsburgh_bucket_v1';
  const spainKey = 'chapter_one_spain_checklist_v1';
  pgh.data.set(oldKey, '[0,11]');
  spain.data.set(oldKey, '[0,11]');
  for (const guide of [pgh, spain]) guide.load('travel-guide.js');
  pgh.load('pittsburgh-photos.js');
  pgh.load('pittsburgh.js');
  spain.load('spain-photos.js');
  spain.load('spain.js');
  assert.equal(pgh.run('activities.length'), 16);
  assert.equal(spain.run('spainActivities.length'), 22);
  assert.equal(pgh.get('#pgh-progress-bar').value, 2);
  assert.equal(spain.get('#spain-progress-bar').value, 0);
  assert.equal(pgh.get('#bucket-list').children[11].children[0].checked, true);
  const input = spain.get('#spain-list').children[0].children[0];
  input.checked = true;
  input.listeners.change();
  assert.equal(spain.data.get(spainKey), '[0]');
  assert.equal(spain.data.get(oldKey), '[0,11]');
  input.checked = false;
  input.listeners.change();
  assert.equal(spain.data.get(spainKey), '[]');
  const sameDevice = page();
  sameDevice.data.set(spainKey, '[3]');
  sameDevice.load('travel-guide.js');
  sameDevice.load('spain-photos.js');
  sameDevice.load('spain.js');
  assert.equal(sameDevice.get('#spain-list').children[3].children[0].checked, true);

  const scenarios = [
    [pgh, '#pittsburgh-quiz .quiz-content', '[...pittsburghQuestions,...steelersQuestions,...cityQuestions]', 34],
    [spain, '#spain-quiz', 'spainQuestions', 42]
  ];
  for (const [guide, selector, bank, count] of scenarios) {
    const answers = new Map(guide.run(bank).map(([prompt, options, correct = 0]) => [prompt, options[correct]]));
    assert.equal(answers.size, count);
    const root = guide.get(selector);
    root.children[0].listeners.click();
    const visited = new Set();
    for (let index = 0; index < 10; index++) {
      const [heading, choices, feedback] = root.children;
      const prompt = heading.textContent.split(' · ')[1];
      assert.ok(!visited.has(prompt));
      visited.add(prompt);
      const choice = choices.children.find(button => button.textContent === answers.get(prompt));
      assert.ok(choice);
      choice.listeners.click();
      choice.listeners.click();
      assert.equal(feedback.textContent, 'Correct!');
      assert.ok(choices.children.every(button => button.disabled));
      root.children[3].listeners.click();
    }
    assert.equal(root.children[1].textContent, '10 of 10 correct.');
    root.children[2].listeners.click();
    assert.match(root.children[0].textContent, /^Question 1 of 10/);
  }
});

test('geographic map keeps the starter places and offers access to clustered destinations', () => {
  const map = page();
  map.load('our-travels-map.js');
  map.load('our-travels-storage.js');
  map.load('our-travels.js');
  map.run(`
    const markers = [];
    const L = {
      latLng: (lat, lng) => ({ lat, lng }),
      divIcon: options => options,
      marker: (center, options) => ({
        addTo() { markers.push({ center, options, marker: this }); return this; },
        bindPopup(content) { this.popup = content; },
        bindTooltip() {},
        getElement() { return { setAttribute() {} }; }
      })
    };
    TravelMap.app = TravelApp;
    TravelMap.projection = ([longitude, latitude]) => [longitude, -latitude];
    TravelMap.map = {
      project: position => ({ distanceTo: point =>
        Math.hypot(position.lat - point.lat, position.lng - point.lng) * 2,
        lat: position.lat, lng: position.lng })
    };
    TravelMap.markers = { clearLayers: () => { markers.length = 0; } };
    TravelApp.places = TravelApp.makeSeedPlaces();
    TravelApp.renderMap();
  `);
  assert.equal(map.run('TravelApp.places.length'), 25);
  const picker = map.get('map-place-picker');
  assert.equal(picker.children.length, 26);
  assert.match(map.run('markers.find(pin => pin.options.icon.className.includes("atlas-cluster")).marker.popup'),
    /data-map-select="seed-madrid-spain"/);
  assert.ok(map.run('markers.length < TravelApp.places.length'));
  map.run('TravelApp.mapFilter = "together"; TravelApp.renderMap()');
  assert.equal(picker.children.length, 5);
  assert.equal(map.run('markers.length'), 3);
  assert.ok(map.run('markers.every(pin => pin.options.icon.className.includes("together"))'));
  assert.deepEqual(picker.children.slice(1).map(option => option.text),
    ['Madrid, Spain · Together', 'Florida, United States · Together', 'Naples, Florida, United States · Together', 'Pittsburgh, United States · Together']);
  map.run('TravelApp.mapFilter = "dom"; TravelApp.renderMap()');
  assert.equal(picker.children.length, 6);
  assert.match(picker.children.at(-1).text, /Saint Petersburg, Russia/);
  assert.match(map.run('markers.find(pin => pin.options.title === "Madrid, Spain").marker.popup()'), /traveler-tag together">Together/);
  assert.ok(picker.children.every(option => !option.text.startsWith('Naples, Italy')));
  map.run('TravelApp.mapFilter = "all"; TravelApp.destinations = [{id:"future",name:"Future",status:"dreaming"}]; TravelApp.renderDestinations();');
  assert.match(map.get('destination-list').innerHTML, /Future/);
  assert.equal(map.run('TravelApp.places.length'), 25);

  const key = map.run('TravelApp.STORAGE_KEY');
  map.data.set(key, JSON.stringify({ schemaVersion: 2, destinations: [{ id: 'saved-wishlist' }], places: [
    { id: 'saved-naples', place: 'Naples', country: 'United States', latitude: 26.15, longitude: -81.8,
      ownershipVersion: 3, visitedBy: ['emma', 'dom'], sharedTrip: false },
    { id: 'saved-naples-fl', place: 'Naples, FL', country: 'United States of America',
      latitude: 26.22, longitude: -81.72, visitedBy: ['dom'], notes: 'Saved Florida memory' },
    { id: 'saved-naples-italy', place: 'Naples', country: 'Italy', latitude: 40.85, longitude: 14.27,
      visitedBy: ['emma', 'dom'], sharedTrip: false }
  ] }));
  map.run('TravelApp.loadData(); TravelApp.renderMap()');
  assert.equal(map.run('markers.length'), 2);
  assert.equal(picker.children.length, 3);
  const florida = map.run('markers.find(pin => pin.options.title === "Naples, Florida, United States")');
  assert.match(florida.options.icon.className, /\btogether\b/);
  assert.match(florida.marker.popup(), /traveler-tag together">Together/);
  assert.match(florida.marker.popup(), /Saved Florida memory/);
  const italy = map.run('markers.find(pin => pin.options.title === "Naples, Italy")');
  assert.match(italy.options.icon.className, /\bemma\b/);
  assert.match(italy.marker.popup(), /traveler-tag emma">Emma/);
  assert.deepEqual(picker.children.slice(1).map(option => option.text),
    ['Naples, Florida, United States · Together', 'Naples, Italy · Emma']);
  assert.notEqual(picker.children[1].value, picker.children[2].value);
  assert.notDeepEqual(italy.center, florida.center);
  map.run('TravelApp.mapFilter = "together"; TravelApp.loadData(); TravelApp.renderMap()');
  assert.deepEqual(picker.children.slice(1).map(option => option.text), ['Naples, Florida, United States · Together']);
  assert.equal(map.run('markers.length'), 1);
  const saved = JSON.parse(map.data.get(key));
  assert.equal(saved.places.length, 3);
  assert.equal(saved.places[0].sharedTrip, true);
  assert.deepEqual(saved.places[0].individualVisitedBy, ['emma', 'dom']);
  assert.deepEqual(saved.places[2].visitedBy, ['emma']);
  assert.equal(saved.destinations[0].id, 'saved-wishlist');
});
