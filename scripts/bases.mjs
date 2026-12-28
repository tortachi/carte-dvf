// Outils communs aux bases de données d'une copie privée (docs/serveur.md) : SQLite, inclus dans Node.
import { copyFile, rename, rm } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';

/** Case de 0,005° (environ 500 m) : les lignes d'une même case sont rangées côte à côte sur le disque. */
export const cellOf = (lon, lat) => (Math.floor(lon * 200) + 36000) * 100000 + Math.floor(lat * 200) + 18000;
/** Intervalles de cases couvrant un cadre [ouest, sud, est, nord], une colonne à la fois. */
export function cellsIn([w, s, e, n]) {
  const out = [];
  for (let x = Math.floor(w * 200); x <= Math.floor(e * 200); x++) out.push([cellOf(x / 200 + 0.001, s), cellOf(x / 200 + 0.001, n)]);
  return out;
}
export function openBase(file, readOnly = false) {
  const db = new DatabaseSync(file, { readOnly });
  db.exec('PRAGMA cache_size = -131072');
  if (!readOnly) db.exec('PRAGMA synchronous = NORMAL; CREATE TABLE IF NOT EXISTS info (k TEXT PRIMARY KEY, v TEXT)');
  return db;
}
export const info = (db, k) => db.prepare('SELECT v FROM info WHERE k = ?').get(k)?.v ?? null;
export const note = (db, k, v) => db.prepare('INSERT OR REPLACE INTO info VALUES (?, ?)').run(k, String(v));
/** Travaille sur une copie de la base, qui ne remplace l'ancienne qu'une fois complète : le service ne s'arrête jamais. */
export async function replaceBase(file, start, fn) {
  const next = `${file}.partiel`;
  await rm(next, { force: true });
  if (start) await copyFile(start, next);
  const db = openBase(next);
  try {
    await fn(db);
  } finally {
    db.close();
  }
  await rename(next, file);
}
