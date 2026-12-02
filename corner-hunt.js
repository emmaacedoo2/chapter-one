const CornerHunt = {
  sites: {
    'index.html': ['story', '.first-day-collage', 'Every story has a beginning.'],
    'our-songs.html': ['songs', '.vinyl-item-card:nth-child(2)', 'Look where our favorite music lives.'],
    'date-ideas.html': ['dates', '.wheel-wrap', 'Feeling spontaneous?'],
    'movie-night.html': ['movies', '#hero-preview .movie-card, #hero-list .movie-card', 'Grab the popcorn.'],
    'our-calendar.html': ['calendar', '.calendar-heading-row', 'Some dates are more special than others.'],
    'our-travels.html': ['travels', '.travel-map-key', 'The world is ours to explore.'],
    'our-arcade.html': ['arcade', '.arcade-game-card:nth-child(2) .arcade-preview', 'Ready, player two?'],
    'our-little-corner.html': ['corner', '[data-activity="letters"]', 'Somewhere close to my heart.']
  },
  key: 'chapter-one.corner.spiders',
  ids() { return Object.values(this.sites).map(([id]) => id); },
  icon: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M10 9 5 5 4 1m5 10L3 8 1 4m8 9-6 2-2 5m9-4-4 3-1 4M14 9l5-4 1-4m-5 10 6-3 2-4m-8 9 6 2 2 5m-9-4 4 3 1 4" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/><path fill="currentColor" d="M12 5c2.2 0 3 1.8 2.4 3.7C16 9.5 17 11 17 13c0 3.1-2.1 5.1-5 7-2.9-1.9-5-3.9-5-7 0-2 1-3.5 2.6-4.3C9 6.8 9.8 5 12 5Z"/><path d="m12 10 1.3 3-1.3 3-1.3-3Z" fill="#bf5360"/></svg>',
  read() {
    if (CornerSync.account) {
      return [...new Set(CornerSync.mine('spider').map(row => row.id).filter(id => this.ids().includes(id)))];
    }
    if (!CornerSync.sessionReady) return [];
    try {
      const data = JSON.parse(localStorage.getItem(this.key) || '[]');
      return Array.isArray(data) ? [...new Set(data.filter(id => this.ids().includes(id)))] : [];
    } catch { return []; }
  },
  collect(id) {
    if (!CornerSync.sessionReady || !this.ids().includes(id) || this.read().includes(id)) return false;
    if (CornerSync.account) return CornerSync.put('spider', id, {});
    localStorage.setItem(this.key, JSON.stringify([...this.read(), id]));
    return true;
  },
  mount() {
    const page = location.pathname.split('/').pop() || 'index.html';
    const entry = this.sites[page];
    if (!entry || this.mounted === page) return;
    const [id, selector] = entry;
    const showWhileConnecting = id === 'calendar' || id === 'travels';
    const anchor = document.querySelector(selector);
    if (!anchor) return;
    this.mounted = page;
    const dock = document.createElement('div');
    dock.className = 'corner-spider-dock';
    dock.dataset.spider = id;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'corner-collectible';
    button.setAttribute('aria-label', 'Collect hidden spider');
    button.innerHTML = this.icon;
    const message = document.createElement('div');
    message.className = 'corner-spider-message';
    message.setAttribute('role', 'status');
    let clearMessage;
    const announce = content => {
      clearTimeout(clearMessage);
      message.replaceChildren();
      message.textContent = typeof content === 'string' ? content : '';
      if (typeof content !== 'string') message.append(content);
      if (content) {
        message.getAnimations?.().forEach(animation => { animation.currentTime = 0; });
        clearMessage = setTimeout(() => announce(''), 5000);
      }
    };
    const refresh = () => {
      button.hidden = this.read().includes(id) || (!CornerSync.sessionReady && !showWhileConnecting);
    };
    const showDiscovery = count => {
      const total = this.ids().length;
      const notice = document.createElement('div');
      notice.className = 'corner-discovery';
      const title = document.createElement('strong');
      title.textContent = 'Spider found!';
      const emblem = document.createElement('span');
      emblem.innerHTML = this.icon;
      title.prepend(emblem);
      const collected = document.createElement('span');
      collected.textContent = count + '/' + total + ' collected';
      const bar = document.createElement('progress');
      bar.max = total;
      bar.value = count;
      bar.setAttribute('aria-hidden', 'true');
      notice.append(title, collected, bar);
      if (count < total) {
        const remaining = document.createElement('small');
        remaining.textContent = (total - count) + ' more to go...';
        notice.append(remaining);
      }
      announce(notice);
    };
    button.addEventListener('click', async () => {
      if (showWhileConnecting && !CornerSync.sessionReady) {
        if (CornerSync.sessionLoadFailed) {
          announce('Reconnecting to your spider progress. Tap again shortly.');
          void CornerSync.init({ huntOnly: true });
        } else {
          announce('Connecting to your spider progress. Tap again shortly.');
        }
        return;
      }
      const generation = CornerSync.generation;
      button.disabled = true;
      try {
        const saved = await this.collect(id);
        if (generation !== CornerSync.generation) return;
        if (saved) {
          showDiscovery(this.read().length);
          window.dispatchEvent(new Event('corner-spiders'));
        } else if (!this.read().includes(id)) {
          announce('Could not save this spider. Tap to try again.');
        }
      } catch {
        if (generation === CornerSync.generation) announce('Could not save this spider. Tap to try again.');
      }
      finally { button.disabled = false; refresh(); }
    });
    dock.append(button);
    document.body.append(message);
    if (id === 'dates' || id === 'arcade') anchor.after(dock);
    else if (id === 'movies') {
      const place = () => {
        const card = document.querySelector('#hero-preview:not([hidden]) .movie-card, #hero-collection:not([hidden]) #hero-movies:not([hidden]) #hero-list .movie-card');
        if (card) {
          if (dock.parentElement !== card) card.prepend(dock);
        } else {
          document.querySelector('#hero-toggle')?.before(dock);
        }
      };
      place();
      window.addEventListener('chapter-movies-rendered', place);
    } else anchor.append(dock);
    window.addEventListener('corner-update', () => {
      if (this.generation !== CornerSync.generation) announce('');
      this.generation = CornerSync.generation;
      refresh();
    });
    window.addEventListener('storage', event => {
      if (event.key === this.key) {
        refresh();
        window.dispatchEvent(new Event('corner-spiders'));
      }
    });
    refresh();
  }
};

if (typeof document !== 'undefined' && document.body) {
  CornerHunt.mount();
  if (document.currentScript?.hasAttribute('data-hunt-session')) void CornerSync.init({ huntOnly: true });
}
