import { describe, expect, test } from 'vitest';
import { createLoader, fetchText, readText } from './loader.js';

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

describe('fetchText', () => {
  const ok = (text) => ({ ok: true, status: 200, body: null, text: async () => text });

  test('tries again after a network error', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      if (calls++ === 0) throw new TypeError('Failed to fetch');
      return ok('{}');
    };
    const seen = [];
    expect(await fetchText('x', { fetchImpl, retryMs: 0, onProgress: (p) => seen.push(p) })).toBe('{}');
    expect(calls).toBe(2);
    expect(seen).toEqual([1]);
  });

  test('gives up with the last error once every try fails', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls++;
      return { ok: false, status: 503 };
    };
    await expect(fetchText('x', { fetchImpl, retryMs: 0, tries: 3 })).rejects.toThrow('error 503');
    expect(calls).toBe(3);
  });

  test('abandons a stalled download and starts it again', async () => {
    let calls = 0;
    const stalled = (signal) => ({
      ok: true,
      status: 200,
      body: {
        getReader: () => ({
          read: () => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
        }),
      },
    });
    const fetchImpl = async (_url, { signal }) => (calls++ === 0 ? stalled(signal) : ok('done'));
    expect(await fetchText('x', { fetchImpl, total: 10, stallMs: 20, retryMs: 0 })).toBe('done');
    expect(calls).toBe(2);
  });

  test('explains a network failure in plain words', async () => {
    const fetchImpl = async () => {
      throw new TypeError('Failed to fetch');
    };
    await expect(fetchText('x', { fetchImpl, retryMs: 0, tries: 1 })).rejects.toThrow('Check your connection');
  });

  test('reports a stall when it never recovers', async () => {
    const fetchImpl = (_url, { signal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('AbortError'))));
    await expect(fetchText('x', { fetchImpl, stallMs: 10, retryMs: 0, tries: 2 })).rejects.toThrow('stalled');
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
