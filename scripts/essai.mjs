// Ouvre un site assemblé dans Chrome et vérifie que chaque écran s'affiche, sans erreur de script.
// Usage : node scripts/essai.mjs [dossier] [latitude,longitude d'une ville présente dans les données]
// Sans dépendance : Chrome est piloté par son protocole de débogage. CHROME donne son chemin s'il n'est pas trouvé.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

const [dir = '.', at = '44.84,-0.575'] = process.argv.slice(2);
const CHROME =
  process.env.CHROME ||
  [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync);
if (!CHROME) throw new Error('Chrome introuvable : indiquez son chemin dans CHROME');
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
const server = createServer(async (q, r) => {
  let path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (path.endsWith('/')) path += 'index.html';
  try {
    const body = await readFile(join(dir, path));
    r.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body);
  } catch {
    r.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}/`;

const dep = (await readdir(join(dir, 'prix'), { withFileTypes: true })).filter((d) => d.isDirectory())[0].name;
const town = (await readdir(join(dir, 'prix', dep))).find((f) => /-\w{5}\.html$/.test(f));
const text = (sel, re) => `${re}.test(document.querySelector('${sel}')?.innerText || '')`;
const SCREENS = [
  ['carte de France', '', `document.querySelectorAll('#view table tbody tr').length > 0 && ${text('#view', '/€/')}`],
  ['ventes d’une ville', `#c=${at},14`, `${text('#view', '/Prix médian/')} && !!document.querySelector('#view .hero')`],
  ['estimation', `#c=${at},14&o=estimer`, "!!document.querySelector('.est input')"],
  ['préparer un achat', 'acheter/', "document.querySelectorAll('#pret-form input').length > 2 && " + text('#pret', '/€/')],
  ['liste des communes', `prix/${dep}/`, "!!document.querySelector('.tools input') && document.querySelectorAll('tbody tr').length > 0"],
  ['page de commune', `prix/${dep}/${town}`, text('.hero', '/€/')],
];

const profile = await mkdtemp(join(tmpdir(), 'essai-'));
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--no-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--window-size=1280,850',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
let failed = 0;
try {
  const url = await new Promise((ok, ko) => {
    let log = '';
    const late = setTimeout(() => ko(new Error(`Chrome ne démarre pas : ${log.slice(-300)}`)), 30000);
    chrome.on('error', ko);
    chrome.stderr.on('data', (d) => {
      log += d;
      const m = log.match(/ws:\/\/\S+/);
      if (m) {
        clearTimeout(late);
        ok(m[0]);
      }
    });
  });
  const ws = new WebSocket(url),
    wait = new Map(),
    errors = new Map();
  let n = 0;
  await new Promise((ok, ko) => {
    ws.onopen = ok;
    ws.onerror = () => ko(new Error('Chrome ne répond pas'));
  });
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) {
      const [ok, ko] = wait.get(m.id);
      wait.delete(m.id);
      m.error ? ko(new Error(m.error.message)) : ok(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errors.get(m.sessionId)?.push(d.exception?.description || d.text);
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, ko) => {
      wait.set(++n, [ok, ko]);
      ws.send(JSON.stringify({ id: n, method, params, sessionId }));
    });
  for (const [name, path, ready] of SCREENS) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    errors.set(sessionId, []);
    await send('Runtime.enable', {}, sessionId);
    const start = Date.now();
    let ok = false;
    await send('Page.navigate', { url: base + path }, sessionId);
    while (!ok && Date.now() - start < 30000) {
      await new Promise((r) => setTimeout(r, 200));
      ok =
        (await send('Runtime.evaluate', { expression: ready, returnByValue: true }, sessionId).catch(() => null))?.result?.value === true;
    }
    await new Promise((r) => setTimeout(r, 500)); // une erreur juste après l'affichage compte aussi
    const bad = errors.get(sessionId);
    if (ok && !bad.length) console.log(`${name} : affiché en ${((Date.now() - start - 500) / 1000).toFixed(1)} s`);
    else {
      failed++;
      console.log(`::error::${name} : ${bad.length ? bad.join(' | ').slice(0, 400) : 'rien ne s’affiche'}`);
    }
    await send('Target.closeTarget', { targetId });
  }
  ws.close();
} finally {
  const gone = new Promise((ok) => chrome.on('close', ok));
  if (chrome.kill()) await gone;
  server.closeAllConnections();
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
if (failed) process.exitCode = 1;
