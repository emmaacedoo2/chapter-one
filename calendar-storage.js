const CalendarStorage = {
  account: null,
  generation: 0,
  revision: 0,
  ready: false,
  busy: false,

  init(app) {
    this.app = app;
    window.addEventListener('corner-update', () => this.connect());
    window.addEventListener('online', () => void this.refresh());
    window.addEventListener('offline', () => {
      if (this.account) this.status('Offline · showing last loaded plans', 'warning');
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void this.refresh();
    });
    setInterval(() => {
      if (document.hidden) return;
      if (this.account) void this.refresh();
      else this.connect();
    }, 15000);
    this.connect();
  },

  status(message, tone = '') {
    document.getElementById('calendar-sync-message').textContent = message;
    document.getElementById('calendar-sync-dot').className = 'status-dot ' + tone;
    document.getElementById('btn-open-add-plan').disabled = !this.ready || this.busy;
  },

  connect() {
    const account = CornerSync.identity?.id || null;
    const signedIn = Boolean(CornerSync.account);
    document.getElementById('calendar-sign-in').hidden = signedIn;
    document.getElementById('calendar-sign-out').hidden = !signedIn;
    if (this.account === account) {
      if (!account) this.status(CornerSync.sessionLoadFailed ? 'Connection unavailable · reload to retry' :
        !CornerSync.sessionReady ? 'Checking sign-in…' :
        signedIn ? 'This account has no calendar access' : 'Sign in to see shared plans');
      return;
    }

    this.generation++;
    if (this.channel) void this.client.removeChannel(this.channel);
    this.channel = null;
    this.account = account;
    this.ready = false;
    this.signature = null;
    this.busy = false;
    this.loading = false;
    this.pendingRefresh = false;
    this.app.replaceSharedEvents([]);
    this.app.closeEventModal();
    document.getElementById('calendar-legacy').hidden = !account;
    document.getElementById('calendar-import-result').textContent = '';
    document.getElementById('calendar-action-result').textContent = '';
    document.getElementById('calendar-import-file').value = '';
    if (!account) {
      this.status(signedIn ? 'Checking sign-in…' : 'Sign in to see shared plans');
      return;
    }

    this.client = CornerSync.client;
    const generation = this.generation;
    this.status('Loading shared plans…');
    try {
      this.channel = this.client.channel('chapter-one-calendar', { config: { private: true } })
        .on('broadcast', { event: 'refresh' }, () => {
          if (generation === this.generation) void this.refresh();
        })
        .subscribe(state => {
          if (generation === this.generation && state === 'SUBSCRIBED') void this.refresh();
        });
    } catch {
      // Polling and visibility refresh still work if realtime setup is unavailable.
    }
    void this.refresh();
  },

  async refresh() {
    if (!this.account) return false;
    if (this.loading || this.busy) {
      this.pendingRefresh = true;
      return false;
    }
    this.loading = true;
    const generation = this.generation;
    const revision = this.revision;
    try {
      const rows = [];
      let lastId;
      for (;;) {
        let query = this.client.from('calendar_events').select('*').order('id').limit(500);
        if (lastId) query = query.gt('id', lastId);
        const { data, error } = await query;
        if (generation !== this.generation || revision !== this.revision) return false;
        if (error) throw error;
        rows.push(...data);
        if (data.length < 500) break;
        lastId = data.at(-1).id;
      }
      this.ready = true;
      const signature = JSON.stringify(rows);
      if (signature !== this.signature) {
        this.signature = signature;
        this.app.replaceSharedEvents(rows.map(row => this.fromRow(row)));
      }
      this.status(rows.length ? 'Shared plans synchronized' : 'Synchronized · no shared plans yet', 'live');
      return true;
    } catch {
      if (generation === this.generation && revision === this.revision) {
        this.status(this.ready ? 'Sync interrupted · showing last loaded plans' : 'Could not load shared plans · retrying', 'warning');
      }
      return false;
    } finally {
      if (generation === this.generation) {
        this.loading = false;
        const pending = this.pendingRefresh;
        this.pendingRefresh = false;
        if (pending && !this.busy) void this.refresh();
      }
    }
  },

  fromRow(row) {
    return {
      id: row.id, version: row.version, title: row.title, date: row.event_date,
      isAllDay: row.all_day, time: row.starts_at?.slice(0, 5) || '',
      endTime: row.ends_at?.slice(0, 5) || '', location: row.location, notes: row.notes,
      owner: row.owner_label, category: row.category, isRecurring: row.repeats_yearly
    };
  },

  toRow(event) {
    return {
      title: event.title, event_date: event.date, all_day: event.isAllDay,
      starts_at: event.isAllDay ? null : event.time || null,
      ends_at: event.isAllDay ? null : event.endTime || null,
      location: event.location || '', notes: event.notes || '',
      owner_label: event.owner || 'together', category: event.category || 'date',
      repeats_yearly: event.isRecurring === true
    };
  },

  async change(action, event) {
    return this.write(async () => {
      const table = this.client.from('calendar_events');
      const row = this.toRow(event);
      const mutation = action === 'create' ? table.insert({ id: event.id, ...row }) :
        (action === 'edit' ? table.update(row) : table.delete()).eq('id', event.id).eq('version', event.version);
      const { data, error } = await mutation.select('id').maybeSingle();
      if (error?.code === '23505' && action === 'create') {
        const existing = await this.client.from('calendar_events').select('*').eq('id', event.id).maybeSingle();
        if (!existing.error && existing.data &&
            JSON.stringify(this.toRow(this.fromRow(existing.data))) === JSON.stringify(row)) return;
      }
      if (error) throw error;
      if (!data) throw new Error('calendar-conflict');
    });
  },

  async write(operation) {
    if (!this.ready || this.busy) return { error: 'Wait for the shared calendar to connect.' };
    const generation = this.generation;
    this.busy = true;
    this.revision++;
    this.status('Saving shared plans…');
    try {
      const value = await operation();
      if (generation !== this.generation) return { abandoned: true };
      return { value };
    } catch (error) {
      if (generation !== this.generation) return { abandoned: true };
      return { error: error.message === 'calendar-conflict'
        ? 'This plan changed elsewhere. Close the editor and reopen the latest version.'
        : 'Could not confirm the change. Check your connection and try again.' };
    } finally {
      if (generation === this.generation) {
        this.busy = false;
        this.status('Refreshing shared plans…');
        void this.refresh();
      }
    }
  }
};
