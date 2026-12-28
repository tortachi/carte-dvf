// Images à partager : une ville, un classement ou un score, dessinés sur l'appareil. Rien n'est envoyé à un serveur.
import { h } from './ui.js';

const W = 1080,
  H = 1350,
  M = 80,
  INK = '#edf0f8',
  SOFT = '#a9b2cc',
  FAMILY = 'Bricolage, system-ui, sans-serif';

/** Plus grande taille, jusqu'à « size », qui fait tenir le texte dans « room » ; en dernier recours, le texte est coupé. */
export function fit(measure, text, size, room, least = size * 0.55) {
  let px = size;
  while (px > least && measure(text, px) > room) px -= 2;
  let t = text;
  while (t.length > 2 && measure(t, px) > room) t = `${t.slice(0, -2).trimEnd()}…`;
  return [t, px];
}
/** Nom de fichier simple : « au-m2-soulac-sur-mer.png ». */
export const fileName = (s) =>
  `au-m2-${s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}.png`;

/**
 * card : { title, sub, big, under, map: { w, h, deps, x, y }, rows: [{ left, small, right, rightSmall, bar }], foot, link }
 */
export async function draw(card) {
  await Promise.all([`800 40px ${FAMILY}`, `400 40px ${FAMILY}`].map((f) => document.fonts.load(f))).catch(() => {});
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#1b2340';
  g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic';
  const measure = (weight) => (t, px) => {
    g.font = `${weight} ${px}px ${FAMILY}`;
    return g.measureText(t).width;
  };
  const say = (text, x, y, size, room, { weight = 400, color = INK, right = false } = {}) => {
    const [t, px] = fit(measure(weight), text, size, room);
    g.font = `${weight} ${px}px ${FAMILY}`;
    g.fillStyle = color;
    g.textAlign = right ? 'right' : 'left';
    g.fillText(t, x, y);
  };
  const map = card.map;
  const room = W - 2 * M - (map ? 420 : 0);
  let y = M + 80;
  say(card.title, M, y, 88, W - 2 * M, { weight: 800 });
  if (card.sub) say(card.sub, M, (y += 58), 38, W - 2 * M, { color: SOFT });
  if (map) {
    const k = 400 / map.w;
    g.save();
    g.translate(W - M - 400, y + 40);
    g.scale(k, k);
    g.fillStyle = g.strokeStyle = '#3b4875';
    for (const [, d] of Object.values(map.deps)) {
      const p = new Path2D(d);
      g.fill(p);
      g.stroke(p);
    }
    g.fillStyle = '#e8a0a9';
    g.strokeStyle = '#1b2340';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(map.x, map.y, 18, 0, 2 * Math.PI);
    g.fill();
    g.stroke();
    g.restore();
  }
  if (card.big) {
    say(card.big, M, (y += map ? 200 : 170), 104, room, { weight: 800, color: '#e8a0a9' });
    if (card.under) say(card.under, M, (y += 60), 36, room, { color: SOFT });
    y += map ? 170 : 50;
  } else y += 40;
  const bottom = H - 170,
    step = Math.min(130, (bottom - y) / card.rows.length),
    size = Math.min(40, step * 0.4);
  card.rows.forEach((r, i) => {
    const top = y + i * step,
      line = top + step * (r.small || r.rightSmall ? 0.46 : 0.62);
    g.fillStyle = '#3b4875';
    g.fillRect(M, top, W - 2 * M, 2);
    const wide = r.right ? measure(800)(r.right, size) : 0,
      note = r.rightSmall ? measure(400)(r.rightSmall, size * 0.68) : 0,
      full = W - 2 * M - 30;
    say(r.left, M, line, size, full - wide);
    if (r.small) say(r.small, M, line + size * 0.95, size * 0.68, full - note, { color: SOFT });
    if (r.right) say(r.right, W - M, line, size, wide + 1, { weight: 800, right: true });
    if (r.rightSmall) say(r.rightSmall, W - M, line + size * 0.95, size * 0.68, note + 1, { color: SOFT, right: true });
    if (r.bar !== undefined) {
      const from = M + 260,
        long = W - M - 170 - from;
      g.fillStyle = '#3b4875';
      g.fillRect(from, line - 22, long, 16);
      g.fillStyle = '#e8a0a9';
      g.fillRect(from, line - 22, long * r.bar, 16);
    }
  });
  say(card.link, M, H - 92, 38, W - 2 * M, { weight: 800 });
  say(card.foot, M, H - 48, 26, W - 2 * M, { color: SOFT });
  return c;
}
/** Sur téléphone, ouvre le partage ; ailleurs, enregistre le fichier. Rend la phrase à afficher. */
export async function share(card, name) {
  const canvas = await draw(card),
    blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
  if (!blob) return 'L’image n’a pas pu être créée.';
  const file = new File([blob], fileName(name), { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] }))
    try {
      await navigator.share({ files: [file] });
      return '';
    } catch (e) {
      if (e.name === 'AbortError') return '';
    }
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'Image enregistrée dans vos téléchargements.';
}
/** Bouton « Partager une image » et la phrase qui lui répond ; « make » rend [carte, nom]. */
export function imageButton(make) {
  const said = h('p', { class: 'note', role: 'status' });
  const btn = h(
    'button',
    {
      type: 'button',
      class: 'btn',
      onclick: async () => {
        btn.disabled = true;
        try {
          said.textContent = await share(...(await make()));
        } catch (e) {
          console.warn('Image', e);
          said.textContent = 'L’image n’a pas pu être créée. Réessayez.';
        }
        btn.disabled = false;
      },
    },
    'Partager une image',
  );
  return [btn, said];
}
/** Position d'une commune sur la carte simplifiée. */
export const spot = (map, lon, lat) => ({ x: (lon - map.from[0]) * map.scale[0], y: (map.from[1] - lat) * map.scale[1] });
/** Adresse écrite sur l'image : toujours celle du site public, jamais celle d'une installation privée. */
export const address = (page) => `tortachi.github.io/carte-dvf/${page}`;
