// Lecture de la base des diagnostics énergétiques d'une copie privée. Mêmes noms de champs que l'ADEME.
import { cellsIn } from './bases.mjs';

const meters = (x, y, lon, lat) => {
  const k = Math.PI / 180,
    dx = (lon - x) * k * Math.cos(((lat + y) / 2) * k),
    dy = (lat - y) * k;
  return Math.hypot(dx, dy) * 6371008.8;
};
const numbers = (s, n) => {
  const l = String(s ?? '').split(',').map(Number); // prettier-ignore
  return l.length === n && l.every(Number.isFinite) && s !== '' ? l : null;
};
/** Diagnostics dans un cadre (« cadre=o,s,e,n ») ou autour d'un point (« autour=lon,lat,mètres »), les plus récents d'abord. */
export function ratings(db, { cadre, autour, limite }) {
  const max = Math.min(Math.max(Math.trunc(limite) || 500, 1), 1500),
    p = numbers(autour, 3);
  let box = numbers(cadre, 4);
  if (p) {
    if (!(p[2] > 0 && p[2] <= 2000) || Math.abs(p[1]) > 80) return null;
    const dy = p[2] / 111000,
      dx = dy / Math.cos((p[1] * Math.PI) / 180);
    box = [p[0] - dx, p[1] - dy, p[0] + dx, p[1] + dy];
  }
  // Au-delà d'un demi-degré, la carte ne montre pas les diagnostics un par un.
  // Hors du globe, le parcours des cases ne finirait jamais.
  if (!box || Math.max(...box.map(Math.abs)) > 181 || box[2] < box[0] || box[3] < box[1] || box[2] - box[0] > 0.5 || box[3] - box[1] > 0.5)
    return null;
  const q = db.prepare(
    'SELECT * FROM dpe WHERE cell BETWEEN ? AND ? AND lon BETWEEN ? AND ? AND lat BETWEEN ? AND ? AND dpe IS NOT NULL ORDER BY day DESC, no LIMIT ?',
  );
  let rows = [],
    total = 0;
  const count = db.prepare('SELECT count(*) n FROM dpe WHERE cell BETWEEN ? AND ? AND lon BETWEEN ? AND ? AND lat BETWEEN ? AND ?');
  for (const c of cellsIn(box)) {
    const l = q.all(...c, box[0], box[2], box[1], box[3], p ? 1e6 : max).filter((r) => !p || meters(p[0], p[1], r.lon, r.lat) <= p[2]);
    total += p ? l.length : count.get(...c, box[0], box[2], box[1], box[3]).n;
    for (const r of l) rows.push(r);
  }
  rows = rows.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.no < b.no ? -1 : 1)).slice(0, max);
  return {
    total,
    results: rows.map((r) => ({
      etiquette_dpe: r.dpe,
      etiquette_ges: r.ges,
      surface_habitable_logement: r.m2,
      type_batiment: r.type,
      periode_construction: r.built,
      date_etablissement_dpe: r.day,
      adresse_ban: r.address,
      cout_total_5_usages: r.cost,
      _geopoint: `${r.lat},${r.lon}`,
    })),
  };
}
