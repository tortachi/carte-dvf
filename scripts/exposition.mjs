// Exposition des communes aux risques naturels, d'après les chiffres publiés par intercommunalité.
/** Exposition aux risques : valeurs par intercommunalité rendues à chacune de ses communes, en % (terrains argileux, habitants en zone inondable). */
export function exposure(towns, clay, river, sea) {
  const of = (rows, keys) => {
    const out = new Map();
    for (const r of rows)
      if (keys.includes(r.INDICATEUR_EXPOSITION)) out.set(r.EPCI_CODE, (out.get(r.EPCI_CODE) ?? 0) + parseFloat(r.VALEUR_EXPOSITION)); // « secret » rend la somme inutilisable
    return out;
  };
  const area = new Map(),
    argile = {},
    inond = {},
    submer = {},
    round = (v) => Math.min(100, Math.round(v * 10) / 10);
  for (const t of towns) area.set(t.codeEpci, (area.get(t.codeEpci) ?? 0) + (t.surface ?? 0) / 100);
  const soil = of(clay, ['Surface_exposee_RGA2_km2', 'Surface_exposee_RGA3_km2']),
    rivers = of(river, ['Part_pop_exposee']),
    coast = of(sea, ['Part_pop_exposee']);
  for (const { code, codeEpci: e } of towns) {
    if (!e) continue;
    const share = (soil.get(e) * 100) / area.get(e);
    if (share <= 105) argile[code] = round(share); // au-delà, le périmètre de l'intercommunalité a changé depuis l'étude
    if (rivers.get(e) >= 0) inond[code] = round(rivers.get(e));
    if (coast.get(e) >= 0) submer[code] = round(coast.get(e));
  }
  return { argile, inond, submer };
}
