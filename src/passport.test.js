import { describe, expect, test } from 'vitest';
import { COLLECTIONS, clueFor, createPassport, PASSPORT_KEY, stampId } from './passport.js';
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
    expect(passport.stamp(city('Atlantis'))).toEqual({ isNew: false, completed: [] });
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
});
