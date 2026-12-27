// Équipements de proximité : types retenus dans la Base permanente des équipements.
export const EQUIP = {
  courses: { label: 'Supermarché ou épicerie', text: 'M', color: '#1d5fd1', codes: ['B104', 'B105', 'B201', 'B202'], hidden: ['B201', 'B202'] },
  pain: { label: 'Boulangerie', text: 'B', color: '#a65b00', codes: ['B207'], anonymous: true },
  pharmacie: { label: 'Pharmacie', text: 'P', color: '#0b7a5c', codes: ['D307'] },
  medecin: { label: 'Médecin généraliste', text: 'G', color: '#b3261e', codes: ['D265'], anonymous: true },
  dentiste: { label: 'Dentiste', text: 'D', color: '#8a3a6b', codes: ['D277'], anonymous: true },
  poste: { label: 'Point postal', text: 'L', color: '#6b5b00', codes: ['A206', 'A207', 'A208'] },
  creche: { label: 'Crèche', text: 'N', color: '#7a3fb0', codes: ['D502'] },
};
