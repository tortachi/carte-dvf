// Eau du robinet par commune, d'après le contrôle sanitaire du ministère de la Santé. Appelé par scripts/build-communes.mjs.
import { splitCsv } from './csv.mjs';

/** Analyses retenues, par code du ministère, et décimales gardées. */
const TESTS = { NO3: ['nitr', 1], PESTOT: ['pest', 3], SPFAS: ['pfas', 3], TH: ['dur', 1] };
/** Dureté impossible, en degrés français : une virgule oubliée à la saisie (2367 pour 23,67). */
const TOO_HARD = 150;
const WANTED = new RegExp(`,"(?:${Object.keys(TESTS).join('|')})",`);

/** Lit des lignes CSV ; une colonne attendue mais absente arrête tout. « keep » écarte une ligne avant de la découper. */
async function read(lines, need, each, keep = () => true) {
  let at = null;
  for await (const line of lines) {
    if (at && !keep(line)) continue;
    const c = splitCsv(line.replace(/^\uFEFF/, ''));
    if (at) each(at.map((i) => c[i]));
    else {
      at = need.map((k) => c.indexOf(k));
      if (at.includes(-1)) throw new Error(`colonne ${need[at.indexOf(-1)]} absente`);
    }
  }
}

/**
 * « open(nom) » donne les lignes d'une table : PLV (prélèvements), RESULT (analyses), COM_UDI (réseaux de chaque commune).
 * eau : part des contrôles conformes ; nitr, pest, pfas, dur : moyenne des analyses de l'année. Sous le seuil de mesure, une valeur vaut 0.
 */
export async function water(open) {
  const nets = new Map(),
    places = new Map(),
    fresh = () => ({ n: 0, ok: 0, ...Object.fromEntries(Object.keys(TESTS).map((k) => [k, [0, 0]])) });
  await read(open('PLV'), ['cdreseau', 'referenceprel', 'plvconformitebacterio', 'plvconformitechimique'], ([net, ref, bac, chi]) => {
    const s = nets.get(net) ?? nets.set(net, fresh()).get(net);
    s.n++;
    if (bac !== 'N' && chi !== 'N') s.ok++;
    // Un prélèvement à la sortie d'une usine compte pour chaque réseau qu'elle alimente.
    const l = places.get(ref);
    if (!l) places.set(ref, [s]);
    else if (!l.includes(s)) l.push(s);
  });
  await read(
    open('RESULT'),
    ['referenceprel', 'cdparametresiseeaux', 'valtraduite'],
    ([ref, test, value]) => {
      const v = parseFloat(value);
      if (TESTS[test] && v >= 0 && !(test === 'TH' && v > TOO_HARD))
        for (const s of places.get(ref) ?? []) {
          s[test][0] += v;
          s[test][1]++;
        }
    },
    (line) => WANTED.test(line),
  );
  const towns = {},
    seen = new Set();
  await read(open('COM_UDI'), ['inseecommune', 'cdreseau'], ([c, net]) => {
    const s = nets.get(net);
    if (!s || seen.has(c + net)) return;
    seen.add(c + net);
    const o = (towns[c] ??= fresh());
    o.n += s.n;
    o.ok += s.ok;
    for (const k of Object.keys(TESTS)) for (const i of [0, 1]) o[k][i] += s[k][i];
  });
  const out = { eau: {}, ...Object.fromEntries(Object.values(TESTS).map(([k]) => [k, {}])) };
  for (const [c, o] of Object.entries(towns)) {
    if (o.n >= 5) out.eau[c] = +((o.ok / o.n) * 100).toFixed(1);
    for (const [test, [k, digits]] of Object.entries(TESTS)) {
      const [sum, n] = o[test];
      // Des traces infimes ne deviennent pas zéro, qui veut dire « non détectés ».
      if (n) out[k][c] = +(sum && Math.max(sum / n, 10 ** -digits)).toFixed(digits);
    }
  }
  return out;
}
