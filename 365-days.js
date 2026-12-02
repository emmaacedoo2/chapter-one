(() => {
  'use strict';
  const { total: TOTAL, start: START, dayMs: DAY } = CornerClock;
  const STORAGE_KEY = 'chapter-one-365-revealed';
  const $ = id => document.getElementById(id);
  const dateFor = day => new Date(START + (day - 1) * DAY);
  const dateLabel = day => dateFor(day).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
  const availableToday = () => CornerClock.available();
  let revealed = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (Array.isArray(saved)) revealed = new Set(saved.filter(n => Number.isInteger(n) && n >= 1 && n <= TOTAL));
  } catch (_) { /* Storage may be unavailable; the page still works for this visit. */ }
  let selected = availableToday();
  let drawing = false;
  let lastPoint = null;
  let lastCoverageCheck = 0;
  const canvas = $('scratch-canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const isRevealed = day => CornerSync.active ? CornerSync.mine('memory').some(row => +row.id === day) : revealed.has(day);
  let observer;
  let revision = 0;
  const blobUrls = new Set();
  const active = () => location.hash === '#memories';

  function makePhoto(day, main = false) {
    const container = document.createElement('div');
    container.className = 'photo-placeholder';
    const heart = document.createElement('span'); heart.textContent = '♡';
    const label = document.createElement('strong'); label.textContent = `Memory ${String(day).padStart(3, '0')}`;
    const note = document.createElement('small'); note.textContent = 'A little moment waiting for its photo';
    container.append(heart, label, note);
    const load = async () => {
      const generation = revision;
      try {
        const signed = CornerSync.active;
        const body = signed ? await CornerSync.content('memory', day) : null;
        const photo = signed
          ? await CornerSync.media(`day-${String(day).padStart(3, '0')}.webp`, 'anniversary-365') ||
            (body?.photo ? await CornerSync.media(body.photo) : '')
          : await CornerFiles.get('day:' + day);
        const caption = main ? (signed ? body?.text : await CornerFiles.get('memory-text:' + day)) : '';
        if (generation !== revision || !container.isConnected || !active()) return;
        if (main && isRevealed(day)) $('memory-caption').textContent = caption || '';
        if (!photo) return;
        const img = new Image();
        img.alt = `Dom and Emma, memory ${day}`;
        if (!main) img.loading = 'lazy';
        img.decoding = 'async';
        img.onload = () => { container.className = 'photo-loaded'; container.replaceChildren(img); };
        img.src = signed ? photo : URL.createObjectURL(photo);
        if (!signed) blobUrls.add(img.src);
      } catch { note.textContent = 'This photograph could not be loaded.'; }
    };
    if (main || !observer) queueMicrotask(load);
    else {
      container.loadMemory = load;
      observer.observe(container);
    }
    return container;
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...revealed])); } catch (_) { /* Keep in-memory progress if storage is blocked. */ }
  }
  let revealing = false;
  async function reveal() {
    if (!selected || selected > availableToday() || revealing || isRevealed(selected)) return;
    const day = selected;
    drawing = false;
    if (CornerSync.active) {
      revealing = true;
      const success = await CornerSync.put('memory', day, {});
      revealing = false;
      if (!success) {
        if (selected === day && active()) {
          $('scratch-hint').textContent = 'Could not save this reveal. Try again.';
          paintCover();
        }
        return;
      }
    } else { revealed.add(day); save(); }
    render();
    if (selected === day && active()) $('scratch-card').classList.add('just-revealed');
  }
  function paintCover() {
    lastCoverageCheck = Date.now();
    canvas.width = 600; canvas.height = 450;
    ctx.globalCompositeOperation = 'source-over';
    const foil = ctx.createLinearGradient(0, 0, 600, 450);
    foil.addColorStop(0, '#84334d'); foil.addColorStop(.45, '#b36777'); foil.addColorStop(1, '#682139');
    ctx.fillStyle = foil; ctx.fillRect(0, 0, 600, 450);
    ctx.strokeStyle = 'rgba(255,242,230,.16)'; ctx.lineWidth = 2;
    for (let x = -450; x < 900; x += 45) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 450, 450); ctx.stroke(); }
    ctx.fillStyle = '#fff4e8'; ctx.textAlign = 'center';
    ctx.font = '42px Georgia'; ctx.fillText('♡', 300, 180);
    ctx.font = 'bold 27px sans-serif'; ctx.fillText('A LITTLE SURPRISE', 300, 235);
    ctx.font = '20px Georgia'; ctx.fillText('scratch here, my love', 300, 275);
    ctx.globalCompositeOperation = 'destination-out'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 48;
  }
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
  }
  function scratch(event) {
    if (!drawing || selected > availableToday()) return;
    const next = point(event); ctx.beginPath(); ctx.moveTo(lastPoint.x, lastPoint.y); ctx.lineTo(next.x, next.y); ctx.stroke(); lastPoint = next;
    const now = Date.now();
    if (now - lastCoverageCheck >= 80) {
      lastCoverageCheck = now;
      checkScratch();
    }
  }
  function checkScratch() {
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let clear = 0, samples = 0;
    for (let i = 3; i < pixels.length; i += 64) { samples++; if (pixels[i] < 128) clear++; }
    if (clear / samples >= .4) reveal();
  }
  canvas.addEventListener('pointerdown', event => {
    if (!selected || selected > availableToday() || revealing || drawing) return;
    drawing = true; lastPoint = point(event); canvas.setPointerCapture(event.pointerId); scratch(event);
  });
  canvas.addEventListener('pointermove', scratch);
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => canvas.addEventListener(type, () => { if (drawing) { drawing = false; checkScratch(); } }));
  $('reveal-memory').addEventListener('click', reveal);
  $('memory-select').addEventListener('change', event => { selected = Number(event.target.value); render(); });

  function render() {
    if (!active()) return;
    drawing = false;
    $('scratch-card').classList.remove('just-revealed');
    revision++;
    observer?.disconnect();
    for (const url of blobUrls) URL.revokeObjectURL(url);
    blobUrls.clear();
    observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        void entry.target.loadMemory();
      }
    }, { rootMargin: '120px' }) : null;
    const available = availableToday();
    if (!selected) selected = available;
    if (selected > available) selected = available;
    const visibleRevealed = Array.from({ length: available }, (_, i) => i + 1).filter(isRevealed);
    $('memory-count').textContent = `${visibleRevealed.length} / ${TOTAL} memories revealed`;
    $('memory-progress-bar').style.width = `${visibleRevealed.length / TOTAL * 100}%`;
    const picker = $('memory-select'); picker.replaceChildren();
    picker.parentElement.hidden = !available;
    for (let day = available; day >= 1; day--) {
      const option = document.createElement('option'); option.value = day; option.textContent = `Day ${String(day).padStart(3, '0')} · ${dateLabel(day)}`; picker.append(option);
    }
    picker.value = String(selected);
    $('memory-day').textContent = selected ? `DAY ${String(selected).padStart(3, '0')} OF 365` : 'OUR STORY BEGINS';
    $('memory-date').textContent = selected ? dateLabel(selected) : 'December 8, 2026';
    $('scratch-card').hidden = !selected; $('memory-locked').hidden = !!selected;
    $('memory-caption').textContent = '';
    $('scratch-hint').hidden = !selected || isRevealed(selected);
    $('reveal-memory').hidden = !selected || isRevealed(selected);
    $('memory-complete').hidden = available < TOTAL;
    if (selected) {
      $('memory-photo').replaceChildren(makePhoto(selected, true));
      canvas.hidden = isRevealed(selected);
      if (!canvas.hidden) paintCover();
    }
    $('future-message').textContent = available === TOTAL ? 'All 365 days are here. The rest of our story is still unwritten.' : `The next chapter ${available ? 'arrives' : 'begins'} ${dateLabel(available + 1)}.`;
    const future = $('future-list'); future.replaceChildren();
    for (let day = available + 1; day <= Math.min(TOTAL, available + 3); day++) {
      const item = document.createElement('div'); item.className = 'future-item';
      const label = document.createElement('span'); label.textContent = `DAY ${String(day).padStart(3, '0')} · ${dateLabel(day)}`;
      const lock = document.createElement('span'); lock.textContent = '🔒'; item.append(label, lock); future.append(item);
    }
    const gallery = $('memory-gallery'); gallery.replaceChildren();
    $('gallery-empty').hidden = visibleRevealed.length > 0;
    visibleRevealed.forEach(day => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'gallery-item';
      const photo = document.createElement('div'); photo.className = 'gallery-photo'; photo.append(makePhoto(day));
      const title = document.createElement('strong'); title.textContent = `Day ${String(day).padStart(3, '0')}`;
      const label = document.createElement('small'); label.textContent = dateLabel(day);
      button.append(photo, title, label); button.addEventListener('click', () => { selected = day; render(); $('scratch-card').scrollIntoView({ behavior: 'smooth', block: 'center' }); }); gallery.append(button);
    });
  }
  function tick() {
    if (!active()) return;
    const today = availableToday();
    if (today !== windowDays) { windowDays = today; selected = today; render(); }
    const minutes = Math.ceil(CornerClock.remaining() / 60000);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor(minutes % 1440 / 60);
    $('memory-countdown').textContent = minutes ? `Next unlock in ${days ? days + 'd ' : ''}${hours}h ${minutes % 60}m · New York time` : 'All 365 memories are unlocked.';
  }
  let windowDays = availableToday();
  for (const name of ['corner-memory-open', 'corner-update', 'corner-files']) window.addEventListener(name, () => { render(); tick(); });
  window.addEventListener('hashchange', () => {
    if (active()) return;
    revision++;
    observer?.disconnect();
    for (const url of blobUrls) URL.revokeObjectURL(url);
    blobUrls.clear();
    $('memory-photo').replaceChildren();
    $('memory-gallery').replaceChildren();
  });
  render();
  tick();
  setInterval(tick, 15000);
})();
