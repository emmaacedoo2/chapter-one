// Adapts the existing game and lesson save points to owner-only feature rows.
function createProgressSync(kind, keys, status, importButton, retryButton, render) {
  const pending = new Map();
  let generation, running = false;
  const sync = createFeatureSync([kind], status, mode => {
    const switched = generation !== sync.generation;
    if (switched) pending.clear();
    generation = sync.generation;
    updateControls();
    if (switched || (!running && !pending.size)) render(mode, switched);
  });

  function legacy(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }

  function draftKey(account, key) {
    return 'chapter-one.unsynced.' + account + '.' + key;
  }

  function updateControls() {
    importButton.hidden = sync.mode !== 'ready' || !keys.some(key => legacy(key) !== null);
    retryButton.hidden = running || !(sync.account && keys.some(key => legacy(draftKey(sync.account, key)) !== null));
  }

  async function drain() {
    if (running) return;
    running = true;
    updateControls();
    try {
      for (const [key, item] of pending) {
        pending.delete(key);
        if (item.generation !== sync.generation) continue;
        const prior = sync.row(kind, key);
        // Arcade high scores can safely merge, unlike a snapshot with a balance or reset.
        const score = typeof item.value === 'number' ? Math.max(item.value, prior?.payload ?? 0) : null;
        const expected = score === null ? item.versions.get(key) : prior?.version ?? null;
        const value = score ?? item.value;
        const saved = score !== null && prior?.payload === score || await sync.save(kind, key, value, expected);
        if (item.generation !== sync.generation) continue;
        if (saved) {
          item.versions.set(key, sync.row(kind, key)?.version ?? null);
          try {
            if (localStorage.getItem(item.draft) === JSON.stringify(item.value)) localStorage.removeItem(item.draft);
          } catch { /* The authoritative copy is already saved. */ }
        } else {
          status.textContent = 'Progress could not sync. Your local pending save can be retried.';
        }
        updateControls();
      }
    } finally {
      running = false;
      updateControls();
      if (!pending.size) render(sync.mode, false);
    }
  }

  function storage() {
    const current = sync.generation;
    const mode = sync.mode;
    const account = sync.account;
    const versions = new Map(keys.map(key => [key, sync.row(kind, key)?.version ?? null]));
    const values = new Map(keys.map(key => [key, sync.row(kind, key)?.payload]));
    return {
      getItem(key) {
        if (current !== sync.generation) return null;
        if (mode === 'guest') return localStorage.getItem(key);
        return values.has(key) && values.get(key) !== undefined ? JSON.stringify(values.get(key)) : null;
      },
      setItem(key, raw) {
        if (current !== sync.generation || !keys.includes(key)) return;
        if (mode === 'guest') { localStorage.setItem(key, raw); return; }
        if (mode !== 'ready') return;
        const value = JSON.parse(raw);
        if (JSON.stringify(values.get(key)) === JSON.stringify(value)) return;
        values.set(key, value);
        const draft = draftKey(account, key);
        try { localStorage.setItem(draft, JSON.stringify(value)); }
        catch { status.textContent = 'A backup could not be saved to this browser.'; }
        pending.set(key, { value, draft, versions, generation: current });
        void drain();
      }
    };
  }

  importButton.addEventListener('click', () => {
    if (running) return;
    const items = keys.flatMap(id => {
      const payload = legacy(id);
      return payload === null ? [] : [{ kind, id, payload }];
    });
    void sync.import(items);
  });
  retryButton.addEventListener('click', () => {
    if (running || sync.mode !== 'ready' ||
        !confirm('Use this account’s pending progress? This can replace a save made on another device.')) return;
    const account = sync.account;
    const current = sync.generation;
    const versions = new Map();
    for (const key of keys) {
      const draft = draftKey(account, key);
      const value = legacy(draft);
      if (value === null) continue;
      versions.set(key, sync.row(kind, key)?.version ?? null);
      pending.set(key, { value, draft, versions, generation: current });
    }
    void drain();
  });

  return {
    get ready() { return sync.mode === 'guest' || sync.mode === 'ready'; },
    get saving() { return running; },
    storage,
    init: sync.init
  };
}
