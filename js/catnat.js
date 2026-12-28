// Risques d'une commune : arrêtés de catastrophe naturelle regroupés, partagés entre la carte et scripts/build-risques.mjs.
/** Arrêtés de catastrophe naturelle par type, le plus fréquent d'abord : [type, nombre, dernière date]. */
export function disasters(rows) {
  const by = new Map(),
    seen = new Set();
  for (const r of rows) {
    const date = r.date_debut_evt?.split('/').reverse().join('-') || '',
      key = `${r.code_national_catnat}|${r.libelle_risque_jo}|${date}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const text = r.libelle_risque_jo.toLowerCase().replace(/ et\/ou /g, ' ou '),
      type = text[0].toUpperCase() + text.slice(1),
      o = by.get(type) ?? [0, ''];
    by.set(type, [o[0] + 1, date > o[1] ? date : o[1]]);
  }
  return [...by].map(([k, [n, last]]) => [k, n, last]).sort((a, b) => b[1] - a[1]);
}
/** Paris, Lyon et Marseille sont suivis en entier, pas par arrondissement. */
export const wholeCity = (code) => (/^751/.test(code) ? '75056' : /^6938/.test(code) ? '69123' : /^132/.test(code) ? '13055' : code);
/** Une commune dans un fichier data/risques/*.json : { risks: [noms], disasters: [[type, nombre, année]], date, now }. Une liste vide veut dire « rien d'enregistré », pas « rien à craindre ». « now » : la commune nouvelle dont une ancienne commune fait partie. */
export function townRisks(file, code) {
  const c = file.com[wholeCity(code)];
  return (
    c && {
      risks: c[0].map((i) => file.noms[i]),
      disasters: c[1].map(([i, n, year]) => [file.noms[i], n, String(year)]),
      date: file.lu,
      ...(c[2] && { now: c[2] }),
    }
  );
}
