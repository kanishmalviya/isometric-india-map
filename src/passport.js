import { slug } from './share.js';

// Explorer passport: the player stamps places from their info card; stamps fill themed collections.
export const PASSPORT_KEY = 'indiascape-passport';

const WONDERS = new Set([
  'taj',
  'indiagate',
  'minar',
  'redfort',
  'gateway',
  'charminar',
  'hawamahal',
  'victoria',
  'palace',
  'konark',
  'statue',
  'ruins',
  'caves',
  'gumbaz',
]);
const SACRED = new Set(['temple', 'gopuram', 'golden', 'stupa', 'monastery']);
const WILD = new Set(['rhino', 'tiger', 'houseboat', 'salt', 'lake', 'dallake', 'falls', 'rootbridge', 'rock']);
const isLandmark = (set) => (e) => e.kind === 'landmark' && set.has(e.data.type);

export const COLLECTIONS = [
  { id: 'states', title: 'States & UTs', icon: '🗺️', match: (e) => e.kind === 'state' },
  {
    id: 'capitals',
    title: 'Capital Cities',
    icon: '🏛️',
    match: (e) => e.kind === 'city' && (e.data.tier === 'national' || e.data.tier === 'capital'),
  },
  { id: 'cities', title: 'Big Cities', icon: '🌆', match: (e) => e.kind === 'city' && e.data.tier === 'major' },
  { id: 'wonders', title: 'Wonders', icon: '🕌', match: isLandmark(WONDERS) },
  { id: 'sacred', title: 'Sacred Trail', icon: '🛕', match: isLandmark(SACRED) },
  { id: 'wild', title: 'Wild India', icon: '🐅', match: isLandmark(WILD) },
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

  // Saved shape: { v: 1, stamps: [id], dates: { id: 'YYYY-MM-DD' } }. `dates` is optional so older saves load.
  function load() {
    try {
      const saved = JSON.parse(store()?.getItem(PASSPORT_KEY) ?? 'null');
      if (saved?.v === 1 && Array.isArray(saved.stamps)) {
        const dates = saved.dates && typeof saved.dates === 'object' ? saved.dates : {};
        return saved.stamps
          .filter((s) => typeof s === 'string')
          .map((s) => [s, typeof dates[s] === 'string' && DATE_RE.test(dates[s]) ? dates[s] : null]);
      }
    } catch {}
    return [];
  }
  // id -> stamp date (or null). Unknown IDs are kept (a future data update may bring the place back) but never counted.
  const stamps = new Map(load());

  function save() {
    const dates = {};
    for (const [id, date] of stamps) if (date) dates[id] = date;
    try {
      store()?.setItem(PASSPORT_KEY, JSON.stringify({ v: 1, stamps: [...stamps.keys()], dates }));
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

  function reset() {
    stamps.clear();
    save();
  }

  return { stamp, has, stampedOn, progress, nearestUnstamped, reset };
}
