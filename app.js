// App Controller
class CaprinApp {
  constructor() {
    this.currentPage = 'dashboard';
    this.editingAnimalId = null;
    this.init();
  }

  init() {
    this.setupEventListeners();
    this.renderDashboard();
  }

  setupEventListeners() {
    // Navigation
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const page = e.target.dataset.page;
        this.switchPage(page);
      });
    });

    // Animal Modal
    document.getElementById('addAnimalBtn').addEventListener('click', () => {
      this.editingAnimalId = null;
      this.openModal('animalModal');
    });

    document.getElementById('animalForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveAnimal();
    });

    // Health Modal
    document.getElementById('addHealthBtn').addEventListener('click', () => {
      this.openModal('healthModal');
      this.populateAnimalSelect('healthAnimal', 'F');
    });

    document.getElementById('healthForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveHealth();
    });

    document.getElementById('healthFilter').addEventListener('change', (e) => {
      this.renderHealth(e.target.value);
    });

    // Production Modal
    document.getElementById('addProductionBtn').addEventListener('click', () => {
      this.openModal('productionModal');
      this.populateAnimalSelect('productionAnimal', 'F');
    });

    document.getElementById('productionForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveProduction();
    });

    // Reproduction Modal
    document.getElementById('addReproductionBtn').addEventListener('click', () => {
      this.openModal('reproductionModal');
      this.populateAnimalSelect('reproFemale', 'F');
      this.populateAnimalSelect('reproMale', 'M');
    });

    document.getElementById('reproductionForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveReproduction();
    });

    document.getElementById('reproType').addEventListener('change', (e) => {
      this.updateReproFields(e.target.value);
    });

    // Search
    document.getElementById('searchAnimals').addEventListener('input', (e) => {
      this.renderAnimals(e.target.value);
    });

    // Modal closes
    document.querySelectorAll('.close').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.target.closest('.modal').classList.remove('active');
      });
    });

    // Close modal when clicking outside
    window.addEventListener('click', (e) => {
      if (e.target.classList.contains('modal')) {
        e.target.classList.remove('active');
      }
    });
  }

  // Pages
  switchPage(page) {
    this.currentPage = page;

    // Update nav
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.classList.remove('active');
      if (btn.dataset.page === page) btn.classList.add('active');
    });

    // Hide all pages
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));

    // Show selected page
    document.getElementById(page).classList.add('active');

    // Render page content
    switch (page) {
      case 'dashboard':
        this.renderDashboard();
        break;
      case 'animals':
        this.renderAnimals();
        break;
      case 'health':
        this.renderHealth();
        break;
      case 'production':
        this.renderProduction();
        break;
      case 'reproduction':
        this.renderReproduction();
        break;
    }
  }

  // Dashboard
  renderDashboard() {
    const stats = data.getStats();

    document.getElementById('totalAnimals').textContent = stats.totalAnimals;
    document.getElementById('femaleCount').textContent = stats.femaleCount;
    document.getElementById('maleCount').textContent = stats.maleCount;
    document.getElementById('totalProduction').textContent = stats.totalProduction + 'L';
    document.getElementById('averageAge').textContent = stats.averageAge + 'ans';
    document.getElementById('healthyCount').textContent = stats.healthyCount;

    const events = data.getRecentEvents();
    const eventsList = document.getElementById('recentEvents');

    if (events.length === 0) {
      eventsList.innerHTML = '<p class="empty-message">Aucun événement pour le moment</p>';
      return;
    }

    eventsList.innerHTML = events.map(event => `
      <div class="event-item">
        <div>
          <span style="font-size: 1.2em; margin-right: 10px;">${event.emoji}</span>
          <strong>${event.description}</strong>
          <br>
          <small style="color: var(--gray);">${new Date(event.date).toLocaleDateString('fr-FR')}</small>
        </div>
      </div>
    `).join('');
  }

  // Animals
  renderAnimals(searchTerm = '') {
    const animalsList = document.getElementById('animalsList');
    let animals = data.animals;

    if (searchTerm) {
      animals = animals.filter(a =>
        a.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        a.id.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    if (animals.length === 0) {
      animalsList.innerHTML = '<p class="empty-message">Aucun caprin enregistré. Commencez par en ajouter un!</p>';
      return;
    }

    animalsList.innerHTML = animals.map(animal => {
      const age = this.calculateAge(animal.birthDate);
      const gender = animal.gender === 'F' ? '🐐' : '🐏';

      return `
        <div class="animal-card" onclick="app.showAnimalDetail('${animal.id}')">
          <div class="animal-header">
            <span class="animal-name">${animal.name}</span>
            <span class="animal-gender">${gender}</span>
          </div>
          <div class="animal-info">
            <span><strong>ID:</strong> ${animal.id}</span>
            <span><strong>Race:</strong> ${animal.breed || 'Non spécifiée'}</span>
            <span><strong>Âge:</strong> ${age} ans</span>
            <span><strong>Statut:</strong> ${animal.status}</span>
            ${animal.weight ? `<span><strong>Poids:</strong> ${animal.weight} kg</span>` : ''}
          </div>
          <div class="animal-actions">
            <button class="btn btn-primary btn-small" onclick="event.stopPropagation(); app.editAnimal('${animal.id}')">Modifier</button>
            <button class="btn btn-danger btn-small" onclick="event.stopPropagation(); app.deleteAnimal('${animal.id}')">Supprimer</button>
          </div>
        </div>
      `;
    }).join('');
  }

  showAnimalDetail(animalId) {
    const animal = data.getAnimal(animalId);
    const health = data.getHealthByAnimal(animalId);
    const production = data.getProductionByAnimal(animalId);

    const age = this.calculateAge(animal.birthDate);
    const gender = animal.gender === 'F' ? 'Femelle' : 'Mâle';

    const content = `
      <h2>${animal.name}</h2>
      <div style="background: var(--light); padding: 20px; border-radius: 6px; margin-bottom: 20px;">
        <p><strong>ID:</strong> ${animal.id}</p>
        <p><strong>Sexe:</strong> ${gender}</p>
        <p><strong>Race:</strong> ${animal.breed || 'Non spécifiée'}</p>
        <p><strong>Âge:</strong> ${age} ans</p>
        <p><strong>Date de naissance:</strong> ${new Date(animal.birthDate).toLocaleDateString('fr-FR')}</p>
        <p><strong>Poids:</strong> ${animal.weight || 'Non enregistré'} kg</p>
        <p><strong>Statut:</strong> ${animal.status}</p>
        ${animal.notes ? `<p><strong>Notes:</strong> ${animal.notes}</p>` : ''}
      </div>

      <h3>Événements de santé (${health.length})</h3>
      ${health.length > 0 ? health.map(h => `
        <div style="background: var(--light); padding: 15px; border-radius: 6px; margin-bottom: 10px;">
          <strong>${h.description}</strong> - ${h.type}
          <br><small>${new Date(h.date).toLocaleDateString('fr-FR')}</small>
        </div>
      `).join('') : '<p style="color: var(--gray);">Aucun événement de santé</p>'}

      <h3>Production de lait (${production.length})</h3>
      ${production.length > 0 ? production.map(p => `
        <div style="background: var(--light); padding: 15px; border-radius: 6px; margin-bottom: 10px;">
          <strong>${p.quantity}L</strong> - ${new Date(p.date).toLocaleDateString('fr-FR')}
          ${p.quality ? `<br><small>${p.quality}</small>` : ''}
        </div>
      `).join('') : '<p style="color: var(--gray);">Aucune production enregistrée</p>'}
    `;

    document.getElementById('detailContent').innerHTML = content;
    this.openModal('detailModal');
  }

  saveAnimal() {
    const animal = {
      id: document.getElementById('animalId').value,
      name: document.getElementById('animalName').value,
      gender: document.getElementById('animalGender').value,
      breed: document.getElementById('animalBreed').value,
      birthDate: document.getElementById('animalBirth').value,
      weight: parseFloat(document.getElementById('animalWeight').value) || null,
      status: document.getElementById('animalStatus').value,
      notes: document.getElementById('animalNotes').value
    };

    if (this.editingAnimalId) {
      data.updateAnimal(this.editingAnimalId, animal);
    } else {
      data.addAnimal(animal);
    }

    this.closeAllModals();
    this.renderAnimals();
    this.renderDashboard();
  }

  editAnimal(animalId) {
    const animal = data.getAnimal(animalId);
    this.editingAnimalId = animalId;

    document.getElementById('animalId').value = animal.id;
    document.getElementById('animalName').value = animal.name;
    document.getElementById('animalGender').value = animal.gender;
    document.getElementById('animalBreed').value = animal.breed;
    document.getElementById('animalBirth').value = animal.birthDate;
    document.getElementById('animalWeight').value = animal.weight || '';
    document.getElementById('animalStatus').value = animal.status;
    document.getElementById('animalNotes').value = animal.notes || '';

    this.openModal('animalModal');
  }

  deleteAnimal(animalId) {
    if (confirm('Êtes-vous sûr de vouloir supprimer ce caprin?')) {
      data.deleteAnimal(animalId);
      this.renderAnimals();
      this.renderDashboard();
    }
  }

  // Health
  renderHealth(typeFilter = '') {
    const healthList = document.getElementById('healthList');
    let events = data.health;

    if (typeFilter) {
      events = events.filter(h => h.type === typeFilter);
    }

    events.sort((a, b) => new Date(b.date) - new Date(a.date));

    if (events.length === 0) {
      healthList.innerHTML = '<p class="empty-message">Aucun événement de santé enregistré</p>';
      return;
    }

    healthList.innerHTML = events.map(event => {
      const animal = data.getAnimal(event.animalId);
      return `
        <div class="health-item ${event.type}">
          <div class="health-header">
            <span class="health-type">${event.type.toUpperCase()}</span>
            <span class="health-date">${new Date(event.date).toLocaleDateString('fr-FR')}</span>
          </div>
          <div class="health-description">${event.description}</div>
          <div class="health-animal">${animal?.name || 'Inconnu'}</div>
          ${event.cost ? `<small style="color: var(--warning);">Coût: ${event.cost}€</small>` : ''}
          <button class="btn btn-danger btn-small" style="margin-top: 10px;" onclick="app.deleteHealthEvent('${event.id}')">Supprimer</button>
        </div>
      `;
    }).join('');
  }

  saveHealth() {
    const event = {
      animalId: document.getElementById('healthAnimal').value,
      type: document.getElementById('healthType').value,
      description: document.getElementById('healthDescription').value,
      date: document.getElementById('healthDate').value,
      cost: parseFloat(document.getElementById('healthCost').value) || 0,
      notes: document.getElementById('healthNotes').value
    };

    data.addHealthEvent(event);
    this.closeAllModals();
    this.renderHealth();
    this.renderDashboard();
  }

  deleteHealthEvent(eventId) {
    if (confirm('Supprimer cet événement?')) {
      data.deleteHealthEvent(eventId);
      this.renderHealth();
      this.renderDashboard();
    }
  }

  // Production
  renderProduction() {
    const productionList = document.getElementById('productionList');

    // Statistiques
    const totalLitres = data.production.reduce((sum, p) => sum + parseFloat(p.quantity || 0), 0);
    const avgProduction = data.production.length > 0 ? (totalLitres / data.production.length).toFixed(1) : 0;

    document.getElementById('totalLitres').textContent = totalLitres.toFixed(1) + 'L';
    document.getElementById('averageProduction').textContent = avgProduction + 'L';

    if (data.production.length === 0) {
      productionList.innerHTML = '<p class="empty-message">Aucune production enregistrée</p>';
      return;
    }

    const productions = data.production
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    productionList.innerHTML = productions.map(prod => {
      const animal = data.getAnimal(prod.animalId);
      return `
        <div class="production-item">
          <div class="production-info">
            <div class="production-animal">${animal?.name || 'Inconnu'}</div>
            <div class="production-date">${new Date(prod.date).toLocaleDateString('fr-FR')}</div>
            ${prod.quality ? `<small style="color: var(--gray);">${prod.quality}</small>` : ''}
          </div>
          <div class="production-quantity">${prod.quantity}L</div>
          <button class="btn btn-danger btn-small" onclick="app.deleteProduction('${prod.id}')">Supprimer</button>
        </div>
      `;
    }).join('');
  }

  saveProduction() {
    const prod = {
      animalId: document.getElementById('productionAnimal').value,
      date: document.getElementById('productionDate').value,
      quantity: parseFloat(document.getElementById('productionQuantity').value),
      quality: document.getElementById('productionQuality').value
    };

    data.addProduction(prod);
    this.closeAllModals();
    this.renderProduction();
    this.renderDashboard();
  }

  deleteProduction(prodId) {
    if (confirm('Supprimer cette production?')) {
      data.deleteProduction(prodId);
      this.renderProduction();
      this.renderDashboard();
    }
  }

  // Reproduction
  renderReproduction() {
    const reproList = document.getElementById('reproductionList');

    if (data.reproduction.length === 0) {
      reproList.innerHTML = '<p class="empty-message">Aucun événement de reproduction enregistré</p>';
      return;
    }

    const events = data.reproduction
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    reproList.innerHTML = events.map(event => {
      const female = data.getAnimal(event.femaleId);
      const male = event.maleId ? data.getAnimal(event.maleId) : null;

      return `
        <div class="repro-item">
          <div class="repro-header">
            <span class="repro-type">${event.type.toUpperCase()}</span>
            <span class="repro-date">${new Date(event.date).toLocaleDateString('fr-FR')}</span>
          </div>
          <div class="repro-details">
            <strong>Femelle:</strong> ${female?.name || 'Inconnu'}
            ${male ? `<br><strong>Mâle:</strong> ${male.name}` : ''}
            ${event.numberOfKids ? `<br><strong>Chevreaux:</strong> ${event.numberOfKids}` : ''}
          </div>
          ${event.notes ? `<small style="color: var(--gray);">${event.notes}</small>` : ''}
          <button class="btn btn-danger btn-small" style="margin-top: 10px;" onclick="app.deleteReproduction('${event.id}')">Supprimer</button>
        </div>
      `;
    }).join('');
  }

  saveReproduction() {
    const event = {
      type: document.getElementById('reproType').value,
      femaleId: document.getElementById('reproFemale').value,
      maleId: document.getElementById('reproMale').value || null,
      date: document.getElementById('reproDate').value,
      numberOfKids: parseInt(document.getElementById('numberOfKids').value) || null,
      notes: document.getElementById('reproNotes').value
    };

    data.addReproductionEvent(event);
    this.closeAllModals();
    this.renderReproduction();
    this.renderDashboard();
  }

  deleteReproduction(eventId) {
    if (confirm('Supprimer cet événement?')) {
      data.deleteReproductionEvent(eventId);
      this.renderReproduction();
      this.renderDashboard();
    }
  }

  updateReproFields(type) {
    const maleField = document.getElementById('maleField');
    const kidsField = document.getElementById('numberOfKidsField');

    if (type === 'accouplement') {
      maleField.style.display = 'block';
      kidsField.style.display = 'none';
    } else if (type === 'mise-bas') {
      maleField.style.display = 'none';
      kidsField.style.display = 'block';
    } else {
      maleField.style.display = 'none';
      kidsField.style.display = 'none';
    }
  }

  // Utilities
  calculateAge(birthDate) {
    const today = new Date();
    const birth = new Date(birthDate);
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();

    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
      age--;
    }

    return age;
  }

  populateAnimalSelect(selectId, gender = null) {
    const select = document.getElementById(selectId);
    select.innerHTML = '<option value="">Sélectionner un caprin</option>';

    let animals = data.animals;
    if (gender) {
      animals = animals.filter(a => a.gender === gender);
    }

    animals.forEach(animal => {
      const option = document.createElement('option');
      option.value = animal.id;
      option.textContent = `${animal.name} (${animal.id})`;
      select.appendChild(option);
    });
  }

  openModal(modalId) {
    document.getElementById(modalId).classList.add('active');
  }

  closeAllModals() {
    document.querySelectorAll('.modal').forEach(modal => {
      modal.classList.remove('active');
    });
    document.getElementById('animalForm').reset();
    document.getElementById('healthForm').reset();
    document.getElementById('productionForm').reset();
    document.getElementById('reproductionForm').reset();
  }
}

// Close modal helper function
function closeModal(modalId) {
  document.getElementById(modalId).classList.remove('active');
}

// Initialize app
const app = new CaprinApp();
