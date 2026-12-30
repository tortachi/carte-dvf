// Carte nationale des sols argileux : un seul gros fichier public (PMTiles), dont on ne lit que les morceaux affichés.
import { copyOf } from './copie.js';

export const CLAY =
  'https://static.data.gouv.fr/resources/carte-des-risques-retrait-gonflement-des-argiles-2026/20260401-081931/argile-2026.pmtiles';

/** Numéro d'une tuile dans le fichier : elles y sont rangées par niveau, le long d'une courbe de Hilbert. */
export function tileId(z, x, y) {
  let id = (4 ** z - 1) / 3;
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const rx = x & s ? 1 : 0,
      ry = y & s ? 1 : 0;
    id += s * s * ((3 * rx) ^ ry);
    if (!ry) {
      if (rx) {
        x = s - 1 - (x & (s - 1));
        y = s - 1 - (y & (s - 1));
      }
      [x, y] = [y, x];
    }
  }
  return id;
}
/** Lit une table des matières : [numéro, nombre de tuiles, taille, position]. */
export function directory(bytes) {
  let at = 0;
  const next = () => {
    let v = 0,
      m = 1,
      b;
    do {
      b = bytes[at++];
      v += (b & 127) * m;
      m *= 128;
    } while (b > 127);
    return v;
  };
  const n = next(),
    list = Array.from({ length: n }, () => [0, 0, 0, 0]);
  let id = 0;
  for (const e of list) e[0] = id += next();
  for (const k of [1, 2]) for (const e of list) e[k] = next();
  list.forEach((e, i) => {
    const v = next();
    e[3] = v ? v - 1 : list[i - 1][3] + list[i - 1][2];
  });
  return list;
}
const inflate = async (buffer) =>
  new Uint8Array(await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
/** Sans délai, une lecture qui ne finit jamais laisserait la couche vide toute la visite : la table des matières n'est lue qu'une fois. */
const limited = (signal) => {
  const limit = AbortSignal.timeout(30000);
  return !signal ? limit : (AbortSignal.any?.([signal, limit]) ?? signal);
};
async function part(start, length, signal) {
  const r = await fetch(copyOf('argile') ? 'data/copie/argile/carte.pmtiles' : CLAY, {
    headers: { Range: `bytes=${start}-${start + length - 1}` },
    signal: limited(signal),
  });
  if (r.status !== 206) {
    await r.body?.cancel(); // sans lecture partielle, le serveur enverrait 122 Mo
    throw new Error(`HTTP ${r.status}`);
  }
  return r.arrayBuffer();
}
let contents = null;
async function open() {
  const head = await part(0, 127),
    v = new DataView(head),
    u = (i) => Number(v.getBigUint64(i, true));
  if (v.getUint8(7) !== 3) throw new Error('format inconnu');
  const root = directory(await inflate(await part(u(8), u(16)))),
    leaves = u(40);
  // Les tables secondaires tiennent en 36 ko : autant les lire d'un coup.
  const all = root.some((e) => !e[1]) ? await part(leaves, u(48)) : null,
    list = [];
  for (const e of root) list.push(...(e[1] ? [e] : directory(await inflate(all.slice(e[3], e[3] + e[2])))));
  return { list, data: u(56) };
}
/** Contenu d'une tuile, ou null là où la carte est vide. */
export async function clayTile(z, x, y, signal) {
  contents ??= open().catch((e) => {
    contents = null;
    throw e;
  });
  const { list, data } = await contents,
    id = tileId(z, x, y);
  let lo = 0,
    hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid][0] <= id) lo = mid + 1;
    else hi = mid;
  }
  const e = list[lo - 1];
  return e && id < e[0] + e[1] ? (await inflate(await part(data + e[3], e[2], signal))).buffer : null;
}
