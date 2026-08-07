// Data Management avec localStorage
class CaprinData {
  constructor() {
    this.animals = this.loadAnimals();
    this.health = this.loadHealth();
    this.production = this.loadProduction();
    this.reproduction = this.loadReproduction();
  }

  // Animals
  loadAnimals() {
    return JSON.parse(localStorage.getItem('animals')) || [];
  }

  saveAnimals() {
    localStorage.setItem('animals', JSON.stringify(this.animals));
  }

  addAnimal(animal) {
    const id = animal.id || Date.now().toString();
    animal.id = id;
    animal.createdAt = new Date().toISOString();
    this.animals.push(animal);
    this.saveAnimals();
    return animal;
  }

  updateAnimal(id, updates) {
    const index = this.animals.findIndex(a => a.id === id);
    if (index !== -1) {
      this.animals[index] = { ...this.animals[index], ...updates };
      this.saveAnimals();
      return this.animals[index];
    }
  }

  deleteAnimal(id) {
    this.animals = this.animals.filter(a => a.id !== id);
    this.saveAnimals();
  }

  getAnimal(id) {
    return this.animals.find(a => a.id === id);
  }

  // Health Events
  loadHealth() {
    return JSON.parse(localStorage.getItem('health')) || [];
  }

  saveHealth() {
    localStorage.setItem('health', JSON.stringify(this.health));
  }

  addHealthEvent(event) {
    const id = Date.now().toString();
    event.id = id;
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
    return this.health.filter(h => h.animalId === animalId);
  }

  // Production
  loadProduction() {
    return JSON.parse(localStorage.getItem('production')) || [];
  }

  saveProduction() {
    localStorage.setItem('production', JSON.stringify(this.production));
  }

  addProduction(prod) {
    const id = Date.now().toString();
    prod.id = id;
    prod.createdAt = new Date().toISOString();
    this.production.push(prod);
    this.saveProduction();
    return prod;
  }

  deleteProduction(id) {
    this.production = this.production.filter(p => p.id !== id);
    this.saveProduction();
  }

  getProductionByAnimal(animalId) {
    return this.production.filter(p => p.animalId === animalId);
  }

  // Reproduction
  loadReproduction() {
    return JSON.parse(localStorage.getItem('reproduction')) || [];
  }

  saveReproduction() {
    localStorage.setItem('reproduction', JSON.stringify(this.reproduction));
  }

  addReproductionEvent(event) {
    const id = Date.now().toString();
    event.id = id;
    event.createdAt = new Date().toISOString();
    this.reproduction.push(event);
    this.saveReproduction();
    return event;
  }

  deleteReproductionEvent(id) {
    this.reproduction = this.reproduction.filter(r => r.id !== id);
    this.saveReproduction();
  }

  // Statistics
  getStats() {
    const stats = {
      totalAnimals: this.animals.length,
      femaleCount: this.animals.filter(a => a.gender === 'F').length,
      maleCount: this.animals.filter(a => a.gender === 'M').length,
      totalProduction: this.getTotalProduction(),
      averageAge: this.getAverageAge(),
      healthyCount: this.getHealthyCount()
    };
    return stats;
  }

  getTotalProduction() {
    const today = new Date().toISOString().split('T')[0];
    return this.production
      .filter(p => p.date === today)
      .reduce((sum, p) => sum + parseFloat(p.quantity || 0), 0)
      .toFixed(1);
  }

  getAverageAge() {
    if (this.animals.length === 0) return 0;

    const today = new Date();
    const totalAge = this.animals.reduce((sum, animal) => {
      const birth = new Date(animal.birthDate);
      const age = today.getFullYear() - birth.getFullYear();
      return sum + age;
    }, 0);

    return Math.round(totalAge / this.animals.length);
  }

  getHealthyCount() {
    // Un caprin est sain s'il n'a pas d'événement de santé critique récemment
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const sickAnimals = new Set();
    this.health.forEach(event => {
      if (['traitement', 'visite-vet'].includes(event.type)) {
        const eventDate = new Date(event.date);
        if (eventDate > thirtyDaysAgo) {
          sickAnimals.add(event.animalId);
        }
      }
    });

    return this.animals.length - sickAnimals.size;
  }

  getRecentEvents(limit = 5) {
    const allEvents = [];

    // Events de santé
    this.health.forEach(h => {
      allEvents.push({
        type: 'health',
        date: h.date,
        description: `${this.getAnimal(h.animalId)?.name || 'Inconnu'}: ${h.description}`,
        emoji: '🏥'
      });
    });

    // Events de production
    this.production.forEach(p => {
      allEvents.push({
        type: 'production',
        date: p.date,
        description: `${this.getAnimal(p.animalId)?.name || 'Inconnu'}: ${p.quantity}L de lait`,
        emoji: '🥛'
      });
    });

    // Events de reproduction
    this.reproduction.forEach(r => {
      allEvents.push({
        type: 'reproduction',
        date: r.date,
        description: `${r.type}: ${this.getAnimal(r.femaleId)?.name || 'Inconnu'}`,
        emoji: '👶'
      });
    });

    return allEvents
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, limit);
  }

  // Export data
  exportData() {
    return {
      animals: this.animals,
      health: this.health,
      production: this.production,
      reproduction: this.reproduction
    };
  }

  // Import data
  importData(data) {
    if (data.animals) this.animals = data.animals;
    if (data.health) this.health = data.health;
    if (data.production) this.production = data.production;
    if (data.reproduction) this.reproduction = data.reproduction;

    this.saveAnimals();
    this.saveHealth();
    this.saveProduction();
    this.saveReproduction();
  }

  // Clear all data
  clearAll() {
    this.animals = [];
    this.health = [];
    this.production = [];
    this.reproduction = [];

    localStorage.clear();
  }
}

// Instance globale
const data = new CaprinData();
