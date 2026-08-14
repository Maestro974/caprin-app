// Constantes d'élevage (en jours)
const GESTATION_DAYS = 150;        // durée moyenne de gestation d'une chèvre
const DIAGNOSTIC_DAYS = 35;        // échographie / diagnostic de gestation
const DRYING_OFF_DAYS = 90;        // tarissement, ~60 jours avant la mise bas
const OVERDUE_DAYS = 170;          // au-delà, la mise bas aurait dû avoir lieu
const MIN_BIRTH_DAYS = 90;         // en deçà, la mise bas relève d'une gestation antérieure
const ABANDONED_DAYS = 365;        // accouplement trop ancien: on cesse d'alerter
const VACCINATION_INTERVAL = 365;  // rappel annuel

const SCHEMA_VERSION = 2;

// Rations reprises du classeur "Calcul alimentation Cabris".
// Les deux formules du tableur sont proportionnelles au poids:
//   Granulés = poids/10 × 200 g  →  20 g par kg
//   Panacur  = poids/10 × 2,5 g  →  0,25 g par kg
// La vitamine et le bicarbonate y étaient saisis à la main; les paliers
// ci-dessous reproduisent les valeurs relevées et restent modifiables.
const DEFAULT_SUPPLEMENTS = [
  {
    id: 'granules',
    name: 'Aliments Granulé',
    unit: 'g',
    mode: 'proportional',
    perKg: 20,
    note: ''
  },
  {
    id: 'vitamine',
    name: 'Vitamine AD3E',
    unit: 'g',
    mode: 'threshold',
    thresholds: [{ min: 0, value: 10 }, { min: 40, value: 20 }],
    note: 'Doublée sur les grands animaux'
  },
  {
    id: 'chlorure',
    name: "Chlorure d'Ammonium",
    unit: 'g',
    mode: 'fixed',
    value: 0,
    note: 'Non distribué actuellement'
  },
  {
    id: 'bicarbonate',
    name: 'Bicarbonate de Sodium',
    unit: 'g',
    mode: 'threshold',
    thresholds: [{ min: 0, value: 3 }, { min: 30, value: 6 }],
    note: '2–4 g/j sous 30 kg, 5–8 g/j au-dessus'
  },
  {
    id: 'panacur',
    name: 'Panacur',
    unit: 'g',
    mode: 'proportional',
    perKg: 0.25,
    note: 'Vermifuge: dose de cure, pas une distribution quotidienne'
  }
];

// Utilitaires de date: on travaille en heure locale pour éviter
// les décalages d'un jour sur les champs <input type="date">.
function parseDate(str) {
  if (!str) return null;
  const [y, m, d] = String(str).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(date, days) {
  const copy = new Date(date.getTime());
  copy.setDate(copy.getDate() + days);
  return copy;
}

function today() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function daysUntil(date) {
  return Math.round((date - today()) / 86400000);
}

function formatDate(str) {
  const date = parseDate(str);
  return date ? date.toLocaleDateString('fr-FR') : '—';
}

// Data Management avec localStorage
class CaprinData {
  constructor() {
    this.animals = this.load('animals');
    this.health = this.load('health');
    this.production = this.load('production');
    this.reproduction = this.load('reproduction');
    this.weights = this.load('weights');
    this.photos = this.load('photos');
    this.dismissed = this.load('dismissedReminders');
    this.supplements = this.loadSupplements();
    this.migrate();
  }

  load(key) {
    try {
      return JSON.parse(localStorage.getItem(key)) || [];
    } catch (e) {
      console.error(`Données illisibles pour "${key}"`, e);
      return [];
    }
  }

  // Toutes les écritures passent par ici: le stockage local reste la
  // source de travail, et `onChange` permet à la synchronisation cloud
  // de répliquer la modification sans que le reste du code s'en occupe.
  persist(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
    if (typeof this.onChange === 'function' && !this.applyingRemote) {
      this.onChange(key, value);
    }
  }

  // Migration des données enregistrées par les versions précédentes
  migrate() {
    const version = parseInt(localStorage.getItem('schemaVersion') || '1', 10);
    if (version >= SCHEMA_VERSION) return;

    this.animals.forEach(animal => {
      if (animal.motherId === undefined) animal.motherId = null;
      if (animal.fatherId === undefined) animal.fatherId = null;
      if (animal.exitDate === undefined) animal.exitDate = null;

      // L'ancien champ `weight` devient la première pesée de l'historique
      const alreadyMigrated = this.weights.some(w => w.animalId === animal.id);
      if (animal.weight && !alreadyMigrated) {
        this.weights.push({
          id: `mig-${animal.id}`,
          animalId: animal.id,
          date: animal.createdAt ? animal.createdAt.split('T')[0] : toISODate(today()),
          weight: parseFloat(animal.weight),
          createdAt: new Date().toISOString()
        });
      }
    });

    this.saveAnimals();
    this.saveWeights();
    localStorage.setItem('schemaVersion', String(SCHEMA_VERSION));
  }

  newId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  // ---------- Animals ----------
  saveAnimals() {
    this.persist('animals', this.animals);
  }

  addAnimal(animal) {
    animal.id = animal.id || this.newId();
    animal.createdAt = new Date().toISOString();
    if (animal.motherId === undefined) animal.motherId = null;
    if (animal.fatherId === undefined) animal.fatherId = null;
    animal.exitDate = animal.exitDate || null;
    this.animals.push(animal);
    this.saveAnimals();
    return animal;
  }

  updateAnimal(id, updates) {
    const index = this.animals.findIndex(a => a.id === id);
    if (index === -1) return;

    // Si l'identifiant change, on répercute sur tout ce qui y fait référence
    if (updates.id && updates.id !== id) {
      this.reassignAnimalId(id, updates.id);
    }

    this.animals[index] = { ...this.animals[index], ...updates };
    this.saveAnimals();
    return this.animals[index];
  }

  reassignAnimalId(oldId, newId) {
    this.health.forEach(h => { if (h.animalId === oldId) h.animalId = newId; });
    this.production.forEach(p => { if (p.animalId === oldId) p.animalId = newId; });
    this.weights.forEach(w => { if (w.animalId === oldId) w.animalId = newId; });
    this.photos.forEach(p => { if (p.id === oldId) p.id = newId; });
    this.reproduction.forEach(r => {
      if (r.femaleId === oldId) r.femaleId = newId;
      if (r.maleId === oldId) r.maleId = newId;
      if (r.kidIds) r.kidIds = r.kidIds.map(k => (k === oldId ? newId : k));
    });
    this.animals.forEach(a => {
      if (a.motherId === oldId) a.motherId = newId;
      if (a.fatherId === oldId) a.fatherId = newId;
    });
    this.saveHealth();
    this.saveProduction();
    this.saveWeights();
    this.saveReproduction();
    this.savePhotos();
  }

  deleteAnimal(id) {
    this.animals = this.animals.filter(a => a.id !== id);
    this.weights = this.weights.filter(w => w.animalId !== id);
    this.animals.forEach(a => {
      if (a.motherId === id) a.motherId = null;
      if (a.fatherId === id) a.fatherId = null;
    });
    this.saveAnimals();
    this.saveWeights();
    this.deletePhoto(id);
  }

  getAnimal(id) {
    return this.animals.find(a => a.id === id);
  }

  animalIdExists(id) {
    return this.animals.some(a => a.id === id);
  }

  // Identifiant proposé pour un chevreau: ID de la mère + année + rang.
  // `taken` couvre les identifiants déjà proposés dans le formulaire en cours.
  generateKidId(motherId, birthDate, taken = []) {
    const year = (parseDate(birthDate) || today()).getFullYear().toString().slice(-2);
    const base = `${motherId}-${year}`;
    let n = 1;
    while (this.animalIdExists(`${base}-${n}`) || taken.includes(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  }

  getActiveAnimals() {
    return this.animals.filter(a => !a.exitDate);
  }

  getExitedAnimals() {
    return this.animals.filter(a => a.exitDate);
  }

  recordExit(id, exit) {
    return this.updateAnimal(id, {
      exitDate: exit.date,
      exitReason: exit.reason,
      exitPrice: exit.price,
      exitNotes: exit.notes
    });
  }

  cancelExit(id) {
    return this.updateAnimal(id, {
      exitDate: null,
      exitReason: null,
      exitPrice: null,
      exitNotes: null
    });
  }

  // ---------- Filiation ----------
  getChildren(animalId) {
    return this.animals
      .filter(a => a.motherId === animalId || a.fatherId === animalId)
      .sort((a, b) => (a.birthDate || '').localeCompare(b.birthDate || ''));
  }

  getParents(animal) {
    return {
      mother: animal.motherId ? this.getAnimal(animal.motherId) : null,
      father: animal.fatherId ? this.getAnimal(animal.fatherId) : null
    };
  }

  // ---------- Health Events ----------
  saveHealth() {
    this.persist('health', this.health);
  }

  addHealthEvent(event) {
    event.id = this.newId();
    event.createdAt = new Date().toISOString();
    this.health.push(event);
    this.saveHealth();
    return event;
  }

  updateHealthEvent(id, updates) {
    const index = this.health.findIndex(h => h.id === id);
    if (index === -1) return;
    this.health[index] = { ...this.health[index], ...updates };
    this.saveHealth();
    return this.health[index];
  }

  getHealthEvent(id) {
    return this.health.find(h => h.id === id);
  }

  deleteHealthEvent(id) {
    this.health = this.health.filter(h => h.id !== id);
    this.saveHealth();
  }

  getHealthByAnimal(animalId) {
    return this.health
      .filter(h => h.animalId === animalId)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }

  // ---------- Production ----------
  saveProduction() {
    this.persist('production', this.production);
  }

  addProduction(prod) {
    prod.id = this.newId();
    prod.createdAt = new Date().toISOString();
    this.production.push(prod);
    this.saveProduction();
    return prod;
  }

  // Traite du troupeau: plusieurs animaux pour une même date
  addProductionBatch(date, entries) {
    const saved = [];
    entries.forEach(entry => {
      if (!(entry.quantity > 0)) return;
      // Une seule saisie par animal et par date: on écrase la précédente
      const existing = this.production.find(p => p.animalId === entry.animalId && p.date === date);
      if (existing) {
        existing.quantity = entry.quantity;
        saved.push(existing);
      } else {
        const prod = {
          id: this.newId(),
          animalId: entry.animalId,
          date,
          quantity: entry.quantity,
          quality: '',
          createdAt: new Date().toISOString()
        };
        this.production.push(prod);
        saved.push(prod);
      }
    });
    this.saveProduction();
    return saved;
  }

  updateProduction(id, updates) {
    const index = this.production.findIndex(p => p.id === id);
    if (index === -1) return;
    this.production[index] = { ...this.production[index], ...updates };
    this.saveProduction();
    return this.production[index];
  }

  getProduction(id) {
    return this.production.find(p => p.id === id);
  }

  deleteProduction(id) {
    this.production = this.production.filter(p => p.id !== id);
    this.saveProduction();
  }

  getProductionByAnimal(animalId) {
    return this.production
      .filter(p => p.animalId === animalId)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }

  getProductionOn(date) {
    return this.production.filter(p => p.date === date);
  }

  // Total par mois sur les N derniers mois: [{ month: '2026-08', label: 'août', total }]
  getMonthlyProduction(months = 12) {
    const totals = {};
    this.production.forEach(p => {
      const month = (p.date || '').slice(0, 7);
      if (!month) return;
      totals[month] = (totals[month] || 0) + parseFloat(p.quantity || 0);
    });

    const result = [];
    const cursor = today();
    cursor.setDate(1);
    for (let i = months - 1; i >= 0; i--) {
      const date = new Date(cursor.getFullYear(), cursor.getMonth() - i, 1);
      const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      result.push({
        month,
        label: date.toLocaleDateString('fr-FR', { month: 'short' }),
        total: Math.round((totals[month] || 0) * 10) / 10
      });
    }
    return result;
  }

  // Meilleures laitières sur une période glissante
  getTopProducers(limit = 5, days = 30) {
    const since = toISODate(addDays(today(), -days));
    const totals = {};
    this.production.forEach(p => {
      if ((p.date || '') < since) return;
      totals[p.animalId] = (totals[p.animalId] || 0) + parseFloat(p.quantity || 0);
    });

    return Object.entries(totals)
      .map(([animalId, total]) => ({
        animalId,
        name: this.getAnimal(animalId)?.name || 'Inconnu',
        total: Math.round(total * 10) / 10
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, limit);
  }

  // ---------- Pesées ----------
  saveWeights() {
    this.persist('weights', this.weights);
  }

  addWeight(entry) {
    entry.id = this.newId();
    entry.createdAt = new Date().toISOString();
    entry.weight = parseFloat(entry.weight);
    this.weights.push(entry);
    this.saveWeights();
    return entry;
  }

  updateWeight(id, updates) {
    const index = this.weights.findIndex(w => w.id === id);
    if (index === -1) return;
    this.weights[index] = { ...this.weights[index], ...updates, weight: parseFloat(updates.weight) };
    this.saveWeights();
    return this.weights[index];
  }

  getWeight(id) {
    return this.weights.find(w => w.id === id);
  }

  deleteWeight(id) {
    this.weights = this.weights.filter(w => w.id !== id);
    this.saveWeights();
  }

  getWeightsByAnimal(animalId) {
    return this.weights
      .filter(w => w.animalId === animalId)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }

  getLatestWeight(animalId) {
    const weights = this.getWeightsByAnimal(animalId);
    return weights.length ? weights[weights.length - 1] : null;
  }

  // Gain moyen quotidien en grammes entre la première et la dernière pesée
  getDailyGain(animalId) {
    const weights = this.getWeightsByAnimal(animalId);
    if (weights.length < 2) return null;

    const first = weights[0];
    const last = weights[weights.length - 1];
    const days = Math.round((parseDate(last.date) - parseDate(first.date)) / 86400000);
    if (days <= 0) return null;

    return Math.round(((last.weight - first.weight) * 1000) / days);
  }

  // ---------- Reproduction ----------
  saveReproduction() {
    this.persist('reproduction', this.reproduction);
  }

  addReproductionEvent(event) {
    event.id = this.newId();
    event.createdAt = new Date().toISOString();
    this.reproduction.push(event);
    this.saveReproduction();
    return event;
  }

  updateReproductionEvent(id, updates) {
    const index = this.reproduction.findIndex(r => r.id === id);
    if (index === -1) return;
    this.reproduction[index] = { ...this.reproduction[index], ...updates };
    this.saveReproduction();
    return this.reproduction[index];
  }

  getReproductionEvent(id) {
    return this.reproduction.find(r => r.id === id);
  }

  deleteReproductionEvent(id) {
    this.reproduction = this.reproduction.filter(r => r.id !== id);
    this.saveReproduction();
  }

  // Dernier accouplement d'une femelle avant une date donnée
  getLastMating(femaleId, beforeDate) {
    return this.reproduction
      .filter(r => r.type === 'accouplement' && r.femaleId === femaleId)
      .filter(r => !beforeDate || (r.date || '') <= beforeDate)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  }

  // Mise bas correspondant à un accouplement. La fenêtre est large:
  // une mise bas prématurée doit quand même solder le cycle et couper
  // les rappels, sans qu'une mise bas antérieure ne les coupe à tort.
  getBirthForMating(mating) {
    const mated = parseDate(mating.date);
    if (!mated) return null;

    const from = toISODate(addDays(mated, MIN_BIRTH_DAYS));
    const to = toISODate(addDays(mated, ABANDONED_DAYS));

    return this.reproduction.find(r =>
      r.type === 'mise-bas' &&
      r.femaleId === mating.femaleId &&
      (r.date || '') >= from &&
      (r.date || '') <= to
    );
  }

  // ---------- Rappels ----------
  saveDismissed() {
    this.persist('dismissedReminders', this.dismissed);
  }

  dismissReminder(id) {
    if (!this.dismissed.includes(id)) {
      this.dismissed.push(id);
      this.saveDismissed();
    }
  }

  restoreReminders() {
    this.dismissed = [];
    this.saveDismissed();
  }

  getReminders() {
    const reminders = [];
    const now = today();

    const push = (id, date, kind, animal, title, detail) => {
      const days = daysUntil(date);
      reminders.push({
        id,
        date: toISODate(date),
        days,
        kind,
        animalId: animal.id,
        animalName: animal.name,
        title,
        detail,
        urgency: days < 0 ? 'late' : days === 0 ? 'today' : days <= 7 ? 'soon' : 'later'
      });
    };

    // Suivi des gestations à partir des accouplements
    this.reproduction
      .filter(r => r.type === 'accouplement')
      .forEach(mating => {
        const female = this.getAnimal(mating.femaleId);
        const mated = parseDate(mating.date);
        if (!female || female.exitDate || !mated) return;

        // Accouplement resté sans suite depuis plus d'un an: on n'alerte plus
        if (now > addDays(mated, ABANDONED_DAYS)) return;
        if (this.getBirthForMating(mating)) return;

        const male = mating.maleId ? this.getAnimal(mating.maleId) : null;
        const withMale = male ? ` (saillie par ${male.name})` : '';

        const diagnosed = this.reproduction.some(r =>
          r.type === 'diagnostic-gestation' &&
          r.femaleId === mating.femaleId &&
          (r.date || '') >= mating.date
        );
        if (!diagnosed) {
          push(`${mating.id}-diagnostic`, addDays(mated, DIAGNOSTIC_DAYS), 'diagnostic', female,
            'Diagnostic de gestation',
            `${DIAGNOSTIC_DAYS} jours après l'accouplement du ${formatDate(mating.date)}${withMale}`);
        }

        push(`${mating.id}-tarissement`, addDays(mated, DRYING_OFF_DAYS), 'tarissement', female,
          'Tarissement',
          'Arrêter la traite environ 2 mois avant la mise bas');

        const birthDate = addDays(mated, GESTATION_DAYS);
        const late = now > addDays(mated, OVERDUE_DAYS);
        push(`${mating.id}-mise-bas`, birthDate, 'mise-bas', female,
          late ? 'Mise bas non enregistrée' : 'Mise bas prévue',
          late
            ? `Prévue le ${formatDate(toISODate(birthDate))}, aucune mise bas saisie depuis`
            : `${GESTATION_DAYS} jours après l'accouplement du ${formatDate(mating.date)}${withMale}`);
      });

    // Rappels annuels de vaccination
    this.getActiveAnimals().forEach(animal => {
      const last = this.health
        .filter(h => h.animalId === animal.id && h.type === 'vaccination')
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
      if (!last) return;

      const lastDate = parseDate(last.date);
      if (!lastDate) return;

      push(`${last.id}-vaccination`, addDays(lastDate, VACCINATION_INTERVAL), 'vaccination', animal,
        'Rappel de vaccination',
        `${last.description} — dernière injection le ${formatDate(last.date)}`);
    });

    return reminders
      .filter(r => !this.dismissed.includes(r.id))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  // ---------- Photos ----------
  // Stockées à part des fiches: une photo pèse bien plus qu'une fiche, et
  // les mélanger ferait grossir inutilement le document synchronisé des
  // animaux. L'identifiant de la photo est celui de l'animal.
  savePhotos() {
    this.persist('photos', this.photos);
  }

  getPhoto(animalId) {
    const entry = this.photos.find(p => p.id === animalId);
    return entry ? entry.dataUrl : null;
  }

  setPhoto(animalId, dataUrl) {
    const existing = this.photos.find(p => p.id === animalId);
    if (existing) {
      existing.dataUrl = dataUrl;
      existing.updatedAt = new Date().toISOString();
    } else {
      this.photos.push({ id: animalId, dataUrl, updatedAt: new Date().toISOString() });
    }
    this.savePhotos();
  }

  deletePhoto(animalId) {
    this.photos = this.photos.filter(p => p.id !== animalId);
    this.savePhotos();
  }

  // ---------- Rations alimentaires ----------
  loadSupplements() {
    try {
      const saved = JSON.parse(localStorage.getItem('supplements'));
      if (Array.isArray(saved) && saved.length) return saved;
    } catch (e) {
      console.error('Paramètres de ration illisibles', e);
    }
    return JSON.parse(JSON.stringify(DEFAULT_SUPPLEMENTS));
  }

  saveSupplements() {
    this.persist('supplements', this.supplements);
  }

  resetSupplements() {
    this.supplements = JSON.parse(JSON.stringify(DEFAULT_SUPPLEMENTS));
    this.saveSupplements();
  }

  setSupplements(list) {
    this.supplements = list;
    this.saveSupplements();
  }

  // Dose journalière d'un complément pour un poids donné
  computeDose(supplement, weight) {
    if (!(weight > 0)) return null;

    let dose;
    if (supplement.mode === 'proportional') {
      dose = weight * (parseFloat(supplement.perKg) || 0);
    } else if (supplement.mode === 'fixed') {
      dose = parseFloat(supplement.value) || 0;
    } else if (supplement.mode === 'threshold') {
      // Le palier retenu est le plus élevé dont le seuil est atteint
      const applicable = [...(supplement.thresholds || [])]
        .filter(t => weight >= (parseFloat(t.min) || 0))
        .sort((a, b) => (parseFloat(a.min) || 0) - (parseFloat(b.min) || 0))
        .pop();
      dose = applicable ? parseFloat(applicable.value) || 0 : 0;
    } else {
      return null;
    }

    return Math.round(dose * 100) / 100;
  }

  // Ration d'un animal, basée sur sa dernière pesée
  getRation(animal) {
    const latest = this.getLatestWeight(animal.id);
    const weight = latest ? latest.weight : null;

    return {
      animalId: animal.id,
      name: animal.name,
      gender: animal.gender,
      weight,
      weighedOn: latest ? latest.date : null,
      doses: this.supplements.map(s => ({
        id: s.id,
        name: s.name,
        unit: s.unit || 'g',
        dose: this.computeDose(s, weight)
      }))
    };
  }

  // Rations de tout le troupeau présent
  getRations() {
    return this.getActiveAnimals()
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      .map(animal => this.getRation(animal));
  }

  // Quantité totale à préparer par complément
  getRationTotals() {
    const rations = this.getRations();
    return this.supplements.map(s => {
      const total = rations.reduce((sum, r) => {
        const dose = r.doses.find(d => d.id === s.id);
        return sum + (dose && dose.dose ? dose.dose : 0);
      }, 0);
      return {
        id: s.id,
        name: s.name,
        unit: s.unit || 'g',
        total: Math.round(total * 100) / 100
      };
    });
  }

  // ---------- Statistiques ----------
  getStats() {
    const active = this.getActiveAnimals();
    const urgent = this.getReminders().filter(r => r.days <= 7).length;

    return {
      totalAnimals: active.length,
      femaleCount: active.filter(a => a.gender === 'F').length,
      maleCount: active.filter(a => a.gender === 'M').length,
      totalProduction: this.getTotalProduction(),
      averageAge: this.getAverageAge(),
      healthyCount: this.getHealthyCount(),
      urgentReminders: urgent
    };
  }

  getTotalProduction() {
    const date = toISODate(today());
    return this.production
      .filter(p => p.date === date)
      .reduce((sum, p) => sum + parseFloat(p.quantity || 0), 0)
      .toFixed(1);
  }

  getAverageAge() {
    const active = this.getActiveAnimals();
    if (active.length === 0) return 0;

    const total = active.reduce((sum, animal) => sum + calculateAge(animal.birthDate), 0);
    return Math.round((total / active.length) * 10) / 10;
  }

  getHealthyCount() {
    // Un caprin est sain s'il n'a pas eu de soin dans les 30 derniers jours
    const since = toISODate(addDays(today(), -30));

    const sick = new Set();
    this.health.forEach(event => {
      if (['traitement', 'visite-vet'].includes(event.type) && (event.date || '') > since) {
        sick.add(event.animalId);
      }
    });

    return this.getActiveAnimals().filter(a => !sick.has(a.id)).length;
  }

  // Dernière purge de chaque animal, une seule ligne par bête: c'est
  // l'ancienneté du dernier traitement qui indique qui doit repasser,
  // pas l'historique complet.
  //
  // Les soins repris des rapports bivatec sont enregistrés en "traitement"
  // avec le produit dans la description: on les rattrape par mot-clé, sans
  // quoi seules les saisies faites depuis l'application apparaîtraient.
  // La liste ne retient que des antiparasitaires: tout autre traitement
  // relève de la section Santé, pas du suivi des purges.
  getRecentDewormings(limit = 10) {
    const produits = /purge|vermifug|panacur|ivomec/i;
    const derniere = new Map();

    this.health
      .filter(h => h.type === 'purge' || produits.test(h.description || ''))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .forEach(h => {
        // La liste est triée du plus récent au plus ancien: la première
        // occurrence rencontrée pour un animal est donc la bonne
        if (!derniere.has(h.animalId)) derniere.set(h.animalId, h);
      });

    return [...derniere.values()]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .slice(0, limit)
      .map(h => {
        const animal = this.getAnimal(h.animalId);
        const date = parseDate(h.date);
        return {
          id: h.id,
          animalId: h.animalId,
          animalName: animal ? animal.name : 'Inconnu',
          gender: animal ? animal.gender : null,
          description: h.description,
          date: h.date,
          days: date ? Math.round((today() - date) / 86400000) : null
        };
      });
  }

  getRecentEvents(limit = 5) {
    const events = [];
    const name = id => this.getAnimal(id)?.name || 'Inconnu';

    this.health.forEach(h => {
      events.push({ date: h.date, emoji: '🏥', description: `${name(h.animalId)}: ${h.description}` });
    });

    this.production.forEach(p => {
      events.push({ date: p.date, emoji: '🥛', description: `${name(p.animalId)}: ${p.quantity}L de lait` });
    });

    this.reproduction.forEach(r => {
      const kids = r.kidIds && r.kidIds.length ? ` — ${r.kidIds.length} chevreau(x)` : '';
      events.push({ date: r.date, emoji: '👶', description: `${r.type}: ${name(r.femaleId)}${kids}` });
    });

    this.weights.forEach(w => {
      events.push({ date: w.date, emoji: '⚖️', description: `${name(w.animalId)}: ${w.weight} kg` });
    });

    this.animals.filter(a => a.exitDate).forEach(a => {
      events.push({ date: a.exitDate, emoji: '📤', description: `${a.name}: sortie (${a.exitReason})` });
    });

    return events
      .filter(e => e.date)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, limit);
  }

  // ---------- Sauvegarde ----------
  exportData() {
    return {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      animals: this.animals,
      health: this.health,
      production: this.production,
      reproduction: this.reproduction,
      weights: this.weights,
      photos: this.photos,
      supplements: this.supplements
    };
  }

  importData(data) {
    if (data.animals) this.animals = data.animals;
    if (data.health) this.health = data.health;
    if (data.production) this.production = data.production;
    if (data.reproduction) this.reproduction = data.reproduction;
    if (data.weights) this.weights = data.weights;
    if (data.photos) this.photos = data.photos;
    if (data.supplements) this.supplements = data.supplements;

    this.saveAnimals();
    this.saveHealth();
    this.saveProduction();
    this.saveReproduction();
    this.saveWeights();
    this.savePhotos();
    this.saveSupplements();
  }

  clearAll() {
    this.animals = [];
    this.health = [];
    this.production = [];
    this.reproduction = [];
    this.weights = [];
    this.photos = [];
    this.dismissed = [];
    localStorage.clear();
    localStorage.setItem('schemaVersion', String(SCHEMA_VERSION));

    // Les paramètres de ration sont une configuration, pas des données:
    // on les remet à leurs valeurs d'origine plutôt que de les perdre
    this.resetSupplements();
  }
}

// Âge en années, décimales incluses pour les chevreaux
function calculateAge(birthDate) {
  const birth = parseDate(birthDate);
  if (!birth) return 0;
  return Math.max(0, (today() - birth) / (365.25 * 86400000));
}

// Instance globale
const data = new CaprinData();
