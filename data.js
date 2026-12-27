// Constantes d'élevage (en jours)
const GESTATION_DAYS = 150;        // durée moyenne de gestation d'une chèvre
const DIAGNOSTIC_DAYS = 35;        // échographie / diagnostic de gestation
const DRYING_OFF_DAYS = 90;        // tarissement, ~60 jours avant la mise bas
const MIN_BIRTH_DAYS = 90;         // en deçà, la mise bas relève d'une gestation antérieure
const ABANDONED_DAYS = 365;        // accouplement trop ancien: on cesse d'alerter
const VACCINATION_INTERVAL = 365;  // rappel annuel

const SCHEMA_VERSION = 2;
const COLLECTIONS = {
  animals: 'animals', health: 'health', production: 'production',
  reproduction: 'reproduction', weights: 'weights', photos: 'photos',
  supplements: 'supplements', dismissedReminders: 'dismissed'
};

function isValidDate(value) {
  const d = parseDate(value);
  return !!d && toISODate(d) === value;
}

function animalNumber(animal) {
  return animal.number || animal.id;
}

function milkTotal(entries) {
  return entries.reduce((sum, p) => sum + Math.round(1000 * Number(p.quantity)), 0) / 1000;
}

function litres(value) {
  return value.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 3 }) + ' L';
}

function byLatest(a, b) {
  return (b.date || '').localeCompare(a.date || '') ||
    (b.time || '').localeCompare(a.time || '') ||
    (b.createdAt || '').localeCompare(a.createdAt || '');
}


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
    this.unreadable = new Set();
    this.animals = this.load('animals');
    this.health = this.load('health');
    this.production = this.load('production');
    this.reproduction = this.load('reproduction');
    this.weights = this.load('weights');
    this.photos = this.load('photos');
    this.dismissed = this.load('dismissedReminders');
    this.supplements = this.loadSupplements();
    if (!this.unreadable.size) {
      try { this.migrate(); }
      catch { this.unreadable.add('schemaVersion'); }
    }
  }

  load(key) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return [];
      const list = JSON.parse(raw);
      if (!Array.isArray(list) || list.some(x => key === 'dismissedReminders'
        ? typeof x !== 'string' : !x || typeof x !== 'object')) throw new Error('Format inconnu');
      return list;
    } catch (e) {
      this.unreadable.add(key);
      console.error(`Données illisibles pour "${key}"`, e);
      return [];
    }
  }

  // Toutes les écritures passent par ici: le stockage local reste la
  // source de travail, et `onChange` permet à la synchronisation cloud
  // de répliquer la modification sans que le reste du code s'en occupe.
  persist(key, value) {
    if (this.staged) {
      this.staged.set(key, value);
      return;
    }
    this.commit(new Map([[key, value]]));
  }

  // Un seul enregistrement par catégorie, même pour une portée ou un soin collectif.
  change(work) {
    if (this.staged) return work();
    const before = this.exportData();
    this.staged = new Map();
    try {
      const result = work();
      this.commit(this.staged, before);
      return result;
    } catch (error) {
      for (const [key, prop] of Object.entries(COLLECTIONS)) this[prop] = before[key];
      throw error;
    } finally {
      this.staged = null;
    }
  }

  commit(changes, before) {
    if (!changes.size) return;
    if (this.unreadable.size) throw new Error('Stockage local illisible. Sauvegardez cet appareil avant de poursuivre.');
    const previous = new Map();
    try {
      const writes = new Map([...changes].map(([key, value]) => [key, JSON.stringify(value)]));
      if (this.prepareSync) this.prepareSync(changes, writes, before);
      for (const [key, value] of writes) {
        previous.set(key, localStorage.getItem(key));
        localStorage.setItem(key, value);
      }
    } catch (error) {
      for (const [key, value] of [...previous].reverse()) {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
      throw error;
    }
    this.onChange?.(changes);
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
    if (this.animalIdExists(animal.id)) throw new Error('Numéro déjà utilisé ou lié à un historique.');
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

    // L'identifiant des fiches existantes reste la clé des historiques.
    const number = updates.number || updates.id;
    if (number && number !== animalNumber(this.animals[index]) && this.animalIdExists(number, id)) {
      throw new Error('Ce numéro est déjà utilisé ou lié à un historique.');
    }
    this.animals[index] = { ...this.animals[index], ...updates, id };
    if (number) this.animals[index].number = number;
    this.saveAnimals();
    return this.animals[index];
  }

  // Interdit à un parent d'être son propre descendant, même indirectement.
  wouldCycle(id, parentIds) {
    const stack = parentIds.filter(Boolean);
    const seen = new Set();
    while (stack.length) {
      const next = stack.pop();
      if (next === id) return true;
      if (seen.has(next)) continue;
      seen.add(next);
      const parent = this.getAnimal(next);
      if (parent) stack.push(...[parent.motherId, parent.fatherId].filter(Boolean));
    }
    return false;
  }

  getAnimal(id) {
    return this.animals.find(a => a.id === id);
  }

  animalIdExists(id, except = null) {
    if (this.animals.some(a => a.id !== except && (a.id === id || a.number === id))) return true;
    if (id === except) return false;
    return [this.health, this.weights, this.production].some(list => list.some(e => e.animalId === id))
      || this.photos.some(e => e.id === id)
      || this.reproduction.some(e => e.femaleId === id || e.maleId === id || e.kidIds?.includes(id))
      || this.animals.some(a => a.motherId === id || a.fatherId === id);
  }

  // Identifiant proposé pour un chevreau: ID de la mère + année + rang.
  // `taken` couvre les identifiants déjà proposés dans le formulaire en cours.
  generateKidId(motherId, birthDate, taken = []) {
    const year = (parseDate(birthDate) || today()).getFullYear().toString().slice(-2);
    const base = `${this.getAnimal(motherId)?.number || motherId}-${year}`;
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

  validateMilking(prod, except = null) {
    if (!Number.isFinite(prod.quantity) || prod.quantity <= 0) throw new Error('Indiquez une quantité positive.');
    if (!isValidDate(prod.date) || prod.date > toISODate(today())) throw new Error('Vérifiez la date de traite.');
    const animal = this.getAnimal(prod.animalId);
    if (!animal || animal.gender !== 'F' || animal.birthDate > prod.date || (animal.exitDate && animal.exitDate < prod.date)) {
      throw new Error('La chèvre doit être présente à la date de la traite.');
    }
    if (!prod.time && except && !this.getProduction(except)?.time) return; // entrée historique
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(prod.time)) throw new Error('Précisez l’heure de traite.');
    if (this.production.some(p => p.id !== except && p.animalId === prod.animalId && p.date === prod.date && p.time === prod.time)) {
      throw new Error(`${animal.name} a déjà une traite à ${prod.time} le ${formatDate(prod.date)}. Corrigez la ligne dans l’historique ou changez l’heure.`);
    }
  }

  addProduction(prod) {
    return this.addProductionBatch(prod.date, [prod])[0];
  }

  // Une séance ajoute une ligne par chèvre. Une correction vise un id précis.
  addProductionBatch(date, entries) {
    const seen = new Set();
    const saved = entries.map(entry => {
      const prod = { quality: '', ...entry, date, id: this.newId(), createdAt: new Date().toISOString() };
      this.validateMilking(prod);
      const slot = JSON.stringify([prod.animalId, prod.time]);
      if (seen.has(slot)) throw new Error('Cette traite figure deux fois dans la saisie.');
      seen.add(slot);
      return prod;
    });
    this.production.push(...saved);
    this.saveProduction();
    return saved;
  }

  updateProduction(id, updates) {
    const index = this.production.findIndex(p => p.id === id);
    if (index === -1) throw new Error('Cette traite n’existe plus. Vérifiez l’historique.');
    const next = { ...this.production[index], ...updates, id };
    this.validateMilking(next, id);
    this.production[index] = next;
    this.saveProduction();
    return next;
  }

  getProduction(id) {
    return this.production.find(p => p.id === id);
  }

  deleteProduction(id) {
    this.production = this.production.filter(p => p.id !== id);
    this.saveProduction();
  }

  getProductionByAnimal(animalId) {
    return this.production.filter(p => p.animalId === animalId).sort(byLatest);
  }

  getProductionOn(date) {
    return this.production.filter(p => p.date === date);
  }

  // Total par mois sur les N derniers mois: [{ month: '2026-08', label: 'août', total }]
  getMonthlyProduction(months = 12) {
    const totals = Object.create(null);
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
        total: Math.round((totals[month] || 0) * 1000) / 1000
      });
    }
    return result;
  }

  // Meilleures laitières sur une période glissante
  getTopProducers(limit = 5, days = 30) {
    const since = toISODate(addDays(today(), 1 - days));
    const totals = Object.create(null);
    this.production.forEach(p => {
      if ((p.date || '') < since || p.date > toISODate(today())) return;
      totals[p.animalId] = (totals[p.animalId] || 0) + parseFloat(p.quantity || 0);
    });

    return Object.entries(totals)
      .map(([animalId, total]) => ({
        animalId,
        name: this.getAnimal(animalId)?.name || 'Inconnu',
        total: Math.round(total * 1000) / 1000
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

  // Un événement ne peut solder qu'une saillie. Sans lien explicite
  // (anciens enregistrements), retenir uniquement la dernière compatible.
  matingFor(event) {
    if (!['diagnostic-gestation', 'mise-bas'].includes(event.type)) return null;
    const min = event.type === 'mise-bas' ? MIN_BIRTH_DAYS : 0;
    const day = parseDate(event.date);
    if (!day) return null;
    const mating = event.matingId ? this.getReproductionEvent(event.matingId)
      : this.getLastMating(event.femaleId, toISODate(addDays(day, -min)));
    if (!mating || mating.type !== 'accouplement' || mating.femaleId !== event.femaleId ||
        mating.date < toISODate(addDays(day, -ABANDONED_DAYS)) ||
        mating.date > toISODate(addDays(day, -min))) return null;
    return mating;
  }

  linkedEvents(mating) {
    return this.reproduction.filter(r => r.femaleId === mating.femaleId && this.matingFor(r)?.id === mating.id).sort(byLatest);
  }

  cycleState(mating) {
    const linked = this.linkedEvents(mating);
    if (linked.some(r => r.type === 'mise-bas')) return 'birth';
    if (linked[0]?.result === 'negative') return 'negative';
    if (this.getLastMating(mating.femaleId)?.id !== mating.id) return 'previous';
    if (linked[0]?.result === 'positive') return 'positive';
    if (linked[0] && !linked[0].result) return 'legacy';
    return 'pending';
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

  getReminders(includeDismissed = false) {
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

    // Seule la saillie la plus récente de chaque femelle alimente son calendrier.
    const latest = new Map();
    for (const r of this.reproduction) {
      if (r.type !== 'accouplement') continue;
      if (!latest.has(r.femaleId) || r.date > latest.get(r.femaleId).date) latest.set(r.femaleId, r);
    }
    latest.forEach(mating => {
        const female = this.getAnimal(mating.femaleId);
        const mated = parseDate(mating.date);
        if (!female || female.exitDate || !mated) return;

        // Accouplement resté sans suite depuis plus d'un an: on n'alerte plus
        if (now > addDays(mated, ABANDONED_DAYS)) return;
        const state = this.cycleState(mating);
        if (['birth', 'negative', 'previous'].includes(state)) return;

        const male = mating.maleId ? this.getAnimal(mating.maleId) : null;
        const withMale = male ? ` (saillie par ${male.name})` : '';

        if (state === 'pending') {
          push(`${mating.id}-diagnostic`, addDays(mated, DIAGNOSTIC_DAYS), 'diagnostic', female,
            'Diagnostic de gestation',
            `${DIAGNOSTIC_DAYS} jours après l'accouplement du ${formatDate(mating.date)}${withMale}`);
        }

        push(`${mating.id}-tarissement`, addDays(mated, DRYING_OFF_DAYS), 'tarissement', female,
          'Tarissement',
          'Échéance indicative à confirmer selon le suivi de la chèvre.');

        const birthDate = addDays(mated, GESTATION_DAYS);
        const late = now > birthDate;
        push(`${mating.id}-mise-bas`, birthDate, 'mise-bas', female,
          late ? 'Mise bas non enregistrée' : 'Mise bas prévue',
          late
            ? `Prévue le ${formatDate(toISODate(birthDate))}, aucune mise bas saisie depuis`
            : `${GESTATION_DAYS} jours après l'accouplement du ${formatDate(mating.date)}${withMale}`);
      });

    // Un contrôle personnalisé est clos par son soin de suivi, sans
    // masquer les autres contrôles prévus pour le même animal.
    const followed = new Set(this.health.map(h => h.followUpOf).filter(Boolean));
    for (const h of this.health) {
      const animal = this.getAnimal(h.animalId);
      if (!animal || animal.exitDate || !isValidDate(h.nextDate) || followed.has(h.id)) continue;
      push(`${h.id}-suivi`, parseDate(h.nextDate), 'suivi', animal, 'Suivi de soin',
        `${h.description} · soin du ${formatDate(h.date)}`);
    }

    // Rappels annuels de vaccination
    this.getActiveAnimals().forEach(animal => {
      const last = this.health
        .filter(h => h.animalId === animal.id && h.type === 'vaccination')
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
      if (!last || last.nextDate || followed.has(last.id)) return;

      const lastDate = parseDate(last.date);
      if (!lastDate) return;

      push(`${last.id}-vaccination`, addDays(lastDate, VACCINATION_INTERVAL), 'vaccination', animal,
        'Rappel de vaccination',
        `${last.description} — dernière injection le ${formatDate(last.date)}`);
    });

    return reminders
      .filter(r => includeDismissed || !this.dismissed.includes(r.id))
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
    return /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(entry?.dataUrl) ? entry.dataUrl : null;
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
    const saved = this.load('supplements');
    return saved.length ? saved : structuredClone(DEFAULT_SUPPLEMENTS);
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

  dailySupplements() {
    // Conserver les anciens paramètres mais ne pas inclure le vermifuge
    // du tableur dans les quantités d'aliments à distribuer chaque jour.
    return this.supplements.filter(s => !s.excluded && s.id !== 'panacur' && !/panacur/i.test(s.name));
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
      doses: this.dailySupplements().map(s => ({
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
    return this.dailySupplements().map(s => {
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
  getStats(reminders = this.getReminders()) {
    const active = this.getActiveAnimals();
    const urgent = reminders.filter(r => r.days <= 7).length;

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
    return milkTotal(this.getProductionOn(date));
  }

  getAverageAge() {
    const active = this.getActiveAnimals().filter(a => isValidDate(a.birthDate));
    if (active.length === 0) return null;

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
  // Seule la catégorie fait foi: deviner d'après le libellé du produit
  // menait à des classements erronés. Un soin doit donc être saisi avec
  // le type "Purge / Vermifuge" pour apparaître ici.
  getRecentDewormings(limit = Infinity) {
    const derniere = new Map();

    this.health
      .filter(h => h.type === 'purge' && this.getAnimal(h.animalId) && !this.getAnimal(h.animalId).exitDate)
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
      events.push({ animalId: h.animalId, date: h.date, createdAt: h.createdAt, emoji: '🏥', description: `${name(h.animalId)}: ${h.description}` });
    });

    this.production.forEach(p => {
      events.push({ animalId: p.animalId, date: p.date, time: p.time, createdAt: p.createdAt, emoji: '🥛', description: `${name(p.animalId)}: ${litres(Number(p.quantity))} de lait${p.time ? ` à ${p.time}` : ''}` });
    });

    this.reproduction.forEach(r => {
      const kids = r.kidIds && r.kidIds.length ? ` — ${r.kidIds.length} chevreau(x)` : '';
      events.push({ animalId: r.femaleId, date: r.date, createdAt: r.createdAt, emoji: '👶', description: `${r.type}: ${name(r.femaleId)}${kids}` });
    });

    this.weights.forEach(w => {
      events.push({ animalId: w.animalId, date: w.date, createdAt: w.createdAt, emoji: '⚖️', description: `${name(w.animalId)}: ${w.weight} kg` });
    });

    this.animals.filter(a => a.exitDate).forEach(a => {
      events.push({ animalId: a.id, date: a.exitDate, emoji: '📤', description: `${a.name}: sortie (${a.exitReason})` });
    });

    return events
      .filter(e => e.date)
      .sort(byLatest)
      .slice(0, limit);
  }

  // ---------- Sauvegarde ----------
  exportData() {
    const copy = { schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString() };
    for (const [key, prop] of Object.entries(COLLECTIONS)) copy[key] = structuredClone(this[prop]);
    if (this.unreadable.size) {
      copy.unreadable = Object.fromEntries([...this.unreadable].map(key => [key, localStorage.getItem(key)]));
    }
    return copy;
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

// Contrôle local non destructif. Aucun contenu du fichier n'est exécuté ou importé.
function verifyBackup(copy) {
  if (!copy || copy.schemaVersion !== SCHEMA_VERSION || !Number.isFinite(Date.parse(copy.exportedAt)) || copy.unreadable) {
    throw new Error('Version inconnue ou copie incomplète.');
  }
  for (const key of Object.keys(COLLECTIONS)) {
    const list = copy[key];
    const ids = new Set();
    if (!Array.isArray(list)) throw new Error('Catégorie manquante : ' + key);
    for (const item of list) {
      const id = key === 'dismissedReminders' ? item : item?.id;
      if (!id || typeof id !== 'string' || ids.has(id)) throw new Error('Identifiant absent ou répété : ' + key);
      ids.add(id);
      if (['weights','health','reproduction','production'].includes(key) && !isValidDate(item.date)) {
        throw new Error('Date incorrecte : ' + key);
      }
    }
  }
  const animals = new Set(copy.animals.map(a => a.id));
  const requireAnimal = id => {
    if (!animals.has(id)) throw new Error('Une référence ne correspond à aucune fiche. Conservez le fichier.');
  };
  for (const a of copy.animals) {
    if (a.motherId) requireAnimal(a.motherId);
    if (a.fatherId) requireAnimal(a.fatherId);
  }
  for (const entry of [...copy.weights, ...copy.production, ...copy.health]) requireAnimal(entry.animalId);
  for (const entry of copy.reproduction) {
    requireAnimal(entry.femaleId);
    if (entry.maleId) requireAnimal(entry.maleId);
    for (const kid of entry.kidIds || []) requireAnimal(kid);
  }
  for (const photo of copy.photos) requireAnimal(photo.id);
}
