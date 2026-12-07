import { K } from './geo.js';
import { slug } from './share.js';
import { SPOT_CATEGORIES, spotCategory } from './spots.js';

// Explorer passport: the player stamps places from their info card; stamps fill themed collections.
export const PASSPORT_KEY = 'indiascape-passport';

export const COLLECTIONS = [
  { id: 'states', title: 'States & UTs', icon: '🗺️', match: (e) => e.kind === 'state' },
  {
    id: 'capitals',
    title: 'Capital Cities',
    icon: '🏛️',
    match: (e) => e.kind === 'city' && (e.data.tier === 'national' || e.data.tier === 'capital'),
  },
  { id: 'cities', title: 'Big Cities', icon: '🌆', match: (e) => e.kind === 'city' && e.data.tier === 'major' },
  ...SPOT_CATEGORIES.map(({ id, title, icon }) => ({
    id,
    title,
    icon,
    match: (e) => e.kind === 'landmark' && spotCategory(e.data) === id,
  })),
];

export const stampId = (entry) => `${entry.kind}:${slug(entry.data.name)}`;

// Explorer titles, earned at a percentage of all places stamped.
export const RANKS = [
  { at: 0, title: 'Tourist', icon: '🎒' },
  { at: 5, title: 'Traveller', icon: '🧳' },
  { at: 20, title: 'Explorer', icon: '🧭' },
  { at: 40, title: 'Pathfinder', icon: '🗺️' },
  { at: 70, title: 'Yatri', icon: '🐘' },
  { at: 100, title: 'Legend of Bharat', icon: '🏆' },
];
const rankNeed = (r, total) => Math.ceil((r.at * total) / 100);

export function rankFor(count, total) {
  let i = 0;
  while (i + 1 < RANKS.length && count >= rankNeed(RANKS[i + 1], total)) i++;
  const next = RANKS[i + 1] ?? null;
  return { ...RANKS[i], level: i, next, toNext: next ? rankNeed(next, total) - count : 0 };
}

// Special badges for stamping a themed set of places, wherever they sit in the collections.
export const ACHIEVEMENTS = [
  {
    id: 'metros',
    title: 'Four Metros',
    icon: '🚇',
    desc: 'Stamp New Delhi, Mumbai, Kolkata and Chennai.',
    need: ['city:new-delhi', 'city:mumbai', 'city:kolkata', 'city:chennai'],
  },
  {
    id: 'golden',
    title: 'Golden Triangle',
    icon: '🔺',
    desc: 'Stamp New Delhi, Agra and Jaipur.',
    need: ['city:new-delhi', 'city:agra', 'city:jaipur'],
  },
  {
    id: 'tip',
    title: 'Top to Tip',
    icon: '📏',
    desc: 'Stamp Leh in the far north and Kanyakumari at the southern tip.',
    need: ['city:leh', 'city:kanyakumari'],
  },
  {
    id: 'sisters',
    title: 'Seven Sisters',
    icon: '🌄',
    desc: 'Stamp all seven north-eastern states.',
    need: ['arunachal-pradesh', 'assam', 'manipur', 'meghalaya', 'mizoram', 'nagaland', 'tripura'].map(
      (s) => `state:${s}`,
    ),
  },
  {
    id: 'islands',
    title: 'Island Hopper',
    icon: '🏝️',
    desc: 'Stamp Andaman & Nicobar and Lakshadweep.',
    need: ['state:andaman-nicobar', 'state:lakshadweep'],
  },
  {
    id: 'himalaya',
    title: 'Roof of India',
    icon: '🏔️',
    desc: 'Stamp Pangong Lake, Leh Palace, Tawang Monastery and Kedarnath.',
    need: ['landmark:pangong-lake', 'landmark:leh-palace', 'landmark:tawang-monastery', 'landmark:kedarnath'],
  },
];

// Places ordered nearest-first from world point (x, z); places without a world position go last.
export function nearestFirst(list, x, z) {
  const dist = (e) => (e.world ? (e.world[0] - x) ** 2 + (e.world[1] - z) ** 2 : Infinity);
  return list
    .map((e) => [dist(e), e])
    .sort((a, b) => a[0] - b[0])
    .map((p) => p[1]);
}

// Straight-line distance in km between two world points ([x, z]); one world unit is a tenth of a degree of latitude.
export const kmBetween = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * (111.32 / K);

// The locked achievement closest to completion (as from progress().achievements), or null when all are unlocked.
export function nextAward(list) {
  let best = null;
  for (const a of list) {
    if (a.got) continue;
    const score = a.have / a.of;
    if (!best || score > best.have / best.of || (score === best.have / best.of && a.of - a.have < best.of - best.have))
      best = a;
  }
  return best;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const localDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Hint for a place the player has not stamped yet; the place's own name is blanked out.
export function clueFor(entry) {
  const d = entry.data;
  let text;
  if (entry.kind === 'state') {
    const info = d.info ?? {};
    const type = (info.type ?? 'region').toLowerCase();
    text = `A ${type}${info.capital ? ` whose capital is ${info.capital}` : ''}.${info.known ? ` Known for: ${info.known}` : ''}`;
  } else if (entry.kind === 'city') {
    const where =
      d.tier === 'national'
        ? 'The national capital'
        : d.tier === 'capital'
          ? `The capital of ${d.state}`
          : `A big city in ${d.state}`;
    text = `${where}.${d.info ? ` ${d.info}` : ''}`;
  } else {
    text = `${d.desc ?? 'A famous sight.'}${d.place ? ` Look near ${d.place}.` : ''}`;
  }
  const name = String(d.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(name, 'gi'), '…');
}

export function createPassport({ entries, storage } = {}) {
  const store = () => {
    try {
      return storage ?? globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  };
  const known = new Set(entries.map(stampId));
  const groups = COLLECTIONS.map(({ match, ...c }) => ({ ...c, entries: entries.filter(match) }));
  // Only badges whose places all exist, so a data change can never make one impossible.
  const awards = ACHIEVEMENTS.filter((a) => a.need.every((id) => known.has(id)));

  // Saved shape: { v: 1, stamps: [id], dates: { id: 'YYYY-MM-DD' }, resetAt?: ms }. `dates` and `resetAt` are
  // optional so older saves load; `resetAt` lets a reset on one device win over stale copies on others.
  function parse(saved) {
    if (saved?.v !== 1 || !Array.isArray(saved.stamps)) return null;
    const dates = saved.dates && typeof saved.dates === 'object' ? saved.dates : {};
    return {
      stamps: saved.stamps
        .filter((s) => typeof s === 'string')
        .map((s) => [s, typeof dates[s] === 'string' && DATE_RE.test(dates[s]) ? dates[s] : null]),
      resetAt: Number.isFinite(saved.resetAt) && saved.resetAt > 0 ? saved.resetAt : 0,
    };
  }
  function load() {
    try {
      return parse(JSON.parse(store()?.getItem(PASSPORT_KEY) ?? 'null'));
    } catch {
      return null;
    }
  }
  const loaded = load();
  // id -> stamp date (or null). Unknown IDs are kept (a future data update may bring the place back) but never counted.
  const stamps = new Map(loaded?.stamps ?? []);
  let resetAt = loaded?.resetAt ?? 0;

  function exportData() {
    const dates = {};
    for (const [id, date] of stamps) if (date) dates[id] = date;
    return { v: 1, stamps: [...stamps.keys()], dates, ...(resetAt ? { resetAt } : {}) };
  }

  function save() {
    try {
      store()?.setItem(PASSPORT_KEY, JSON.stringify(exportData()));
    } catch {}
  }

  const has = (entry) => !!entry && stamps.has(stampId(entry));
  const stampedOn = (entry) => (entry && stamps.get(stampId(entry))) ?? null;

  const count = () => entries.filter(has).length;
  const awardState = ({ need, ...a }) => {
    const have = need.filter((id) => stamps.has(id)).length;
    return { ...a, have, of: need.length, got: have === need.length };
  };

  function stamp(entry, now = new Date()) {
    const id = entry && stampId(entry);
    if (!id || !known.has(id) || stamps.has(id)) return { isNew: false, completed: [], achievements: [], rankUp: null };
    const before = rankFor(count(), entries.length).level;
    stamps.set(id, localDate(now));
    save();
    const completed = groups
      .filter((g) => g.entries.includes(entry) && g.entries.every(has))
      .map(({ id, title, icon }) => ({ id, title, icon }));
    const achievements = awards
      .filter((a) => a.need.includes(id))
      .map(awardState)
      .filter((a) => a.got);
    const rank = rankFor(count(), entries.length);
    return { isNew: true, completed, achievements, rankUp: rank.level > before ? rank : null };
  }

  function progress() {
    const collections = groups.map(({ id, title, icon, entries: list }) => {
      const items = list.map((entry) => ({ entry, stamped: has(entry), date: stampedOn(entry) }));
      return { id, title, icon, items, got: items.filter((i) => i.stamped).length, of: items.length };
    });
    const n = count();
    return {
      count: n,
      total: entries.length,
      rank: rankFor(n, entries.length),
      collections,
      achievements: awards.map(awardState),
    };
  }

  // Closest place without a stamp to world point (x, z), or null when everything is stamped.
  function nearestUnstamped(x, z) {
    let best = null,
      bestD = Infinity;
    for (const e of entries) {
      if (!e.world || has(e)) continue;
      const d = (e.world[0] - x) ** 2 + (e.world[1] - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  // What to do next from world point (x, z): the locked achievement with the most progress (nearest wins a tie) and
  // its closest unstamped place, else simply the closest unstamped place, else null when everything is stamped.
  const byId = new Map(entries.map((e) => [stampId(e), e]));
  function nextGoal(x, z) {
    const dist = (e) => (e.world ? (e.world[0] - x) ** 2 + (e.world[1] - z) ** 2 : Infinity);
    let best = null;
    for (const a of awards) {
      const todo = a.need.filter((id) => !stamps.has(id)).map((id) => byId.get(id));
      if (!todo.length) continue;
      const entry = nearestFirst(todo, x, z)[0];
      const have = a.need.length - todo.length;
      const score = have / a.need.length;
      const d = dist(entry);
      if (!best || score > best.score || (score === best.score && d < best.d))
        best = { score, d, entry, award: { id: a.id, title: a.title, icon: a.icon, have, of: a.need.length } };
    }
    if (best) return { award: best.award, entry: best.entry };
    const entry = nearestUnstamped(x, z);
    return entry ? { award: null, entry } : null;
  }

  function reset(now = Date.now()) {
    stamps.clear();
    resetAt = now;
    save();
  }

  // Combine a passport saved elsewhere (e.g. another device) into this one: stamps are unioned, the earliest date wins,
  // and whichever side was reset more recently drops the other side's older stamps.
  function merge(data) {
    const other = parse(data);
    if (!other || other.resetAt < resetAt) return { changed: false, gained: 0 };
    const before = count();
    let changed = false;
    if (other.resetAt > resetAt) {
      stamps.clear();
      resetAt = other.resetAt;
      changed = true;
    }
    for (const [id, date] of other.stamps) {
      const mine = stamps.get(id);
      if (!stamps.has(id) || (date && (!mine || date < mine))) {
        stamps.set(id, date ?? mine ?? null);
        changed = true;
      }
    }
    if (changed) save();
    return { changed, gained: count() - before };
  }

  return { stamp, has, stampedOn, progress, nearestUnstamped, nextGoal, reset, merge, exportData };
}
