// Liquid Glass HUD. The glass tint follows the time of day, and the glass turns back into solid panels in lite
// mode or when the system asks for less transparency, more contrast or forced colours.

// [hour, r, g, b, alpha]: night blue, warm sunrise, clear amber day, rose sunset. Daytime opacity keeps white
// text at 3:1 or better over the brightest ground (snow at noon).
const STOPS = [
  [0, 16, 28, 58, 0.58],
  [5, 16, 28, 58, 0.58],
  [6.5, 128, 62, 30, 0.52],
  [8.5, 92, 58, 28, 0.5],
  [16.5, 92, 58, 28, 0.5],
  [18, 132, 54, 36, 0.52],
  [19.5, 16, 28, 58, 0.58],
  [24, 16, 28, 58, 0.58],
];

export function glassTint(hour) {
  const h = ((hour % 24) + 24) % 24;
  let i = 1;
  while (STOPS[i][0] < h) i++;
  const a = STOPS[i - 1],
    b = STOPS[i];
  const k = (h - a[0]) / (b[0] - a[0]);
  const c = (j) => a[j] + (b[j] - a[j]) * k;
  return `rgba(${Math.round(c(1))}, ${Math.round(c(2))}, ${Math.round(c(3))}, ${c(4).toFixed(2)})`;
}

// Returns the per-frame hour hook; it only touches the DOM when the hour moves by a tenth.
export function setupGlass(perf, root = document.documentElement) {
  const queries = ['(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)', '(forced-colors: active)'].map(
    (q) => matchMedia(q),
  );
  const sync = () => root.classList.toggle('no-glass', perf.state.lite || queries.some((q) => q.matches));
  for (const q of queries) q.addEventListener('change', sync);
  perf.onChange(sync);
  sync();
  let last = -1;
  return (hour) => {
    const step = Math.round(hour * 10);
    if (step === last) return;
    last = step;
    root.style.setProperty('--glass-tint', glassTint(hour));
  };
}
