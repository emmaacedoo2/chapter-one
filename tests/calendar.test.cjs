const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function calendar(now = '2026-12-08T04:59:59Z') {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {});
    return elements.get(id);
  }
  const MockDate = class extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
  };
  const ctx = vm.createContext({
    Date: MockDate,
    CornerSync: { sessionReady: true },
    document: { addEventListener() {}, getElementById: element, querySelector: element }
  });
  for (const file of ['calendar-storage.js', 'our-calendar.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), ctx);
  }
  return { ctx, app: vm.runInContext('CalendarApp', ctx), store: vm.runInContext('CalendarStorage', ctx), element };
}

test('built-in dates appear once and leap day annual plans skip non-leap years', () => {
  const { app } = calendar();
  app.customEvents = app.getSeedCustomEvents();
  assert.match(app.getEventsForDate('2027-01-06')[0].title, /Emma returns/);
  for (const [date, id] of Object.entries({
    '2027-02-14': 'rec-val-2027', '2027-09-09': 'rec-emma-bday-2027',
    '2027-12-07': 'rec-dom-bday-2027', '2027-11-25': 'rec-tg-2027', '2027-12-25': 'rec-xmas-2027',
    '2027-12-24': 'rec-xmas-eve-2027', '2027-12-31': 'rec-nye-2027'
  })) {
    assert.equal(app.getEventsForDate(date).filter(event => event.id === id).length, 1);
  }
  assert.equal(app.getRelationshipMilestonesForYear(2027).length, 12);
  assert.equal(app.getEventsForDate('2027-12-08').filter(event => event.isRelationshipMilestone).length, 1);
  assert.equal(app.getEventsForDate('2027-12-08')[0].isAnnualAnniversary, true);
  app.customEvents.push({ id: 'leap', date: '2024-02-29', isRecurring: true });
  assert.ok(!app.getCustomEventsForYear(2027).some(event => event.id === 'leap'));
  assert.equal(app.getEventsForDate('2028-02-29').filter(event => event.id === 'leap').length, 1);
});

test('countdown switches at New York midnight and rolls over the next day', () => {
  for (const [now, celebrating, seconds] of [
    ['2026-12-08T04:59:59Z', false, '01'],
    ['2026-12-08T05:00:00Z', true, '00'],
    ['2026-12-09T05:00:00Z', false, '00']
  ]) {
    const { app, element } = calendar(now);
    app.updateCountdown();
    assert.equal(element('.anniversary-celebration').hidden, !celebrating);
    assert.equal(element('countdown-seconds').textContent, seconds);
  }
});

test('legacy mapping skips the baseline seed, keeps edited plans and rejects corrupt dates', () => {
  const { app } = calendar();
  const seed = { id: 'seed-back-usa-2027', title: 'back to the USA ✈️', date: '2027-01-06',
    category: 'trip', notes: 'flying back home together.', isAllDay: true, time: '' };
  const rows = app.legacyRows([seed, { ...seed, notes: 'Edited notes' },
    { title: 'Dinner', date: '2027-06-03', time: '19:00', isRecurring: true }]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].notes, 'Edited notes');
  assert.equal(rows[1].all_day, false);
  assert.equal(rows[1].starts_at, '19:00');
  assert.equal(rows[1].repeats_yearly, true);
  assert.throws(() => app.legacyRows([{ title: 'Invalid', date: '2027-02-30' }]), /Invalid legacy event/);
});

test('simulated CRUD writes versions, handles conflicts, and never claims a failed save', async () => {
  const { store, element } = calendar();
  store.account = 'emma';
  store.ready = true;
  store.refresh = async () => {};
  let saved;
  let version = 1;
  const query = {
    select() { return this; },
    eq(column, value) { if (column === 'version') this.expected = value; return this; },
    async maybeSingle() {
      if (this.expected != null && this.expected !== version) return { data: null };
      if (this.op === 'delete') saved = null;
      else {
        saved = this.row;
        if (this.op === 'update') version++;
      }
      return { data: { id: 'plan' } };
    }
  };
  store.client = { from: () => ({
    insert: row => Object.assign(Object.create(query), { op: 'insert', row }),
    update: row => Object.assign(Object.create(query), { op: 'update', row }),
    delete: () => Object.assign(Object.create(query), { op: 'delete' })
  }) };
  const plan = { id: 'plan', title: 'Dinner', date: '2027-03-01', isAllDay: false, owner: 'emma',
    time: '18:00', endTime: '20:00', location: 'Home' };
  assert.equal((await store.change('create', plan)).error, undefined);
  assert.equal(saved.starts_at, '18:00');
  assert.equal(saved.ends_at, '20:00');
  assert.equal(saved.owner_label, 'emma');
  store.account = 'dom';
  assert.equal((await store.change('edit', { ...plan, version: 1, isAllDay: true })).error, undefined);
  assert.equal(saved.starts_at, null);
  assert.match((await store.change('delete', { ...plan, version: 1 })).error, /changed elsewhere/);
  assert.equal((await store.change('delete', { ...plan, version: 2 })).error, undefined);
  assert.equal(saved, null);
  assert.match(element('calendar-sync-message').textContent, /Refreshing/);
});

test('simulated realtime, logout and account switching keep stale reads out of the calendar', async () => {
  const { store, ctx, element } = calendar();
  let visible = [];
  let read;
  let broadcast;
  const row = { id: 'plan', version: 1, title: 'Dinner', event_date: '2027-03-01', all_day: true };
  const client = {
    from: () => ({
      select() { return this; }, order() { return this; },
      limit() { return new Promise(resolve => { read = resolve; }); }
    }),
    channel: () => ({
      on(type, filter, callback) { broadcast = callback; return this; },
      subscribe() { return this; }
    }),
    removeChannel: async () => {}
  };
  ctx.CornerSync.client = client;
  store.app = { replaceSharedEvents(events) { visible = events; }, closeEventModal() {} };
  store.connect();
  assert.match(element('calendar-sync-message').textContent, /Sign in/);
  ctx.CornerSync.account = 'outsider';
  store.connect();
  assert.match(element('calendar-sync-message').textContent, /no calendar access/);
  ctx.CornerSync.account = 'emma';
  ctx.CornerSync.identity = { id: 'emma' };
  store.connect();
  read({ data: [] });
  await new Promise(setImmediate);
  broadcast();
  read({ data: [row] });
  await new Promise(setImmediate);
  assert.equal(visible[0].title, 'Dinner');
  broadcast();
  const oldRead = read;
  ctx.CornerSync.account = null;
  ctx.CornerSync.identity = null;
  store.connect();
  oldRead({ data: [row] });
  await new Promise(setImmediate);
  assert.equal(visible.length, 0);
  assert.equal(store.ready, false);
});

test('load and save errors remain visible, and reconnect reloads authoritative events', async () => {
  const { store, ctx, element } = calendar();
  let online;
  let reply;
  let visible;
  ctx.window = { addEventListener(type, callback) {
    if (type === 'online') online = callback;
  } };
  ctx.setInterval = () => {};
  const client = {
    from: () => ({
      select() { return this; }, order() { return this; },
      limit() { return new Promise(resolve => { reply = resolve; }); }
    }),
    channel() { throw new Error('Realtime unavailable'); }
  };
  ctx.CornerSync.account = 'emma';
  ctx.CornerSync.identity = { id: 'emma' };
  ctx.CornerSync.client = client;
  store.init({ replaceSharedEvents(events) { visible = events; }, closeEventModal() {} });
  assert.match(element('calendar-sync-message').textContent, /Loading/);
  assert.equal(element('btn-open-add-plan').disabled, true);
  reply({ error: new Error('Offline') });
  await new Promise(setImmediate);
  assert.match(element('calendar-sync-message').textContent, /Could not load/);

  online();
  reply({ data: [{ id: 'plan', title: 'Shared', event_date: '2027-01-06', version: 1 }] });
  await new Promise(setImmediate);
  assert.match(element('calendar-sync-message').textContent, /synchronized/);
  assert.equal(visible[0].title, 'Shared');
  assert.equal(element('btn-open-add-plan').disabled, false);

  const failed = await store.write(async () => { throw new Error('Offline'); });
  assert.match(failed.error, /Could not confirm/);
  reply({ error: new Error('Offline') });
  await new Promise(setImmediate);
  assert.match(element('calendar-sync-message').textContent, /Sync interrupted/);
  assert.equal(visible[0].title, 'Shared');

  online();
  reply({ data: [] });
  await new Promise(setImmediate);
  assert.match(element('calendar-sync-message').textContent, /no shared plans/);
  assert.equal(visible.length, 0);
});
