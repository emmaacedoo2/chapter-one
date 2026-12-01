const CornerHunt = {
  sites: {
    'index.html': ['story', 'Story · near the last page of our story'],
    'our-songs.html': ['songs', 'Songs · after the music'],
    'date-ideas.html': ['dates', 'Date Ideas · past the ideas'],
    'movie-night.html': ['movies', 'Movie Night · near the closing credits'],
    'our-calendar.html': ['calendar', 'Calendar · under the calendar'],
    'our-travels.html': ['travels', 'Travels · just beyond the journal'],
    'our-arcade.html': ['arcade', 'Arcade · outside the games'],
    'our-little-corner.html': ['corner', 'Our Little Corner · near the signature']
  },
  key: 'chapter-one.corner.spiders',
  ids() { return Object.values(this.sites).map(([id]) => id); },
  read() {
    try {
      const data = JSON.parse(localStorage.getItem(this.key) || '[]');
      return Array.isArray(data) ? [...new Set(data.filter(id => this.ids().includes(id)))] : [];
    } catch { return []; }
  },
  collect(id) {
    const found = this.read();
    if (!this.ids().includes(id) || found.includes(id)) return false;
    localStorage.setItem(this.key, JSON.stringify([...found, id]));
    return true;
  },
  mount() {
    const page = location.pathname.split('/').pop() || 'index.html';
    const entry = this.sites[page];
    const footer = document.querySelector('.site-signature');
    if (!entry) return;
    const [id] = entry;
    const dock = document.createElement('div');
    dock.className = 'corner-spider-dock';
    dock.dataset.spider = id;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'corner-collectible';
    button.setAttribute('aria-label', 'Collect hidden spider');
    button.textContent = '🕷';
    const message = document.createElement('span');
    message.setAttribute('role', 'status');
    const refresh = () => {
      button.hidden = this.read().includes(id);
      if (button.hidden) message.textContent = 'Spider found ♡';
    };
    refresh();
    button.addEventListener('click', () => {
      try { this.collect(id); refresh(); window.dispatchEvent(new Event('corner-spiders')); }
      catch { message.textContent = 'This browser could not save the spider.'; }
    });
    dock.append(button, message);
    if (footer) footer.before(dock);
    else document.body.append(dock);
  }
};

if (typeof document !== 'undefined' && document.body) CornerHunt.mount();
