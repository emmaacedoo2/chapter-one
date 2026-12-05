// One authenticated data view per page. Legacy device data is written only by guest actions.
function createFeatureSync(kinds, status, render) {
  const rows = new Map();
  const key = (kind, id) => JSON.stringify([kind, id]);
  const shared = '00000000-0000-0000-0000-000000000000';
  let client, account, profile, reading;
  let generation = 0, revision = 0, writing = false;
  let mode = 'loading';
  const setStatus = message => { status.textContent = message; };
  const showMode = message => { setStatus(message); render(mode); };

  async function refresh() {
    if (!account || reading === generation || writing) return;
    const now = generation, version = revision;
    reading = now;
    try {
      if (!profile) {
        const member = await TravelBackend.profile(client, account);
        if (generation !== now) return;
        if (!member) {
          setStatus('This account could not connect to shared storage.');
          return;
        }
        profile = member;
      }
      const next = new Map();
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await client.from('chapter_feature_rows').select('*')
          .in('kind', kinds).order('kind').order('id').order('scope').range(offset, offset + 499);
        if (generation !== now || revision !== version) return;
        if (error) throw error;
        for (const row of data) {
          if (row.scope === shared || row.scope === account) next.set(key(row.kind, row.id), row);
        }
        if (data.length < 500) break;
      }
      const changed = mode !== 'ready' || next.size !== rows.size ||
        [...next].some(([id, row]) => rows.get(id)?.version !== row.version);
      rows.clear();
      for (const entry of next) rows.set(...entry);
      mode = 'ready';
      if (changed) showMode('Synced · ' + profile.display_name);
    } catch {
      if (generation === now && revision === version) {
        setStatus(mode === 'ready' ? 'Could not refresh. Retrying when connected.' : 'Sync unavailable. Check setup or connection.');
      }
    } finally {
      if (reading === now) reading = undefined;
    }
  }

  async function write(items, importing = false) {
    if (mode !== 'ready' || writing) {
      setStatus(writing ? 'A save is already in progress. Try again shortly.' : 'Wait for sync before saving.');
      return false;
    }
    const now = generation;
    const actor = account;
    revision++;
    writing = true;
    let added = 0, skipped = 0, failed = false;
    try {
      for (const { kind, id, payload, expected } of items) {
        if (generation !== now) return false;
        const { data, error } = await client.rpc('chapter_save_feature', {
          actor, feature: kind, item_id: id, value: payload, expected: importing ? null : expected
        });
        if (generation !== now) return false;
        if (error) throw error;
        if (!data?.id) {
          skipped++;
          continue;
        }
        rows.set(key(kind, id), data);
        added++;
      }
    } catch {
      failed = true;
    } finally {
      if (generation === now) {
        writing = false;
        revision++;
        render(mode);
        await refresh();
        if (generation === now) {
          if (importing) setStatus(`Imported ${added}; kept ${skipped} existing or duplicate records.` +
            (failed ? ' Import stopped. The original data is intact and you can retry.' : ''));
          else setStatus(failed ? 'Could not confirm the save. Try again.' : skipped ?
            'This item changed elsewhere or already exists. Review the current value and try again.' : 'Saved and synced.');
        }
      }
    }
    return generation === now && !failed && !skipped;
  }

  async function init() {
    try {
      client = await TravelBackend.getClient();
      client.auth.onAuthStateChange((event, session) => {
        if (!['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT'].includes(event)) return;
        const id = session?.user?.id ?? null;
        if (id === account) return;
        const now = ++generation;
        account = id;
        profile = null;
        writing = false;
        rows.clear();
        mode = id ? 'loading' : 'guest';
        showMode(id ? 'Connecting to shared storage…' : 'Saved on this browser · Sign in to sync.');
        if (!id) return;
        setTimeout(() => {
          if (generation === now) return refresh();
        }, 0);
      });
      setInterval(() => { if (!document.hidden) void refresh(); }, 8000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
      window.addEventListener('online', () => void refresh());
    } catch {
      setStatus('Sync could not start. Reload to retry.');
    }
  }

  return {
    get mode() { return mode; },
    get generation() { return generation; },
    get account() { return mode === 'ready' ? account : null; },
    row: (kind, id) => rows.get(key(kind, id)),
    list: kind => [...rows.values()].filter(row => row.kind === kind),
    save(kind, id, payload, expected = rows.get(key(kind, id))?.version ?? null) {
      return write([{ kind, id, payload, expected }]);
    },
    import(items) {
      if (mode !== 'ready') return;
      const personal = items.filter(item => ['movie-rating', 'movie-review', 'music-battle', 'arcade-progress', 'spanish-progress', 'crossword-progress'].includes(item.kind));
      if (personal.length && !confirm(`Import ${personal.length} personal browser records into ${profile.display_name}'s account? Continue only if these records belong to ${profile.display_name}. Cancel to leave personal data out.`)) {
        items = items.filter(item => !personal.includes(item));
      }
      if (!items.length) { setStatus('No eligible browser data found.'); return; }
      if (!confirm(`Copy ${items.length} browser records to ${profile?.display_name || 'this account'}? Shared items will be visible to both of you. Existing cloud records and original browser data will be kept.`)) return;
      return write(items, true);
    },
    init
  };
}
