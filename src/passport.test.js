import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
  ACHIEVEMENTS,
  COLLECTIONS,
  clueFor,
  createPassport,
  kmBetween,
  nearestFirst,
  nextAward,
  PASSPORT_KEY,
  rankFor,
  stampId,
} from './passport.js';
import { CITIES, LANDMARKS } from './places.js';

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    data,
  };
}

const state = (name) => ({ kind: 'state', data: { name } });
const city = (name, tier = 'major') => ({ kind: 'city', data: { name, tier } });
const landmark = (name, type) => ({ kind: 'landmark', data: { name, type } });

function setup(saved) {
  const storage = fakeStorage(saved == null ? {} : { [PASSPORT_KEY]: saved });
  const entries = [
    state('Goa'),
    state('Kerala'),
    city('New Delhi', 'national'),
    city('Pune'),
    landmark('Taj Mahal', 'taj'),
    landmark('Kaziranga', 'rhino'),
  ];
  return { storage, entries, passport: createPassport({ entries, storage }) };
}

const stored = (storage) => JSON.parse(storage.data.get(PASSPORT_KEY));

describe('passport', () => {
  test('stamps a place once and saves it', () => {
    const { storage, entries, passport } = setup();
    const goa = entries[0];
    expect(passport.stamp(goa, new Date(2026, 11, 4)).isNew).toBe(true);
    expect(passport.stamp(goa, new Date(2027, 0, 1)).isNew).toBe(false);
    expect(passport.has(goa)).toBe(true);
    expect(passport.stampedOn(goa)).toBe('2026-12-04');
    expect(stored(storage)).toEqual({ v: 1, stamps: ['state:goa'], dates: { 'state:goa': '2026-12-04' } });
    expect(passport.progress()).toMatchObject({ count: 1, total: 6 });
  });

  test('ignores places that are not in the passport', () => {
    const { storage, passport } = setup();
    expect(passport.stamp(city('Atlantis'))).toEqual({ isNew: false, completed: [], achievements: [], rankUp: null });
    expect(passport.stamp(null).isNew).toBe(false);
    expect(storage.data.has(PASSPORT_KEY)).toBe(false);
  });

  test('restores saved stamps and does not count unknown ones', () => {
    const { entries, passport } = setup(JSON.stringify({ v: 1, stamps: ['city:pune', 'city:gone'] }));
    expect(passport.has(entries[3])).toBe(true);
    expect(passport.stampedOn(entries[3])).toBe(null);
    expect(passport.progress().count).toBe(1);
  });

  test('restores stamp dates and drops malformed ones', () => {
    const saved = {
      v: 1,
      stamps: ['city:pune', 'state:goa'],
      dates: { 'city:pune': '2026-03-09', 'state:goa': 'soon' },
    };
    const { entries, passport } = setup(JSON.stringify(saved));
    expect(passport.stampedOn(entries[3])).toBe('2026-03-09');
    expect(passport.stampedOn(entries[0])).toBe(null);
    const cities = passport.progress().collections.find((c) => c.id === 'cities');
    expect(cities.items).toEqual([{ entry: entries[3], stamped: true, date: '2026-03-09' }]);
  });

  test.each(['not json', '{"v":2,"stamps":["city:pune"]}', '{"v":1,"stamps":"city:pune"}'])(
    'starts empty when saved data is %s',
    (saved) => {
      const { passport } = setup(saved);
      expect(passport.progress().count).toBe(0);
    },
  );

  test('reports a collection only on the stamp that completes it', () => {
    const { entries, passport } = setup();
    expect(passport.stamp(entries[0]).completed).toEqual([]);
    expect(passport.stamp(entries[1]).completed).toEqual([{ id: 'states', title: 'States & UTs', icon: '🗺️' }]);
    const states = passport.progress().collections.find((c) => c.id === 'states');
    expect(states).toMatchObject({ got: 2, of: 2 });
  });

  test('reset clears every stamp, also in storage', () => {
    const { storage, entries, passport } = setup();
    passport.stamp(entries[4]);
    passport.reset();
    expect(passport.has(entries[4])).toBe(false);
    expect(stored(storage).stamps).toEqual([]);
  });

  test('merge unions stamps, keeps the earliest date and saves', () => {
    const { storage, entries, passport } = setup(
      JSON.stringify({ v: 1, stamps: ['state:goa', 'city:pune'], dates: { 'state:goa': '2026-05-01' } }),
    );
    const result = passport.merge({
      v: 1,
      stamps: ['state:goa', 'city:pune', 'state:kerala', 'city:gone'],
      dates: { 'state:goa': '2026-01-01', 'city:pune': '2026-02-02', 'state:kerala': '2026-03-03' },
    });
    expect(result).toEqual({ changed: true, gained: 1 });
    expect(passport.stampedOn(entries[0])).toBe('2026-01-01');
    expect(passport.stampedOn(entries[3])).toBe('2026-02-02');
    expect(passport.has(entries[1])).toBe(true);
    expect(stored(storage)).toEqual(passport.exportData());
    expect(passport.merge(passport.exportData())).toEqual({ changed: false, gained: 0 });
  });

  test('merge lets the most recent reset win', () => {
    const { entries, passport } = setup();
    passport.stamp(entries[0]);
    expect(passport.merge({ v: 1, stamps: ['city:pune'], resetAt: 500 })).toEqual({ changed: true, gained: 0 });
    expect(passport.has(entries[0])).toBe(false);
    expect(passport.has(entries[3])).toBe(true);
    passport.reset(1000);
    expect(passport.merge({ v: 1, stamps: ['state:kerala'], resetAt: 500 }).changed).toBe(false);
    expect(passport.progress().count).toBe(0);
    expect(passport.exportData()).toEqual({ v: 1, stamps: [], dates: {}, resetAt: 1000 });
  });

  test('keeps working when storage throws', () => {
    const storage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const entries = [state('Goa')];
    const passport = createPassport({ entries, storage });
    expect(passport.stamp(entries[0]).isNew).toBe(true);
    expect(passport.has(entries[0])).toBe(true);
  });

  test.each([
    [
      { kind: 'state', data: { name: 'Goa', info: { type: 'State', capital: 'Panaji', known: 'Goa beaches.' } } },
      'A state whose capital is Panaji. Known for: … beaches.',
    ],
    [
      { kind: 'city', data: { name: 'Pune', tier: 'major', state: 'Maharashtra', info: '' } },
      'A big city in Maharashtra.',
    ],
    [
      { kind: 'city', data: { name: 'Patna', tier: 'capital', state: 'Bihar', info: 'Ancient PATNA.' } },
      'The capital of Bihar. Ancient ….',
    ],
    [
      { kind: 'landmark', data: { name: 'Taj Mahal', desc: 'The Taj Mahal is marble.', place: 'Agra, Uttar Pradesh' } },
      'The … is marble. Look near Agra, Uttar Pradesh.',
    ],
  ])('clue for %# hides the name', (entry, clue) => {
    expect(clueFor(entry)).toBe(clue);
  });

  test('every curated city and landmark belongs to exactly one collection', () => {
    const places = [
      ...CITIES.map((c) => ({ kind: 'city', data: c })),
      ...LANDMARKS.map((l) => ({ kind: 'landmark', data: l })),
    ];
    for (const e of places) {
      expect(
        COLLECTIONS.filter((c) => c.match(e)).map((c) => c.id),
        stampId(e),
      ).toHaveLength(1);
    }
  });

  test.each([
    [0, 'Tourist', 'Traveller', 5],
    [4, 'Tourist', 'Traveller', 1],
    [5, 'Traveller', 'Explorer', 15],
    [69, 'Pathfinder', 'Yatri', 1],
    [99, 'Yatri', 'Legend of Bharat', 1],
    [100, 'Legend of Bharat', null, 0],
  ])('rank at %i of 100 stamps', (count, title, next, toNext) => {
    const rank = rankFor(count, 100);
    expect(rank.title).toBe(title);
    expect(rank.next?.title ?? null).toBe(next);
    expect(rank.toNext).toBe(toNext);
  });

  test('reports a rank-up on the stamp that earns it', () => {
    const { entries, passport } = setup();
    expect(passport.stamp(entries[0]).rankUp).toMatchObject({ title: 'Traveller' });
    expect(passport.stamp(entries[1]).rankUp).toMatchObject({ title: 'Explorer' });
    expect(passport.progress().rank).toMatchObject({ title: 'Explorer', toNext: 1 });
  });

  test('unlocks an achievement on the stamp that completes it', () => {
    const storage = fakeStorage();
    const names = ['New Delhi', 'Agra', 'Jaipur'];
    const entries = names.map((n) => city(n));
    const passport = createPassport({ entries, storage });
    expect(passport.progress().achievements).toEqual([expect.objectContaining({ id: 'golden', have: 0, of: 3 })]);
    expect(passport.stamp(entries[0]).achievements).toEqual([]);
    expect(passport.stamp(entries[1]).achievements).toEqual([]);
    expect(passport.stamp(entries[2]).achievements).toEqual([expect.objectContaining({ id: 'golden', got: true })]);
    passport.reset();
    expect(passport.progress().achievements[0]).toMatchObject({ have: 0, got: false });
  });

  test('every achievement names places that exist', () => {
    const states = JSON.parse(readFileSync(new URL('../public/data/states.json', import.meta.url), 'utf8'));
    const ids = new Set([
      ...CITIES.map((c) => stampId({ kind: 'city', data: c })),
      ...LANDMARKS.map((l) => stampId({ kind: 'landmark', data: l })),
      ...states.features.map((f) => stampId({ kind: 'state', data: f.properties })),
    ]);
    for (const a of ACHIEVEMENTS)
      expect(
        a.need.filter((id) => !ids.has(id)),
        a.id,
      ).toEqual([]);
  });

  test('finds the nearest unstamped place', () => {
    const at = (entry, x, z) => ({ ...entry, world: [x, z] });
    const entries = [at(city('Pune'), 0, 0), at(city('Agra'), 10, 0), state('Goa'), at(city('Jaipur'), 3, 4)];
    const passport = createPassport({ entries, storage: fakeStorage() });
    expect(passport.nearestUnstamped(1, 1)).toBe(entries[0]);
    passport.stamp(entries[0]);
    expect(passport.nearestUnstamped(1, 1)).toBe(entries[3]);
    passport.stamp(entries[3]);
    passport.stamp(entries[1]);
    expect(passport.nearestUnstamped(1, 1)).toBeNull();
  });

  test('orders places nearest first, with unplaced ones last', () => {
    const at = (entry, x, z) => ({ ...entry, world: [x, z] });
    const far = at(city('Agra'), 10, 0);
    const near = at(city('Pune'), 1, 0);
    const nowhere = state('Goa');
    expect(nearestFirst([nowhere, far, near], 0, 0)).toEqual([near, far, nowhere]);
  });

  test('next goal follows the achievement with most progress, then any nearby place, then nothing', () => {
    const at = (entry, x, z) => ({ ...entry, world: [x, z] });
    // Golden Triangle (New Delhi, Agra, Jaipur) is far away; Top to Tip (Leh, Kanyakumari) is close.
    const entries = [
      at(city('New Delhi', 'national'), 100, 0),
      at(city('Agra'), 110, 0),
      at(city('Jaipur'), 90, 0),
      at(city('Leh'), 5, 0),
      at(city('Kanyakumari'), 8, 0),
      at(city('Pune'), 1, 0),
    ];
    const passport = createPassport({ entries, storage: fakeStorage() });
    // No progress anywhere: the nearest achievement wins.
    expect(passport.nextGoal(0, 0)).toMatchObject({ award: { id: 'tip', have: 0, of: 2 }, entry: entries[3] });
    // More progress beats distance.
    passport.stamp(entries[0]);
    expect(passport.nextGoal(0, 0)).toMatchObject({ award: { id: 'golden', have: 1, of: 3 }, entry: entries[2] });
    for (const e of entries.slice(1, 5)) passport.stamp(e);
    expect(passport.nextGoal(0, 0)).toEqual({ award: null, entry: entries[5] });
    passport.stamp(entries[5]);
    expect(passport.nextGoal(0, 0)).toBeNull();
  });

  test('measures distances in km', () => {
    // One degree of latitude is ten world units and about 111 km.
    expect(kmBetween([0, 0], [0, 10])).toBeCloseTo(111.32, 1);
  });

  test('picks the locked achievement closest to completion', () => {
    const a = (id, have, of, got = have === of) => ({ id, have, of, got });
    expect(nextAward([a('x', 1, 4), a('y', 2, 3), a('z', 2, 2)]).id).toBe('y');
    expect(nextAward([a('x', 1, 2), a('y', 2, 4)]).id).toBe('x');
    expect(nextAward([a('z', 2, 2)])).toBeNull();
  });
});
