// Copropriétés (Anah) et antennes mobiles (Arcep), rangées par carreaux lus à la demande.
//   data/copro/{x}_{y}.json    carreaux de 0,05° : [[longitude, latitude, adresse, logements, lots, période, année du règlement, syndic, [parcelles]], …]
//   data/mobile/{x}_{y}.json   carreaux de 0,2° : [[opérateur, longitude, latitude, 4 ou 5], …]
// Usage : node scripts/build-immeubles.mjs [copro|mobile]
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tileOf } from '../js/base.js';
import { splitCsv } from './csv.mjs';
import { parcelRef } from '../js/immeuble.js';
import { add, download, harvest, page, rows } from './editions.mjs';

const RNIC = 'https://www.data.gouv.fr/api/1/datasets/r/3ea8e2c3-0038-464a-b17e-cd5c91f65ce2'; // mise à jour quotidienne
const SITES = 'https://data.arcep.fr/mobile/sites/last/';
const out = (k) => fileURLToPath(new URL(`../data/${k}/`, import.meta.url));

/** « DE_1949_A_1960 » et « De 1949 à 1960 » deviennent « 1949 à 1960 » ; inconnue : vide. */
export const period = (s) => { const y = String(s).match(/\d{4}/g); return !y ? '' : y.length > 1 ? `${y[0]} à ${y[1]}` : /^apr/i.test(s) ? `après ${y[0]}` : `avant ${y[0]}`; };
/** Un syndic peut être une personne à son compte (« NOM*PRENOM/ » dans le registre) : seul le nom d'une agence est repris. */
const person = (s) => /[*/]|^(m|mr|mme|mlle|monsieur|madame)\b/i.test(s);
export function coownership(r) {
  const lon = parseFloat(r.longitude), lat = parseFloat(r.latitude), homes = parseInt(r.nombre_lots_habitation, 10) || 0;
  if (!lon || !lat || !homes) return null;
  const refs = [1, 2, 3].map((i) => r[`reference_cadastrale_${i}`]).filter((x) => /^\w{14}$/.test(x || '')).map(parcelRef);
  // Un syndic bénévole est un habitant : son nom n'est jamais repris.
  const manager = r.type_syndic === 'professionnel' ? (person(r.raison_sociale_representant_legal) ? 'professionnel' : r.raison_sociale_representant_legal.trim().slice(0, 60) || 'professionnel') : r.type_syndic ? 'bénévole' : '';
  return [+lon.toFixed(5), +lat.toFixed(5), (r.numero_voie_adresse || r.adresse_reference || '').slice(0, 80), homes, parseInt(r.nombre_total_lots, 10) || 0, period(r.periode_construction), parseInt(r.date_reglement_copropriete, 10) || 0, manager, refs];
}
const SOURCES = {
  async copro(dir) {
    const file = process.env.RNIC_CSV || join(dir, 'rnic.csv'), tiles = new Map(), clients = new Map(); let n = 0;
    if (!process.env.RNIC_CSV) await download(RNIC, file);
    await rows(file, splitCsv, ['longitude', 'latitude', 'numero_voie_adresse', 'type_syndic', 'raison_sociale_representant_legal', 'nombre_lots_habitation', 'nombre_total_lots', 'periode_construction', 'date_reglement_copropriete', 'reference_cadastrale_1'], (r) => {
      const c = coownership(r); if (c) { n++; clients.set(c[7], (clients.get(c[7]) || 0) + 1); add(tiles, tileOf(c[0] * 8, c[1] * 8), c); }
    });
    // Un nom qui gère moins de dix copropriétés peut être celui d'une personne.
    for (const l of tiles.values()) for (const c of l) if (c[7] && c[7] !== 'bénévole' && clients.get(c[7]) < 10) c[7] = 'professionnel';
    if (n < 400000) throw new Error(`${n} copropriétés seulement`);
    return tiles;
  },
  async mobile(dir) {
    const html = await (await page(SITES)).text(), files = [...new Set([...html.matchAll(/href="([\w-]+_sites_(?:Metropole|Outremer)\.csv)"/g)].map((m) => m[1]))], tiles = new Map(); let n = 0;
    if (files.length < 2) throw new Error('fichiers de sites introuvables');
    for (const f of files) {
      const file = join(dir, f); await download(SITES + f, file);
      await rows(file, (l) => l.split(';'), ['nom_op', 'latitude', 'longitude', 'site_4g', 'site_5g'], (r) => {
        const lon = parseFloat(r.longitude.replace(',', '.')), lat = parseFloat(r.latitude.replace(',', '.'));
        if (!lon || !lat || (r.site_4g !== '1' && r.site_5g !== '1')) return;
        n++; add(tiles, tileOf(lon, lat), [r.nom_op, +lon.toFixed(5), +lat.toFixed(5), r.site_5g === '1' ? 5 : 4]);
      });
    }
    if (n < 80000) throw new Error(`${n} antennes seulement`);
    return tiles;
  },
};

if (process.argv[1] === fileURLToPath(import.meta.url)) await harvest(SOURCES, process.argv.slice(2), out);
