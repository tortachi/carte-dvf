// Images d'une ville, d'un classement ou d'un score : à partager, dessinées sur l'appareil sans rien envoyer à un serveur ;
// et aperçus des liens, dessinés à la publication (scripts/build-partage.mjs).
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

const fonts = () => Promise.all([`800 40px ${FAMILY}`, `400 40px ${FAMILY}`].map((f) => document.fonts.load(f))).catch(() => {});
/** Toile vide, avec de quoi écrire et dessiner la France. */
function board(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  g.fillStyle = '#1b2340';
  g.fillRect(0, 0, w, h);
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
  /** Carte de France en « size » pixels de large : un point (x, y), ou un département (on). */
  const france = (map, left, top, size) => {
    const k = size / map.w;
    g.save();
    g.translate(left, top);
    g.scale(k, k);
    for (const [code, [, d]] of Object.entries(map.deps)) {
      const p = new Path2D(d);
      g.fillStyle = g.strokeStyle = code === map.on ? '#e8a0a9' : '#3b4875';
      g.fill(p);
      g.stroke(p);
    }
    if (map.x !== undefined) {
      g.fillStyle = '#e8a0a9';
      g.strokeStyle = '#1b2340';
      g.lineWidth = 7;
      g.beginPath();
      g.arc(map.x, map.y, 18, 0, 2 * Math.PI);
      g.fill();
      g.stroke();
    }
    g.restore();
  };
  return { canvas, g, measure, say, france };
}
/** Aperçu d'un lien, au format qu'attendent les messageries : { title, sub, big, under, more, map }. */
export async function banner(card) {
  await fonts();
  const { canvas, say, france } = board(1200, 630),
    room = card.map ? 630 : 1060;
  say(card.title, 70, 140, 78, room, { weight: 800 });
  if (card.sub) say(card.sub, 70, 192, 34, room, { color: SOFT });
  say(card.big, 70, 350, 116, room, { weight: 800, color: '#e8a0a9' });
  say(card.under, 70, 404, 34, room, { color: SOFT });
  if (card.more) say(card.more, 70, 456, 34, room);
  say('Au m²', 70, 566, 44, 200, { weight: 800 });
  say(card.motto ?? 'Les prix de vente réels, commune par commune', 212, 564, 27, 500, { color: SOFT });
  if (card.map) france(card.map, 730, 100, 400);
  return canvas;
}
/**
 * card : { title, sub, big, under, map: { w, h, deps, x, y }, rows: [{ left, small, right, rightSmall, bar }], foot, link }
 */
export async function draw(card) {
  await fonts();
  const { canvas, g, measure, say, france } = board(W, H),
    map = card.map,
    room = W - 2 * M - (map ? 420 : 0);
  let y = M + 80;
  say(card.title, M, y, 88, W - 2 * M, { weight: 800 });
  if (card.sub) say(card.sub, M, (y += 58), 38, W - 2 * M, { color: SOFT });
  if (map) france(map, W - M - 400, y + 40, 400);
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
  return canvas;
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
/** Position d'une commune sur la carte simplifiée. */
export const spot = (map, lon, lat) => ({ x: (lon - map.from[0]) * map.scale[0], y: (map.from[1] - lat) * map.scale[1] });
/** Adresse écrite sur l'image : toujours celle du site public, jamais celle d'une installation privée. */
export const address = (page) => `tortachi.github.io/carte-dvf/${page}`;
