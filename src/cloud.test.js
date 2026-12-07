import { describe, expect, test, vi } from 'vitest';
import { CLOUD_KEY, createCloudSync } from './cloud.js';
import { createPassport } from './passport.js';

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    data,
  };
}

// Google Identity Services: requestAccessToken answers at once with a token, or with a scope the player refused.
function fakeGis({ granted = true } = {}) {
  const requests = [];
  const revoke = vi.fn();
  const google = {
    accounts: {
      oauth2: {
        initTokenClient: (cfg) => ({
          requestAccessToken: (opts) => {
            requests.push(opts);
            cfg.callback({ access_token: 'new-token', expires_in: 3600 });
          },
        }),
        hasGrantedAllScopes: () => granted,
        revoke,
      },
    },
  };
  return { loadGis: async () => google, requests, revoke };
}

// Google Drive's app-data folder holding at most one passport file.
function fakeDrive(initial, { status = 200 } = {}) {
  let file = initial === undefined ? null : { id: 'f1', body: JSON.stringify(initial) };
  const calls = [];
  const reply = (v) => ({ ok: status === 200, status, json: async () => v, text: async () => JSON.stringify(v) });
  const fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', auth: init.headers?.Authorization });
    if (status !== 200) return reply({});
    if (url.includes('/about')) {
      return reply({ user: { displayName: 'Asha', emailAddress: 'asha@example.com', photoLink: 'https://lh3/a.png' } });
    }
    if (url.includes('/files?spaces=appDataFolder')) return reply({ files: file ? [{ id: file.id }] : [] });
    if (url.includes('alt=media')) return { ok: true, status, text: async () => file.body };
    if (init.method === 'POST') {
      file = { id: 'f1', body: init.body.split('\r\n\r\n')[2].split('\r\n--')[0] };
      return reply({ id: 'f1' });
    }
    if (init.method === 'PATCH') {
      file.body = init.body;
      return reply({});
    }
    throw new Error(`unexpected ${url}`);
  };
  return { fetch, calls, saved: () => file && JSON.parse(file.body) };
}

const entries = [
  { kind: 'state', data: { name: 'Goa' } },
  { kind: 'state', data: { name: 'Kerala' } },
];

function setup({ drive = fakeDrive(), gis = fakeGis(), account, clientId = 'client.apps.googleusercontent.com' } = {}) {
  const storage = fakeStorage(account ? { [CLOUD_KEY]: JSON.stringify(account) } : {});
  const passport = createPassport({ entries, storage });
  const cloud = createCloudSync({
    clientId,
    passport,
    storage,
    fetch: drive.fetch,
    loadGis: gis.loadGis,
    now: () => 1_000_000,
  });
  return { storage, passport, cloud, drive, gis };
}

const waitForState = (cloud, state) => vi.waitFor(() => expect(cloud.status().state).toBe(state));

describe('cloud sync', () => {
  test('is unavailable without a Google client ID', async () => {
    const { cloud, drive } = setup({ clientId: '' });
    expect(cloud.available).toBe(false);
    expect(await cloud.prepare()).toBe(false);
    cloud.start();
    expect(cloud.status().state).toBe('off');
    expect(drive.calls).toEqual([]);
  });

  test('signing in uploads this browser’s stamps to a new Drive file and remembers who signed in', async () => {
    const { cloud, passport, drive, storage } = setup();
    passport.stamp(entries[0], new Date(2026, 0, 2));
    await cloud.prepare();
    expect(cloud.connect()).toBe(true);
    await waitForState(cloud, 'synced');
    expect(drive.saved()).toEqual({ v: 1, stamps: ['state:goa'], dates: { 'state:goa': '2026-01-02' } });
    expect(drive.calls.every((c) => c.auth === 'Bearer new-token')).toBe(true);
    const user = { name: 'Asha', email: 'asha@example.com', photo: 'https://lh3/a.png' };
    expect(cloud.status().user).toEqual(user);
    expect(JSON.parse(storage.data.get(CLOUD_KEY))).toEqual({ user });
  });

  test('merges stamps from another device and pushes the combined passport', async () => {
    const drive = fakeDrive({ v: 1, stamps: ['state:kerala'], dates: { 'state:kerala': '2026-03-03' } });
    const { cloud, passport } = setup({ drive });
    passport.stamp(entries[0], new Date(2026, 0, 2));
    const merged = vi.fn();
    cloud.onMerge(merged);
    await cloud.prepare();
    cloud.connect();
    await waitForState(cloud, 'synced');
    expect(merged).toHaveBeenCalledWith({ changed: true, gained: 1 });
    expect(passport.progress().count).toBe(2);
    expect(drive.saved().stamps.sort()).toEqual(['state:goa', 'state:kerala']);
  });

  test('after a reload sync is paused until the player reconnects, and a saved token is dropped', async () => {
    const account = { user: { name: 'Asha', email: 'asha@example.com' }, token: 'from-an-old-version', exp: 9_000_000 };
    const { cloud, drive, gis, storage } = setup({ account });
    expect(storage.data.get(CLOUD_KEY)).not.toContain('from-an-old-version');
    cloud.start();
    expect(cloud.status().state).toBe('paused');
    expect(drive.calls).toEqual([]);
    await cloud.prepare();
    cloud.syncNow();
    expect(gis.requests).toEqual([{ prompt: '', login_hint: 'asha@example.com' }]);
    await waitForState(cloud, 'synced');
    expect(drive.calls.every((c) => c.auth === 'Bearer new-token')).toBe(true);
  });

  test('reconnecting with a different Google account shows that account', async () => {
    const account = { user: { name: 'Old', email: 'old@example.com' } };
    const { cloud } = setup({ account });
    await cloud.prepare();
    cloud.syncNow();
    await waitForState(cloud, 'synced');
    expect(cloud.status().user).toMatchObject({ name: 'Asha', email: 'asha@example.com' });
  });

  test('a rejected token pauses sync instead of failing', async () => {
    const { cloud } = setup({ drive: fakeDrive(undefined, { status: 401 }) });
    await cloud.prepare();
    cloud.connect();
    await waitForState(cloud, 'paused');
  });

  test('stays signed out when Drive access is not granted', async () => {
    const { cloud, drive, storage } = setup({ gis: fakeGis({ granted: false }) });
    await cloud.prepare();
    cloud.connect();
    expect(cloud.status()).toMatchObject({ state: 'off', message: expect.stringContaining('Google Drive') });
    expect(drive.calls).toEqual([]);
    expect(storage.data.has(CLOUD_KEY)).toBe(false);
  });

  test('signing out revokes the token and forgets the account but keeps the stamps', async () => {
    const { cloud, passport, storage, gis } = setup();
    passport.stamp(entries[1]);
    await cloud.prepare();
    cloud.connect();
    await waitForState(cloud, 'synced');
    cloud.signOut();
    expect(gis.revoke).toHaveBeenCalledWith('new-token', expect.any(Function));
    expect(storage.data.has(CLOUD_KEY)).toBe(false);
    expect(cloud.status()).toMatchObject({ state: 'off', user: null });
    expect(passport.has(entries[1])).toBe(true);
  });
});
