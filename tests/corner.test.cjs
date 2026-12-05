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
  prepend(node) { this.children.unshift(node); node.parentElement = this; }
  after(node) { this.parentElement.append(node); }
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
    URL, URLSearchParams, Event, crypto: { randomUUID }, confirm: () => true,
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
  const { get, data, location, load, run } = browser();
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
  run('Date.now = () => Date.parse("2026-12-09T12:00:00.100Z")');
  await canvas.fire('pointermove', { clientX: 150, clientY: 150, pointerId: 1 });
  assert.deepEqual(JSON.parse(data.get('chapter-one-365-revealed')), [2]);
  await canvas.fire('pointerup');
  assert.equal(canvas.captured, 1);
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
  assert.equal(get('spider-count').textContent, '7/8 spiders found');
  assert.equal(get('spider-reward').children[0].textContent, 'Find all 8 spiders to unlock your surprise.');
  run('CornerHunt.collect("corner")');
  location.hash = '#spiders';
  await window.fire('corner-spiders');
  assert.equal(get('spider-progress').value, 8);
  assert.equal(get('spider-reward').children[0].textContent, 'You found them all, Rati!');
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

test('each of the eight collectible hosts mounts one tap target and renders the same discovery card', async () => {
  const pages = browser().run('Object.keys(CornerHunt.sites)');
  for (const page of pages) {
    const { get, run, location } = browser();
    location.pathname = '/' + page;
    run(`
      document.body = document.getElementById('test-body');
      const anchor = document.getElementById('test-anchor');
      document.body.append(anchor);
      document.querySelector = () => anchor;
      CornerSync.sessionReady = true;
      CornerHunt.mount();
      CornerHunt.mount();
    `);
    const body = get('test-body');
    const docks = [...body.children, ...get('test-anchor').children].filter(el => el.dataset.spider);
    assert.equal(docks.length, 1, page);
    const button = docks[0].children[0];
    assert.equal(button.attributes['aria-label'], 'Collect hidden spider');
    assert.match(button.innerHTML, /<svg/);
    assert.equal(button.hidden, false);
    await button.fire('click');
    await button.fire('click');
    assert.equal(button.hidden, true, page);
    const [notice] = body.children.find(el => el.attributes.role === 'status').children;
    assert.equal(notice.children[0].textContent, 'Spider found!');
    assert.match(notice.children[0].children[0].innerHTML, /<svg/);
    assert.equal(notice.children[1].textContent, '1/8 collected');
    assert.equal(notice.children[2].value, 1);
    assert.equal(notice.children[2].max, 8);
    assert.equal(notice.children[3].textContent, '7 more to go...');
    run(`
      localStorage.setItem(CornerHunt.key, JSON.stringify(CornerHunt.ids().filter(
        id => id !== CornerHunt.sites[location.pathname.slice(1)][0]
      )));
    `);
    await button.fire('click');
    const [complete] = body.children.find(el => el.attributes.role === 'status').children;
    assert.equal(complete.children[1].textContent, '8/8 collected');
    assert.equal(complete.children[2].value, 8);
    assert.equal(complete.children.length, 3);
  }
});

test('Calendar and Travels mount before auth resolves and hide prior finds without changing them', async () => {
  for (const [page, id] of [['our-calendar.html', 'calendar'], ['our-travels.html', 'travels']]) {
    const html = fs.readFileSync(path.join(__dirname, '..', page), 'utf8');
    assert.match(html, /corner-hunt\.js\?[^"]+" data-hunt-session defer/);
    const { get, run, data, window, location } = browser();
    location.pathname = '/' + page;
    data.set('chapter-one.corner.spiders', JSON.stringify([id]));
    run(`
      document.body = document.getElementById('test-body');
      document.querySelector = () => document.getElementById('test-anchor');
      CornerHunt.mount();
    `);
    const dock = get('test-anchor').children[0];
    const button = dock.children[0];
    assert.equal(dock.dataset.spider, id);
    assert.equal(button.hidden, false);
    await button.fire('click');
    assert.match(get('test-body').children[0].textContent, /Connecting/);
    assert.deepEqual(JSON.parse(data.get('chapter-one.corner.spiders')), [id]);
    run('CornerSync.sessionReady = true');
    await window.fire('corner-update');
    assert.equal(button.hidden, true);
    assert.deepEqual(JSON.parse(data.get('chapter-one.corner.spiders')), [id]);
  }
});

test('hints reveal individually and disappear after collection', async () => {
  const { get, run, load, window } = browser();
  load('our-little-corner.js');
  const hints = get('spider-hints');
  assert.equal(hints.children.length, 8);
  assert.ok(hints.children.every(item => item.children[1].hidden));
  const [button, clue] = hints.children[1].children;
  await button.fire('click');
  assert.equal(clue.hidden, false);
  assert.equal(clue.textContent, 'Look where our favorite music lives.');
  assert.equal(hints.children[0].children[1].hidden, true);
  run('CornerHunt.collect("songs")');
  await window.fire('corner-spiders');
  assert.equal(hints.children.length, 7);
  assert.ok(hints.children.every(item => item.children[1].hidden));
});

test('authenticated progress ignores other accounts and preserves unattributed browser finds', async () => {
  const { get, data, run, load, window } = browser();
  load('our-little-corner.js');
  run(`
    localStorage.setItem(CornerHunt.key, JSON.stringify(CornerHunt.ids()));
    CornerSync.account = 'emma';
    CornerSync.identity = { id: 'emma' };
    CornerSync.rows = CornerHunt.ids().map(id => ({kind: 'spider', owner: 'dom', id}));
    CornerSync.rows.push({kind: 'spider', owner: 'emma', id: 'story'});
    CornerSync.client = {from: () => ({upsert: async row => {
      if (row.owner !== 'emma' || row.id !== 'songs') throw Error('Wrong spider owner or ID');
      return {};
    }})};
    CornerSync.refresh = async () => {};
  `);
  await window.fire('corner-update');
  assert.equal(get('spider-progress').value, 1);
  assert.equal(await run('CornerHunt.collect("songs")'), true);
  assert.equal(await run('CornerHunt.collect("songs")'), false);
  await window.fire('corner-spiders');
  assert.equal(get('spider-progress').value, 2);
  run('CornerSync.account = "dom"; CornerSync.identity = {id: "dom"}');
  await window.fire('corner-update');
  assert.equal(get('spider-progress').value, 8);
  assert.match(get('spider-reward').children[1].className, /hunt-player/);
  assert.equal(JSON.parse(data.get('chapter-one.corner.spiders')).length, 8);
});

test('the reward uses native playback only when private signing succeeds', async () => {
  const { get, run, load, window } = browser();
  run(`
    CornerSync.account = 'test-member';
    CornerSync.identity = { id: CornerSync.account };
    CornerSync.sessionReady = true;
    CornerSync.rows = CornerHunt.ids().slice(0, 7)
      .map(id => ({ kind: 'spider', owner: CornerSync.account, id }));
    globalThis.requested = [];
    CornerSync.media = async path => {
      requested.push(path);
      return requested.length === 1 ? '' : 'https://example.test/signed-video';
    };
  `);
  load('our-little-corner.js');
  await window.fire('corner-update');
  assert.equal(run('requested.length'), 0);
  run(`CornerSync.rows.push({
    kind: 'spider', owner: CornerSync.account, id: CornerHunt.ids()[7]
  });`);
  await window.fire('corner-update');
  const [heading, player] = get('spider-reward').children;
  assert.equal(heading.textContent, 'You found them all, Rati!');
  assert.equal(run('requested[0]'), 'reward/anniversary.mp4');
  assert.equal(player.children[0].textContent, 'The anniversary video could not load.');
  await player.children[1].fire('click');
  const [video] = player.children;
  assert.equal(video.src, 'https://example.test/signed-video');
  assert.equal(video.controls, true);
  assert.equal(video.playsInline, true);
  assert.ok(!video.autoplay);
});

test('sent gestures can be deleted, received gestures can be dismissed, and notes stay intact', async () => {
  const { get, load, run, window } = browser();
  run(`
    CornerSync.identity = { id: 'emma', name: 'Emma' };
    CornerSync.rows = [
      { kind: 'note', id: 'sent', owner: 'emma', payload: { author: 'Emma', text: 'Send a hug ♡' } },
      { kind: 'note', id: 'received', owner: 'dom', payload: { author: 'Dom', text: 'Send a kiss ♡', gesture: true } },
      { kind: 'note', id: 'typed', owner: 'emma', payload: { author: 'Emma', text: 'I miss you ♡', gesture: false } },
      { kind: 'note', id: 'ordinary', owner: 'dom', payload: { author: 'Dom', text: 'An ordinary note' } }
    ];
    globalThis.actions = [];
    CornerSync.rpc = async (name, args) => {
      actions.push([name, args.action, args.actor, args.item_id, args.item_owner]);
      if (args.action === 'delete-gesture') CornerSync.rows[0].payload.gestureRemoved = true;
      else CornerSync.rows.push({ kind: 'read', owner: 'emma', id: 'gesture-dismissed-dom-received' });
      return true;
    };
    CornerSync.refresh = async () => CornerSync.emit();
  `);
  load('our-little-corner.js');
  const action = (index, name) => get('notes-list').children[index].children.find(node => node.textContent === name);
  assert.equal(action(2, 'Delete gesture'), undefined);
  assert.equal(action(3, 'Dismiss'), undefined);
  await action(0, 'Delete gesture').fire('click');
  await action(0, 'Dismiss').fire('click');
  assert.equal(run('JSON.stringify(actions)'), JSON.stringify([
    ['corner_remove_item', 'delete-gesture', 'emma', 'sent', 'emma'],
    ['corner_remove_item', 'dismiss-gesture', 'emma', 'received', 'dom']
  ]));
  assert.equal(get('notes-list').children.length, 2);
  assert.match(get('corner-unread').textContent, /1 unread/);
  run("CornerSync.identity = { id: 'dom', name: 'Dom' };");
  await window.fire('corner-update');
  assert.deepEqual(get('notes-list').children.map(item => item.children[1].textContent),
    ['Send a kiss ♡', 'I miss you ♡', 'An ordinary note']);
});

test('creators can delete their own custom coupons even after redemption', async () => {
  const { get, load, run } = browser();
  run(`
    document.querySelectorAll = selector => selector === '#chaos-choices button' ? globalThis.choices : [];
    globalThis.choices = [document.getElementById('test-left'), document.getElementById('test-right')];
    CornerSync.identity = { id: 'emma', name: 'Emma' };
    CornerSync.rows = [
      { kind: 'coupon', id: 'yours', owner: 'emma', payload: { title: 'Yours', reusable: false } },
      { kind: 'coupon', id: 'gift', owner: 'dom', payload: { title: 'Gift', reusable: false } },
      { kind: 'coupon', id: 'redeemed', owner: 'emma', payload: { title: 'Redeemed', reusable: true } },
      { kind: 'redemption', owner: 'dom', payload: { coupon: 'redeemed' }, updated_at: '2026-12-08T12:00:00Z' }
    ];
    CornerSync.rpc = async (name, args) => {
      globalThis.call = [name, args.action, args.actor, args.coupon_id];
      CornerSync.rows = CornerSync.rows.filter(row => row.id !== args.coupon_id);
      return true;
    };
    CornerSync.refresh = async () => CornerSync.emit();
  `);
  load('surprise-games.js');
  const cards = get('coupon-grid').children;
  const controls = cards.flatMap(card => card.children.filter(node => node.textContent === 'Delete coupon'));
  assert.equal(cards.length, 15);
  assert.equal(controls.length, 2);
  await controls[1].fire('click');
  assert.equal(run('JSON.stringify(call)'), JSON.stringify(['corner_manage_coupon', 'delete-coupon', 'emma', 'redeemed']));
  assert.equal(run("CornerSync.items('redemption').length"), 1);
  assert.equal(get('coupon-grid').children.length, 14);
});

test('only the redeemer can undo an original coupon and both account views see it restored', async () => {
  const { get, load, run, window } = browser();
  run(`
    document.querySelectorAll = selector => selector === '#chaos-choices button' ? globalThis.choices : [];
    globalThis.choices = [document.getElementById('test-left'), document.getElementById('test-right')];
    CornerSync.identity = { id: 'emma', name: 'Emma' };
    CornerSync.rows = [
      { kind: 'redemption', id: '0', owner: 'dom', payload: { coupon: '0' }, updated_at: '2026-12-08T12:00:00Z' }
    ];
    globalThis.confirmed = false;
    confirm = () => confirmed;
    CornerSync.rpc = async (name, args) => {
      globalThis.call = [name, args.actor, args.action, args.coupon_id, args.redemption_id, args.redeemed_at];
      CornerSync.rows = [];
      return true;
    };
    CornerSync.refresh = async () => CornerSync.emit();
  `);
  load('surprise-games.js');
  const card = () => get('coupon-grid').children[0];
  const option = text => card().children.find(node => node.textContent === text);
  assert.equal(option('Redeemed').disabled, true);
  assert.equal(option('Undo redemption'), undefined);
  run("CornerSync.identity = { id: 'dom', name: 'Dom' };");
  await window.fire('corner-update');
  await option('Undo redemption').fire('click');
  assert.equal(run('typeof call'), 'undefined');
  run('confirmed = true');
  await option('Undo redemption').fire('click');
  assert.equal(run('JSON.stringify(call)'), JSON.stringify([
    'corner_manage_coupon', 'dom', 'undo-redemption', '0', '0', '2026-12-08T12:00:00Z'
  ]));
  assert.equal(option('Redeem ♡').disabled, false);
  run("CornerSync.identity = { id: 'emma', name: 'Emma' };");
  await window.fire('corner-update');
  assert.equal(option('Redeem ♡').disabled, false);
  assert.equal(get('coupon-grid').children.length, 12);
});
