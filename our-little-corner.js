(() => {
  const $ = id => document.getElementById(id);
  const read = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  };
  const node = (tag, text, css) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (css) element.className = css;
    return element;
  };
  const button = (label, action) => {
    const result = node('button', label, 'secondary');
    result.type = 'button';
    result.addEventListener('click', action);
    return result;
  };
  const status = message => { $('status').textContent = message; };
  const moodExpressions = {
    Happy: 'smile', Loved: 'love', 'Missing you': 'pensive', Tired: 'sleep',
    Sad: 'sad', Stressed: 'worry', Excited: 'bright'
  };
  const time = date => date ? new Date(date).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const key = 'chapter-one-corner-v1';
  const state = { profile: 'Dom', moods: {}, notes: [], checkins: {}, read: {}, ...read(key, {}) };
  const profile = () => CornerSync.identity?.name || state.profile;
  const save = () => {
    try { localStorage.setItem(key, JSON.stringify(state)); return true; }
    catch { status('This browser could not save your change.'); return false; }
  };

  function route() {
    const activity = [...document.querySelectorAll('[data-activity]')].find(panel => '#' + panel.dataset.activity === location.hash);
    $('corner-home').hidden = Boolean(activity);
    $('corner-experience').hidden = !activity;
    document.querySelectorAll('[data-activity]').forEach(panel => {
      panel.hidden = panel !== activity;
      if (panel.hidden) panel.querySelectorAll('video').forEach(video => video.pause());
    });
    if (activity) {
      activity.querySelector('h2').tabIndex = -1;
      activity.querySelector('h2').focus({ preventScroll: true });
      if (activity.dataset.activity === 'spiders') drawHunt();
      if (activity.dataset.activity === 'memories') window.dispatchEvent(new Event('corner-memory-open'));
    }
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  function renderCheckin() {
    $('corner-profiles').hidden = CornerSync.active;
    document.querySelectorAll('[data-profile]').forEach(control => {
      const active = control.dataset.profile === profile();
      control.classList.toggle('active', active);
      control.setAttribute('aria-pressed', String(active));
    });
    $('mood-profiles').replaceChildren();
    $('checkin-list').replaceChildren();
    for (const name of ['Dom', 'Emma']) {
      const entry = kind => CornerSync.items(kind).find(row => row.payload.author === name)?.payload;
      const mood = CornerSync.active ? entry('mood') : state.moods[name];
      const checkin = CornerSync.active ? entry('checkin') : state.checkins[name];
      const card = node('article', '', 'profile-card');
      card.dataset.person = name;
      const header = node('header', '', 'profile-card-heading');
      const face = node('span', '', 'mood-portrait ' + (moodExpressions[mood?.mood] || 'quiet'));
      face.setAttribute('aria-hidden', 'true');
      const feeling = node('div');
      feeling.append(node('strong', name), node('p', mood?.mood || 'No mood yet', 'profile-mood'));
      header.append(face, feeling);
      card.append(header);
      if (mood?.note) card.append(node('p', mood.note));
      if (mood?.at) card.append(node('small', time(mood.at), 'timestamp'));
      $('mood-profiles').append(card);
      if (checkin) $('checkin-list').append(node('p', name + ' · ' + checkin.text), node('small', time(checkin.at)));
    }
    const notes = CornerSync.active
      ? CornerSync.items('note').map(row => ({ ...row.payload, id: row.id }))
      : state.notes.map((note, index) => ({ ...note, id: note.id || 'old-' + index }));
    const opened = new Set(CornerSync.active ? CornerSync.mine('read').map(row => row.id) : state.read[profile()] || []);
    const unread = note => note.author !== profile() && !opened.has(note.id);
    $('corner-unread').textContent = notes.some(unread) ? '· ' + notes.filter(unread).length + ' unread' : '';
    $('notes-list').replaceChildren();
    if (!notes.length) $('notes-list').append(node('p', 'A blank page for your first little note.'));
    notes.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 50).forEach(note => {
      const item = node('article', '', 'note-item');
      if (unread(note)) item.classList.add('unread-note');
      item.append(node('strong', 'From ' + note.author), node('p', note.text), node('small', time(note.at), 'timestamp'));
      if (unread(note)) item.append(button('Mark as read', async () => {
        if (CornerSync.active) await CornerSync.put('read', note.id, {});
        else { state.read[profile()] = [...opened, note.id]; save(); renderCheckin(); }
      }));
      $('notes-list').append(item);
    });
  }

  document.querySelectorAll('[data-profile]').forEach(control => control.addEventListener('click', () => {
    state.profile = control.dataset.profile;
    save();
    renderCheckin();
  }));
  async function send(kind, fields) {
    const author = profile();
    const entry = { ...fields, author, at: new Date().toISOString() };
    const id = kind === 'note' ? crypto.randomUUID() : kind;
    if (CornerSync.active) {
      if (!await CornerSync.put(kind, id, entry)) return false;
    } else {
      if (kind === 'note') state.notes.push({ ...entry, id });
      else state[kind === 'mood' ? 'moods' : 'checkins'][author] = entry;
      if (!save()) return false;
      renderCheckin();
    }
    status(CornerSync.active ? 'Saved in your shared Corner.' : 'Saved in this browser.');
    return true;
  }
  $('mood-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (await send('mood', { mood: $('corner-mood').value, note: $('mood-note').value.trim() })) event.target.reset();
  });
  for (const kind of ['note', 'checkin']) {
    $(kind + '-form').addEventListener('submit', async event => {
      event.preventDefault();
      const text = $(kind + '-text').value.trim();
      if (text && await send(kind, { text })) event.target.reset();
    });
  }
  document.querySelectorAll('[data-gesture]').forEach(control => control.addEventListener('click', async () => {
    control.disabled = true;
    try {
      if (await send('note', { text: control.dataset.gesture + ' ♡' })) {
        control.classList.add('gesture-sent');
        setTimeout(() => control.classList.remove('gesture-sent'), 650);
      }
    }
    finally { control.disabled = false; }
  }));

  const titles = [
    'Open when we have our first argument after our anniversary.',
    "Open when you're overthinking.",
    'Open when you miss me.',
    "Open when you're having a bad day.",
    'Open when you need motivation.',
    'Open when you need to laugh.',
    'Open when you need a reminder of how much I love you.',
    "Open when you're dreaming about our life together."
  ];
  const letterKey = 'chapter-one.corner.letters';
  let openedLetters = new Set(read(letterKey, []));
  function letterProgress() {
    const found = new Set(CornerSync.active ? CornerSync.mine('letter').map(row => Number(row.id)) : openedLetters);
    $('letter-progress').textContent = 'Letters opened: ' + titles.filter((_, index) => found.has(index + 1)).length + '/8';
  }
  function mountMedia(container, url, kind, alt) {
    const media = document.createElement(kind);
    if (kind === 'video') {
      media.controls = true;
      media.playsInline = true;
      media.preload = 'metadata';
    } else {
      media.loading = 'lazy';
      media.alt = alt;
    }
    media.src = url;
    container.append(media);
  }
  function clearMedia(container) {
    container.querySelectorAll('video,img').forEach(media => {
      if (media.tagName === 'VIDEO') media.pause();
      if (media.src.startsWith('blob:')) URL.revokeObjectURL(media.src);
    });
    container.replaceChildren();
  }
  async function showLetter(paper, slot, envelope) {
    const generation = CornerSync.generation;
    clearMedia(paper);
    paper.append(node('p', 'Opening your letter…'));
    try {
      const signed = CornerSync.active;
      const body = signed ? await CornerSync.content('letter', slot) : null;
      const values = signed
        ? await Promise.all([body?.photo ? CornerSync.media(body.photo) : '', body?.video ? CornerSync.media(body.video) : ''])
        : await Promise.all([CornerFiles.get('letter:' + slot), CornerFiles.get('video:' + slot)]);
      const text = signed ? body?.text : await CornerFiles.get('letter-text:' + slot);
      if (!envelope.open || generation !== CornerSync.generation) return;
      paper.replaceChildren();
      if (text) paper.append(node('p', text, 'letter-text'));
      values.forEach((value, index) => {
        if (value) mountMedia(paper, signed ? value : URL.createObjectURL(value), index ? 'video' : 'img', 'Photograph with letter ' + slot);
      });
      if (!text && !values.some(Boolean)) paper.append(node('p', 'This envelope is ready for your letter.'));
    } catch {
      if (envelope.open && generation === CornerSync.generation) paper.replaceChildren(node('p', 'This letter could not be loaded.'));
    }
  }
  titles.forEach((title, index) => {
    const slot = index + 1;
    const envelope = node('details', '', 'corner-envelope');
    const summary = node('summary', '', 'envelope-flap');
    const seal = node('span', '♡', 'wax-seal');
    seal.setAttribute('aria-hidden', 'true');
    summary.append(seal, node('span', title));
    const paper = node('div', '', 'letter-paper');
    envelope.append(summary, paper);
    envelope.addEventListener('toggle', () => {
      if (!envelope.open) { clearMedia(paper); return; }
      if (CornerSync.active) {
        if (!CornerSync.mine('letter').some(row => +row.id === slot)) void CornerSync.put('letter', slot, {});
      } else if (!openedLetters.has(slot)) {
        openedLetters.add(slot);
        try { localStorage.setItem(letterKey, JSON.stringify([...openedLetters])); }
        catch { status('Letter progress could not be saved.'); }
      }
      letterProgress();
      void showLetter(paper, slot, envelope);
    });
    $('letter-list').append(envelope);
  });

  const foundSpiders = () => new Set([
    ...CornerHunt.read(), ...CornerSync.items('spider').map(row => row.id)
  ].filter(id => CornerHunt.ids().includes(id)));
  let huntGeneration = 0;
  async function drawHunt() {
    const found = foundSpiders();
    const generation = ++huntGeneration;
    $('spider-progress').value = found.size;
    $('spider-collection').replaceChildren();
    for (const [index, id] of CornerHunt.ids().entries()) {
      const mark = node('span', found.has(id) ? '🕷' : String(index + 1), found.has(id) ? 'found' : '');
      mark.setAttribute('aria-label', 'Spider ' + (index + 1) + (found.has(id) ? ' found' : ' missing'));
      $('spider-collection').append(mark);
    }
    const reward = $('spider-reward');
    clearMedia(reward);
    if (found.size < 8) { reward.append(node('p', '🔒 Anniversary video · ' + found.size + '/8 found')); return; }
    reward.append(node('h3', 'You found them all, baby!', 'hunt-celebration'));
    if (CornerSync.active && new Set(CornerSync.items('spider').map(row => row.id)).size < 8) {
      reward.append(node('p', 'Saving your finds to the shared hunt…'));
      return;
    }
    if (location.hash !== '#spiders') return;
    try {
      const signed = CornerSync.active;
      const video = signed ? await CornerSync.media('reward/anniversary.mp4') : await CornerFiles.get('reward');
      if (generation !== huntGeneration || location.hash !== '#spiders') return;
      if (video) mountMedia(reward, signed ? video : URL.createObjectURL(video), 'video');
      else reward.append(node('p', 'The anniversary video is ready to be added.'));
    } catch { if (generation === huntGeneration) reward.append(node('p', 'The anniversary video could not be loaded.')); }
  }
  for (const [, hint] of Object.values(CornerHunt.sites)) $('spider-hints').append(node('li', hint));
  let syncingSpiders = false;
  async function syncSpiders() {
    if (!CornerSync.active || syncingSpiders) return;
    syncingSpiders = true;
    const generation = CornerSync.generation;
    try {
      for (const id of CornerHunt.read()) {
        if (generation !== CornerSync.generation) break;
        if (!CornerSync.items('spider').some(row => row.id === id) && !await CornerSync.put('spider', id, {})) break;
      }
    } finally { syncingSpiders = false; }
  }
  window.addEventListener('corner-spiders', () => { void drawHunt(); void syncSpiders(); });
  window.addEventListener('corner-update', () => {
    renderCheckin();
    letterProgress();
    if (window.cornerLastIdentity !== CornerSync.identity?.id) {
      window.cornerLastIdentity = CornerSync.identity?.id;
      $('letter-list').querySelectorAll('details[open]').forEach(envelope => { envelope.open = false; });
    }
    void drawHunt();
    void syncSpiders();
  });
  $('corner-import').addEventListener('submit', async event => {
    event.preventDefault();
    const input = event.target.querySelector('input');
    if (!input.files.length) return;
    try {
      const count = await CornerFiles.import(input.files);
      event.target.reset();
      status(count + ' private items saved on this device.');
      window.dispatchEvent(new Event('corner-files'));
      void drawHunt();
    } catch (error) { status(error.message || 'Import could not be saved.'); }
  });

  renderCheckin();
  letterProgress();
  route();
  void CornerSync.init();
})();
