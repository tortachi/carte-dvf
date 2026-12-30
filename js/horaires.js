// Trajets en transports en commun : le matin d'un jour ordinaire, jusqu'au lieu de travail. Calculs seulement, sans page ni réseau.
// Le fichier vient de scripts/build-transports.mjs. La recherche part de l'arrivée et remonte le temps :
// pour chaque arrêt, l'heure la plus tardive à laquelle on peut encore y être.
export const ARRIVE = [510, 540], // on arrive au travail entre 8 h 30 et 9 h
  BOARD = 3, // minutes d'avance pour monter, à chaque fois
  WALK = 15, // marche la plus longue à l'arrivée
  HOME = 25, // et au départ : la gare d'une petite ville est souvent loin de sa mairie
  CHANGE = 450; // mètres entre deux arrêts d'une correspondance
const PACE = 58, // mètres à vol d'oiseau par minute : 4,5 km/h, avec les détours
  LAT = 111320,
  CELL = 0.01; // degrés : case de la grille qui range les arrêts

export const minutes = (m) => Math.round(m / PACE);
/** Suite d'écarts → suite de valeurs. */
export const sums = (l) => {
  let n = 0;
  return l.map((x) => (n += x));
};

/** Prépare un fichier d'horaires : arrêts, tronçons du plus tardif au plus matinal, marches entre arrêts voisins. */
export function open(file) {
  const xy = file.stops,
    n = xy.length / 2,
    lat = new Float64Array(n),
    lon = new Float64Array(n),
    grid = new Map();
  for (let i = 0, a = 0, b = 0; i < n; i++) {
    a += xy[2 * i];
    b += xy[2 * i + 1];
    lat[i] = a / 1e4;
    lon[i] = b / 1e4;
    const k = `${Math.floor(lat[i] / CELL)},${Math.floor(lon[i] / CELL)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  const near = ([x, y], max) => {
    const kx = LAT * Math.cos((y * Math.PI) / 180),
      out = [],
      di = Math.ceil(max / LAT / CELL),
      dj = Math.ceil(max / kx / CELL),
      ci = Math.floor(y / CELL),
      cj = Math.floor(x / CELL);
    for (let i = ci - di; i <= ci + di; i++)
      for (let j = cj - dj; j <= cj + dj; j++)
        for (const s of grid.get(`${i},${j}`) ?? []) {
          const d = Math.hypot((lon[s] - x) * kx, (lat[s] - y) * LAT);
          if (d <= max) out.push([s, minutes(d)]);
        }
    return out;
  };
  let count = 0;
  for (const [, stops, , starts] of file.trips) count += (stops.length - 1) * starts.length;
  const raw = { dep: new Int16Array(count), arr: new Int16Array(count), from: new Int32Array(count), to: new Int32Array(count), trip: new Int32Array(count) }, // prettier-ignore
    line = [];
  let c = 0;
  for (const [l, stops, times, starts] of file.trips) {
    const at = sums(stops),
      t = sums(times);
    for (const s of sums(starts)) {
      for (let i = 1; i < at.length; i++, c++) {
        raw.dep[c] = s + t[i - 1];
        raw.arr[c] = s + t[i];
        raw.from[c] = at[i - 1];
        raw.to[c] = at[i];
        raw.trip[c] = line.length;
      }
      line.push(l);
    }
  }
  // Du départ le plus tardif au plus matinal ; à égalité, la fin d'un parcours avant son début.
  const order = Uint32Array.from({ length: count }, (_, i) => i).sort((a, b) => raw.dep[b] - raw.dep[a] || b - a),
    links = Object.fromEntries(Object.entries(raw).map(([k, l]) => [k, l.map((_, i) => l[order[i]])]));
  const walks = Array.from({ length: n }, (_, s) => near([lon[s], lat[s]], CHANGE).filter(([o]) => o !== s));
  return { name: file.nom, day: file.jour, halls: file.mairies ?? {}, lines: file.lines, line, links, count, walks, near, stops: n };
}

/** Une recherche : arriver à « target » au plus tard. « ends » : arrêts proches du travail, avec leur marche. */
function search(net, ends, target) {
  const { dep, arr, from, to, trip } = net.links,
    late = new Int16Array(net.stops).fill(-1),
    board = new Int32Array(net.stops).fill(-1), // tronçon où l'on monte
    foot = new Int32Array(net.stops).fill(-1), // arrêt voisin où l'on marche d'abord
    exit = new Int32Array(net.line.length).fill(-1); // tronçon au bout duquel on descend
  for (const [s, w] of ends) late[s] = target - w;
  for (let c = 0; c < net.count; c++) {
    if (exit[trip[c]] < 0) {
      if (arr[c] > late[to[c]]) continue;
      exit[trip[c]] = c;
    }
    const s = from[c],
      v = dep[c] - BOARD;
    if (v <= late[s]) continue;
    late[s] = v;
    board[s] = c;
    foot[s] = -1;
    for (const [o, w] of net.walks[s])
      if (v - w > late[o]) {
        late[o] = v - w;
        foot[o] = s;
        board[o] = -1;
      }
  }
  return { late, board, foot, exit };
}
/** Lignes prises depuis un arrêt, et heure d'arrivée au travail. */
function route(net, { board, foot, exit }, s, walkTo) {
  const lines = [];
  for (let i = 0; i < 12; i++) {
    if (foot[s] >= 0) s = foot[s];
    const c = board[s];
    if (c < 0) return null;
    const t = net.links.trip[c],
      out = exit[t],
      name = net.lines[net.line[t]];
    if (lines.at(-1) !== name) lines.push(name);
    s = net.links.to[out];
    // Descendu : on est arrivé si aucun autre départ n'est prévu d'ici.
    if (board[s] < 0 && foot[s] < 0) return { lines, end: net.links.arr[out] + walkTo.get(s) };
  }
  return null;
}
/**
 * Meilleur trajet du matin de chaque point jusqu'au travail : [{ min, leave, lines }] ou null au-delà de « max » minutes.
 * « leave » : heure de départ, en minutes depuis minuit ; aucune ligne quand on y va à pied.
 */
export function commutes(net, work, points, max) {
  const ends = net.near(work, WALK * PACE),
    walkTo = new Map(ends),
    starts = points.map((p) => net.near(p, HOME * PACE)),
    best = points.map((p) => {
      const kx = LAT * Math.cos((p[1] * Math.PI) / 180),
        w = minutes(Math.hypot((p[0] - work[0]) * kx, (p[1] - work[1]) * LAT));
      return w <= Math.min(max, WALK * 2) ? { min: w, leave: ARRIVE[1] - w, lines: [] } : null;
    });
  for (let target = ARRIVE[1]; ends.length && target >= ARRIVE[0]; target -= 5) {
    const run = search(net, ends, target);
    starts.forEach((l, i) => {
      let top = -1,
        at = -1;
      for (const [s, w] of l)
        if (run.board[s] >= 0 || run.foot[s] >= 0)
          if (run.late[s] - w > top) {
            top = run.late[s] - w;
            at = s;
          }
      if (at < 0 || target - top >= Math.min(max + 6, best[i]?.min + 6 || Infinity)) return;
      const way = route(net, run, at, walkTo);
      if (!way) return;
      const min = way.end - top;
      if (min <= max && min < (best[i]?.min ?? Infinity)) best[i] = { min, leave: top, lines: way.lines };
    });
  }
  return best;
}
