const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { randomUUID } = require('node:crypto');

class Element {
  constructor(tag = 'div') { this.tagName = tag.toUpperCase(); }
  children = [];
  listeners = {};
  value = '';
  textContent = '';
  style = {};
  dataset = {};
  attributes = {};
  hidden = false;
  open = false;
  classList = { toggle() {}, remove() {}, add() {} };
  append(...nodes) { this.children.push(...nodes); nodes.forEach(node => { node.parentElement = this; }); }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  setAttribute(key, value) { this.attributes[key] = value; }
  addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
  async fire(type, fields = {}) {
    for (const callback of this.listeners[type] || []) await callback({ target: this, preventDefault() {}, ...fields });
  }
  querySelectorAll() { return []; }
  focus() {}
  reset() {}
  setPointerCapture(id) { this.captured = id; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 600, height: 450 }; }
}

function browser(now = '2026-12-09T12:00:00Z') {
  const blocks = new Map();
  const data = new Map();
  const get = id => {
    if (!blocks.has(id)) blocks.set(id, new Element());
    return blocks.get(id);
  };
  const window = new Element();
  window.dispatchEvent = event => { void window.fire(event.type); };
  window.scrollTo = () => {};
  const location = { hash: '', pathname: '/our-little-corner.html' };
  const document = {
    getElementById: get, createElement: tag => new Element(tag),
    querySelector: () => null, querySelectorAll: () => []
  };
  const localStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return new Date(now).getTime(); }
  }
  const sandbox = vm.createContext({
    document, window, location, localStorage, console, queueMicrotask, Date: FixedDate,
    URL, Event, crypto: { randomUUID }, confirm: () => true,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0
  });
  const run = code => vm.runInContext(code, sandbox);
  const load = file => run(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
  run('const TravelBackend = {url:"",publishableKey:""}');
  load('corner-storage.js');
  load('corner-hunt.js');
  run('CornerFiles.get = async () => null');
  return { get, data, window, location, run, load };
}

test('New York days unlock exactly 365 slots and respect daylight saving', () => {
  const { run } = browser();
  assert.equal(run('CornerClock.available(Date.parse("2026-12-08T04:59:59Z"))'), 0);
  assert.equal(run('CornerClock.available(Date.parse("2026-12-08T05:00:00Z"))'), 1);
  assert.equal(run('CornerClock.available(Date.parse("2027-12-07T04:59:59Z"))'), 364);
  assert.equal(run('CornerClock.available(Date.parse("2027-12-07T05:00:00Z"))'), 365);
  assert.equal(run('CornerClock.available(Date.parse("2027-12-08T05:00:00Z"))'), 365);
  const remaining = run('CornerClock.remaining(Date.parse("2027-03-15T03:59:00Z"))');
  assert.ok(remaining >= 60000 && remaining <= 60500);
});

test('private import validates numbered assets and preserves exact text', async () => {
  const { run } = browser();
  run('CornerFiles.put = async entries => { globalThis.imported = entries; }');
  assert.equal(await run(`CornerFiles.import([
    {name:'day-365.webp'}, {name:'letter-08.mp4'}, {name:'reward.mp4'},
    {name:'letters.json',text:async()=>JSON.stringify({1:'Line one\\nLine two'})}
  ])`), 4);
  assert.equal(run('imported[0][0]'), 'day:365');
  assert.equal(run('imported[1][0]'), 'video:8');
  assert.equal(run('imported[3][1]'), 'Line one\nLine two');
  await assert.rejects(run('CornerFiles.import([{name:"day-366.webp"}])'), /Invalid slot/);
});

test('memory reveal accepts pointer scratching and the accessible button, and preserves missed days', async () => {
  const { get, data, location, load } = browser();
  location.hash = '#memories';
  get('memory-select').parentElement = new Element();
  const context = {
    createLinearGradient: () => ({ addColorStop() {} }),
    fillRect() {}, stroke() {}, fillText() {}, beginPath() {}, moveTo() {}, lineTo() {},
    getImageData: () => ({ data: new Uint8ClampedArray(64 * 12) })
  };
  const canvas = get('scratch-canvas');
  canvas.getContext = () => context;
  load('365-days.js');
  assert.equal(get('memory-select').children.length, 2);
  await canvas.fire('pointerdown', { clientX: 20, clientY: 20, pointerId: 1 });
  await canvas.fire('pointermove', { clientX: 150, clientY: 150, pointerId: 1 });
  await canvas.fire('pointerup');
  assert.equal(canvas.captured, 1);
  assert.deepEqual(JSON.parse(data.get('chapter-one-365-revealed')), [2]);
  get('memory-select').value = '1';
  await get('memory-select').fire('change');
  await get('reveal-memory').fire('click');
  assert.deepEqual(JSON.parse(data.get('chapter-one-365-revealed')), [2, 1]);
  assert.equal(get('memory-gallery').children.length, 2);
});

test('Corner preserves saved notes, opens each letter once, and unlocks the reward at eight distinct spiders', async () => {
  const { get, data, run, load, window, location } = browser();
  data.set('chapter-one-corner-v1', JSON.stringify({ profile: 'Emma', notes: [{ author: 'Dom', text: 'A saved note' }] }));
  load('our-little-corner.js');
  assert.equal(get('notes-list').children[0].children[1].textContent, 'A saved note');
  assert.match(get('corner-unread').textContent, /1 unread/);
  get('note-text').value = 'A new note';
  await get('note-form').fire('submit');
  assert.equal(JSON.parse(data.get('chapter-one-corner-v1')).notes.at(-1).author, 'Emma');
  const letters = get('letter-list').children;
  assert.equal(letters.length, 8);
  letters[0].open = true;
  await letters[0].fire('toggle');
  await letters[0].fire('toggle');
  assert.equal(get('letter-progress').textContent, 'Letters opened: 1/8');
  assert.equal(run('CornerHunt.collect("story")'), true);
  assert.equal(run('CornerHunt.collect("story")'), false);
  assert.equal(run('CornerHunt.collect("unknown")'), false);
  run('CornerHunt.ids().slice(1,-1).forEach(id=>CornerHunt.collect(id))');
  await window.fire('corner-spiders');
  assert.equal(get('spider-progress').value, 7);
  assert.match(get('spider-reward').children[0].textContent, /7\/8 found/);
  run('CornerHunt.collect("corner")');
  location.hash = '#spiders';
  await window.fire('corner-spiders');
  assert.equal(get('spider-progress').value, 8);
  assert.equal(get('spider-reward').children[0].textContent, 'You found them all, baby!');
});

test('original coupons load legacy redemptions and a new single-use coupon only redeems once', async () => {
  const { get, data, run, load } = browser();
  data.set('chapter-one.love-coupons.v1', JSON.stringify({ 0: '11/30/2026' }));
  const left = new Element('button'), right = new Element('button');
  run('document.querySelectorAll = selector => selector === "#chaos-choices button" ? globalThis.choices : []');
  get('chaos-choices').querySelectorAll = () => [left, right];
  run('globalThis.choices = document.getElementById("chaos-choices").querySelectorAll()');
  load('surprise-games.js');
  const coupons = get('coupon-grid').children;
  assert.equal(coupons.length, 12);
  assert.equal(coupons[0].children.at(-1).disabled, true);
  assert.match(coupons[0].children.at(-2).textContent, /11\/30\/2026/);
  const control = coupons[1].children.at(-1);
  await control.fire('click');
  await control.fire('click');
  assert.deepEqual(Object.keys(JSON.parse(data.get('chapter-one.love-coupons.v1'))), ['0', '1']);
  assert.equal(get('coupon-grid').children[1].children.at(-1).disabled, true);
});

test('the treasure hunt mounts one collectible on every host, including Songs without a signature', () => {
  const { get, run } = browser();
  run(`
    document.body = document.getElementById('test-body');
    for (const page of Object.keys(CornerHunt.sites)) {
      location.pathname = '/' + page;
      CornerHunt.mount();
    }
  `);
  const docks = get('test-body').children;
  assert.equal(docks.length, 8);
  assert.equal(new Set(docks.map(dock => dock.dataset.spider)).size, 8);
  assert.ok(docks.every(dock => dock.children[0].attributes['aria-label'] === 'Collect hidden spider'));
});
