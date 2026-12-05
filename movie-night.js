(() => {
  const movies = window.movieNightMovies, releases = window.movieNightReleases;
  const key = 'chapter-one.movie-night.v1';
  const $ = selector => document.querySelector(selector);
  let local = {}, heroPickId = '';
  let saved = {}, lastPick = '', selectedPick = '', sortHighest = false, visibleCount = 12, activeUniverse = 'Marvel', heroSort = false;
  const generalMovies = movies.filter(m => !m.universe);
  try { const parsed = JSON.parse(localStorage.getItem(key)); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) local = parsed; } catch (_) { $('#movie-storage').textContent = 'Saved data could not be read.'; }
  const persist = () => { try { localStorage.setItem(key, JSON.stringify(local)); } catch (_) { $('#movie-storage').textContent = 'Changes could not be saved on this device.'; } };
  // Original entries are keyed by title. Keep those keys so existing preferences survive.
  const stateFor = title => saved[title] || {};
  const onList = state => state.watchlist !== undefined ? state.watchlist : state.state === 'want' || state.state === 'watched';
  const watched = state => state.watched !== undefined ? state.watched : state.state === 'watched';
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  [...new Set(generalMovies.map(m => m.genre))].sort().forEach(g => $('#movie-genre').add(new Option(g,g)));
  [...new Set(generalMovies.map(m => Math.floor(m.year / 10) * 10))].sort((a,b) => b-a).forEach(d => $('#movie-decade').add(new Option(`${d}s`,d)));
  const filtered = () => generalMovies.filter(m => {
    const s = stateFor(m.title), w = $('#movie-watched').value;
    return m.title.toLowerCase().includes($('#movie-search').value.toLowerCase().trim()) && (!$('#movie-streaming').value || $('#movie-streaming').value === 'unverified') && (!$('#movie-genre').value || m.genre === $('#movie-genre').value) && (!$('#movie-decade').value || Math.floor(m.year / 10) * 10 === Number($('#movie-decade').value)) && (!$('#movie-saved').checked || onList(s)) && (!w || (w === 'yes') === watched(s)) && (!$('#movie-personal').value || Number(s.rating) === Number($('#movie-personal').value));
  });
  const card = m => { const s = stateFor(m.title), id = escape(m.id); return `<article class="movie-card"><div class="movie-poster" aria-hidden="true"><span>${escape(m.universe || m.genre)}</span><b>✦</b><small>${m.year}</small></div><div class="movie-details"><p class="movie-meta">${m.year} · ${escape(m.genre)}</p><h3>${escape(m.title)}</h3><p>${escape(m.synopsis)}</p><p>Streaming availability not verified</p>${m.why ? `<p><strong>Why watch:</strong> ${escape(m.why)}</p>` : ''}<div class="movie-actions"><button data-action="watchlist" data-id="${id}" aria-pressed="${onList(s)}">${onList(s) ? 'Remove from Watchlist' : 'Add to Watchlist'}</button><button data-action="watched" data-id="${id}" aria-pressed="${watched(s)}">${watched(s) ? 'Watched ✓' : 'Mark as Watched'}</button></div><div class="movie-rating" role="group" aria-label="Your rating for ${escape(m.title)}"><span>Your Rating ♡</span><div class="rating-stars">${[1,2,3,4,5].map(n => `<button type="button" class="rating-star${Number(s.rating) >= n ? ' filled' : ''}" data-rating="${id}" data-value="${n}" aria-label="${n} ${n === 1 ? 'star' : 'stars'} for ${escape(m.title)}" aria-pressed="${Number(s.rating) === n}">${Number(s.rating) >= n ? '★' : '☆'}</button>`).join('')}</div></div><button type="button" class="rating-clear" data-rating="${id}" data-value="0" aria-label="Remove rating for ${escape(m.title)}">Remove rating</button><small>Rating and watched status are independent.</small><label class="movie-review">Your review <textarea data-review="${id}" maxlength="280" placeholder="A little note about this movie…">${escape(s.review || '')}</textarea></label></div></article>`; };
  function render() { let items = filtered(); if (sortHighest) items.sort((a,b) => (Number(stateFor(b.title).rating)||0) - (Number(stateFor(a.title).rating)||0)); $('#movie-count').textContent = `${items.length} movie${items.length === 1 ? '' : 's'} to explore${sortHighest ? ' · sorted by your rating' : ''}`; $('#movie-list').innerHTML = items.length ? items.slice(0, visibleCount).map(card).join('') : '<p class="movie-empty">No matches yet. Try another filter ♡</p>'; $('#movie-more').hidden = items.length <= visibleCount; }
  [...new Set(movies.filter(m => m.universe).map(m => m.genre))].sort().forEach(g => $('#hero-genre').add(new Option(g,g)));
  const heroFiltered = () => movies.filter(m => (m.universe === activeUniverse || (activeUniverse === 'Marvel' && m.universe === 'Other')) && m.title.toLowerCase().includes($('#hero-search').value.toLowerCase().trim()) && (!$('#hero-genre').value || m.genre === $('#hero-genre').value) && (!$('#hero-saved').checked || onList(stateFor(m.title))));
  const featured = [...movies.filter(m => m.universe === 'Marvel').slice(0, 2), ...movies.filter(m => m.universe === 'DC').slice(0, 1)];
  function renderHeroes() { $('#hero-preview').innerHTML = featured.map(card).join(''); const items = heroFiltered(); if (heroSort) items.sort((a,b) => (Number(stateFor(b.title).rating)||0) - (Number(stateFor(a.title).rating)||0)); $('#hero-heading').textContent = activeUniverse === 'Marvel' ? 'MARVEL MOVIES & OTHER HEROES' : 'DC MOVIES'; $('#hero-list').innerHTML = items.map(card).join(''); window.dispatchEvent(new Event('chapter-movies-rendered')); }
  function showPick() { const m = movies.find(movie => movie.id === selectedPick); if (m) $('#movie-pick-result').innerHTML = `<h3>Tonight’s pick ♡</h3>${card(m)}<button id="movie-again" type="button">Pick Again</button>`; }
  function pick() { let items = filtered(); if (!items.length) { $('#movie-pick-result').textContent = 'No matching movies yet. Try changing your filters ♡'; return; } if (items.length > 1) items = items.filter(m => m.id !== lastPick); selectedPick = items[Math.floor(Math.random() * items.length)].id; lastPick = selectedPick; showPick(); }
  const fields = {
    watchlist: 'movie-watchlist', watched: 'movie-watched',
    rating: 'movie-rating', review: 'movie-review'
  };
  const byId = new Map(movies.map(movie => [movie.id, movie]));
  const reviewDrafts = new Map();
  let displayedGeneration;
  const sync = createFeatureSync(Object.values(fields), $('#movie-storage'), mode => {
    const switched = displayedGeneration !== sync.generation;
    if (switched) {
      displayedGeneration = sync.generation;
      reviewDrafts.clear();
      selectedPick = heroPickId = '';
      $('#movie-pick-result').replaceChildren();
      $('#hero-pick-result').replaceChildren();
    }
    $('#movie-import').hidden = mode !== 'ready' || !Object.keys(local).length;
    saved = mode === 'guest' ? local : {};
    if (mode !== 'guest') {
      for (const [field, kind] of Object.entries(fields)) {
        for (const { id, payload } of sync.list(kind)) {
          const title = byId.get(id)?.title ?? (id.startsWith('release:') ? id : null);
          if (title) saved[title] = { ...stateFor(title), [field]: payload };
        }
      }
      for (const [id, draft] of reviewDrafts) {
        const title = byId.get(id)?.title;
        if (title) saved[title] = { ...stateFor(title), review: draft.value };
      }
    }
    // Leave a focused review textarea intact while polling.
    if (switched || !document.activeElement?.matches('[data-review]')) repaint();
  });

  function repaint() {
    render(); renderHeroes(); renderReleases(); showPick();
    const hero = byId.get(heroPickId);
    if (hero) $('#hero-pick-result').innerHTML = `<h3>Tonight’s superhero pick ♡</h3>${card(hero)}`;
  }

  function saveField(id, field, value, expected) {
    const title = byId.get(id)?.title ?? id;
    if (sync.mode === 'guest') {
      local[title] = { ...stateFor(title), [field]: value };
      persist();
      return Promise.resolve(true);
    }
    return sync.save(fields[field], id, value, expected);
  }

  document.addEventListener('click', async e => {
    const button = e.target.closest('button'); if (!button) return;
    if (button.dataset.rating) {
      const id = button.dataset.rating;
      const container = button.closest('#hero-preview, #hero-list, #movie-list, #movie-pick-result, #hero-pick-result');
      const generation = sync.generation;
      await saveField(id, 'rating', Number(button.dataset.value));
      if (generation !== sync.generation) return;
      if (sync.mode === 'guest') repaint();
      container?.querySelector(`[data-rating="${CSS.escape(id)}"][data-value="${button.dataset.value}"]`)?.focus();
    }
    if (button.dataset.action) {
      const id = button.dataset.id;
      const state = stateFor(byId.get(id).title);
      await saveField(id, button.dataset.action, button.dataset.action === 'watchlist' ? !onList(state) : !watched(state));
      if (sync.mode === 'guest') repaint();
    }
    if (button.dataset.universe) { activeUniverse = button.dataset.universe; document.querySelectorAll('[data-universe]').forEach(tab => tab.setAttribute('aria-pressed', String(tab === button))); $('#hero-movies').hidden = activeUniverse === 'Coming Soon'; $('#hero-releases').hidden = activeUniverse !== 'Coming Soon'; if (activeUniverse !== 'Coming Soon') renderHeroes(); else window.dispatchEvent(new Event('chapter-movies-rendered')); }
    if (button.dataset.release) {
      const id = 'release:' + button.dataset.release;
      await saveField(id, 'watchlist', !onList(stateFor(id)));
      if (sync.mode === 'guest') renderReleases();
    }
    if (button.id === 'movie-again') pick();
  });
  document.addEventListener('mouseover', e => { const star = e.target.closest('.rating-star'); if (!star) return; star.parentElement.querySelectorAll('.rating-star').forEach(item => { item.textContent = Number(item.dataset.value) <= Number(star.dataset.value) ? '★' : '☆'; }); });
  document.addEventListener('mouseout', e => { const stars = e.target.closest('.rating-stars'); if (!stars || stars.contains(e.relatedTarget)) return; stars.querySelectorAll('.rating-star').forEach(item => { item.textContent = item.classList.contains('filled') ? '★' : '☆'; }); });
  document.addEventListener('focusin', event => {
    const id = event.target.dataset.review;
    if (!id || sync.mode !== 'ready' || reviewDrafts.has(id)) return;
    reviewDrafts.set(id, { value: event.target.value, expected: sync.row('movie-review', id)?.version ?? null, dirty: false });
  });
  document.addEventListener('input', event => {
    const id = event.target.dataset.review;
    if (!id) return;
    if (sync.mode === 'guest') {
      void saveField(id, 'review', event.target.value);
      return;
    }
    const draft = reviewDrafts.get(id);
    if (draft) Object.assign(draft, { value: event.target.value, dirty: true });
  });
  document.addEventListener('focusout', async event => {
    const id = event.target.dataset.review;
    const draft = reviewDrafts.get(id);
    if (!draft) return;
    if (!draft.dirty) { reviewDrafts.delete(id); return; }
    const generation = sync.generation;
    if (await saveField(id, 'review', draft.value, draft.expected)) {
      if (generation === sync.generation) reviewDrafts.delete(id);
    } else if (generation === sync.generation) {
      const latest = sync.row('movie-review', id);
      if ((latest?.version ?? null) !== draft.expected) {
        const retry = confirm('Your review changed on another device. Replace the saved review with your current draft?');
        if (retry && await saveField(id, 'review', draft.value, latest?.version ?? null)) {
          if (generation === sync.generation) reviewDrafts.delete(id);
        } else if (!retry) {
          draft.expected = latest?.version ?? null;
          draft.dirty = false;
          $('#movie-storage').textContent = 'Your draft is still on this page. The existing saved review was kept.';
        }
      }
    }
  });

  ['#movie-search','#movie-streaming','#movie-genre','#movie-saved','#movie-decade','#movie-watched','#movie-personal'].forEach(s => $(s).addEventListener('input', () => { visibleCount = 12; selectedPick = ''; $('#movie-pick-result').innerHTML = ''; render(); }));
  $('#movie-reset').addEventListener('click', () => { document.querySelectorAll('.movie-filters input:not([type=checkbox]), .movie-filters select').forEach(el => el.value = ''); $('#movie-saved').checked = false; sortHighest = false; visibleCount = 12; selectedPick = ''; $('#movie-pick-result').innerHTML = ''; render(); });
  $('#movie-pick').addEventListener('click', pick); $('#movie-surprise').addEventListener('click', pick);
  $('#movie-highest').addEventListener('click', () => { sortHighest = true; render(); });
  $('#movie-watchlist').addEventListener('click', () => { $('#movie-saved').checked = true; render(); $('#movie-count').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}); });
  function renderReleases() { const today = new Date(); const day = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()); const upcoming = releases.filter(r => Date.parse(`${r.date}T00:00:00Z`) >= day); $('#movie-releases').innerHTML = upcoming.length ? upcoming.map(r => { const days = Math.ceil((Date.parse(`${r.date}T00:00:00Z`) - day) / 86400000), date = new Date(`${r.date}T00:00:00Z`).toLocaleDateString('en-US',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric'}); return `<article class="release-card"><p class="movie-eyebrow">${escape(r.universe)} · US theaters</p><h3>${escape(r.title)}</h3><p>${date}</p><strong>${days === 0 ? 'In theaters today' : `${days} days to go`}</strong><div class="movie-actions"><button data-release="${escape(r.id)}" aria-pressed="${onList(stateFor(`release:${r.id}`))}">${onList(stateFor(`release:${r.id}`)) ? 'Remove from Watchlist' : 'Add to Watchlist'}</button><a href="${escape(r.source)}" target="_blank" rel="noopener noreferrer">Official source ↗</a></div></article>`; }).join('') : '<p>No verified upcoming dates currently listed. Check back after the next manual update.</p>'; }
  ['#hero-search','#hero-genre','#hero-saved'].forEach(selector => $(selector).addEventListener('input', renderHeroes));
  $('#hero-highest').addEventListener('click', () => { heroSort = true; renderHeroes(); });
  $('#hero-pick').addEventListener('click', () => {
    const items = heroFiltered();
    heroPickId = items[Math.floor(Math.random() * items.length)]?.id || '';
    if (heroPickId) repaint();
    else $('#hero-pick-result').innerHTML = '<p>No matching movies yet.</p>';
  });
  $('#hero-toggle').addEventListener('click', e => { const expanded = e.currentTarget.getAttribute('aria-expanded') === 'true'; e.currentTarget.setAttribute('aria-expanded', String(!expanded)); e.currentTarget.textContent = expanded ? 'View All Superhero Movies ♡' : 'Show Less ♡'; $('#hero-collection').hidden = expanded; $('#hero-preview').hidden = !expanded; window.dispatchEvent(new Event('chapter-movies-rendered')); });
  $('#movie-more').addEventListener('click', () => { visibleCount += 12; render(); });
  $('#movie-import').addEventListener('click', () => {
    const legacy = [];
    for (const [title, item] of Object.entries(local)) {
      if (!item || typeof item !== 'object') continue;
      const id = movies.find(movie => movie.title === title)?.id ??
        (releases.some(release => title === 'release:' + release.id) ? title : null);
      if (!id) continue;
      if (item.watchlist !== undefined || item.state) legacy.push({ kind: fields.watchlist, id, payload: Boolean(onList(item)) });
      if (item.watched !== undefined || item.state) legacy.push({ kind: fields.watched, id, payload: Boolean(watched(item)) });
      if (Number.isInteger(item.rating) && item.rating >= 0 && item.rating <= 5) legacy.push({ kind: fields.rating, id, payload: item.rating });
      if (typeof item.review === 'string' && item.review.length <= 280) legacy.push({ kind: fields.review, id, payload: item.review });
    }
    void sync.import(legacy);
  });
  repaint();
  void sync.init();
})();
