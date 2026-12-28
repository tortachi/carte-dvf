import { histogram, trend, classOf } from './core.js';

export const $ = (id) => document.getElementById(id);

/** Crée un élément ; tout texte passe par textContent, jamais par innerHTML. */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  setAttrs(el, attrs);
  el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}
export function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  setAttrs(el, attrs);
  el.append(...kids);
  return el;
}
function setAttrs(el, attrs) {
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
}

const int = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const dec = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
// La police n'a pas d'espace fine insécable lisible : on emploie l'insécable normale.
export const n0 = (x) => int.format(x).replace(/\u202f/g, '\u00a0');
export const eur = (x) => `${n0(x)} €`;
export const eurm2 = (x) => `${x < 100 ? dec.format(x) : n0(x)} €/m²`;
export const m2 = (x) => `${n0(x)} m²`;
export const pct = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${dec.format(Math.abs(x * 100))} %`;
export const day = (d) =>
  new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ');
export const plural = (n, one, many = one + 's') => `${n0(n)} ${n > 1 ? many : one}`;

export function tip(x, y, strong, ...lines) {
  const t = $('tip');
  t.replaceChildren(h('b', {}, strong), ...lines.filter(Boolean).map((l) => h('div', {}, l)));
  t.hidden = false;
  const r = t.getBoundingClientRect();
  t.style.left = Math.max(6, Math.min(x + 14, innerWidth - r.width - 6)) + 'px';
  t.style.top = (y - r.height - 12 < 6 ? y + 18 : y - r.height - 12) + 'px';
}
export const untip = () => {
  $('tip').hidden = true;
};

const W = 360;

/** Repère de survol et de focus clavier commun aux graphiques. */
function hits(svg, n, slot, height, x0, show) {
  for (let i = 0; i < n; i++) {
    const r = s('rect', { class: 'hit', x: x0 + i * slot, y: 0, width: slot, height, tabindex: -1 });
    r.addEventListener('pointermove', (e) => show(i, e.clientX, e.clientY));
    r.addEventListener('pointerleave', () => show(-1));
    svg.append(r);
  }
  let k = -1;
  svg.setAttribute('tabindex', 0);
  svg.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    k = Math.max(0, Math.min(n - 1, k + (e.key === 'ArrowRight' ? 1 : -1)));
    const b = svg.getBoundingClientRect();
    show(k, b.left + ((x0 + (k + 0.5) * slot) / W) * b.width, b.top + 30);
  });
  svg.addEventListener('blur', () => show(-1));
}

const roundTop = (x, y, w, hh, r = 3) => {
  r = Math.min(r, hh, w / 2);
  return `M${x} ${y + hh}V${y + r}q0-${r} ${r}-${r}h${w - 2 * r}q${r} 0 ${r} ${r}V${y + hh}z`;
};

/** Histogramme des prix au m², aux couleurs de la carte, avec deux poignées pour filtrer. */
export function priceScale(values, breaks, range, onRange) {
  const hist = histogram(values);
  if (!hist) return null;
  const H = 92,
    n = hist.counts.length,
    slot = W / n,
    max = Math.max(...hist.counts);
  const svg = s('svg', {
    viewBox: `0 0 ${W} ${H + 18}`,
    role: 'img',
    'aria-label': `Répartition des ventes entre ${eurm2(hist.lo)} et ${eurm2(hist.hi)}`,
  });
  const bars = hist.counts.map((c, i) => {
    const hh = c ? Math.max(2, (c / max) * (H - 4)) : 0;
    const mid = hist.lo + (i + 0.5) * hist.step;
    const p = s('path', { d: hh ? roundTop(i * slot + 1, H - hh, slot - 2, hh) : '', fill: `var(--r${classOf(mid, breaks)})` });
    svg.append(p);
    return p;
  });
  svg.append(s('line', { x1: 0, x2: W, y1: H, y2: H, stroke: 'var(--line)' }));
  [0, 0.5, 1].forEach((q) =>
    svg.append(s('text', { x: q * W, y: H + 15, 'text-anchor': ['start', 'middle', 'end'][q * 2] }, n0(hist.lo + q * (hist.hi - hist.lo)))),
  );
  hits(svg, n, slot, H, 0, (i, x, y) => {
    if (i < 0) return untip();
    const a = hist.lo + i * hist.step;
    const label = i === 0 ? `moins de ${eurm2(a + hist.step)}` : i === n - 1 ? `plus de ${eurm2(a)}` : `${n0(a)} à ${eurm2(a + hist.step)}`;
    tip(x, y, plural(hist.counts[i], 'vente'), label);
  });

  const val = h('div', { class: 'brushval' });
  const mk = (label, v) => h('input', { type: 'range', min: 0, max: n, step: 1, value: v, 'aria-label': label });
  const at = (v, dflt) => (v == null ? dflt : Math.max(0, Math.min(n, Math.round((v - hist.lo) / hist.step))));
  const A = mk('Prix au m² minimum', at(range[0], 0)),
    B = mk('Prix au m² maximum', at(range[1], n));
  const box = h('div', { class: 'brush' }, A, B);
  const read = () => [+A.value === 0 ? null : hist.lo + A.value * hist.step, +B.value === n ? null : hist.lo + B.value * hist.step];
  const paint = () => {
    box.style.setProperty('--a', (A.value / n) * 100 + '%');
    box.style.setProperty('--b', (B.value / n) * 100 + '%');
    A.style.zIndex = +A.value > n / 2 ? 2 : 1;
    B.style.zIndex = 1;
    bars.forEach((b, i) => b.setAttribute('opacity', i >= +A.value && i < +B.value ? 1 : 0.22));
    const [lo, hi] = read();
    val.replaceChildren(
      h(
        'span',
        { class: 'note' },
        lo == null && hi == null
          ? 'Faites glisser les poignées pour filtrer la carte.'
          : `De ${lo == null ? 'zéro' : n0(lo)} à ${hi == null ? 'sans limite' : eurm2(hi)}`,
      ),
      lo == null && hi == null
        ? ''
        : h(
            'button',
            {
              class: 'link',
              type: 'button',
              onclick: () => {
                A.value = 0;
                B.value = n;
                paint();
                onRange([null, null]);
              },
            },
            'Tout afficher',
          ),
    );
  };
  A.addEventListener('input', () => {
    if (+A.value >= +B.value) A.value = +B.value - 1;
    paint();
  });
  B.addEventListener('input', () => {
    if (+B.value <= +A.value) B.value = +A.value + 1;
    paint();
  });
  for (const el of [A, B]) el.addEventListener('change', () => onRange(read()));
  paint();
  return h('div', { class: 'chart' }, svg, box, val);
}

/** Médiane dans le temps, puis volume : deux graphiques, jamais deux axes. */
export function trendCharts(sales) {
  const { unit, points } = trend(sales);
  const known = points.filter((p) => p.med !== null);
  if (known.length < 2) return null;
  const name = (p) => `${p.part}${p.part === 1 ? 'er' : 'e'} ${unit} ${p.year}`;
  const L = 44,
    slot = (W - L - 8) / points.length,
    x = (i) => L + (i + 0.5) * slot;
  const H = 132;
  let lo = Math.min(...known.map((p) => p.med)),
    hi = Math.max(...known.map((p) => p.med));
  const pad = Math.max((hi - lo) * 0.25, hi * 0.04);
  lo = Math.max(0, lo - pad);
  hi += pad;
  const raw = (hi - lo) / 3,
    mag = 10 ** Math.floor(Math.log10(raw)),
    step = [1, 2, 5, 10].map((m) => m * mag).find((v) => v >= raw);
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  const y = (v) => H - 6 - ((v - lo) / (hi - lo)) * (H - 16);
  const line = s('svg', { viewBox: `0 0 ${W} ${H + 18}`, role: 'img', 'aria-label': `Prix médian au m² par ${unit}` });
  for (let v = lo; v <= hi + step / 2; v += step)
    line.append(
      s('line', { x1: L, x2: W, y1: y(v), y2: y(v), stroke: 'var(--line)' }),
      s('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, n0(v)),
    );
  const years = (svg, yy) =>
    points.forEach((p, i) => {
      if (p.part === 1 || i === 0)
        svg.append(s('text', { x: x(i), y: yy, 'text-anchor': i === 0 ? 'start' : 'middle' }, p.part === 1 ? String(p.year) : ''));
    });
  years(line, H + 14);
  let d = '',
    pen = false;
  points.forEach((p, i) => {
    if (p.med === null) pen = false;
    else {
      d += `${pen ? 'L' : 'M'}${x(i)} ${y(p.med)}`;
      pen = true;
    }
  });
  line.append(
    s('path', { d, fill: 'none', stroke: 'var(--r2)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
  );
  const lastI = points.findLastIndex((p) => p.med !== null);
  const cross = s('line', { y1: 0, y2: H, stroke: 'var(--ink-2)', visibility: 'hidden' });
  const dot = s('circle', { r: 4.5, fill: 'var(--r2)', stroke: 'var(--paper)', 'stroke-width': 2, cx: x(lastI), cy: y(points[lastI].med) });
  line.append(cross, dot);

  const V = 54,
    max = Math.max(...points.map((p) => p.n)),
    bw = Math.min(24, slot - 2);
  const vol = s('svg', { viewBox: `0 0 ${W} ${V + 4}`, role: 'img', 'aria-label': `Nombre de ventes par ${unit}` });
  const bars = points.map((p, i) => {
    const hh = (p.n / max) * (V - 6);
    const b = s('path', { d: hh ? roundTop(x(i) - bw / 2, V - hh, bw, hh) : '', fill: 'var(--none)' });
    vol.append(b);
    return b;
  });
  vol.append(
    s('line', { x1: L, x2: W, y1: V, y2: V, stroke: 'var(--line)' }),
    s('text', { x: L - 6, y: 12, 'text-anchor': 'end' }, n0(max)),
    s('text', { x: L - 6, y: V, 'text-anchor': 'end' }, '0'),
  );

  const show = (i, px, py) => {
    const on = i >= 0,
      p = points[on ? i : lastI];
    cross.setAttribute('visibility', on ? 'visible' : 'hidden');
    bars.forEach((b, j) => b.setAttribute('opacity', !on || i === j ? 1 : 0.5));
    if (on) {
      cross.setAttribute('x1', x(i));
      cross.setAttribute('x2', x(i));
    }
    dot.setAttribute('visibility', p.med === null ? 'hidden' : 'visible');
    if (p.med !== null) {
      dot.setAttribute('cx', x(on ? i : lastI));
      dot.setAttribute('cy', y(p.med));
    }
    if (on) tip(px, py, p.med === null ? 'Trop peu de ventes' : eurm2(p.med), name(p), plural(p.n, 'vente'));
    else untip();
  };
  hits(line, points.length, slot, H, L, show);
  hits(vol, points.length, slot, V, L, show);
  return h(
    'div',
    {},
    h('h3', {}, `Prix médian au m² par ${unit}`),
    h('div', { class: 'chart' }, line),
    h('h3', {}, `Nombre de ventes par ${unit}`),
    h('div', { class: 'chart' }, vol),
    h(
      'details',
      {},
      h('summary', {}, 'Voir les chiffres'),
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Période'), h('th', {}, 'Médiane'), h('th', {}, 'Ventes'))),
        h(
          'tbody',
          {},
          points.map((p) => h('tr', {}, h('td', {}, name(p)), h('td', {}, p.med === null ? '' : eurm2(p.med)), h('td', {}, n0(p.n)))),
        ),
      ),
    ),
  );
}
/** Distance lisible : « 350 m », « 2,4 km ». */
export const far = (d) => (d < 1000 ? `${n0(Math.round(d / 10) * 10)}\u00a0m` : `${(d / 1000).toFixed(1).replace('.', ',')}\u00a0km`);
