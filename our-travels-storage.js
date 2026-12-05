// Set these two public values only after applying travels-setup.md.
const TravelBackend = {
  url: 'https://yeyrfmpsjlelgsuabwqj.supabase.co',
  publishableKey: 'sb_publishable_TMv7kRqXofdn-PnGghcfLQ_vNcUe6I2',
  async createClient(options) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm');
    return createClient(this.url, this.publishableKey, options);
  },

  getClient() {
    return this.clientPromise ??= this.createClient()
      .catch(error => { this.clientPromise = null; throw error; });
  },

  async profile(client, userId) {
    const { data, error } = await client.from('corner_profiles')
      .select('user_id, display_name').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    return data;
  },

  async signInProfile(name, email, password) {
    // Check the selected profile before publishing a session to this tab or any other tab.
    const candidate = await this.createClient({ auth: {
      persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
      storageKey: 'chapter-one-sign-in-candidate-' + crypto.randomUUID()
    } });
    const { data, error } = await candidate.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) return 'credentials';
    const profile = await this.profile(candidate, data.user.id);
    if (!profile || profile.display_name !== name) return 'profile';
    const client = await this.getClient();
    const { error: sessionError } = await client.auth.setSession({
      access_token: data.session.access_token, refresh_token: data.session.refresh_token
    });
    if (sessionError) throw sessionError;
    return 'success';
  }
};

const TravelStorage = {
  active: false,
  generation: 0,
  pending: 0,

  async init(app) {
    this.app = app;
    if (!TravelBackend.url || !TravelBackend.publishableKey) return;
    this.status = document.getElementById('travel-storage-status');
    this.importButton = document.getElementById('travel-import');
    try {
      this.client = await TravelBackend.getClient();
      this.importButton.addEventListener('click', () => void this.importLocal());
      this.client.auth.onAuthStateChange((event, session) => {
        if (['INITIAL_SESSION', 'SIGNED_OUT', 'SIGNED_IN'].includes(event)) {
          void this.connect(session?.user?.id);
        }
      });
      setInterval(() => { if (!document.hidden) void this.refresh(); }, 12000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) void this.refresh(); });
    } catch {
      this.status.textContent = 'Local only · Shared storage could not load.';
    }
  },

  async connect(userId) {
    if (userId && this.userId === userId) return;
    const generation = ++this.generation;
    if (this.active) {
      this.active = false;
      this.setPhotoFields(false);
      this.app.closeModal('place-modal');
      this.app.closeModal('destination-modal');
      this.app.dataLoadError = false;
      this.app.loadData();
      this.app.renderAll();
    }
    this.userId = userId;
    this.importButton.hidden = true;
    this.status.textContent = userId ? 'Connecting to the shared journal…' : 'Local only · Sign in to open the shared journal.';
    if (!userId) return;

    try {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (generation !== this.generation) return;
      const { data, error } = await this.client.from('travel_members').select('user_id').eq('user_id', userId).maybeSingle();
      if (error || !data) throw new Error('Travel journal access unavailable');
      const rows = await this.read();
      if (generation !== this.generation) return;
      this.local = structuredClone({ places: this.app.places, destinations: this.app.destinations });
      this.app.closeModal('place-modal');
      this.app.closeModal('destination-modal');
      this.active = true;
      this.setPhotoFields(true);
      this.importButton.hidden = this.app.dataLoadError;
      this.app.dataLoadError = false;
      this.show(rows);
    } catch {
      if (generation === this.generation) this.status.textContent = 'Local only · This account could not open the shared journal.';
    }
  },

  setPhotoFields(enabled) {
    document.querySelectorAll('[data-private-photo-field]').forEach(field => { field.hidden = !enabled; });
  },

  loadPhotos(root) {
    if (!this.active || !root) return;
    const generation = this.generation;
    for (const image of root.querySelectorAll('[data-private-photo]')) {
      const path = image.dataset.privatePhoto;
      if (!this.app.validPrivatePhotoPath(path)) continue;
      void this.client.storage.from('couple-media').createSignedUrl(path, 120).then(({ data, error }) => {
        if (generation !== this.generation || !image.isConnected) return;
        if (!error && data?.signedUrl) {
          image.loading = 'eager';
          image.src = data.signedUrl;
          image.hidden = false;
        } else if (image.alt) {
          image.replaceWith(document.createTextNode('Private photo unavailable.'));
        }
      }).catch(() => {});
    }
  },

  async read() {
    const rows = [];
    const size = 500;
    for (let offset = 0; ; offset += size) {
      const { data, error } = await this.client.from('travel_entries')
        .select('collection,id,record,deleted').order('collection').order('id').range(offset, offset + size - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < size) return rows;
    }
  },

  show(rows) {
    const hasSavedNaples = rows.some(row => row.collection === 'places' && !row.deleted &&
      row.id !== 'seed-naples-united-states' && this.app.isNaplesFlorida(row.record));
    this.app.places = this.app.makeSeedPlaces().filter(place => !hasSavedNaples || place.id !== 'seed-naples-united-states');
    this.app.destinations = [];
    for (const row of rows) {
      const record = row.record || { id: row.id };
      this.app.applyChange(row.collection, record, row.deleted);
    }
    this.app.places = this.app.correctConfirmedOwnership(this.app.places);
    this.app.renderAll();
    this.status.textContent = 'Shared journal · Signed in';
  },

  async refresh() {
    if (!this.active || this.pending || this.refreshing) return;
    const generation = this.generation;
    const revision = this.revision;
    this.refreshing = true;
    try {
      const rows = await this.read();
      if (generation === this.generation && revision === this.revision && !this.pending) {
        const signature = JSON.stringify(rows);
        if (this.signature !== signature) {
          this.signature = signature;
          this.show(rows);
        } else {
          this.status.textContent = 'Shared journal · Signed in';
        }
      }
    } catch {
      if (generation === this.generation) this.status.textContent = 'Shared journal · Refresh failed. Retrying when connected.';
    } finally {
      this.refreshing = false;
    }
  },

  async write(collection, record, deleted) {
    if (!this.active || this.pending) return false;
    const generation = this.generation;
    this.revision = (this.revision || 0) + 1;
    this.pending++;
    try {
      const { error } = await this.client.from('travel_entries').upsert({
        collection, id: record.id, record: deleted ? null : record, deleted
      });
      if (error) throw error;
      if (generation !== this.generation) return false;
      this.app.applyChange(collection, record, deleted);
      this.app.renderAll();
      this.signature = null;
      this.status.textContent = 'Shared journal · Change saved';
      return true;
    } catch {
      if (generation === this.generation) this.status.textContent = 'Shared journal · Save failed. Your change was not saved.';
      return false;
    } finally {
      this.pending--;
    }
  },

  async importLocal() {
    if (!this.active || this.pending || !confirm('Copy local changes into the shared journal? Both signed-in accounts will be able to see them.')) return;
    const generation = this.generation;
    this.revision = (this.revision || 0) + 1;
    this.pending++;
    this.importButton.disabled = true;
    try {
      const rows = await this.read();
      if (generation !== this.generation) return;
      const existing = new Set(rows.map(row => row.collection + ':' + row.id));
      const seeds = new Map(this.app.makeSeedPlaces().map(seed => [seed.id, seed]));
      const equivalent = (first, second) => Object.keys(first).every(key =>
        ['createdAt', 'updatedAt'].includes(key) || JSON.stringify(first[key]) === JSON.stringify(second[key]));
      const additions = ['places', 'destinations'].flatMap(collection => this.local[collection]
        .filter(record => {
          const seed = collection === 'places' && seeds.get(record.id);
          return !existing.has(collection + ':' + record.id) && (!seed || !equivalent(record, seed));
        })
        .map(record => ({ collection, id: record.id, record, deleted: false })));
      if (additions.length) {
        const { error } = await this.client.from('travel_entries').upsert(additions, { ignoreDuplicates: true });
        if (error) throw error;
      }
      const updated = await this.read();
      if (generation !== this.generation) return;
      this.signature = JSON.stringify(updated);
      this.show(updated);
      this.status.textContent = 'Shared journal · Local import checked';
    } catch {
      if (generation === this.generation) this.status.textContent = 'Local import could not finish. It is safe to retry.';
    } finally {
      this.pending--;
      this.importButton.disabled = false;
    }
  }
};
