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

  const gestureText = new Set(['Send a hug ♡', 'Send a kiss ♡', 'I miss you ♡', 'I need a hug ♡']);
  const isGesture = note => note.gesture !== false && gestureText.has(note.text);
  const dismissalId = note => 'gesture-dismissed-' + note.owner + '-' + note.id;

  async function removeGesture(note, control) {
    const actor = CornerSync.identity?.id;
    if (!actor) return;
    const own = note.owner === actor;
    if (own && !confirm('Delete this sent gesture for both of you?')) return;
    const generation = CornerSync.generation;
    control.disabled = true;
    const result = await CornerSync.rpc('corner_remove_item', {
      actor, action: own ? 'delete-gesture' : 'dismiss-gesture', item_id: note.id, item_owner: note.owner
    });
    if (generation !== CornerSync.generation) return;
    if (result) await CornerSync.refresh();
    if (generation !== CornerSync.generation) return;
    control.disabled = false;
    status(result ? (own ? 'Gesture deleted.' : 'Gesture dismissed from your inbox.') :
      'Could not remove the gesture. Please try again.');
  }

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
      ? CornerSync.items('note').map(row => ({ ...row.payload, id: row.id, owner: row.owner }))
      : state.notes.map((note, index) => ({ ...note, id: note.id || 'old-' + index }));
    const opened = new Set(CornerSync.active ? CornerSync.mine('read').map(row => row.id) : state.read[profile()] || []);
    const visible = notes.filter(note => !note.gestureRemoved &&
      !(CornerSync.active && isGesture(note) && note.owner !== CornerSync.identity.id && opened.has(dismissalId(note))));
    const unread = note => note.author !== profile() && !opened.has(note.id);
    $('corner-unread').textContent = visible.some(unread) ? '· ' + visible.filter(unread).length + ' unread' : '';
    $('notes-list').replaceChildren();
    if (!visible.length) $('notes-list').append(node('p', 'A blank page for your first little note.'));
    visible.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 50).forEach(note => {
      const item = node('article', '', 'note-item');
      if (unread(note)) item.classList.add('unread-note');
      item.append(node('strong', 'From ' + note.author), node('p', note.text), node('small', time(note.at), 'timestamp'));
      if (unread(note)) item.append(button('Mark as read', async () => {
        if (CornerSync.active) await CornerSync.put('read', note.id, {});
        else { state.read[profile()] = [...opened, note.id]; save(); renderCheckin(); }
      }));
      if (CornerSync.active && isGesture(note)) {
        const action = button(note.owner === CornerSync.identity.id ? 'Delete gesture' : 'Dismiss',
          () => removeGesture(note, action));
        action.className = 'corner-item-action';
        item.append(action);
      }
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
      if (text && await send(kind, kind === 'note' ? { text, gesture: false } : { text })) event.target.reset();
    });
  }
  document.querySelectorAll('[data-gesture]').forEach(control => control.addEventListener('click', async () => {
    control.disabled = true;
    try {
      if (await send('note', { text: control.dataset.gesture + ' ♡', gesture: true })) {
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
    return media;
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

  const revealedHints = new Set();
  let huntIdentity;
  let huntState;
  function showHuntVideo(player, state) {
    if (!CornerSync.active) {
      player.append(node('p', 'Sign in to watch the anniversary video with your saved hunt progress.'));
      return;
    }
    const loadVideo = async () => {
      const generation = CornerSync.generation;
      player.replaceChildren(node('p', 'Loading your anniversary video…'));
      const url = await CornerSync.media('reward/anniversary.mp4').catch(() => '');
      if (huntState !== state || CornerSync.generation !== generation) return;
      if (!url) {
        showRetry();
        return;
      }
      player.replaceChildren();
      const video = mountMedia(player, url, 'video');
      video.setAttribute('aria-label', 'Anniversary video');
      video.addEventListener('error', showRetry, { once: true });
    };
    const showRetry = () => {
      if (huntState !== state) return;
      clearMedia(player);
      player.append(node('p', 'The anniversary video could not load.'), button('Try again', loadVideo));
    };
    void loadVideo();
  }

  function drawHunt() {
    if (huntIdentity !== CornerSync.account) {
      huntIdentity = CornerSync.account;
      revealedHints.clear();
    }
    const found = new Set(CornerHunt.read());
    const state = JSON.stringify([CornerSync.account, CornerSync.sessionReady, [...found].sort()]);
    if (huntState === state) return;
    huntState = state;
    $('spider-count').textContent = found.size + '/8 spiders found';
    $('spider-progress').value = found.size;
    $('spider-collection').replaceChildren();
    $('spider-hints').replaceChildren();
    for (const [index, [id, , hint]] of Object.values(CornerHunt.sites).entries()) {
      const collected = found.has(id);
      const mark = node('span', '', collected ? 'found' : '');
      mark.setAttribute('role', 'img');
      mark.setAttribute('aria-label', 'Spider ' + (index + 1) + (collected ? ' found' : ' undiscovered'));
      mark.innerHTML = CornerHunt.icon;
      $('spider-collection').append(mark);
      if (collected || !CornerSync.sessionReady) continue;
      const item = node('li');
      const clue = node('p', hint);
      const toggle = node('button', '');
      toggle.type = 'button';
      clue.id = 'spider-hint-' + id;
      toggle.setAttribute('aria-controls', clue.id);
      const updateHint = () => {
        clue.hidden = !revealedHints.has(id);
        toggle.textContent = (clue.hidden ? 'Reveal' : 'Hide') + ' hint ' + (index + 1);
        toggle.setAttribute('aria-expanded', String(!clue.hidden));
      };
      toggle.addEventListener('click', () => {
        if (revealedHints.has(id)) revealedHints.delete(id);
        else revealedHints.add(id);
        updateHint();
      });
      updateHint();
      item.append(toggle, clue);
      $('spider-hints').append(item);
    }
    const reward = $('spider-reward');
    clearMedia(reward);
    if (found.size < 8) {
      reward.append(node('p', 'Find all 8 spiders to unlock your surprise.', 'hunt-locked'));
      return;
    }
    reward.append(node('h3', 'You found them all, Rati!', 'hunt-celebration'));
    const player = node('div', '', 'hunt-player');
    reward.append(player);
    showHuntVideo(player, state);
  }
  window.addEventListener('corner-spiders', drawHunt);
  window.addEventListener('corner-update', () => {
    renderCheckin();
    letterProgress();
    if (window.cornerLastIdentity !== CornerSync.identity?.id) {
      window.cornerLastIdentity = CornerSync.identity?.id;
      $('letter-list').querySelectorAll('details[open]').forEach(envelope => { envelope.open = false; });
    }
    void drawHunt();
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
