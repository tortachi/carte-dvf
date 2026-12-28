const IGN = 'https://data.geopf.fr';
export const WMTS_ORTHO = `${IGN}/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg`;
export const TILES = (layer) => `${IGN}/tms/1.0.0/${layer}/{z}/{x}/{y}.pbf`;

let source;
const PATIENCE = 8000; // au-delà, les ventes s'affichent sur un fond uni
/** Plan IGN gris ; en mode sombre, la clarté de chaque couleur est inversée. S'il tarde, rend un fond uni et appelle « late » à son arrivée. */
export async function basemap(dark, late) {
  source ??= fetch(`${IGN}/annexes/ressources/vectorTiles/styles/PLAN.IGN/gris.json`).then((r) => {
    if (!r.ok) throw new Error(`Fond IGN : ${r.status}`);
    return r.json();
  });
  const asked = source;
  let style, timer, slow;
  try {
    const wait = new Promise((ok, no) => {
      timer = setTimeout(() => no((slow = new Error('Fond IGN : trop lent'))), PATIENCE);
    });
    style = structuredClone(await Promise.race([asked, wait]));
    clearTimeout(timer);
  } catch (e) {
    clearTimeout(timer);
    if (slow)
      asked.then(late, () => {
        source = undefined;
      });
    else source = undefined;
    console.warn(e);
    return {
      version: 8,
      sources: {},
      layers: [{ id: 'bg', type: 'background', paint: { 'background-color': dark ? '#10162a' : '#f3f5f9' } }],
      glyphs: `${IGN}/annexes/ressources/vectorTiles/fonts/{fontstack}/{range}.pbf`,
    };
  }
  for (const s of Object.values(style.sources)) {
    delete s.url;
    s.minzoom = 0;
    s.maxzoom = 18;
    s.attribution = '© <a href="https://geoservices.ign.fr" target="_blank" rel="noopener">IGN</a>';
  }
  style.layers.unshift({ id: 'bg', type: 'background', paint: { 'background-color': dark ? '#10162a' : '#ffffff' } });
  if (dark)
    for (const l of style.layers)
      if (l.id !== 'bg' && l.paint) for (const k of Object.keys(l.paint)) if (k.endsWith('color')) l.paint[k] = night(l.paint[k]);
  return style;
}

function night(v) {
  if (Array.isArray(v)) return v.map(night);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, night(x)]));
  if (typeof v !== 'string') return v;
  let c = v.match(/^#([\da-f]{3}|[\da-f]{6})$/i),
    a = 1;
  if (c) {
    const x = c[1].length === 3 ? [...c[1]].map((d) => d + d).join('') : c[1];
    c = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16));
  } else if ((c = v.match(/^rgba?\(([^)]+)\)$/i))) {
    const p = c[1].split(',').map(Number);
    a = p[3] ?? 1;
    c = p.slice(0, 3);
  } else if (/^white$/i.test(v)) c = [255, 255, 255];
  else if (/^black$/i.test(v)) c = [0, 0, 0];
  else return v;
  const t = 1 - (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255; // 0 = blanc d'origine
  const mix = [
    [16, 22, 42],
    [196, 205, 228],
  ];
  return `rgba(${[0, 1, 2].map((i) => Math.round(mix[0][i] + (mix[1][i] - mix[0][i]) * Math.min(1, t * 1.05))).join(',')},${a})`;
}
