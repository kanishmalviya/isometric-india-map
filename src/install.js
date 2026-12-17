// Install as an app: holds the browser's install prompt until the player asks for it, knows when the game already
// runs as an installed app, and remembers that the one-time install offer was shown.
export const INSTALL_KEY = 'indiascape-install';
// The offer waits for a stamp or this much play, so it never greets a first-time visitor.
export const OFFER_AFTER_MS = 3 * 60 * 1000;

// iPhone and iPad have no install prompt; the player adds the page from the Share menu instead.
// iPadOS reports itself as a Mac, so a touch screen gives it away.
export const isIOS = (nav) =>
  /iPad|iPhone|iPod/.test(nav?.userAgent ?? '') || (nav?.platform === 'MacIntel' && nav.maxTouchPoints > 1);

export function createInstall({ win = globalThis.window, storage = globalThis.localStorage } = {}) {
  let deferred = null;
  // Also kept in memory, so a blocked storage still limits the offer to once per visit.
  let offered = false;
  let installed = win.matchMedia?.('(display-mode: standalone)').matches === true || win.navigator?.standalone === true;
  const listeners = new Set();
  const emit = () => {
    for (const cb of listeners) cb();
  };
  const read = () => {
    try {
      return storage?.getItem(INSTALL_KEY) ?? null;
    } catch {
      return null;
    }
  };
  const write = (value) => {
    try {
      storage?.setItem(INSTALL_KEY, value);
    } catch {}
  };

  win.addEventListener('beforeinstallprompt', (e) => {
    // Keep the browser's own mini-infobar away; the game offers installing at a better moment.
    e.preventDefault();
    deferred = e;
    emit();
  });
  win.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    write('installed');
    emit();
  });

  // 'prompt': the browser can install now; 'ios': show the Add to Home Screen hint; 'installed'; or 'none'.
  function mode() {
    if (installed) return 'installed';
    if (deferred) return 'prompt';
    return isIOS(win.navigator) ? 'ios' : 'none';
  }

  // Shows the browser's install dialog; resolves 'accepted', 'dismissed' or 'unavailable'.
  async function prompt() {
    const e = deferred;
    if (!e) return 'unavailable';
    // A prompt event works only once; the browser sends a fresh one if installing is still possible.
    deferred = null;
    emit();
    await e.prompt();
    const { outcome } = await e.userChoice;
    return outcome;
  }

  return {
    mode,
    prompt,
    onChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    shouldOffer: () => !offered && (mode() === 'prompt' || mode() === 'ios') && read() === null,
    markOffered() {
      offered = true;
      if (read() === null) write('offered');
    },
  };
}
