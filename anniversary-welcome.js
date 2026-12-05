function openAnniversaryWelcome(copy, onBegin) {
  if (document.getElementById('anniversary-welcome')) return null;
  if (!document.getElementById('anniversary-welcome-styles')) {
    const stylesheet = document.createElement('link');
    stylesheet.id = 'anniversary-welcome-styles';
    stylesheet.rel = 'stylesheet';
    stylesheet.href = 'anniversary-welcome.css';
    document.head.append(stylesheet);
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'anniversary-welcome';
  dialog.id = 'anniversary-welcome';
  dialog.setAttribute('aria-labelledby', 'anniversary-welcome-title');
  dialog.setAttribute('aria-describedby', 'anniversary-welcome-description');
  dialog.innerHTML = `
    <span class="anniversary-welcome-web" aria-hidden="true"></span>
    <span class="anniversary-welcome-web" aria-hidden="true"></span>
    <div class="anniversary-welcome-hearts" aria-hidden="true"><span>♡</span><span>♥</span><span>♡</span><span>♥</span></div>
    <span class="anniversary-welcome-spider" aria-hidden="true"></span>
    <p class="anniversary-welcome-date" data-welcome="date"></p>
    <h2 id="anniversary-welcome-title" data-welcome="title"></h2>
    <div id="anniversary-welcome-description">
      <p class="anniversary-welcome-tagline" data-welcome="tagline"></p>
      <p class="anniversary-welcome-message" data-welcome="message"></p>
    </div>
    <button type="button" autofocus data-welcome="button"></button>
    <p class="anniversary-welcome-signature" data-welcome="signature"></p>
    <p class="anniversary-welcome-status" role="status"></p>`;
  dialog.querySelectorAll('[data-welcome]').forEach(element => {
    element.textContent = copy[element.dataset.welcome];
  });
  const begin = dialog.querySelector('button');
  const status = dialog.querySelector('[role="status"]');
  const previousFocus = document.activeElement;

  async function acknowledge() {
    if (begin.disabled || !dialog.open) return;
    begin.disabled = true;
    const saved = await onBegin().catch(() => false);
    if (!dialog.open) return;
    if (saved) dialog.close();
    else {
      status.textContent = 'Could not save your dismissal. Please try again.';
      begin.disabled = false;
      begin.focus();
    }
  }

  begin.addEventListener('click', () => void acknowledge());
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    void acknowledge();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (previousFocus?.isConnected && !previousFocus.hidden) previousFocus.focus({ preventScroll: true });
  }, { once: true });

  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

function watchAnniversaryWelcome(client) {
  let stopped = false;
  let dialog, expiry, refreshTimer;
  let checking = false;

  function stop() {
    stopped = true;
    clearTimeout(expiry);
    clearInterval(refreshTimer);
    document.removeEventListener('visibilitychange', checkWhenVisible);
    if (dialog?.open) dialog.close();
  }

  function checkWhenVisible() {
    if (!document.hidden) void check();
  }

  async function check() {
    if (stopped || checking) return;
    checking = true;
    try {
      const { data, error } = await client.rpc('chapter_anniversary_welcome');
      if (stopped || error) return;
      if (!data?.copy || data.remaining_ms <= 0) {
        if (dialog) stop();
        return;
      }
      clearTimeout(expiry);
      expiry = setTimeout(stop, data.remaining_ms);
      if (dialog) return;

      dialog = openAnniversaryWelcome(data.copy, async () => {
        const { data: result, error: saveError } = await client.rpc('chapter_anniversary_welcome', { acknowledge: true });
        return !saveError && result?.acknowledged === true;
      });
      if (!dialog) { stop(); return; }
      dialog.addEventListener('close', stop, { once: true });
      refreshTimer = setInterval(checkWhenVisible, 8000);
    } catch {
      // The rest of the site stays available if the welcome endpoint cannot be reached.
    } finally {
      checking = false;
    }
  }

  document.addEventListener('visibilitychange', checkWhenVisible);
  void check();
  return stop;
}
