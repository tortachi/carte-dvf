// Où tape le soleil : position du soleil, relief, bâtiments, façades. Rien ici ne touche à la page ni au réseau.
const RAD = Math.PI / 180,
  LAT = 111320; // mètres par degré de latitude
export const STEP = 10; // minutes entre deux positions du soleil

/* ---------- Le soleil ---------- */
/** Position du soleil à un instant : « az » depuis le nord, dans le sens des aiguilles d'une montre, et « alt » au-dessus de l'horizon, en degrés. */
export function sunAt(ms, lon, lat) {
  const d = ms / 86400000 - 10957.5, // jours depuis le 1er janvier 2000 à midi
    g = (357.529 + 0.98560028 * d) * RAD,
    q = 280.459 + 0.98564736 * d,
    l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD,
    e = 23.439 * RAD,
    ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)),
    dec = Math.asin(Math.sin(e) * Math.sin(l)),
    hour = (280.46062 + 360.98564737 * d + lon) * RAD - ra,
    p = lat * RAD,
    alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(hour)),
    az = Math.atan2(-Math.sin(hour) * Math.cos(dec), Math.sin(dec) * Math.cos(p) - Math.cos(dec) * Math.cos(hour) * Math.sin(p));
  return { az: (az / RAD + 360) % 360, alt: alt / RAD };
}
/** Fuseau horaire d'un point de France. */
export const zoneOf = ([lon, lat]) =>
  lon < -55
    ? 'America/Martinique'
    : lon < -40
      ? 'America/Cayenne'
      : lat < 0 && lon > 50
        ? 'Indian/Reunion'
        : lat < 0
          ? 'Indian/Mayotte'
          : 'Europe/Paris';
/** Instant de l'heure « minutes » d'un jour « AAAA-MM-JJ », à l'heure du lieu. */
export function instant(day, minutes, zone) {
  const noon = Date.parse(`${day}T12:00:00Z`),
    seen = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(noon),
    [h, m] = seen.split(':').map(Number);
  return noon + (minutes - (h * 60 + m)) * 60000;
}
/** Positions du soleil d'un jour, tant qu'il est levé : [{ t: minutes à l'heure du lieu, az, alt }]. */
export function dayOf(day, at) {
  const start = instant(day, 0, zoneOf(at)),
    out = [];
  for (let t = 0; t < 1440; t += STEP) {
    const s = sunAt(start + t * 60000, ...at);
    if (s.alt > 0) out.push({ t, ...s });
  }
  return out;
}

/* ---------- Mètres autour d'un point ---------- */
/** Passe de degrés à mètres (est, nord) autour d'une origine, et inversement. */
export function plane([lon, lat]) {
  const kx = LAT * Math.cos(lat * RAD);
  return { to: ([x, y]) => [(x - lon) * kx, (y - lat) * LAT], from: ([x, y]) => [lon + x / kx, lat + y / LAT] };
}

/* ---------- Relief ---------- */
export const TURN = 36, // directions sondées
  FAR = [
    150, 190, 240, 300, 375, 470, 590, 740, 925, 1155, 1445, 1805, 2255, 2820, 3525, 4405, 5510, 6885, 8605, 10755, 13445, 16805, 21000,
    29000,
  ];
/** Points où lire l'altitude : celui-ci, puis chaque direction, du plus proche au plus lointain. */
export const around = (at) => {
  const { from } = plane(at);
  return [at, ...Array.from({ length: TURN }, (_, i) => FAR.map((d) => from([Math.sin(i * (360 / TURN) * RAD) * d, Math.cos(i * (360 / TURN) * RAD) * d]))).flat()]; // prettier-ignore
};
/** Hauteur de l'horizon par direction, en degrés ; une altitude absente (mer, étranger) ne cache rien. La rondeur de la Terre abaisse le lointain. */
export function skyline(heights) {
  const z = heights[0] > -500 ? heights[0] : 0;
  return Array.from({ length: TURN }, (_, i) =>
    FAR.reduce((top, d, j) => {
      const h = heights[1 + i * FAR.length + j];
      return h > -500 ? Math.max(top, Math.atan2(h - z - (d * d) / 14700000, d) / RAD) : top;
    }, 0),
  );
}
export function horizon(line, az) {
  if (!line) return 0;
  const p = (az / 360) * TURN,
    i = Math.floor(p) % TURN;
  return line[i] + (line[(i + 1) % TURN] - line[i]) * (p - Math.floor(p));
}

/* ---------- Bâtiments ---------- */
const LOW = 4; // hauteur prise pour une construction dont l'IGN ne dit rien
/** Bâtiments de l'IGN en mètres autour d'une origine : anneaux, altitude du pied, hauteur, cercle qui les contient. */
export function blocks(features, origin) {
  const { to } = plane(origin);
  return features.flatMap(({ geometry: g, properties: p }) =>
    (g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : []).map((rings) => {
      const r = rings.map((l) => l.map(to)),
        xs = r[0].map((c) => c[0]),
        ys = r[0].map((c) => c[1]),
        cx = (Math.min(...xs) + Math.max(...xs)) / 2,
        cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      return {
        rings: r,
        foot: p.altitude_minimale_sol > -500 && p.altitude_minimale_sol !== null ? p.altitude_minimale_sol : null,
        tall: p.hauteur > 0 ? p.hauteur : LOW,
        cx,
        cy,
        r: Math.max(...r[0].map(([x, y]) => Math.hypot(x - cx, y - cy))),
      };
    }),
  );
}
const inRing = ([x, y], ring) => {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) on = !on;
  }
  return on;
};
export const inside = (p, b) => Math.hypot(p[0] - b.cx, p[1] - b.cy) <= b.r && inRing(p, b.rings[0]) && !b.rings.slice(1).some((r) => inRing(p, r)); // prettier-ignore
/** Distance où un rayon part de « p » vers (dx, dy) et rencontre un anneau ; Infinity s'il le manque. */
function reach([px, py], dx, dy, rings) {
  let best = Infinity;
  for (const ring of rings)
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1],
        ex = ring[i][0] - ax,
        ey = ring[i][1] - ay,
        det = ex * dy - ey * dx;
      if (Math.abs(det) < 1e-9) continue;
      const wx = ax - px,
        wy = ay - py,
        t = (ex * wy - ey * wx) / det,
        u = (dx * wy - dy * wx) / det;
      if (t > 0.05 && t < best && u >= 0 && u <= 1) best = t;
    }
  return best;
}
/**
 * Le point voit-il le soleil ? « p » : { xy, z: hauteur au-dessus du sol, ground: altitude du sol ou null, normal: direction d'une façade }.
 * Un bâtiment cache le soleil quand son toit dépasse le rayon à l'endroit où il le croise.
 */
export function lit(p, sun, list, line) {
  if (sun.alt <= horizon(line, sun.az)) return false;
  const a = sun.az * RAD,
    dx = Math.sin(a),
    dy = Math.cos(a),
    rise = Math.tan(sun.alt * RAD);
  if (p.normal !== undefined && Math.cos((sun.az - p.normal) * RAD) <= 0.02) return false;
  for (const b of list) {
    const top = b.tall + (b.foot !== null && p.ground !== null ? b.foot - p.ground : 0) - p.z,
      wx = b.cx - p.xy[0],
      wy = b.cy - p.xy[1],
      along = wx * dx + wy * dy;
    if (top <= 0 || along < -b.r || (along - b.r) * rise > top || Math.abs(wx * dy - wy * dx) > b.r) continue;
    if (reach(p.xy, dx, dy, b.rings) * rise < top) return false;
  }
  return true;
}
/** Tranches de soleil d'une journée, en minutes : [[début, fin], …]. */
export function spells(p, day, list, line) {
  const out = [];
  for (const s of day) {
    if (!lit(p, s, list, line)) continue;
    const last = out.at(-1);
    if (last?.[1] === s.t) last[1] = s.t + STEP;
    else out.push([s.t, s.t + STEP]);
  }
  return out;
}
export const total = (l) => l.reduce((n, [a, b]) => n + b - a, 0);

/* ---------- Façades ---------- */
const COMPASS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
export const compass = (az) => COMPASS[Math.round((((az % 360) + 360) % 360) / 45) % 8];
export const FLOOR = 3; // mètres par étage
/** Façades d'un bâtiment, une par direction : le plus long mur libre, vu en son milieu. Un mur mitoyen ne compte pas. */
export function facades(b, list) {
  const ring = b.rings[0],
    turn = ring.slice(1).reduce((n, [x, y], i) => n + ring[i][0] * y - x * ring[i][1], 0) > 0 ? 1 : -1, // sens de l'anneau
    sides = new Map();
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1],
      ex = ring[i][0] - ax,
      ey = ring[i][1] - ay,
      long = Math.hypot(ex, ey);
    if (long < 2) continue;
    const nx = (ey / long) * turn,
      ny = (-ex / long) * turn,
      xy = [ax + ex / 2 + nx * 0.4, ay + ey / 2 + ny * 0.4];
    if (list.some((o) => o !== b && inside(xy, o))) continue;
    const normal = (Math.atan2(nx, ny) / RAD + 360) % 360,
      name = compass(normal),
      had = sides.get(name);
    if (had) had.sum += long;
    if (!had || long > had.long) sides.set(name, { name, normal, xy, long, sum: (had?.sum ?? 0) + (had ? 0 : long) });
  }
  const all = [...sides.values()],
    most = Math.max(0, ...all.map((s) => s.sum));
  return all.filter((s) => s.sum >= Math.max(3, most * 0.2)).sort((a, c) => COMPASS.indexOf(a.name) - COMPASS.indexOf(c.name));
}
/** Le bâtiment qui contient l'origine, sinon le plus proche à moins de « max » mètres. */
export function nearest(list, xy, max = 30) {
  const gap = (b) => Math.min(...b.rings[0].slice(1).map((c, i) => segment(xy, b.rings[0][i], c)));
  const held = list.find((b) => inside(xy, b));
  if (held) return held;
  const near = list.filter((b) => Math.hypot(b.cx - xy[0], b.cy - xy[1]) - b.r <= max).map((b) => [gap(b), b]); // prettier-ignore
  return near.filter(([d]) => d <= max).sort((a, b) => a[0] - b[0])[0]?.[1] ?? null;
}
const segment = ([x, y], [a, b], [c, d]) => {
  const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2 || 1)));
  return Math.hypot(x - a - t * (c - a), y - b - t * (d - b));
};

/* ---------- Ombres au sol ---------- */
/**
 * Contours de l'ombre d'un bâtiment sur un sol plat : le toit décalé, et chaque mur balayé jusqu'à lui.
 * Tous tournent dans le même sens, sauf les cours : remplis ensemble, ils ne se percent pas.
 */
export function shadow(b, sun, max = 700) {
  const long = Math.min(max, b.tall / Math.tan(sun.alt * RAD)),
    a = sun.az * RAD,
    sx = -Math.sin(a) * long,
    sy = -Math.cos(a) * long,
    area = (l) => l.reduce((n, [x, y], i) => n + l[(i + l.length - 1) % l.length][0] * y - x * l[(i + l.length - 1) % l.length][1], 0),
    facing = (l, way) => (area(l) > 0 === way ? l : [...l].reverse());
  const out = b.rings.map((r, i) =>
    facing(
      r.map(([x, y]) => [x + sx, y + sy]),
      i === 0,
    ),
  );
  for (const r of b.rings)
    for (let i = 1; i < r.length; i++) {
      const [p, q] = [r[i - 1], r[i]];
      out.push(facing([p, q, [q[0] + sx, q[1] + sy], [p[0] + sx, p[1] + sy]], true));
    }
  return out;
}

/* ---------- Mots ---------- */
export const clock = (t) => `${Math.floor(t / 60)}\u00a0h${t % 60 ? `\u00a0${String(t % 60).padStart(2, '0')}` : ''}`;
export const length = (n) => (n ? (n < 60 ? `${n}\u00a0min` : clock(n)) : 'aucun soleil');
export const said = (l) => (l.length ? l.map(([a, b]) => `de ${clock(a)} à ${clock(b)}`).join(', ') : 'jamais');
/** Jours proposés : aujourd'hui, puis le 21 de chaque mois ; ceux des changements de saison disent pourquoi. */
export const DAYS = {
  '12-21': 'le plus court',
  '03-21': 'le début du printemps',
  '06-21': 'le plus long',
  '09-21': 'le début de l’automne',
};
export const SEASONS = ['12-21', '03-21', '06-21'];

/** Lit « #c=lat,lon,zoom&j=12-21&t=840&v=journee&p=lat,lon ». */
export function readView(hash) {
  const p = new URLSearchParams(hash.replace(/^#/, '')),
    nums = (k) => (p.get(k) ?? '').split(',').map(Number),
    good = ([lat, lon]) => Math.abs(lat) <= 85 && Math.abs(lon) <= 180,
    [c, spot] = [nums('c'), nums('p')],
    t = Number(p.get('t'));
  return {
    at: good(c) && c[2] > 0 && c[2] < 21 ? { center: [c[1], c[0]], zoom: c[2] } : null,
    day: /^(0\d|1[0-2])-21$/.test(p.get('j') ?? '') ? p.get('j') : '',
    time: t >= 300 && t <= 1320 ? Math.round(t / STEP) * STEP : null,
    whole: p.get('v') === 'journee',
    spot: spot.length === 2 && good(spot) ? [spot[1], spot[0]] : null,
  };
}
export const writeView = ({ lat, lng }, zoom, { day, time, whole, spot }) =>
  `#c=${lat.toFixed(5)},${lng.toFixed(5)},${zoom.toFixed(1)}${day ? `&j=${day}` : ''}&t=${time}${whole ? '&v=journee' : ''}${spot ? `&p=${spot[1].toFixed(5)},${spot[0].toFixed(5)}` : ''}`;
