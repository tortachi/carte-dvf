// Le navigateur n'a jamais besoin des indicateurs de toute la France : on les découpe par département et par thème.
import { EXTRA, PROFILE, THEMES } from '../js/indicators.js';
import { depOf } from '../js/pages.js';

/** Découpe tous les indicateurs en petits fichiers : { nom: contenu }. */
export function slices(indic, page, aoc) {
  const themes = Object.keys(THEMES).filter((k) => k !== 'prix' && k !== 'tend' && indic.has(k)),
    out = {},
    codes = Object.keys(indic.com);
  const fields = [...new Set([...indic.fields, ...['rendement', 'tend'].filter((k) => indic.has(k)), 'page'])],
    short = (v) => (typeof v === 'number' ? +v.toFixed(3) : v);
  const shown = Object.values(PROFILE)
    .flat()
    .filter((k) => indic.has(k) && !(THEMES[k] || EXTRA[k]).solo);
  out.resume = {
    fields,
    years: indic.years,
    fr: Object.fromEntries(shown.map((k) => [k, indic.france(k)])),
    scales: Object.fromEntries(themes.map((k) => [k, indic.scale(k)])),
    dep: Object.fromEntries(
      themes.map((k) => [k, Object.fromEntries(Object.entries(indic.departments(k)).map(([d, v]) => [d, short(v)]))]),
    ),
  };
  for (const k of themes) out[`t-${k}`] = Object.fromEntries(codes.map((c) => [c, short(indic.value(k, c))]).filter(([, v]) => v !== null));
  for (const c of codes) {
    const d = (out[`d-${depOf(c)}`] ??= { fields, com: {}, noms: [], vins: {} });
    d.com[c] = fields.map((k) => (k === 'page' ? (page(c) ? 1 : 0) : short(indic.value(k, c))));
    const wines = aoc?.com[c]?.map((i) => aoc.noms[i]);
    if (wines)
      d.vins[c] = wines.map((n) => {
        const i = d.noms.indexOf(n);
        return i < 0 ? d.noms.push(n) - 1 : i;
      });
  }
  return out;
}
