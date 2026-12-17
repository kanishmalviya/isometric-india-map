import { describe, expect, it } from 'vitest';
import { precacheList, stampServiceWorker } from './sw-plugin.mjs';

const SOURCE = "const VERSION = '__SW_VERSION__';\nconst PRECACHE = ['__SW_PRECACHE__'];\n";

function stamp(files) {
  const out = stampServiceWorker(SOURCE, files);
  return {
    version: JSON.parse(out.match(/VERSION = (.*);/)[1]),
    list: JSON.parse(out.match(/PRECACHE = (.*);/)[1]),
  };
}

describe('precacheList', () => {
  it('keeps the page, bundles, data and font and drops the rest', () => {
    const files = [
      'index.html',
      'privacy.html',
      'assets/index-abc.js',
      'data/map.topo.json',
      'fonts/LilitaOne-Regular.woff2',
      'fonts/OFL.txt',
    ];
    expect(precacheList(files)).toEqual([
      './',
      'assets/index-abc.js',
      'data/map.topo.json',
      'fonts/LilitaOne-Regular.woff2',
    ]);
  });

  it('keeps the manifest and favicon but not the PNG app icons', () => {
    const files = ['index.html', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-512.png'];
    expect(precacheList(files)).toEqual(['./', 'icons/icon.svg', 'manifest.webmanifest']);
  });
});

describe('stampServiceWorker', () => {
  const files = { 'index.html': 'page', 'assets/a.js': 'code', 'data/map.topo.json': 'map' };

  it('fills in the precache list', () => {
    expect(stamp(files).list).toEqual(['./', 'assets/a.js', 'data/map.topo.json']);
  });

  it('gives the same version to the same files', () => {
    expect(stamp(files).version).toBe(stamp({ ...files }).version);
  });

  it('changes the version when a file keeps its name but changes contents', () => {
    expect(stamp({ ...files, 'data/map.topo.json': 'new map' }).version).not.toBe(stamp(files).version);
  });

  it('ignores files that are not precached', () => {
    expect(stamp({ ...files, 'privacy.html': 'edited' }).version).toBe(stamp(files).version);
  });
});
