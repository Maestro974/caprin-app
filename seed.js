// Troupeau repris du classeur "Calcul alimentation Cabris"
// (feuilles "Liste Cabris" et "Fiche Suivi Poids").
// Les dates Excel ont été converties: les âges obtenus (27, 12, 11 et
// 10 mois) correspondent à ceux calculés par le tableur.

const WEIGHING_DATES = ['2026-01-15', '2026-01-29', '2026-02-22', '2026-03-15', '2026-04-19'];

const SEED_HERD = [
  {
    id: 'BARIOLE-R',
    name: 'Chèvre Bariolé Rouge',
    gender: 'F',
    birthDate: '2024-05-05',
    arrival: '2025-01-05',
    status: 'reproducteur',
    weights: [45, 45, 50, 50, null]
  },
  {
    id: 'BOUC-BLANC',
    name: 'Bouc Blanc',
    gender: 'M',
    birthDate: '2025-07-25',
    arrival: '2025-11-04',
    status: 'reproducteur',
    weights: [34, 22, 25, 31, 34]
  },
  {
    id: 'BOUC-PITACLE',
    name: 'Bouc Pitaclé',
    gender: 'M',
    birthDate: '2025-09-05',
    arrival: '2026-01-16',
    status: 'actif',
    weights: [12, 12, 19, 20, 28]
  },
  {
    id: 'BOUC-ROUGE',
    name: 'Bouc rouge',
    gender: 'M',
    birthDate: '2025-09-14',
    arrival: '2026-01-24',
    status: 'actif',
    weights: [20, 12, 18, 20, 27]
  }
];

const Seed = {
  // Rejouable sans risque: rien n'est créé si l'identifiant existe déjà
  apply() {
    let animalsAdded = 0;
    let weightsAdded = 0;

    SEED_HERD.forEach(entry => {
      if (!data.animalIdExists(entry.id)) {
        data.addAnimal({
          id: entry.id,
          name: entry.name,
          gender: entry.gender,
          breed: '',
          birthDate: entry.birthDate,
          status: entry.status,
          motherId: null,
          fatherId: null,
          notes: `Arrivée le ${formatDate(entry.arrival)} — importé du tableur`
        });
        animalsAdded++;
      }

      entry.weights.forEach((kg, i) => {
        if (kg === null || kg === undefined) return;

        const id = `${entry.id}-p${i + 1}`;
        if (data.weights.some(w => w.id === id)) return;

        data.weights.push({
          id,
          animalId: entry.id,
          date: WEIGHING_DATES[i],
          weight: kg,
          createdAt: new Date().toISOString()
        });
        weightsAdded++;
      });
    });

    if (weightsAdded) data.saveWeights();
    return { animalsAdded, weightsAdded };
  },

  // Import automatique au tout premier lancement, sur un troupeau vide.
  // Le marqueur empêche la réapparition des animaux après suppression.
  autoApply() {
    if (localStorage.getItem('seedApplied') === 'true') return null;
    if (data.animals.length > 0) {
      localStorage.setItem('seedApplied', 'true');
      return null;
    }

    const result = this.apply();
    localStorage.setItem('seedApplied', 'true');
    return result;
  }
};
