import { describe, expect, test, vi } from 'vitest';
import { createInstall, INSTALL_KEY } from './install.js';

function fakeWindow({ standalone = false, userAgent = 'Mozilla/5.0 (Windows NT 10.0) Edg/140' } = {}) {
  const handlers = {};
  return {
    handlers,
    navigator: { userAgent, platform: 'Win32', maxTouchPoints: 0 },
    matchMedia: (q) => ({ matches: standalone && q === '(display-mode: standalone)' }),
    addEventListener: (type, fn) => {
      handlers[type] = fn;
    },
    fire(type, event = {}) {
      handlers[type](event);
    },
  };
}

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}

function promptEvent(outcome) {
  return { preventDefault: vi.fn(), prompt: vi.fn(async () => {}), userChoice: Promise.resolve({ outcome }) };
}

describe('createInstall', () => {
  test('holds the browser prompt and shows it once when asked', async () => {
    const win = fakeWindow();
    const install = createInstall({ win, storage: fakeStorage() });
    const changed = vi.fn();
    install.onChange(changed);
    expect(install.mode()).toBe('none');

    const e = promptEvent('accepted');
    win.fire('beforeinstallprompt', e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(install.mode()).toBe('prompt');
    expect(changed).toHaveBeenCalledTimes(1);

    expect(await install.prompt()).toBe('accepted');
    expect(e.prompt).toHaveBeenCalledTimes(1);
    expect(install.mode()).toBe('none');
    expect(await install.prompt()).toBe('unavailable');
  });

  test('offers nothing once installed or when running as the installed app', () => {
    const win = fakeWindow();
    const storage = fakeStorage();
    const install = createInstall({ win, storage });
    win.fire('beforeinstallprompt', promptEvent('accepted'));
    win.fire('appinstalled');
    expect(install.mode()).toBe('installed');
    expect(install.shouldOffer()).toBe(false);
    expect(storage.data[INSTALL_KEY]).toBe('installed');

    const app = createInstall({ win: fakeWindow({ standalone: true }), storage: fakeStorage() });
    expect(app.mode()).toBe('installed');
  });

  test('makes the offer only once, even after a reload', () => {
    const storage = fakeStorage();
    const win = fakeWindow();
    const install = createInstall({ win, storage });
    win.fire('beforeinstallprompt', promptEvent('dismissed'));
    expect(install.shouldOffer()).toBe(true);
    install.markOffered();
    expect(install.shouldOffer()).toBe(false);

    const again = fakeWindow();
    const reloaded = createInstall({ win: again, storage });
    again.fire('beforeinstallprompt', promptEvent('dismissed'));
    expect(reloaded.shouldOffer()).toBe(false);
  });

  test('gives iPhones and iPads the Home Screen hint instead of a prompt', () => {
    const iphone = fakeWindow({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1' });
    expect(createInstall({ win: iphone, storage: fakeStorage() }).mode()).toBe('ios');

    const ipad = fakeWindow({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15' });
    ipad.navigator.platform = 'MacIntel';
    ipad.navigator.maxTouchPoints = 5;
    const install = createInstall({ win: ipad, storage: fakeStorage() });
    expect(install.mode()).toBe('ios');
    expect(install.shouldOffer()).toBe(true);
  });

  test('offers only once per visit when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    const win = fakeWindow();
    const install = createInstall({ win, storage: blocked });
    win.fire('beforeinstallprompt', promptEvent('dismissed'));
    expect(install.shouldOffer()).toBe(true);
    expect(() => install.markOffered()).not.toThrow();
    expect(install.shouldOffer()).toBe(false);
  });
});
