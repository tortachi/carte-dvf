// Climat d'une commune, d'après la station de mesure la plus comparable.
import { distance } from '../js/base.js';

const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
/** Une station ne compte que si chaque mois de l'année a été mesuré au moins huit fois en dix ans. */
const full = (months) => months.every((m) => m.length >= 8);
/** 100 m de dénivelé comptent comme 10 km : l'altitude change plus vite le climat que la distance. */
const gap = (s, [, lon, lat, alt]) => {
  const km = distance(lon, lat, s.lon, s.lat) / 1000,
    up = Math.abs(s.alt - alt);
  return km > 50 || up > 300 ? Infinity : km + up / 10;
};
/** Stations { lon, lat, alt, v: [pluie, maximales, minimales, jours à 30 °C, jours de gel] par mois } et communes [code, lon, lat, altitude]. */
export function climates(stations, towns) {
  const out = { temp: {}, chaud: {}, gel: {}, pluie: {} };
  const warm = stations
    .filter((s) => [1, 2, 3, 4].every((i) => full(s.v[i])))
    .map((s) => ({
      ...s,
      temp: mean(s.v[1].map((m, i) => (mean(m) + mean(s.v[2][i])) / 2)),
      chaud: s.v[3].reduce((a, m) => a + mean(m), 0),
      gel: s.v[4].reduce((a, m) => a + mean(m), 0),
    }));
  const wet = stations.filter((s) => full(s.v[0])).map((s) => ({ ...s, pluie: s.v[0].reduce((a, m) => a + mean(m), 0) }));
  const best = (list, town) => {
    let b = null,
      d = Infinity;
    for (const s of list) {
      if (Math.abs(s.lat - town[2]) > 0.5) continue;
      const g = gap(s, town);
      if (g < d) {
        d = g;
        b = s;
      }
    }
    return b;
  };
  for (const t of towns) {
    if (!(t[3] > -100)) continue;
    const a = best(warm, t),
      b = best(wet, t);
    if (a) {
      out.temp[t[0]] = +a.temp.toFixed(1);
      out.chaud[t[0]] = Math.round(a.chaud);
      out.gel[t[0]] = Math.round(a.gel);
    }
    if (b) out.pluie[t[0]] = Math.round(b.pluie / 10) * 10;
  }
  return out;
}
