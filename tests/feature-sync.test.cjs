const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'feature-sync.js'), 'utf8');
const shared = '00000000-0000-0000-0000-000000000000';
const kinds = ['bucket', 'movie-watchlist', 'movie-watched', 'movie-review', 'movie-rating', 'song-memory', 'music-round', 'date-favorite', 'date-completed', 'arcade-progress', 'spanish-progress', 'crossword-progress'];
const sharedKinds = new Set(['bucket', 'movie-watchlist', 'movie-watched', 'song-memory', 'date-favorite', 'date-completed']);
const turn = () => new Promise(resolve => setImmediate(resolve));

function database() {
  const rows = new Map();
  const members = new Set(['Emma', 'Dom']);
  return {
    members,
    read(actor, kinds) {
      if (!members.has(actor)) return [];
      return [...rows.values()].filter(row => kinds.includes(row.kind) && [shared, actor].includes(row.scope));
    },
    save(actor, request) {
      if (!members.has(actor) || request.actor !== actor) return { error: 'permission denied' };
      const scope = sharedKinds.has(request.feature) ? shared : actor;
      const key = JSON.stringify([scope, request.feature, request.item_id]);
      const existing = rows.get(key);
      if ((existing?.version ?? null) !== request.expected) return { data: null };
      const data = { kind: request.feature, id: request.item_id, scope,
        payload: request.value, version: (existing?.version ?? 0) + 1 };
      rows.set(key, data);
      return { data };
    }
  };
}

async function browser(db, initial, answers = []) {
  let actor, authCallback, poll, holdRead, holdWrite;
  const timers = [];
  const prompts = [];
  const status = { textContent: '' };
  const client = {
    auth: { onAuthStateChange(callback) { authCallback = callback; } },
    from() {
      let kinds;
      const query = {
        select: () => query,
        in(_, values) { kinds = values; return query; },
        order: () => query,
        range: async (first, last) => {
          const data = db.read(actor, kinds).slice(first, last + 1);
          if (holdRead) { const pending = holdRead; holdRead = null; await pending; }
          return { data };
        }
      };
      return query;
    },
    async rpc(_, request) {
      if (holdWrite) { const pending = holdWrite; holdWrite = null; await pending; }
      return db.save(actor, request);
    }
  };
  const context = vm.createContext({
    status, kinds, document: { hidden: false, addEventListener() {} }, window: { addEventListener() {} },
    TravelBackend: { getClient: async () => client,
      profile: async (_, id) => db.members.has(id) ? { display_name: id } : null },
    confirm(message) { prompts.push(message); return answers.shift() ?? true; },
    setTimeout(callback) { timers.push(callback); },
    setInterval(callback) { poll = callback; }
  });
  vm.runInContext(source, context);
  const sync = vm.runInContext('createFeatureSync(kinds, status, () => {})', context);
  await sync.init();
  async function connect(id, event = 'SIGNED_IN') {
    actor = id;
    authCallback(event, id ? { user: { id } } : null);
    while (timers.length) await timers.shift()();
  }
  await connect(initial, 'INITIAL_SESSION');
  function defer(slot) {
    return new Promise(resolve => {
      slot(new Promise(unblock => resolve(unblock)));
    });
  }
  return { sync, status, prompts, connect, poll,
    holdRead: () => defer(value => { holdRead = value; }),
    holdWrite: () => defer(value => { holdWrite = value; }) };
}

test('partners see additions, edits and deletions, with stale writes rejected', async () => {
  const db = database();
  const emma = await browser(db, 'Emma');
  const dom = await browser(db, 'Dom');
  assert.equal(await emma.sync.save('bucket', 'trip', { title: 'Trip', completed: false }), true);
  dom.poll();
  await turn();
  assert.equal(dom.sync.row('bucket', 'trip').payload.title, 'Trip');
  assert.equal(await dom.sync.save('bucket', 'trip', { title: 'Visit', completed: true }, 1), true);
  assert.equal(await emma.sync.save('bucket', 'trip', { deleted: true }, 1), false);
  assert.equal(emma.sync.row('bucket', 'trip').payload.completed, true);
  assert.equal(await emma.sync.save('bucket', 'trip', { deleted: true }, 2), true);
  dom.poll();
  await turn();
  assert.equal(dom.sync.row('bucket', 'trip').payload.deleted, true);
});

test('shared movie and song data appear for both; reviews and battle stay with their owner', async () => {
  const db = database();
  const emma = await browser(db, 'Emma');
  const dom = await browser(db, 'Dom');
  await emma.sync.save('movie-watchlist', 'film', true);
  await dom.sync.save('movie-watched', 'film', true);
  await emma.sync.save('movie-review', 'film', 'Emma review');
  await dom.sync.save('movie-review', 'film', 'Dom review');
  await emma.sync.save('music-round', 'one', { score: 2 });
  await dom.sync.save('song-memory', 'song', { title: 'Song' });
  emma.poll(); dom.poll();
  await turn();
  assert.equal(emma.sync.row('movie-watched', 'film').payload, true);
  assert.equal(dom.sync.row('movie-watchlist', 'film').payload, true);
  assert.equal(emma.sync.row('song-memory', 'song').payload.title, 'Song');
  assert.equal(emma.sync.row('movie-review', 'film').payload, 'Emma review');
  assert.equal(dom.sync.row('movie-review', 'film').payload, 'Dom review');
  assert.equal(dom.sync.row('music-round', 'one'), undefined);
  await emma.connect('Dom');
  assert.equal(emma.sync.row('movie-review', 'film').payload, 'Dom review');
  assert.equal(emma.sync.row('music-round', 'one'), undefined);
  await emma.connect(null, 'SIGNED_OUT');
  assert.equal(emma.sync.mode, 'guest');
  assert.equal(emma.sync.list('movie-review').length, 0);
  const stranger = await browser(db, 'stranger');
  assert.equal(stranger.sync.mode, 'loading');
  assert.equal(await stranger.sync.save('bucket', 'trip', {}), false);
});

test('explicit imports are insert-only and personal records require separate consent', async () => {
  const db = database();
  const emma = await browser(db, 'Emma', [false, true]);
  const items = [
    { kind: 'movie-watchlist', id: 'film', payload: true },
    { kind: 'movie-rating', id: 'film', payload: 4 }
  ];
  await emma.sync.save('movie-watchlist', 'film', false);
  await emma.sync.import(items);
  assert.equal(emma.sync.row('movie-watchlist', 'film').payload, false);
  assert.equal(emma.sync.row('movie-rating', 'film'), undefined);
  await emma.sync.import(items);
  await emma.sync.import(items);
  assert.equal(emma.sync.row('movie-rating', 'film').payload, 4);
  assert.equal(emma.sync.row('movie-rating', 'film').version, 1);
});

test('a stale read or delayed write cannot expose or save data after an account switch', async () => {
  const db = database();
  const tab = await browser(db, 'Emma');
  await tab.sync.save('movie-review', 'film', 'Emma');
  const releaseRead = await tab.holdRead();
  tab.poll();
  const releaseWrite = await tab.holdWrite();
  const pending = tab.sync.save('movie-rating', 'film', 4);
  await tab.connect('Dom');
  releaseRead(); releaseWrite();
  assert.equal(await pending, false);
  await turn();
  assert.equal(tab.sync.list('movie-review').length, 0);
  assert.equal(tab.sync.list('movie-rating').length, 0);
  assert.equal(db.read('Emma', ['movie-rating']).length, 0);
});

test('Date Ideas favorites and completions are shared while the remaining progress kinds stay personal', async () => {
  const db = database();
  const emma = await browser(db, 'Emma');
  const dom = await browser(db, 'Dom');
  await emma.sync.save('date-favorite', '17', true);
  await dom.sync.save('date-completed', '17', true);
  for (const kind of ['arcade-progress', 'spanish-progress', 'crossword-progress']) {
    await emma.sync.save(kind, 'example', { progress: 'Emma' });
    await dom.sync.save(kind, 'example', { progress: 'Dom' });
  }
  emma.poll();
  await turn();
  assert.equal(dom.sync.row('date-favorite', '17').payload, true);
  assert.equal(emma.sync.row('date-completed', '17').payload, true);
  for (const kind of ['arcade-progress', 'spanish-progress', 'crossword-progress']) {
    assert.equal(emma.sync.row(kind, 'example').payload.progress, 'Emma');
    assert.equal(dom.sync.row(kind, 'example').payload.progress, 'Dom');
  }
  await dom.sync.save('date-favorite', '17', false);
  emma.poll();
  await turn();
  assert.equal(emma.sync.row('date-favorite', '17').payload, false);
});
