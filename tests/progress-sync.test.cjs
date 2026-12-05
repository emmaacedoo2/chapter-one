const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const code = readFileSync(join(__dirname, '../progress-sync.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture() {
  const local = new Map();
  const cloud = new Map();
  const calls = [];
  let update;
  let delay;
  const status = {};
  const retry = { addEventListener(_, handle) { this.click = handle; } };
  const copy = { addEventListener(_, handle) { this.click = handle; } };
  const adapter = {
    account: null, generation: 0, mode: 'loading',
    row(_, id) { return cloud.get(this.account + '/' + id); },
    async save(kind, id, payload, expected) {
      const account = this.account;
      const generation = this.generation;
      const key = account + '/' + id;
      calls.push({ account, kind, id, payload, expected });
      if (delay) {
        const waiting = delay;
        delay = null;
        await waiting;
      }
      const previous = cloud.get(key);
      if (this.generation !== generation || (previous?.version ?? null) !== expected) return false;
      cloud.set(key, { payload, version: (previous?.version ?? 0) + 1 });
      update('ready');
      return true;
    },
    import(items) { calls.push(items); },
    init() {}
  };
  const sandbox = vm.createContext({
    status, copy, retry, confirm: () => true,
    createFeatureSync(_, __, render) { update = render; return adapter; },
    localStorage: {
      getItem: name => local.get(name) ?? null,
      setItem: (name, value) => local.set(name, value),
      removeItem: name => local.delete(name)
    }
  });
  vm.runInContext(code, sandbox);
  const progress = vm.runInContext("createProgressSync('arcade-progress', ['score', 'game'], status, copy, retry, () => {})", sandbox);
  return { progress, local, cloud, calls, status, copy, retry,
    connect(account) {
      adapter.account = account;
      adapter.generation++;
      adapter.mode = account ? 'ready' : 'guest';
      update(adapter.mode);
    },
    hold() {
      let release;
      delay = new Promise(resolve => { release = resolve; });
      return release;
    }
  };
}

test('legacy progress is left intact, and explicit import copies it without loading it into an account', () => {
  const { progress, local, calls, copy, connect } = fixture();
  local.set('score', '8');
  connect(null);
  assert.equal(progress.storage().getItem('score'), '8');
  connect('Emma');
  assert.equal(progress.storage().getItem('score'), null);
  assert.equal(calls.length, 0);
  copy.click();
  assert.equal(JSON.stringify(calls[0]), '[{"kind":"arcade-progress","id":"score","payload":8}]');
  assert.equal(local.get('score'), '8');
});

test('queued writes preserve the last saved version and stale gameplay cannot write under a new identity', async () => {
  const { progress, calls, cloud, local, retry, connect, hold } = fixture();
  connect('Emma');
  const game = progress.storage();
  const release = hold();
  game.setItem('game', '{"coins":1}');
  game.setItem('game', '{"coins":3}');
  release();
  await tick();
  assert.equal(cloud.get('Emma/game').payload.coins, 3);
  assert.deepEqual(calls.map(call => call.expected), [null, 1]);
  const finish = hold();
  game.setItem('game', '{"coins":6}');
  connect('Dom');
  game.setItem('game', '{"coins":99}');
  finish();
  await tick();
  assert.equal(cloud.has('Dom/game'), false);
  assert.equal(retry.hidden, true);
  assert.equal(local.get('chapter-one.unsynced.Emma.game'), '{"coins":6}');
  connect('Emma');
  assert.equal(retry.hidden, false);
  retry.click();
  await tick();
  assert.equal(cloud.get('Emma/game').payload.coins, 6);
});

test('stale snapshots keep the cloud version and a private draft, and lower scores never replace higher ones', async () => {
  const { progress, cloud, local, retry, connect } = fixture();
  connect('Dom');
  cloud.set('Dom/game', { payload: { coins: 2 }, version: 1 });
  const stale = progress.storage();
  cloud.set('Dom/game', { payload: { coins: 9 }, version: 2 });
  cloud.set('Dom/score', { payload: 20, version: 1 });
  stale.setItem('game', '{"coins":4}');
  stale.setItem('score', '15');
  await tick();
  assert.equal(cloud.get('Dom/game').payload.coins, 9);
  assert.equal(cloud.get('Dom/score').payload, 20);
  assert.equal(local.get('chapter-one.unsynced.Dom.game'), '{"coins":4}');
  assert.equal(retry.hidden, false);
});
