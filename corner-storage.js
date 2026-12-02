const CornerClock = {
  dayMs: 86400000,
  start: Date.UTC(2026, 11, 8),
  total: 365,
  formatter: new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric' }),
  available(now = Date.now()) {
    const parts = Object.fromEntries(this.formatter.formatToParts(now).map(({ type, value }) => [type, Number(value)]));
    return Math.max(0, Math.min(this.total, Math.floor((Date.UTC(parts.year, parts.month - 1, parts.day) - this.start) / this.dayMs) + 1));
  },
  remaining(now = Date.now()) {
    const current = this.available(now);
    if (current === this.total) return 0;
    let low = now, high = current ? now + 26 * 3600000 : this.start + 26 * 3600000;
    while (high - low > 500) {
      const mid = Math.floor((low + high) / 2);
      if (this.available(mid) > current) high = mid;
      else low = mid;
    }
    return high - now;
  }
};

const CornerFiles = {
  open() {
    if (!this.database) this.database = new Promise((resolve, reject) => {
      const request = indexedDB.open('chapter-one-private-content', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(error => { this.database = null; throw error; });
    return this.database;
  },
  async get(key) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const request = db.transaction('files').objectStore('files').get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },
  async put(entries) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('files', 'readwrite');
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
      for (const [key, value] of entries) transaction.objectStore('files').put(value, key);
    });
  },
  async import(files) {
    const entries = [];
    for (const file of files) {
      const image = file.name.match(/^(day|letter)-(\d{1,3})\.(webp|jpe?g|png|avif)$/i);
      const video = file.name.match(/^(letter-(0?[1-8])|reward)\.mp4$/i);
      if (image) {
        const [, prefix, number] = image;
        const slot = Number(number);
        if (slot < 1 || slot > (prefix.toLowerCase() === 'day' ? 365 : 8)) throw new Error('Invalid slot in ' + file.name);
        entries.push([`${prefix.toLowerCase()}:${slot}`, file]);
      } else if (video) {
        entries.push([video[2] ? 'video:' + Number(video[2]) : 'reward', file]);
      } else if (/^(captions|letters)\.json$/i.test(file.name)) {
        const kind = file.name.toLowerCase().startsWith('captions') ? 'memory' : 'letter';
        const data = JSON.parse(await file.text());
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Expected a JSON object in ' + file.name);
        for (const [slot, value] of Object.entries(data)) {
          if (!/^\d+$/.test(slot) || +slot < 1 || +slot > (kind === 'memory' ? 365 : 8) || typeof value !== 'string') {
            throw new Error('Invalid entry in ' + file.name);
          }
          entries.push([`${kind}-text:${Number(slot)}`, value]);
        }
      } else {
        throw new Error('Unrecognized filename: ' + file.name);
      }
    }
    await this.put(entries);
    return entries.length;
  }
};

const CornerSync = {
  rows: [],
  generation: 0,
  get active() { return Boolean(this.identity); },
  emit() { window.dispatchEvent(new Event('corner-update')); },
  items(kind) { return this.rows.filter(row => row.kind === kind); },
  mine(kind) { return this.items(kind).filter(row => row.owner === this.identity?.id); },
  sessionReady: false,
  status(text) {
    const status = document.getElementById('corner-connection');
    if (status) status.textContent = text;
  },
  async init({ huntOnly = false } = {}) {
    this.huntOnly = huntOnly;
    this.sessionLoadFailed = false;
    if (!TravelBackend.url || !TravelBackend.publishableKey) {
      this.sessionReady = true;
      this.emit();
      return;
    }
    const login = document.getElementById('corner-login');
    const logout = document.getElementById('corner-logout');
    try {
      this.client = await TravelBackend.getClient();
      if (login && logout) {
        login.addEventListener('submit', async event => {
          event.preventDefault();
          const [email, password, button] = login.elements;
          button.disabled = true;
          try {
            const { error } = await this.client.auth.signInWithPassword({ email: email.value.trim(), password: password.value });
            if (error) throw error;
            login.reset();
          } catch { this.status('Sign-in failed. Check your email and password.'); }
          finally { button.disabled = false; }
        });
        logout.addEventListener('click', async () => {
          const { error } = await this.client.auth.signOut({ scope: 'local' });
          if (error) this.status('Sign-out failed. Try again.');
        });
      }
      this.client.auth.onAuthStateChange((event, session) => {
        if (!['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT'].includes(event)) return;
        const id = session?.user?.id || null;
        if (this.account === id && (this.sessionReady || this.identity)) return;
        const generation = ++this.generation;
        this.account = id;
        this.sessionReady = false;
        this.identity = null;
        this.rows = [];
        this.signature = '';
        if (login) login.hidden = Boolean(id);
        if (logout) logout.hidden = !id;
        this.emit();
        setTimeout(async () => {
          if (generation !== this.generation) return;
          if (!id) {
            this.sessionReady = true;
            this.status('Local only · Progress stays in this browser.');
            this.emit();
            return;
          }
          this.status('Connecting to the shared Corner…');
          try {
            const { data, error } = await this.client.from('corner_profiles').select('user_id, display_name').eq('user_id', id).maybeSingle();
            if (error || !data) throw new Error('Membership unavailable');
            if (generation !== this.generation) return;
            this.identity = { id, name: data.display_name };
            await this.refresh();
          } catch {
            if (generation === this.generation) this.status('This account could not connect to the shared Corner.');
          } finally {
            if (generation === this.generation) {
              this.sessionReady = true;
              this.emit();
            }
          }
        }, 0);
      });
      setInterval(() => { if (!document.hidden) void this.refresh(); }, 12000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) void this.refresh(); });
    } catch {
      this.sessionLoadFailed = true;
      this.status('Local only · Shared storage could not load.');
    }
  },
  async refresh() {
    if (!this.active) return;
    const generation = this.generation;
    const revision = this.revision = (this.revision || 0) + 1;
    try {
      const rows = [];
      for (let offset = 0; ; offset += 500) {
        let query = this.client.from('corner_items').select('kind,id,owner,payload,updated_at');
        if (this.huntOnly) query = query.eq('kind', 'spider').eq('owner', this.identity.id);
        const { data, error } = await query.order('kind').order('owner').order('id').range(offset, offset + 499);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 500) break;
      }
      if (generation !== this.generation || revision !== this.revision) return;
      const signature = JSON.stringify(rows);
      if (this.signature !== signature) {
        this.rows = rows;
        this.signature = signature;
        this.emit();
      }
      this.status('Shared Corner · Signed in as ' + this.identity.name);
    } catch {
      if (generation === this.generation && revision === this.revision) this.status('Shared Corner · Connection interrupted.');
    }
  },
  async put(kind, id, payload) {
    if (!this.active) return false;
    const generation = this.generation;
    try {
      const row = { kind, id: String(id), owner: this.identity.id, payload, updated_at: new Date().toISOString() };
      const { error } = await this.client.from('corner_items').upsert(row);
      if (error) throw error;
      if (generation !== this.generation) return false;
      if (kind === 'spider' && !this.mine(kind).some(item => item.id === row.id)) this.rows.push(row);
      await this.refresh();
      return generation === this.generation;
    } catch {
      if (generation === this.generation) this.status('The shared change could not be saved.');
      return false;
    }
  },
  async rpc(name, args = {}) {
    if (!this.active) return null;
    try {
      const { data, error } = await this.client.rpc(name, args);
      if (error) throw error;
      return data;
    } catch { return null; }
  },
  async content(kind, slot) {
    if (!this.active) return null;
    const { data, error } = await this.client.from('corner_content').select('body')
      .eq('kind', kind).eq('slot', slot).maybeSingle();
    if (error) throw error;
    return data?.body || null;
  },
  async media(path, bucket = 'couple-media') {
    if (!this.active) return '';
    const { data, error } = await this.client.storage.from(bucket).createSignedUrl(path, 300);
    return error ? '' : data?.signedUrl || '';
  }
};
