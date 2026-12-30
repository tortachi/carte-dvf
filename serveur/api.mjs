// Petit service d'une copie privée : lit les bases SQLite (diagnostics énergétiques, adresses) pour la carte.
// Il ne fait que lire, et ne répond qu'au serveur web de la même installation (serveur/Caddyfile).
import { statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { info, openBase } from '../scripts/bases.mjs';
import { ratings } from '../scripts/lire-dpe.mjs';
import { reverse, search } from '../scripts/lire-adresses.mjs';

const ROUTES = { dpe: ['dpe', ratings], adresse: ['adresses', search], lieu: ['adresses', reverse] };

/** Réponses du service ; « folder » contient les bases. */
export function answers(folder) {
  const open = new Map();
  /** Une base remplacée par une plus récente est rouverte ; l'ancienne se ferme. */
  const base = (name) => {
    const file = join(folder, `${name}.sqlite`),
      held = open.get(name);
    let id;
    try {
      const s = statSync(file);
      id = `${s.ino}-${s.mtimeMs}`;
    } catch {
      return null;
    }
    if (held?.id !== id) {
      const db = openBase(file, true);
      open.set(name, { id, db, date: info(db, 'date') });
      held?.db.close();
    }
    return open.get(name);
  };
  return {
    /** Rend [code HTTP, contenu]. */
    get(url) {
      let u;
      try {
        u = new URL(url, 'http://localhost');
      } catch {
        return [400, { erreur: 'adresse illisible' }];
      }
      const name = u.pathname.replace(/^\/api\//, ''),
        route = Object.hasOwn(ROUTES, name) && ROUTES[name];
      if (!route) return [404, { erreur: 'inconnu' }];
      try {
        const b = base(route[0]);
        if (!b) return [503, { erreur: 'base pas encore prête' }];
        const body = route[1](b.db, Object.fromEntries(u.searchParams));
        return body ? [200, { ...body, copie: b.date }] : [400, { erreur: 'demande incomplète' }];
      } catch (e) {
        console.error(`${new Date().toISOString()} ${name} :`, e); // sans la demande : elle contient l'adresse cherchée
        return [500, { erreur: 'base illisible' }];
      }
    },
    close: () => open.forEach((b) => b.db.close()),
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { get } = answers(process.env.BASES || '/srv/bases');
  const server = createServer((req, res) => {
    const [code, body] = req.method === 'GET' ? get(req.url) : [405, { erreur: 'lecture seule' }];
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(JSON.stringify(body));
  });
  server.listen(+process.env.PORT || 3000, () => console.log('service prêt'));
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => server.close(() => process.exit(0)));
}
