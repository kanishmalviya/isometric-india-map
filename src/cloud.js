// Optional passport sync. Google Identity Services signs the player in from the browser, and the passport is saved
// as one JSON file in the hidden app-data folder of the player's own Google Drive. There is no IndiaScape server.
export const CLOUD_KEY = 'indiascape-cloud';
export const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const FILE_NAME = 'passport.json';
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
// Treat a token as expired a minute early so a request never starts with one that dies in flight.
const EXPIRY_MARGIN = 60_000;

let gisPromise = null;
export function loadGoogleScript() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve(globalThis.google);
  gisPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () => (globalThis.google?.accounts?.oauth2 ? resolve(globalThis.google) : reject(new Error('no gis')));
    s.onerror = () => {
      gisPromise = null;
      s.remove();
      reject(new Error('gis blocked'));
    };
    document.head.append(s);
  });
  return gisPromise;
}

const str = (v) => (typeof v === 'string' ? v : '');

export function createCloudSync({
  clientId,
  passport,
  storage,
  fetch: doFetch = (...a) => globalThis.fetch(...a),
  loadGis = loadGoogleScript,
  now = () => Date.now(),
  delay = 1500,
}) {
  const store = () => {
    try {
      return storage ?? globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  };
  // Saved shape: { user: { name, email, photo } }, only so the passport can say who to reconnect as. The access token
  // lives in memory only: a script-injection bug could never read it from storage, at the cost of reconnecting after
  // each reload.
  function read() {
    try {
      const s = JSON.parse(store()?.getItem(CLOUD_KEY) ?? 'null');
      if (!s || typeof s !== 'object') return null;
      const u = s.user && typeof s.user === 'object' ? s.user : null;
      return {
        user: u ? { name: str(u.name), email: str(u.email), photo: /^https:\/\//.test(u.photo) ? u.photo : '' } : null,
        token: null,
        exp: 0,
      };
    } catch {
      return null;
    }
  }
  function persist() {
    try {
      if (account) store()?.setItem(CLOUD_KEY, JSON.stringify({ user: account.user }));
      else store()?.removeItem(CLOUD_KEY);
    } catch {}
  }

  const statusFns = new Set(),
    mergeFns = new Set();
  let account = clientId ? read() : null;
  // Rewrites anything an older version saved (such as a token) down to the account details.
  if (account) persist();
  let state = account ? 'paused' : 'off';
  let message = '';
  let lastSync = 0;
  let gis = null,
    tokenClient = null,
    preparing = null;
  let userStale = false;
  let fileId = null,
    timer = 0,
    busy = false,
    again = false;

  const hasToken = () => !!account?.token && account.exp - EXPIRY_MARGIN > now();
  const status = () => ({ state, message, lastSync, user: account?.user ?? null, ready: !!tokenClient });
  function setState(next, msg = '') {
    state = next;
    message = msg;
    for (const fn of statusFns) fn(status());
  }
  const idle = () => (account ? 'paused' : 'off');

  // Loads the Google script ahead of time: the sign-in popup must open synchronously inside a click.
  function prepare() {
    if (!clientId) return Promise.resolve(false);
    preparing ??= loadGis().then(
      (g) => {
        gis = g;
        tokenClient = g.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: SCOPE,
          callback: onToken,
          error_callback: () => setState(idle()),
        });
        setState(state);
        return true;
      },
      () => {
        preparing = null;
        setState(state, 'Could not load Google sign-in. Check your connection or content blocker.');
        return false;
      },
    );
    return preparing;
  }

  function onToken(resp) {
    if (resp?.error || !resp?.access_token) return setState(idle());
    if (!gis.accounts.oauth2.hasGrantedAllScopes(resp, SCOPE)) {
      return setState(idle(), 'Allow IndiaScape to use its own Google Drive folder to sync your passport.');
    }
    account = { user: account?.user ?? null, token: resp.access_token, exp: now() + Number(resp.expires_in) * 1000 };
    // The player may have picked a different Google account in the popup, so ask Drive who this token belongs to.
    userStale = true;
    sync();
  }

  // Must be called from a click or key handler, otherwise the browser blocks Google's popup.
  function connect() {
    if (!tokenClient) {
      prepare();
      return false;
    }
    setState('connecting');
    const hint = account?.user?.email;
    tokenClient.requestAccessToken({ prompt: '', ...(hint ? { login_hint: hint } : {}) });
    return true;
  }

  function signOut() {
    clearTimeout(timer);
    if (account?.token) gis?.accounts.oauth2.revoke(account.token, () => {});
    account = null;
    fileId = null;
    lastSync = 0;
    persist();
    setState('off');
  }

  async function api(url, init = {}) {
    const res = await doFetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${account.token}`, ...init.headers },
    });
    if (!res.ok) throw Object.assign(new Error(`Google Drive answered ${res.status}`), { status: res.status });
    return res;
  }

  async function findFile() {
    const q = encodeURIComponent(`name='${FILE_NAME}'`);
    const res = await api(`${DRIVE}/files?spaces=appDataFolder&q=${q}&fields=files(id)&pageSize=1`);
    return (await res.json()).files?.[0]?.id ?? null;
  }

  async function readFile(id) {
    const text = await (await api(`${DRIVE}/files/${id}?alt=media`)).text();
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  async function createFile(data) {
    const b = 'indiascape-passport';
    const meta = JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'] });
    const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(data)}\r\n--${b}--`;
    const res = await api(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${b}` },
      body,
    });
    return (await res.json()).id;
  }

  function writeFile(id, data) {
    return api(`${UPLOAD}/files/${id}?uploadType=media`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  async function loadUser() {
    const res = await api(`${DRIVE}/about?fields=user(displayName,emailAddress,photoLink)`);
    const u = (await res.json()).user ?? {};
    account.user = {
      name: str(u.displayName),
      email: str(u.emailAddress),
      photo: /^https:\/\//.test(u.photoLink) ? u.photoLink : '',
    };
    persist();
  }

  // Pull the Drive copy, merge it into this device, then push the result if Drive is behind.
  async function sync() {
    clearTimeout(timer);
    if (!hasToken()) return setState(idle());
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    setState('syncing');
    try {
      if (userStale || !account.user?.email) {
        const before = account.user?.email;
        await loadUser();
        userStale = false;
        // Another account's Drive has its own passport file.
        if (account.user.email !== before) fileId = null;
      }
      fileId ??= await findFile();
      const remote = fileId ? await readFile(fileId) : null;
      const result = remote ? passport.merge(remote) : { changed: false, gained: 0 };
      const local = passport.exportData();
      if (!fileId) fileId = await createFile(local);
      else if (JSON.stringify(remote) !== JSON.stringify(local)) await writeFile(fileId, local);
      lastSync = now();
      setState('synced');
      if (result.changed) for (const fn of mergeFns) fn(result);
    } catch (err) {
      if (err?.status === 401) {
        account.token = null;
        persist();
        setState('paused');
      } else {
        if (err?.status === 404) fileId = null;
        setState('error', 'Could not reach Google Drive. Try Sync now again in a moment.');
      }
    } finally {
      busy = false;
      if (again) {
        again = false;
        sync();
      }
    }
  }

  // Call after the player changes the passport; a burst of stamps becomes one upload.
  function changed() {
    if (!account) return;
    clearTimeout(timer);
    if (hasToken()) timer = setTimeout(sync, delay);
    else setState('paused');
  }

  // For a "Sync now" button: reuse a live token, or ask Google for a fresh one (also needs a click).
  function syncNow() {
    if (hasToken()) {
      sync();
      return true;
    }
    return connect();
  }

  function start() {
    if (!account) return;
    prepare();
    sync();
  }

  return {
    available: !!clientId,
    status,
    prepare,
    connect,
    signOut,
    sync,
    syncNow,
    changed,
    start,
    onStatus: (fn) => statusFns.add(fn),
    onMerge: (fn) => mergeFns.add(fn),
  };
}
