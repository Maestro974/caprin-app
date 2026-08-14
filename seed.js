// Données initiales du troupeau, reprises de deux sources:
//
//  1. Le classeur "Calcul alimentation Cabris" (feuilles "Liste Cabris" et
//     "Fiche Suivi Poids") — identités, dates et historique de pesées.
//  2. Les rapports PDF de l'application bivatec du 07/08/2026 — soins,
//     purges, vaccinations, saillies, et deux chevrettes nées en juillet.
//
// L'import est rejouable: rien n'est recréé si l'identifiant existe déjà.

const SEED_VERSION = 2;

const WEIGHING_DATES = ['2026-01-15', '2026-01-29', '2026-02-22', '2026-03-15', '2026-04-19'];

const SEED_HERD = [
  {
    id: 'BARIOLE-R',
    name: 'Chèvre Bariolé Rouge',
    gender: 'F',
    birthDate: '2024-05-05',
    arrival: '2025-01-05',
    status: 'reproducteur',
    weights: [45, 45, 50, 50, null],
    tag: '1'
  },
  {
    id: 'BOUC-BLANC',
    name: 'Bouc Blanc',
    gender: 'M',
    birthDate: '2025-07-25',
    arrival: '2025-11-04',
    status: 'reproducteur',
    weights: [34, 22, 25, 31, 34],
    tag: '08112025-1'
  },
  {
    id: 'BOUC-PITACLE',
    name: 'Bouc Pitaclé',
    gender: 'M',
    birthDate: '2025-09-05',
    arrival: '2026-01-16',
    status: 'actif',
    weights: [12, 12, 19, 20, 28],
    tag: '46'
  },
  {
    id: 'BOUC-ROUGE',
    name: 'Bouc rouge',
    gender: 'M',
    birthDate: '2025-09-14',
    arrival: '2026-01-24',
    status: 'actif',
    weights: [20, 12, 18, 20, 27],
    tag: '5'
  },
  // Nées à l'élevage, absentes du classeur: leur unique événement daté
  // dans bivatec correspond à leur naissance.
  {
    id: 'CHEVRE-ROUGE',
    name: 'Chèvre Rouge',
    gender: 'F',
    birthDate: '2026-07-12',
    arrival: null,
    status: 'actif',
    weights: [],
    tag: '2',
    bornOnFarm: true
  },
  {
    id: 'CHEVRE-BAR-NB',
    name: 'Chèvre Bariolé Noir Blanc',
    gender: 'F',
    birthDate: '2026-07-11',
    arrival: null,
    status: 'actif',
    weights: [],
    tag: '3',
    bornOnFarm: true
  }
];

// Soins relevés dans les rapports bivatec.
// `type` suit les catégories de l'application: traitement, vaccination.
const SEED_HEALTH = [
  { animalId: 'BARIOLE-R', date: '2026-02-15', type: 'traitement', description: 'Longicine' },
  { animalId: 'BARIOLE-R', date: '2026-02-15', type: 'traitement', description: 'Injection Ivomec' },
  { animalId: 'BARIOLE-R', date: '2025-12-27', type: 'traitement', description: 'Soin sans détail' },
  { animalId: 'BARIOLE-R', date: '2025-09-21', type: 'traitement', description: 'Purge Panacur 7,5 g' },

  { animalId: 'BOUC-ROUGE', date: '2026-06-08', type: 'traitement', description: 'Purge (30 kg)' },
  { animalId: 'BOUC-ROUGE', date: '2026-03-28', type: 'traitement', description: 'Purge Panacur 5 g', notes: 'Suite à une baisse d\'appétit' },
  { animalId: 'BOUC-ROUGE', date: '2026-03-01', type: 'traitement', description: 'Ivomec + purge mensuelle', notes: 'Potentiel gonflement du ventre dû aux vers' },
  { animalId: 'BOUC-ROUGE', date: '2026-02-01', type: 'traitement', description: 'Purge Panacur 4 g' },
  { animalId: 'BOUC-ROUGE', date: '2026-01-25', type: 'traitement', description: 'Vitamine AD3E sur 3 jours' },

  { animalId: 'BOUC-PITACLE', date: '2026-04-27', type: 'traitement', description: 'Soin sans détail' },
  { animalId: 'BOUC-PITACLE', date: '2026-02-15', type: 'traitement', description: 'Soin sans détail' },
  { animalId: 'BOUC-PITACLE', date: '2026-01-25', type: 'traitement', description: 'Vitamine AD3E sur 3 jours' },
  { animalId: 'BOUC-PITACLE', date: '2026-01-18', type: 'traitement', description: 'Purge 4 g' },

  { animalId: 'BOUC-BLANC', date: '2026-05-17', type: 'traitement', description: 'Soin sans détail' },
  { animalId: 'BOUC-BLANC', date: '2026-02-22', type: 'traitement', description: 'Purge 10 g' },
  { animalId: 'BOUC-BLANC', date: '2026-01-25', type: 'traitement', description: 'Début chlorure sur 3 jours' },
  { animalId: 'BOUC-BLANC', date: '2025-12-14', type: 'vaccination', description: 'Ivomec', notes: 'Injection ok' },
  { animalId: 'BOUC-BLANC', date: '2025-11-10', type: 'traitement', description: 'Soin sans détail' },

  { animalId: 'CHEVRE-ROUGE', date: '2026-07-12', type: 'observation', description: 'Naissance enregistrée' },
  { animalId: 'CHEVRE-BAR-NB', date: '2026-07-11', type: 'observation', description: 'Naissance enregistrée' }
];

// Pesées issues des rapports bivatec, en complément de celles du classeur
const SEED_WEIGHTS = [
  { animalId: 'BOUC-ROUGE', date: '2026-01-25', weight: 10 },
  { animalId: 'BOUC-PITACLE', date: '2026-01-25', weight: 10 },
  { animalId: 'BOUC-BLANC', date: '2025-12-21', weight: 21 }
];

// Saillies relevées pour la chèvre. Les mâles sont extérieurs à l'élevage,
// ils restent donc en note plutôt que d'être créés comme animaux.
const SEED_REPRODUCTION = [
  { femaleId: 'BARIOLE-R', date: '2025-11-22', type: 'accouplement', notes: 'Bouc tête noir (extérieur)' },
  { femaleId: 'BARIOLE-R', date: '2025-07-07', type: 'accouplement', notes: 'Bouc noir (extérieur)' }
];

const Seed = {
  // Rejouable sans risque: rien n'est créé si l'identifiant existe déjà
  apply() {
    const added = { animals: 0, weights: 0, health: 0, reproduction: 0 };

    SEED_HERD.forEach(entry => {
      if (!data.animalIdExists(entry.id)) {
        const origine = entry.bornOnFarm ? 'Née à l\'élevage' : `Arrivée le ${formatDate(entry.arrival)}`;
        data.addAnimal({
          id: entry.id,
          name: entry.name,
          gender: entry.gender,
          breed: '',
          birthDate: entry.birthDate,
          status: entry.status,
          motherId: null,
          fatherId: null,
          notes: `${origine} — repère bivatec n° ${entry.tag}`
        });
        added.animals++;
      }

      entry.weights.forEach((kg, i) => {
        if (kg === null || kg === undefined) return;
        if (this.push('weights', `${entry.id}-p${i + 1}`, {
          animalId: entry.id,
          date: WEIGHING_DATES[i],
          weight: kg
        })) added.weights++;
      });
    });

    SEED_WEIGHTS.forEach((w, i) => {
      if (this.push('weights', `pdf-w${i + 1}`, w)) added.weights++;
    });

    SEED_HEALTH.forEach((h, i) => {
      if (this.push('health', `pdf-h${i + 1}`, { cost: 0, notes: '', ...h })) added.health++;
    });

    SEED_REPRODUCTION.forEach((r, i) => {
      if (this.push('reproduction', `pdf-r${i + 1}`, { maleId: null, kidIds: [], ...r })) added.reproduction++;
    });

    if (added.weights) data.saveWeights();
    if (added.health) data.saveHealth();
    if (added.reproduction) data.saveReproduction();

    return added;
  },

  // Ajoute un enregistrement s'il n'existe pas déjà, sans passer par les
  // méthodes d'ajout qui généreraient un identifiant aléatoire
  push(collection, id, record) {
    if (data[collection].some(r => r.id === id)) return false;
    data[collection].push({ id, createdAt: new Date().toISOString(), ...record });
    return true;
  },

  // Import automatique au premier lancement, et à chaque nouvelle version
  // des données de référence. Le marqueur empêche la réapparition des
  // animaux supprimés volontairement, tant que la version ne change pas.
  autoApply() {
    const applied = parseInt(localStorage.getItem('seedVersion') || '0', 10);

    // Marqueur de l'ancienne version, avant le versionnage
    if (!applied && localStorage.getItem('seedApplied') === 'true' && data.animals.length > 0) {
      const result = this.apply();
      localStorage.setItem('seedVersion', String(SEED_VERSION));
      return result;
    }

    if (applied >= SEED_VERSION) return null;

    const result = this.apply();
    localStorage.setItem('seedVersion', String(SEED_VERSION));
    localStorage.setItem('seedApplied', 'true');
    return result;
  }
};
