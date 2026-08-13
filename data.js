// Constantes d'élevage (en jours)
const GESTATION_DAYS = 150;        // durée moyenne de gestation d'une chèvre
const DIAGNOSTIC_DAYS = 35;        // échographie / diagnostic de gestation
const DRYING_OFF_DAYS = 90;        // tarissement, ~60 jours avant la mise bas
const OVERDUE_DAYS = 170;          // au-delà, la mise bas aurait dû avoir lieu
const MIN_BIRTH_DAYS = 90;         // en deçà, la mise bas relève d'une gestation antérieure
const ABANDONED_DAYS = 365;        // accouplement trop ancien: on cesse d'alerter
const VACCINATION_INTERVAL = 365;  // rappel annuel

const SCHEMA_VERSION = 2;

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
    this.dismissed = this.load('dismissedReminders');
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

  save(key) {
    localStorage.setItem(key, JSON.stringify(this[key === 'dismissedReminders' ? 'dismissed' : key]));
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
    localStorage.setItem('animals', JSON.stringify(this.animals));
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
    localStorage.setItem('health', JSON.stringify(this.health));
  }

  addHealthEvent(event) {
    event.id = this.newId();
    event.createdAt = new Date().toISOString();
    this.health.push(event);
    this.saveHealth();
    return event;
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
    localStorage.setItem('production', JSON.stringify(this.production));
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
    localStorage.setItem('weights', JSON.stringify(this.weights));
  }

  addWeight(entry) {
    entry.id = this.newId();
    entry.createdAt = new Date().toISOString();
    entry.weight = parseFloat(entry.weight);
    this.weights.push(entry);
    this.saveWeights();
    return entry;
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
    localStorage.setItem('reproduction', JSON.stringify(this.reproduction));
  }

  addReproductionEvent(event) {
    event.id = this.newId();
    event.createdAt = new Date().toISOString();
    this.reproduction.push(event);
    this.saveReproduction();
    return event;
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
    localStorage.setItem('dismissedReminders', JSON.stringify(this.dismissed));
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
      weights: this.weights
    };
  }

  importData(data) {
    if (data.animals) this.animals = data.animals;
    if (data.health) this.health = data.health;
    if (data.production) this.production = data.production;
    if (data.reproduction) this.reproduction = data.reproduction;
    if (data.weights) this.weights = data.weights;

    this.saveAnimals();
    this.saveHealth();
    this.saveProduction();
    this.saveReproduction();
    this.saveWeights();
  }

  clearAll() {
    this.animals = [];
    this.health = [];
    this.production = [];
    this.reproduction = [];
    this.weights = [];
    this.dismissed = [];
    localStorage.clear();
    localStorage.setItem('schemaVersion', String(SCHEMA_VERSION));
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
