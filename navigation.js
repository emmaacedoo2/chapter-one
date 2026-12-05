const menuButton = document.querySelector('.site-menu-toggle');
const siteMenu = document.querySelector('.site-menu');

function setMenuOpen(open) {
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
}

menuButton?.addEventListener('click', () => {
  setMenuOpen(menuButton.getAttribute('aria-expanded') !== 'true');
});

document.addEventListener('keydown', (event) => {
  if (!event.defaultPrevented && event.key === 'Escape' && menuButton?.getAttribute('aria-expanded') === 'true') {
    setMenuOpen(false);
    menuButton.focus();
  }
});

siteMenu?.addEventListener('click', (event) => {
  if (event.target.closest('a') && !event.target.closest('.chapter-account-menu')) setMenuOpen(false);
});

function loadSiteScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.body.append(script);
  });
}

function mountChapterAccount() {
  const menu = siteMenu || document.querySelector('.top');
  const controls = document.createElement('div');
  controls.className = 'chapter-account-menu';
  controls.innerHTML = `
    <a class="chapter-sign-in" href="#chapter-sign-in" aria-haspopup="dialog">Sign in</a>
    <details hidden>
      <summary>Account</summary>
      <div class="chapter-account-actions">
        <button type="button" data-sign-out>Sign out</button>
        <button type="button" data-switch>Switch account</button>
      </div>
    </details>
    <span class="chapter-menu-status" role="status"></span>`;
  menu.append(controls);

  const dialog = document.createElement('dialog');
  dialog.id = 'chapter-sign-in';
  dialog.className = 'chapter-login-dialog';
  dialog.setAttribute('aria-labelledby', 'chapter-login-title');
  dialog.innerHTML = `
    <button class="chapter-login-close" type="button" aria-label="Close sign-in">×</button>
    <h2 id="chapter-login-title">Sign in</h2>
    <div class="chapter-profiles" aria-label="Choose your profile" role="group">
      <button type="button" data-chapter-profile="Dom" aria-pressed="false" autofocus>Dom</button>
      <button type="button" data-chapter-profile="Emma" aria-pressed="false">Emma</button>
    </div>
    <form class="chapter-login" hidden>
      <label>Email <input name="email" type="email" autocomplete="username" required></label>
      <label>Password <input name="password" type="password" autocomplete="current-password" required></label>
      <button type="submit">Sign in</button>
    </form>
    <p class="chapter-account-status" role="status"></p>`;
  document.body.append(dialog);

  const accountLink = controls.querySelector('a');
  const dropdown = controls.querySelector('details');
  const accountName = dropdown.querySelector('summary');
  const signOut = dropdown.querySelector('[data-sign-out]');
  const switchAccount = dropdown.querySelector('[data-switch]');
  const menuStatus = controls.querySelector('[role="status"]');
  const closeButton = dialog.querySelector('.chapter-login-close');
  const form = dialog.querySelector('form');
  const status = dialog.querySelector('[role="status"]');
  const profileButtons = [...dialog.querySelectorAll('[data-chapter-profile]')];
  let selected;
  let generation = 0;
  let accountId;
  let welcomeScript;
  let stopWelcome;
  let submitting = false;
  let connectionFailed = false;

  function clearSelection() {
    selected = null;
    form.reset();
    form.hidden = true;
    profileButtons.forEach(button => button.setAttribute('aria-pressed', 'false'));
  }

  function updateDialogStatus() {
    status.textContent = connectionFailed ? 'Sign-in is temporarily unavailable. Reload the page to try again.' :
      accountId === undefined ? 'Checking your session…' : 'Choose your profile to sign in.';
    profileButtons.forEach(button => { button.disabled = connectionFailed || accountId === undefined; });
  }

  function openDialog() {
    if (dialog.open) return;
    clearSelection();
    updateDialogStatus();
    dialog.showModal();
  }

  accountLink.addEventListener('click', event => {
    event.preventDefault();
    openDialog();
  });
  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => {
    if (submitting) event.preventDefault();
  });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') event.stopPropagation();
  });
  dialog.addEventListener('close', () => {
    clearSelection();
    if (dropdown.hidden) accountLink.focus();
    else accountName.focus();
  });
  controls.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !dropdown.open) return;
    event.preventDefault();
    dropdown.open = false;
    accountName.focus();
  });
  document.addEventListener('click', event => {
    if (dropdown.open && !controls.contains(event.target)) dropdown.open = false;
  });
  controls.addEventListener('focusout', event => {
    if (event.relatedTarget && !controls.contains(event.relatedTarget)) dropdown.open = false;
  });

  for (const button of profileButtons) {
    button.addEventListener('click', () => {
      clearSelection();
      selected = button.dataset.chapterProfile;
      button.setAttribute('aria-pressed', 'true');
      form.hidden = false;
      status.textContent = 'Sign in as ' + selected + '.';
      form.elements.email.focus();
    });
  }

  async function connect(backend) {
    const client = await backend.getClient();

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!selected || accountId !== null || submitting) return;
      const revision = generation;
      const fields = [...form.elements, ...profileButtons, closeButton];
      submitting = true;
      fields.forEach(field => { field.disabled = true; });
      status.textContent = 'Signing in…';
      try {
        const result = await backend.signInProfile(selected, form.elements.email.value.trim(), form.elements.password.value);
        if (revision !== generation) return;
        if (result === 'credentials') status.textContent = 'Check your email and password and try again.';
        if (result === 'profile') status.textContent = 'These credentials do not match the selected Chapter One profile.';
      } catch {
        if (revision === generation) status.textContent = 'Sign-in is temporarily unavailable. Please try again.';
      } finally {
        submitting = false;
        form.elements.password.value = '';
        fields.forEach(field => { field.disabled = false; });
      }
    });

    async function leave(switching) {
      signOut.disabled = switchAccount.disabled = true;
      menuStatus.textContent = '';
      try {
        const { error } = await client.auth.signOut({ scope: 'local' });
        if (error) throw error;
        accountLink.focus();
        if (switching) openDialog();
      } catch {
        menuStatus.textContent = 'Could not sign out. Please try again.';
      } finally {
        signOut.disabled = switchAccount.disabled = false;
      }
    }
    signOut.addEventListener('click', () => void leave(false));
    switchAccount.addEventListener('click', () => void leave(true));

    client.auth.onAuthStateChange((event, session) => {
      if (!['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT'].includes(event)) return;
      const id = session?.user?.id || null;
      if (id === accountId) return;
      accountId = id;
      stopWelcome?.();
      stopWelcome = undefined;
      const revision = ++generation;
      clearSelection();
      dropdown.open = false;
      accountName.textContent = 'Account';
      accountLink.hidden = Boolean(id);
      dropdown.hidden = !id;
      menuStatus.textContent = '';
      if (id && dialog.open) dialog.close();
      if (!id) {
        if (dialog.open) {
          updateDialogStatus();
          profileButtons[0].focus();
        }
        return;
      }

      setTimeout(async () => {
        if (revision !== generation) return;
        try {
          const profile = await backend.profile(client, id);
          if (revision !== generation) return;
          const name = profile?.display_name;
          if (name !== 'Dom' && name !== 'Emma') throw new Error('Profile unavailable');
          accountName.textContent = name;
          if (name === 'Dom') {
            welcomeScript ??= loadSiteScript('anniversary-welcome.js').catch(() => { welcomeScript = undefined; });
            void welcomeScript.then(() => {
              if (revision === generation && typeof watchAnniversaryWelcome === 'function') {
                stopWelcome = watchAnniversaryWelcome(client);
              }
            });
          }
        } catch {
          if (revision === generation) menuStatus.textContent = 'Chapter One profile unavailable.';
        }
      }, 0);
    });
  }

  return {
    connect,
    unavailable() {
      connectionFailed = true;
      if (dialog.open) updateDialogStatus();
    }
  };
}

const chapterPages = new Set([
  'index.html', 'date-ideas.html', 'our-songs.html', 'our-calendar.html', 'movie-night.html',
  'our-bucket-list.html', 'our-travels.html', 'our-arcade.html', 'our-little-corner.html',
  'spain.html', 'pittsburgh.html', 'spanish-with-emma.html'
]);

function chapterDestination(address, home) {
  if (!address) return null;
  try {
    const url = new URL(address);
    const directory = new URL('.', home).pathname;
    if (url.origin !== home.origin || !url.pathname.startsWith(directory)) return null;
    const page = url.pathname.slice(directory.length) || 'index.html';
    return chapterPages.has(page) ? { url, page } : null;
  } catch {
    return null;
  }
}

function mountChapterShortcuts() {
  const header = document.querySelector('.site-header, .top');
  const wordmark = header.querySelector('.site-wordmark, .wordmark');
  const home = new URL('index.html', location.href);
  const current = chapterDestination(location.href, home);

  if (current?.page !== 'index.html') {
    const browserHistory = window.navigation;
    const entries = browserHistory?.entries?.() ?? [];
    let previousEntry;
    let destination;
    for (let index = (browserHistory?.currentEntry?.index ?? 0) - 1; index >= 0; index--) {
      const previous = chapterDestination(entries[index]?.url, home);
      if (!previous) break;
      if (previous.page !== current?.page) {
        previousEntry = entries[index];
        destination = previous;
        break;
      }
    }
    if (!destination) {
      const referrer = chapterDestination(document.referrer, home);
      if (referrer?.page !== current?.page) destination = referrer;
    }

    const row = document.createElement('div');
    row.className = 'chapter-back-row';
    const back = document.createElement('a');
    back.className = 'chapter-back';
    back.href = destination?.url ?? home;
    back.setAttribute('aria-label', destination ? 'Back to previous Chapter One page' : 'Back to Home');
    back.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5m6-6-6 6 6 6"/></svg>';
    if (previousEntry) back.addEventListener('click', event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const goToDestination = () => location.assign(destination.url.href);
      try {
        browserHistory.traverseTo(previousEntry.key).committed.catch(goToDestination);
      } catch {
        goToDestination();
      }
    });
    row.append(back);
    header.after(row);
  }

  const top = document.createElement('button');
  top.type = 'button';
  top.className = 'chapter-back-top';
  top.textContent = '↑ Back to top';
  top.hidden = true;
  const footer = document.querySelector('footer.site-signature');
  if (footer) footer.before(top);
  else document.body.append(top);
  const update = () => { top.hidden = window.scrollY < 650; };
  top.addEventListener('click', () => {
    wordmark.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('pageshow', update);
  update();
}

document.addEventListener('DOMContentLoaded', async () => {
  // The maintenance URL only reveals the controls. Existing import checks still apply.
  if (new URLSearchParams(location.search).get('migration') === '1') {
    document.querySelectorAll('[data-migration-tools]').forEach(section => { section.hidden = false; });
  }
  mountChapterShortcuts();
  const account = mountChapterAccount();
  try {
    if (typeof TravelBackend === 'undefined') await loadSiteScript('our-travels-storage.js?v=chapter-account');
    void account.connect(TravelBackend).catch(account.unavailable);
    if (document.querySelector('[data-spider-hunt]') && !document.querySelector('script[src^="corner-hunt.js"]')) {
      await loadSiteScript('corner-storage.js?v=chapter-account');
      await loadSiteScript('corner-hunt.js?v=spider-hunt-8');
      void CornerSync.init({ huntOnly: true });
    }
  } catch {
    if (typeof TravelBackend === 'undefined') account.unavailable();
  }
});

// A history snapshot can contain private data from the previous session.
window.addEventListener('pagehide', event => {
  if (event.persisted) document.documentElement.style.visibility = 'hidden';
});
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});
