// Mesure l'estimation du site sur de vraies ventes qu'elle n'a pas vues : chaque vente de la dernière année est estimée avec les seules ventes antérieures.
// Usage : node scripts/mesure.mjs [codes de communes] ; il faut les ventes de leur département et des voisins dans data/ventes (npm run data -- 33).
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { communesIn, median, quantile, tilesIn, unpackSales, usable } from '../js/core.js';
import { estimate } from '../js/estimer.js';

/** Communes jamais utilisées pour régler le calcul. En ajouter ne pose pas de problème ; régler dessus fausserait la mesure. */
const TOWNS =
  '44109 69383 34172 13208 76540 63113 25056 30189 17300 56260 74010 02691 24322 81004 92012 77288 22278 64024 85191 12202 75118 94028 48095 09122';
const DATA = new URL('../data/', import.meta.url),
  EACH = 70; // ventes testées par commune et par type de bien
const read = (code) => {
  const file = new URL(`ventes/${code.slice(0, 2)}/${code}.json.gz`, DATA);
  return existsSync(file) ? unpackSales(JSON.parse(gunzipSync(readFileSync(file)))) : [];
};
const index = (tile) => {
  const file = new URL(`index/${tile}.json`, DATA);
  return existsSync(file) ? JSON.parse(readFileSync(file)) : {};
};
/** Ventes de la commune et de ses voisines à moins de 4 km. */
function around(code) {
  const placed = read(code).filter((s) => s.lon !== null);
  if (!placed.length) return [];
  const [x, y] = ['lon', 'lat'].map((k) => placed.map((s) => s[k]).sort((a, b) => a - b));
  const box = [quantile(x, 0.02) - 0.05, quantile(y, 0.02) - 0.037, quantile(x, 0.98) + 0.05, quantile(y, 0.98) + 0.037];
  const codes = new Set([code, ...communesIn(tilesIn(box).map(index), box).map((c) => c.code)]);
  return [...new Map([...codes].flatMap(read).map((s) => [s.id, s])).values()].filter((s) => s.lon !== null && usable(s));
}

const results = [];
for (const code of process.argv.length > 2 ? process.argv.slice(2) : TOWNS.split(' ')) {
  const sales = around(code);
  if (!sales.length) {
    console.log(`${code} : ventes absentes`);
    continue;
  }
  const start = `${sales.reduce((m, s) => (s.date > m ? s.date : m), '').slice(0, 4)}-01-01`,
    past = sales.filter((s) => s.date < start);
  for (const kind of ['maison', 'appartement']) {
    const same = past.filter((s) => s.kind === kind),
      list = sales.filter((s) => s.com === code && s.kind === kind && s.date >= start && s.area >= 9),
      step = Math.max(1, list.length / EACH);
    for (let i = 0; i < list.length; i += step) {
      const s = list[Math.floor(i)],
        e = estimate(same, { kind, area: s.area, rooms: s.rooms, land: s.land, lon: s.lon, lat: s.lat });
      if (e.ok)
        results.push({ kind, confidence: e.confidence, gap: Math.abs(e.mid / s.price - 1), inside: s.price >= e.low && s.price <= e.high });
    }
  }
}
const line = (name, l) =>
  l.length &&
  console.log(
    `${name} : ${l.length} ventes, écart médian ${(median(l.map((r) => r.gap)) * 100).toFixed(1)} %, ${((l.filter((r) => r.inside).length / l.length) * 100).toFixed(0)} % dans la fourchette`,
  );
line('Toutes', results);
for (const k of ['maison', 'appartement'])
  line(
    k,
    results.filter((r) => r.kind === k),
  );
for (const k of ['bonne', 'moyenne', 'faible'])
  line(
    `Fiabilité ${k}`,
    results.filter((r) => r.confidence === k),
  );
