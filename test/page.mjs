// Page minimale pour essayer les écrans sans navigateur : juste ce dont ui.js et la fiche ont besoin.
class Element {
  constructor(tag) {
    Object.assign(this, { tag, kids: [], attrs: {}, on: {}, style: {}, dataset: {}, hidden: false, value: '' });
  }
  append(...kids) {
    this.kids.push(...kids);
  }
  replaceChildren(...kids) {
    this.kids = kids;
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
  }
  removeAttribute(k) {
    delete this.attrs[k];
  }
  addEventListener(type, fn) {
    (this.on[type] ??= []).push(fn);
  }
  async fire(type, event = {}) {
    for (const fn of [...(this.on[type] || []), this[`on${type}`]].filter(Boolean))
      await fn({ target: this, preventDefault() {}, ...event });
  }
  get textContent() {
    return this.kids.map((k) => (k instanceof Element ? k.textContent : String(k))).join('');
  }
  set textContent(v) {
    this.kids = [v];
  }
  /** Tous les éléments d'un type, dans l'ordre de la page. */
  all(tag) {
    return this.kids.flatMap((k) => (k instanceof Element ? [...(k.tag === tag ? [k] : []), ...k.all(tag)] : []));
  }
}
globalThis.document = {
  createElement: (t) => new Element(t),
  createElementNS: (_, t) => new Element(t),
  getElementById: () => new Element('div'),
  addEventListener() {},
  dispatchEvent() {},
  documentElement: new Element('html'),
  baseURI: 'http://localhost/',
};
const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
globalThis.location = { hash: '' };
globalThis.history = {
  state: null,
  pushState: (s, _, url) => (location.hash = url),
  replaceState: (s, _, url) => (location.hash = url),
};
globalThis.addEventListener = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.Worker = class {
  postMessage() {}
};
/** Remplace le réseau : « answer(url) » rend un objet JSON, ou rien pour une panne. */
export function network(answer) {
  globalThis.fetch = async (url) => {
    const body = await answer(String(url));
    if (body === undefined) throw new Error('panne');
    return { ok: true, status: 200, json: async () => body };
  };
}
export const until = async (ready) => {
  for (let i = 0; i < 1000 && !ready(); i++) await new Promise((ok) => setTimeout(ok, 5));
  return ready();
};
