// Postcard export: the current view with its labels, framed like a travel postcard.

import { SITE_URL } from './links.js';

const PILL = {
  'label-national': ['#ffdb5c', '#e09c12'],
  'label-capital': ['#5fb7ff', '#2b6fd6'],
  'label-major': ['#88d461', '#3f9a2b'],
};

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawLabels(g, labelsEl, sceneRect) {
  for (const div of labelsEl.children) {
    if (div.style.display === 'none') continue;
    const r = div.getBoundingClientRect();
    if (r.width === 0 || r.right < sceneRect.left || r.left > sceneRect.right) continue;
    const cs = getComputedStyle(div);
    const x = r.left - sceneRect.left,
      y = r.top - sceneRect.top;
    const kind = [...div.classList].find((c) => PILL[c]);
    const text = [...div.childNodes]
      .filter((n) => n.nodeType !== 1 || getComputedStyle(n).display !== 'none')
      .map((n) => n.textContent)
      .join(' ');
    let size = parseFloat(cs.fontSize);
    g.save();
    g.globalAlpha = parseFloat(cs.opacity) || 1;
    if (kind) {
      const grad = g.createLinearGradient(0, y, 0, y + r.height);
      grad.addColorStop(0, PILL[kind][0]);
      grad.addColorStop(1, PILL[kind][1]);
      g.fillStyle = 'rgba(0,0,0,0.4)';
      roundRect(g, x, y + 3, r.width, r.height, 12);
      g.fill();
      g.fillStyle = grad;
      roundRect(g, x, y, r.width, r.height, 12);
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = '#1d1208';
      g.stroke();
    }
    if (div.classList.contains('label-landmark')) size = Math.max(size, 15);
    g.font = `${cs.fontStyle} ${size}px ${cs.fontFamily}`;
    if ('letterSpacing' in g) g.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const tx = x + r.width / 2,
      ty = y + r.height / 2 + 1;
    const str = cs.textTransform === 'uppercase' ? text.toUpperCase() : text;
    g.lineJoin = 'round';
    g.lineWidth = div.classList.contains('label-sea') || div.classList.contains('label-river') ? 3 : 4;
    g.strokeStyle =
      div.classList.contains('label-sea') || div.classList.contains('label-river') ? 'rgba(10,50,85,0.75)' : '#000';
    g.strokeText(str, tx, ty);
    g.fillStyle = cs.color;
    g.fillText(str, tx, ty);
    g.restore();
  }
}

// Renders the frame and returns a PNG blob. Must run in one task so the WebGL
// buffer is still intact (the renderer doesn't preserve its drawing buffer).
export async function makePostcard({ renderer, scene, camera, labelsEl, title, subtitle, stamp }) {
  await document.fonts.ready;
  const src = renderer.domElement;
  const sceneRect = src.getBoundingClientRect();
  const W0 = sceneRect.width,
    H0 = sceneRect.height;
  const scale = Math.min(2, Math.max(1, 1600 / Math.max(W0, H0)));
  const pad = 28,
    banner = 84,
    foot = 68;
  const W = Math.round(W0 * scale) + pad * 2,
    H = Math.round(H0 * scale) + pad * 2 + banner + foot;

  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');

  // Paper.
  const paper = g.createLinearGradient(0, 0, W, H);
  paper.addColorStop(0, '#fdf1d2');
  paper.addColorStop(1, '#f2dca8');
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);

  // Photo: render now, then copy the WebGL canvas in the same task.
  const px = pad,
    py = pad + banner,
    pw = W - pad * 2,
    ph = H - pad * 2 - banner - foot;
  renderer.render(scene, camera);
  g.save();
  roundRect(g, px, py, pw, ph, 14);
  g.clip();
  g.drawImage(src, px, py, pw, ph);
  g.translate(px, py);
  g.scale(pw / W0, ph / H0);
  drawLabels(g, labelsEl, sceneRect);
  g.restore();
  g.lineWidth = 6;
  g.strokeStyle = '#fff';
  roundRect(g, px, py, pw, ph, 14);
  g.stroke();
  g.lineWidth = 2;
  g.strokeStyle = '#6b4226';
  roundRect(g, px - 4, py - 4, pw + 8, ph + 8, 17);
  g.stroke();

  // Banner title.
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = `40px 'Lilita One', 'Segoe UI Black', sans-serif`;
  g.lineJoin = 'round';
  g.lineWidth = 7;
  g.strokeStyle = '#3f2414';
  const head = `Greetings from ${title}!`;
  g.strokeText(head, pad + 4, pad + banner / 2 - 4);
  g.fillStyle = '#ffcf3f';
  g.fillText(head, pad + 4, pad + banner / 2 - 4);

  // Stamp.
  const sw = 86,
    sh = 100,
    sx = W - pad - sw,
    sy = pad - 10;
  g.save();
  g.translate(sx + sw / 2, sy + sh / 2);
  g.rotate(0.06);
  g.fillStyle = '#fff';
  g.shadowColor = 'rgba(0,0,0,0.25)';
  g.shadowBlur = 6;
  g.fillRect(-sw / 2, -sh / 2, sw, sh);
  g.shadowBlur = 0;
  g.strokeStyle = '#c0392b';
  g.lineWidth = 2;
  g.setLineDash([4, 3]);
  g.strokeRect(-sw / 2 + 5, -sh / 2 + 5, sw - 10, sh - 10);
  g.setLineDash([]);
  g.textAlign = 'center';
  g.font = '40px sans-serif';
  g.fillStyle = '#000';
  g.fillText(stamp || '🇮🇳', 0, -8);
  g.font = `14px 'Lilita One', sans-serif`;
  g.fillStyle = '#c0392b';
  g.fillText('INDIA', 0, 30);
  g.restore();

  // Footer: place and game name, then the address so a shared postcard leads back to the game.
  const line1 = H - pad - foot + 26,
    line2 = H - pad - 12;
  g.textAlign = 'left';
  g.font = `20px 'Lilita One', sans-serif`;
  g.fillStyle = '#6b4226';
  g.fillText(subtitle, pad + 4, line1);
  g.textAlign = 'right';
  g.fillText('🗺️ IndiaScape', W - pad - 4, line1);
  g.font = `15px 'Segoe UI', system-ui, sans-serif`;
  g.fillStyle = '#8a5a35';
  g.fillText(`Play free: ${SITE_URL.replace(/^https:\/\/|\/$/g, '')}`, W - pad - 4, line2);

  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Export failed'))), 'image/png'));
}
