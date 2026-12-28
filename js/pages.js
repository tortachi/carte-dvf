// Adresses des pages par commune, partagées entre la carte et scripts/build-pages.mjs.
export const PAGE_MIN = 20; // ventes de logements nécessaires pour qu'une commune ait sa page
export const slug = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
export const depOf = (code) => code.slice(0, code.startsWith('97') ? 3 : 2);
export const pagePath = (code, name, depName) => `prix/${slug(depName)}/${slug(name)}-${code}.html`;
