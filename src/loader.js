// Loading screen helpers: download progress and the bar/silhouette that shows it.

// Reads a response body as text, calling onProgress(share received, 0..1) as chunks arrive. `total` is
// the expected size in bytes of the decoded body; without it (or a readable stream) progress jumps to 1 at the end.
export async function readText(response, total, onProgress) {
  if (!response.body?.getReader || !(total > 0)) {
    const text = await response.text();
    onProgress(1);
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '',
    received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    text += decoder.decode(value, { stream: true });
    onProgress(Math.min(1, received / total));
  }
  text += decoder.decode();
  onProgress(1);
  return text;
}

// Drives the loading screen: a silhouette of India that fills from the bottom, a bar and a step label.
// Downloading takes the first part of the bar and building the world the rest.
export function createLoader(root) {
  const fill = root?.querySelector('.loading-fill');
  const bar = root?.querySelector('.loading-bar');
  const label = root?.querySelector('.loading-text');
  const DOWNLOAD = 0.6;
  let shown = 0;

  function show(p) {
    shown = Math.max(shown, Math.min(1, p));
    // The clip rectangle runs from just below the outline (y 105, empty) to just above it (y -5, full).
    if (fill) fill.setAttribute('y', String(Math.round(105 - 110 * shown)));
    if (bar) {
      bar.style.setProperty('--p', String(shown));
      bar.setAttribute('aria-valuenow', String(Math.round(shown * 100)));
    }
  }

  return {
    downloading: (p) => show(p * DOWNLOAD),
    step(text, p) {
      if (label) label.textContent = text;
      show(DOWNLOAD + p * (1 - DOWNLOAD));
    },
    get progress() {
      return shown;
    },
  };
}
