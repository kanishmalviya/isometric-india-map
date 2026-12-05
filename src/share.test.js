import { describe, expect, test } from 'vitest';
import { toLonLat, toWorld } from './geo.js';
import { applyView, encodeView, parseView, slug } from './share.js';

function fakeControls({ lon = 77.2, lat = 28.6, zoom = 3, bearingDeg = 0 } = {}) {
  const [x, z] = toWorld(lon, lat);
  const calls = [];
  return {
    target: { x, z },
    camera: { zoom },
    bearing: () => (-bearingDeg * Math.PI) / 180,
    flyTo: (...args) => calls.push(['flyTo', ...args]),
    setView: (v) => calls.push(['setView', v]),
    calls,
  };
}

function fakeEnv({ hour = 12, season = 'summer', auto = true } = {}) {
  const calls = [];
  return {
    env: { hour, season, auto },
    setAuto: (v) => calls.push(['setAuto', v]),
    setHour: (v) => calls.push(['setHour', v]),
    setSeason: (v) => calls.push(['setSeason', v]),
    calls,
  };
}

describe('slug', () => {
  test('lowercases and joins words with dashes', () => {
    expect(slug('Taj Mahal')).toBe('taj-mahal');
    expect(slug('Andaman & Nicobar Islands')).toBe('andaman-nicobar-islands');
  });

  test('strips leading or trailing separators', () => {
    expect(slug('  Dadra & Nagar Haveli! ')).toBe('dadra-nagar-haveli');
  });
});

describe('encodeView and parseView', () => {
  test('round-trip position, zoom, bearing, place, hour and season', () => {
    const controls = fakeControls({ lon: 72.877, lat: 19.076, zoom: 4.5, bearingDeg: 45 });
    const env = fakeEnv({ hour: 18.25, season: 'monsoon', auto: false });
    const hash = encodeView({ controls, selected: { data: { name: 'Gateway of India' } }, env });

    expect(hash).toBe('#@19.076,72.877,4.50z,45b,gateway-of-india,t=18.3,s=monsoon');
    expect(parseView(hash)).toEqual({
      lat: 19.076,
      lon: 72.877,
      zoom: 4.5,
      bearing: 45,
      place: 'gateway-of-india',
      hour: 18.3,
      season: 'monsoon',
    });
  });

  test('omits the hour while the day cycle is playing', () => {
    const hash = encodeView({ controls: fakeControls(), selected: null, env: fakeEnv({ auto: true }) });
    expect(hash).not.toContain('t=');
    expect(parseView(hash).hour).toBeUndefined();
  });

  test('normalises negative bearings into 0-359', () => {
    const hash = encodeView({ controls: fakeControls({ bearingDeg: -90 }), selected: null, env: null });
    expect(parseView(hash).bearing).toBe(270);
  });

  test('round-trips City Explorer city and spot without a plain place slug', () => {
    const city = { kind: 'city', data: { name: 'Jaipur' } };
    const spot = { kind: 'spot', data: { name: 'Hawa Mahal' } };
    const hash = encodeView({ controls: fakeControls(), selected: spot, env: null, city });
    const v = parseView(hash);
    expect(v).toMatchObject({ city: 'jaipur', spot: 'hawa-mahal' });
    expect(v.place).toBeUndefined();
  });

  test('encodes only the city when the city itself is selected in City Explorer', () => {
    const city = { kind: 'city', data: { name: 'New Delhi' } };
    const v = parseView(encodeView({ controls: fakeControls(), selected: city, env: null, city }));
    expect(v.city).toBe('new-delhi');
    expect(v.spot).toBeUndefined();
    expect(v.place).toBeUndefined();
  });

  test('accepts URL-encoded hashes', () => {
    expect(parseView('#%4028.6,77.2,3z')).toMatchObject({ lat: 28.6, lon: 77.2, zoom: 3 });
  });

  test.each([undefined, '', '#', '#about', '#@abc,def', '#@1.2.3,4'])('rejects malformed hash %j', (hash) => {
    expect(parseView(hash)).toBeNull();
  });

  test('ignores unknown or unsafe parts', () => {
    expect(parseView('#@20,80,<script>,x=1,s=')).toEqual({ lat: 20, lon: 80 });
  });
});

describe('applyView', () => {
  const entries = [{ data: { name: 'Taj Mahal' } }, { data: { name: 'India Gate' } }];

  test('jumps to the view and returns the matching place', () => {
    const controls = fakeControls();
    const env = fakeEnv();
    const v = parseView('#@27.175,78.042,5z,90b,taj-mahal,t=6,s=winter');
    const found = applyView(v, { controls, entries, env, animate: false });

    expect(found).toBe(entries[0]);
    const [kind, view] = controls.calls[0];
    expect(kind).toBe('setView');
    expect(view.zoom).toBe(5);
    expect(view.azimuth).toBeCloseTo(-Math.PI / 2);
    expect(toLonLat(view.x, view.z)[0]).toBeCloseTo(78.042);
    expect(env.calls).toEqual([
      ['setAuto', false],
      ['setHour', 6],
      ['setSeason', 'winter'],
    ]);
  });

  test('flies when animated and ignores an out-of-range hour', () => {
    const controls = fakeControls();
    const env = fakeEnv();
    const found = applyView(parseView('#@20,80,t=25,unknown-place'), { controls, entries, env, animate: true });

    expect(found).toBeNull();
    expect(controls.calls[0][0]).toBe('flyTo');
    expect(env.calls).toEqual([]);
  });
});
