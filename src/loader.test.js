import { describe, expect, test } from 'vitest';
import { createLoader, readText } from './loader.js';

// A response whose body streams the given byte chunks.
function streamed(chunks) {
  let i = 0;
  return {
    body: { getReader: () => ({ read: async () => (i < chunks.length ? { value: chunks[i++] } : { done: true }) }) },
    text: async () => {
      throw new Error('should stream');
    },
  };
}

function fakeEl() {
  const attrs = {};
  const style = {};
  return {
    attrs,
    style: { setProperty: (k, v) => (style[k] = v), values: style },
    setAttribute: (k, v) => (attrs[k] = v),
    textContent: '',
  };
}

function fakeRoot() {
  const els = { '.loading-fill': fakeEl(), '.loading-bar': fakeEl(), '.loading-text': fakeEl() };
  return { els, querySelector: (s) => els[s] };
}

describe('readText', () => {
  test('reports progress per chunk and decodes characters split across chunks', async () => {
    const bytes = new TextEncoder().encode('{"name":"भारत"}');
    const cut = 11; // inside the multi-byte 'भ'
    const seen = [];
    const text = await readText(streamed([bytes.slice(0, cut), bytes.slice(cut)]), bytes.length, (p) => seen.push(p));
    expect(text).toBe('{"name":"भारत"}');
    expect(seen).toEqual([cut / bytes.length, 1, 1]);
  });

  test('never reports past 1 when the body is bigger than expected', async () => {
    const seen = [];
    await readText(streamed([new Uint8Array(8), new Uint8Array(8)]), 10, (p) => seen.push(p));
    expect(Math.max(...seen)).toBe(1);
  });

  test('falls back to reading the whole body when the size is unknown', async () => {
    const seen = [];
    const text = await readText({ body: null, text: async () => 'abc' }, 0, (p) => seen.push(p));
    expect(text).toBe('abc');
    expect(seen).toEqual([1]);
  });
});

describe('createLoader', () => {
  test('fills the silhouette and bar through download then build steps', () => {
    const root = fakeRoot();
    const loader = createLoader(root);
    loader.downloading(0.5);
    expect(loader.progress).toBeCloseTo(0.3);
    expect(root.els['.loading-fill'].attrs.y).toBe('72');
    loader.step('Building the world…', 0.5);
    expect(loader.progress).toBeCloseTo(0.8);
    expect(root.els['.loading-text'].textContent).toBe('Building the world…');
    expect(root.els['.loading-bar'].attrs['aria-valuenow']).toBe('80');
  });

  test('never moves backwards', () => {
    const loader = createLoader(fakeRoot());
    loader.step('Painting…', 1);
    loader.downloading(0.2);
    expect(loader.progress).toBe(1);
  });

  test('works without a loading screen', () => {
    expect(() => createLoader(null).step('x', 1)).not.toThrow();
  });
});
