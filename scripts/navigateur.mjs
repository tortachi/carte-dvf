// Pilote Chrome par son protocole de débogage, sans dépendance, pour ouvrir le site comme un visiteur.
// CHROME donne son chemin s'il n'est pas trouvé.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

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
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Sert un dossier. « intercept(chemin) » peut rendre un contenu de remplacement, un code d'erreur, ou faire attendre. */
export async function serve(dir, intercept = () => {}) {
  const server = createServer(async (q, r) => {
    let path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (path.endsWith('/')) path += 'index.html';
    try {
      const other = await intercept(path);
      if (typeof other === 'number') return r.writeHead(other).end();
      const body = other ?? (await readFile(join(dir, path)));
      r.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body);
    } catch {
      r.writeHead(404).end();
    }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    base: `http://127.0.0.1:${server.address().port}/`,
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}

/** Exécuté dans la page : élément visible désigné par un sélecteur, ou par son texte (« texte=Ventes »). */
function locate(target) {
  const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  if (!target.startsWith('texte=')) return [...document.querySelectorAll(target)].find(shown);
  const want = target.slice(6),
    list = [...document.querySelectorAll('button, a, summary, label, option')].filter(shown),
    text = (e) => e.innerText.replace(/\s+/g, ' ').trim();
  return list.find((e) => text(e) === want) || list.find((e) => text(e).startsWith(want));
}

class Page {
  constructor(send, base, used) {
    Object.assign(this, { send, base, used, errors: [] });
  }
  async goto(path) {
    await this.coverage();
    // Changer seulement ce qui suit « # » ne recharge pas la page : on passe par une page vide.
    await this.send('Page.navigate', { url: 'about:blank' });
    await this.send('Page.navigate', { url: this.base + path });
  }
  async reload() {
    await this.coverage();
    const url = await this.eval(() => location.href);
    await this.send('Page.navigate', { url: 'about:blank' });
    await this.send('Page.navigate', { url });
  }
  /** Exécute une fonction dans la page et rend son résultat. */
  async eval(fn, ...args) {
    const { result, exceptionDetails: e } = await this.send('Runtime.evaluate', {
      expression: `(${fn})(...${JSON.stringify(args)})`,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (e) throw new Error(e.exception?.description || e.text);
    return result.value;
  }
  /** Attend qu'une fonction exécutée dans la page rende une valeur vraie. */
  async until(what, fn, ...args) {
    const end = Date.now() + 20000;
    let last;
    while (Date.now() < end) {
      last = await this.eval(fn, ...args).catch(() => null); // la page peut être en train de changer
      if (last) return last;
      await pause(60);
    }
    throw new Error(`${what} : rien au bout de 20 s. Écran : ${(await this.text('body').catch(() => '')).slice(0, 300)}`);
  }
  text(selector = '#view') {
    return this.eval((s) => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ').trim(), selector);
  }
  /** Attend qu'un texte (expression régulière) s'affiche, et le rend. */
  async see(re, selector = '#view') {
    const found = this.until(
      `« ${re.source} » dans ${selector}`,
      (s, source, flags) => {
        const t = (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ').trim();
        return new RegExp(source, flags).test(t) && t;
      },
      selector,
      re.source,
      re.flags,
    );
    return found.catch(async (e) => {
      const near = re.source.match(/[\p{L} ]{5,}/u)?.[0] ?? '',
        t = await this.text(selector).catch(() => ''),
        at = Math.max(0, t.indexOf(near));
      throw new Error(`${e.message} | ${selector} : ${t.slice(at, at + 700)}`);
    });
  }
  param(name) {
    return this.eval((k) => new URLSearchParams(location.hash.slice(1)).get(k), name);
  }
  async mouse(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    for (const type of ['mousePressed', 'mouseReleased'])
      await this.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    await pause(120);
  }
  /** Clic réel, au milieu de l'élément, une fois la page immobile : un bouton recouvert par un autre fait échouer le parcours. */
  async click(target) {
    const [x, y] = await this.until(
      `« ${target} » à toucher`,
      `async (target) => {
        const e = (${locate})(target);
        if (!e || e.disabled) return null;
        e.scrollIntoView({ block: 'center' });
        const top = e.getBoundingClientRect().top;
        await new Promise((ok) => setTimeout(ok, 50));
        if (!e.isConnected || e.getBoundingClientRect().top !== top) return null;
        const r = e.getClientRects()[0], x = r.x + r.width / 2, y = r.y + r.height / 2, over = document.elementFromPoint(x, y);
        return over && (e.contains(over) || over.contains(e)) ? [x, y] : null;
      }`,
      target,
    );
    await this.mouse(x, y);
  }
  async key(key) {
    for (const type of ['keyDown', 'keyUp'])
      await this.send('Input.dispatchKeyEvent', {
        type,
        key,
        code: key,
        windowsVirtualKeyCode: { Enter: 13, Escape: 27, ArrowRight: 39, ArrowDown: 40 }[key],
      });
    await pause(80);
  }
  type(text) {
    return this.send('Input.insertText', { text });
  }
  /** Remplace le contenu d'un champ, comme au clavier. */
  async fill(selector, text) {
    await this.until(`champ ${selector}`, (s) => {
      const e = document.querySelector(s);
      if (!e) return false;
      e.focus();
      e.select();
      return document.activeElement === e;
    }, selector); // prettier-ignore
    await this.type(text);
  }
  choose(selector, value) {
    return this.until(
      `choix ${selector}`,
      (s, v) => {
        const e = document.querySelector(s);
        if (!e) return false;
        e.value = v;
        e.dispatchEvent(new Event('change', { bubbles: true }));
        return e.value === v || !e.isConnected;
      },
      selector,
      value,
    );
  }
  /** Retient les fonctions du site exécutées jusqu'ici. */
  async coverage() {
    const { result } = await this.send('Profiler.takePreciseCoverage');
    for (const { url, functions } of result) {
      const file = url.startsWith(this.base) && url.slice(this.base.length).match(/^js\/[\w-]+\.js/)?.[0];
      if (!file) continue;
      const seen = this.used.get(file) || this.used.set(file, new Map()).get(file);
      for (const { ranges, functionName } of functions) {
        const id = `${ranges[0].startOffset}-${ranges[0].endOffset}`;
        seen.set(id, { name: functionName, run: seen.get(id)?.run || ranges[0].count > 0 });
      }
    }
  }
}

export async function openBrowser() {
  const path =
    process.env.CHROME ||
    [
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ].find(existsSync);
  if (!path) throw new Error('Chrome introuvable : indiquez son chemin dans CHROME');
  const profile = await mkdtemp(join(tmpdir(), 'essai-'));
  const chrome = spawn(
    path,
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
  const gone = new Promise((ok) => chrome.on('close', ok));
  const close = async () => {
    if (chrome.kill()) await gone;
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  };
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
      listeners = new Map(),
      used = new Map(); // fichier → fonctions, exécutées ou non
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
        if (m.error) ko(new Error(m.error.message));
        else ok(m.result);
      } else listeners.get(m.sessionId)?.(m.method, m.params);
    };
    const send = (method, params = {}, sessionId) =>
      new Promise((ok, ko) => {
        wait.set(++n, [ok, ko]);
        ws.send(JSON.stringify({ id: n, method, params, sessionId }));
      });
    /**
     * Ouvre un onglet neuf, sans mémoire des autres. « services(url) » remplace les services publics :
     * il rend un objet JSON, null pour une adresse qui n'existe pas (404), ou rien pour une panne. Sans lui, l'onglet accède vraiment au réseau.
     */
    const open = async (base, { phone = false, services } = {}) => {
      const { browserContextId } = await send('Target.createBrowserContext');
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId, width: 1280, height: 850 });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const tell = (method, params) => send(method, params, sessionId),
        page = new Page(tell, base, used);
      listeners.set(sessionId, (method, p) => {
        if (method === 'Runtime.exceptionThrown') page.errors.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
        if (method !== 'Fetch.requestPaused') return;
        const body = services(p.request.url),
          { requestId } = p;
        const answer =
          body === undefined
            ? tell('Fetch.failRequest', { requestId, errorReason: 'ConnectionFailed' })
            : tell('Fetch.fulfillRequest', {
                requestId,
                responseCode: body === null ? 404 : 200,
                responseHeaders: [
                  { name: 'content-type', value: 'application/json' },
                  { name: 'access-control-allow-origin', value: '*' },
                ],
                body: Buffer.from(JSON.stringify(body)).toString('base64'),
              });
        answer.catch(() => {}); // la page a pu renoncer entre-temps
      });
      await tell('Runtime.enable');
      await tell('Profiler.enable');
      await tell('Profiler.startPreciseCoverage', { callCount: false, detailed: false });
      if (services) await tell('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
      if (phone) {
        await tell('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1, mobile: true });
        await tell('Emulation.setTouchEmulationEnabled', { enabled: true });
      }
      page.close = async () => {
        await page.coverage();
        listeners.delete(sessionId);
        await send('Target.disposeBrowserContext', { browserContextId });
      };
      return page;
    };
    return {
      open,
      used,
      close: () => {
        ws.close();
        return close();
      },
    };
  } catch (e) {
    await close();
    throw e;
  }
}
