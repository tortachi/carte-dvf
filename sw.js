// Garde sur l'appareil les fichiers du site et les dernières pages lues, pour qu'il s'ouvre même sans réseau.
// Les fichiers du programme portent la version dans leur adresse : ils ne changent jamais et sont lus sur l'appareil.
// Pages et données sont toujours demandées au réseau d'abord ; la copie ne sert que s'il ne répond pas, ou pas assez vite.
const VERSION = 'dev', // remplacé à la publication (scripts/version.mjs)
  SHELL = `programme-${VERSION}`,
  READ = 'lectures',
  LAST = 150, // lectures gardées
  PATIENCE = 5000; // réseau muet, dans un train par exemple : au-delà, la copie sert

addEventListener('install', () => skipWaiting());
addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      // Les caches d'un même domaine sont partagés avec d'autres sites : on ne touche qu'aux nôtres.
      for (const k of await caches.keys()) if (k.startsWith('programme-') && k !== SHELL) await caches.delete(k);
      await clients.claim();
    })(),
  ),
);
/** À la première visite, la page envoie la liste des fichiers qu'elle vient de lire. */
addEventListener('message', (e) => {
  const urls = (e.data?.keep || []).filter((u) => new URL(u).origin === location.origin);
  e.waitUntil(
    (async () => {
      for (const u of urls) {
        const c = await caches.open(isProgram(new URL(u)) ? SHELL : READ);
        if (!(await c.match(u))) await c.add(u).catch(() => {});
      }
    })(),
  );
});
const isProgram = (u) => u.searchParams.get('v') === VERSION || /\/(fonts|icons|fond)\//.test(u.pathname);

async function fromDevice(request) {
  const c = await caches.open(SHELL),
    kept = await c.match(request);
  if (kept) return kept;
  const r = await fetch(request);
  if (r.ok) await c.put(request, r.clone()).catch(() => {}); // appareil plein : on s'en passe
  return r;
}
let mute = false; // le réseau n'a pas répondu à temps la dernière fois : inutile de patienter à chaque fichier
async function fromNetwork(request, wait) {
  const c = await caches.open(READ),
    copy = () => c.match(request, { ignoreVary: true }),
    net = fetch(request).then((r) => ((mute = false), r));
  // Même arrivée après la copie, la réponse est gardée pour la fois suivante.
  wait(net.then((r) => r.ok && keep(c, request, r.clone())).catch(() => {}));
  let timer;
  const late = new Promise((ok) => (timer = setTimeout(ok, mute ? 300 : PATIENCE)));
  try {
    const r = await Promise.race([net, late.then(async () => ((mute = true), (await copy()) ?? net))]);
    return r.status >= 500 ? ((await copy()) ?? r) : r; // site en panne : la copie vaut mieux qu'une erreur
  } catch (e) {
    const kept = await copy();
    if (kept) return kept;
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
async function keep(c, request, r) {
  try {
    await c.delete(request); // remis en fin de liste : les plus anciennes lectures partent d'abord
    await c.put(request, r);
    const all = await c.keys();
    for (const k of all.slice(0, Math.max(0, all.length - LAST))) await c.delete(k);
  } catch {
    // appareil plein : on s'en passe
  }
}
addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  // Copie privée : ni les morceaux de gros fichiers, ni les adresses tapées ne se gardent sur l'appareil.
  if (
    e.request.headers.has('range') ||
    u.pathname.includes('/api/') ||
    e.request.method !== 'GET' ||
    u.origin !== location.origin ||
    !u.href.startsWith(registration.scope)
  )
    return;
  e.respondWith(isProgram(u) ? fromDevice(e.request) : fromNetwork(e.request, (p) => e.waitUntil(p)));
});
