import { afterEach, describe, expect, test, vi } from 'vitest';
import { glassTint, setupGlass } from './glass.js';

const alpha = (tint) => Number(tint.match(/, ([\d.]+)\)$/)[1]);

describe('glassTint', () => {
  test('lands on the night, sunrise, day and sunset colours', () => {
    expect(glassTint(0)).toBe('rgba(16, 28, 58, 0.58)');
    expect(glassTint(6.5)).toBe('rgba(128, 62, 30, 0.52)');
    expect(glassTint(12)).toBe('rgba(92, 58, 28, 0.50)');
    expect(glassTint(18)).toBe('rgba(132, 54, 36, 0.52)');
  });

  test('is continuous across midnight and wraps hours outside 0-24', () => {
    expect(glassTint(23.9)).toBe(glassTint(0.1));
    expect(glassTint(24)).toBe(glassTint(0));
    expect(glassTint(-6)).toBe(glassTint(18));
  });

  test('never drops below a readable opacity', () => {
    for (let h = 0; h < 24; h += 0.25) expect(alpha(glassTint(h))).toBeGreaterThanOrEqual(0.5);
  });
});

describe('setupGlass', () => {
  afterEach(() => vi.unstubAllGlobals());

  function setup({ lite = false, matches = [] } = {}) {
    const queries = new Map();
    vi.stubGlobal('matchMedia', (q) => {
      const mq = { matches: matches.includes(q), listeners: [], addEventListener: (_e, fn) => mq.listeners.push(fn) };
      queries.set(q, mq);
      return mq;
    });
    const classes = new Set();
    const root = {
      classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
      style: { setProperty: vi.fn() },
    };
    const perfListeners = [];
    const perf = { state: { lite }, onChange: (fn) => perfListeners.push(fn) };
    const onHour = setupGlass(perf, root);
    return { classes, root, perf, perfListeners, queries, onHour };
  }

  test('keeps glass on by default', () => {
    expect(setup().classes.has('no-glass')).toBe(false);
  });

  test('switches to solid panels in lite mode and back', () => {
    const s = setup({ lite: true });
    expect(s.classes.has('no-glass')).toBe(true);
    s.perf.state.lite = false;
    for (const fn of s.perfListeners) fn(false);
    expect(s.classes.has('no-glass')).toBe(false);
  });

  test('switches to solid panels when the system asks for less transparency or more contrast', () => {
    expect(setup({ matches: ['(prefers-reduced-transparency: reduce)'] }).classes.has('no-glass')).toBe(true);
    expect(setup({ matches: ['(forced-colors: active)'] }).classes.has('no-glass')).toBe(true);
    const s = setup();
    const mq = s.queries.get('(prefers-contrast: more)');
    mq.matches = true;
    for (const fn of mq.listeners) fn();
    expect(s.classes.has('no-glass')).toBe(true);
  });

  test('writes the tint only when the hour moves by a tenth', () => {
    const { root, onHour } = setup();
    onHour(12);
    onHour(12.01);
    onHour(12.04);
    expect(root.style.setProperty).toHaveBeenCalledTimes(1);
    expect(root.style.setProperty).toHaveBeenLastCalledWith('--glass-tint', glassTint(12));
    onHour(12.2);
    expect(root.style.setProperty).toHaveBeenCalledTimes(2);
  });
});
