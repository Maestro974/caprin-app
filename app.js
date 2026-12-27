// App Controller
const REMINDER_ICONS = {
  'mise-bas': '👶',
  'diagnostic': '🔍',
  'tarissement': '🚱',
  'vaccination': '💉'
};

const HEALTH_LABELS = {
  purge: 'Purge / Vermifuge',
  vaccination: 'Vaccination',
  traitement: 'Traitement',
  observation: 'Observation',
  'visite-vet': 'Visite vétérinaire'
};

const EXIT_LABELS = {
  vendu: 'Vendu',
  mort: 'Mort',
  abattu: 'Abattu',
  perdu: 'Perdu / volé'
};

class CaprinApp {
  constructor() {
    this.currentPage = 'dashboard';
    this.editingAnimalId = null;
    this.exitingAnimalId = null;
    this.weighingAnimalId = null;
    this.animalFilter = 'actifs';
    this.animalSearch = '';
    this.reminderFilter = '';
    this.init();
  }

  init() {
    this.setupEventListeners();
    this.renderDashboard();
    this.updateReminderBadge();
  }

  setupEventListeners() {
    // Navigation
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => this.switchPage(btn.dataset.page));
    });

    // Actions déléguées: les listes sont regénérées en permanence,
    // on écoute au niveau du document via les attributs data-action.
    document.addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      this.handleAction(target.dataset.action, target.dataset.id, target);
    });

    // Caprins
    document.getElementById('addAnimalBtn').addEventListener('click', () => this.openAnimalModal());
    document.getElementById('animalForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveAnimal();
    });
    document.getElementById('searchAnimals').addEventListener('input', (e) => {
      this.animalSearch = e.target.value;
      this.renderAnimals();
    });
    document.getElementById('animalFilter').addEventListener('change', (e) => {
      this.animalFilter = e.target.value;
      this.renderAnimals();
    });

    // Santé
    document.getElementById('addHealthBtn').addEventListener('click', () => this.openHealthModal());

    // Photos
    document.getElementById('photoInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      e.target.value = '';        // permet de resélectionner le même fichier
      if (file) this.savePhoto(file);
    });
    document.getElementById('healthForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveHealth();
    });
    document.getElementById('healthFilter').addEventListener('change', (e) => {
      this.renderHealth(e.target.value);
    });

    // Production
    document.getElementById('addProductionBtn').addEventListener('click', () => {
      this.editingProductionId = null;
      this.resetForm('productionForm');
      this.populateAnimalSelect('productionAnimal', 'F');
      this.setToday('productionDate');
      document.getElementById('productionModalTitle').textContent = 'Ajouter une production de lait';
      this.openModal('productionModal');
    });
    document.getElementById('productionForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveProduction();
    });

    // Traite rapide
    document.getElementById('quickMilkBtn').addEventListener('click', () => this.openQuickMilk());
    document.getElementById('quickMilkDate').addEventListener('change', () => this.renderQuickMilkList());
    document.getElementById('quickMilkForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveQuickMilk();
    });
    document.getElementById('quickMilkList').addEventListener('input', () => this.updateQuickMilkTotal());

    // Écran d'accès
    document.getElementById('lockForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const field = document.getElementById('lockPassword');
      if (Lock.unlock(field.value)) {
        Lock.guard();
        this.refresh();
      } else {
        document.getElementById('lockError').hidden = false;
        field.select();
      }
    });

    // Détail de l'état de synchronisation
    document.getElementById('syncStatus').addEventListener('click', () => {
      const el = document.getElementById('syncStatus');
      const verrou = Lock.required() ? '\n\nVerrouiller cet appareil : effacez le mot de passe enregistré.' : '';
      alert(el.title + verrou);
    });

    // Alimentation
    document.getElementById('simWeight').addEventListener('input', () => this.renderSimulation());
    document.getElementById('editSupplementsBtn').addEventListener('click', () => this.openSupplementsEditor());
    document.getElementById('addSupplementBtn').addEventListener('click', () => this.addSupplementCard());
    document.getElementById('resetSupplementsBtn').addEventListener('click', () => {
      if (confirm('Revenir aux calculs du tableur d\'origine ? Vos modifications seront perdues.')) {
        document.getElementById('supplementsEditor').innerHTML =
          DEFAULT_SUPPLEMENTS.map(s => this.supplementCard(s)).join('');
      }
    });
    document.getElementById('supplementsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveSupplements();
    });
    document.getElementById('supplementsEditor').addEventListener('change', (e) => {
      if (e.target.classList.contains('supp-mode')) this.toggleSupplementFields(e.target.closest('.supp-card'));
    });

    // Reproduction
    document.getElementById('addReproductionBtn').addEventListener('click', () => {
      this.editingReproId = null;
      this.resetForm('reproductionForm');
      this.populateAnimalSelect('reproFemale', 'F');
      this.populateAnimalSelect('reproMale', 'M');
      this.setToday('reproDate');
      document.getElementById('reproModalTitle').textContent = 'Ajouter un événement de reproduction';
      this.updateReproFields('');
      this.openModal('reproductionModal');
    });
    document.getElementById('reproductionForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveReproduction();
    });
    document.getElementById('reproType').addEventListener('change', (e) => {
      this.updateReproFields(e.target.value);
    });
    document.getElementById('reproFemale').addEventListener('change', () => this.onRepoFemaleChange());
    document.getElementById('reproDate').addEventListener('change', () => this.onRepoFemaleChange());
    document.getElementById('addKidBtn').addEventListener('click', () => this.addKidRow());

    // Pesées
    document.getElementById('weightForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveWeight();
    });

    // Sorties du troupeau
    document.getElementById('exitForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveExit();
    });
    document.getElementById('exitReason').addEventListener('change', (e) => {
      document.getElementById('exitPriceField').style.display =
        e.target.value === 'vendu' ? 'block' : 'none';
    });

    // Rappels
    document.getElementById('reminderFilter').addEventListener('change', (e) => {
      this.reminderFilter = e.target.value;
      this.renderReminders();
    });
    document.getElementById('restoreRemindersBtn').addEventListener('click', () => {
      data.restoreReminders();
      this.renderReminders();
      this.updateReminderBadge();
    });

    const menu = document.getElementById('menuToggle');
    menu.onclick = () => menu.setAttribute('aria-expanded', menu.getAttribute('aria-expanded') !== 'true');
    menu.closest('nav').addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        menu.setAttribute('aria-expanded', 'false');
        menu.focus();
      }
    });
    document.getElementById('startMilk').onclick = () => this.openQuickMilk();
    document.getElementById('startCare').onclick = () => this.openHealthModal();
    document.getElementById('findAnimal').onclick = () => {
      this.switchPage('animals');
      document.getElementById('searchAnimals').select();
    };
    document.getElementById('resetSearch').onclick = () => {
      const field = document.getElementById('searchAnimals');
      field.value = this.animalSearch = '';
      document.getElementById('animalFilter').value = this.animalFilter = 'actifs';
      this.renderAnimals();
      field.focus();
    };
    document.querySelectorAll('dialog.modal').forEach(dialog => {
      const title = dialog.querySelector('h2');
      if (title) {
        title.id ||= dialog.id + 'Title';
        dialog.setAttribute('aria-labelledby', title.id);
      } else dialog.setAttribute('aria-label', 'Fiche du caprin');
      dialog.querySelector('.close').onclick = () => dialog.close();
    });
  }

  handleAction(action, id, element) {
    switch (action) {
      case 'animal-detail': this.showAnimalDetail(id); break;
      case 'animal-edit': this.editAnimal(id); break;
      case 'animal-delete': this.deleteAnimal(id); break;
      case 'animal-exit': this.openExitModal(id); break;
      case 'animal-return': this.cancelExit(id); break;
      case 'add-weight': this.openWeightModal(id); break;
      case 'add-health': this.openHealthModal(id); break;
      case 'add-photo':
        this.photoForAnimalId = id;
        document.getElementById('photoInput').click();
        break;
      case 'delete-photo': this.removePhoto(id); break;
      case 'delete-weight': this.deleteWeight(id, element.dataset.animal); break;
      case 'delete-health': this.deleteHealthEvent(id, element.dataset.animal); break;
      case 'delete-production': this.deleteProduction(id); break;
      case 'delete-repro': this.deleteReproduction(id); break;
      case 'edit-health': this.editHealth(id, element.dataset.animal); break;
      case 'edit-production': this.editProduction(id); break;
      case 'edit-repro': this.editReproduction(id); break;
      case 'edit-weight': this.editWeight(id, element.dataset.animal); break;
      case 'dismiss-reminder': this.dismissReminder(id); break;
      case 'remove-kid': element.closest('.kid-row').remove(); break;
      case 'delete-supplement': element.closest('.supp-card').remove(); break;
      case 'add-threshold':
        element.previousElementSibling.insertAdjacentHTML('beforeend', this.thresholdRow());
        break;
      case 'remove-threshold': {
        const row = element.closest('.supp-threshold-row');
        if (row.parentElement.children.length > 1) row.remove();
        break;
      }
      case 'goto-reminders': this.switchPage('reminders'); break;
      case 'seed-herd': {
        const a = Seed.apply();
        const total = a.animals + a.weights + a.health + a.reproduction;
        alert(total
          ? `Import terminé :\n${a.animals} caprin(s)\n${a.weights} pesée(s)\n${a.health} soin(s)\n${a.reproduction} saillie(s)`
          : 'Toutes les données de référence sont déjà présentes.');
        this.refresh();
        break;
      }
    }
  }

  // ---------- Pages ----------
  switchPage(page) {
    this.currentPage = page;
    document.getElementById('menuToggle').setAttribute('aria-expanded', 'false');

    document.querySelectorAll('.nav-btn').forEach(btn => {
      if (btn.dataset.page === page) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
      btn.classList.toggle('active', btn.dataset.page === page);
    });
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById(page).classList.add('active');
    const heading = document.querySelector('.page.active h1');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });

    switch (page) {
      case 'dashboard': this.renderDashboard(); break;
      case 'reminders': this.renderReminders(); break;
      case 'animals': this.renderAnimals(); break;
      case 'health': this.renderHealth(document.getElementById('healthFilter').value); break;
      case 'feeding': this.renderFeeding(); break;
      case 'production': this.renderProduction(); break;
      case 'reproduction': this.renderReproduction(); break;
    }
  }

  // Rafraîchit la page courante + les indicateurs globaux
  refresh() {
    this.updateReminderBadge();
    switch (this.currentPage) {
      case 'dashboard': this.renderDashboard(); break;
      case 'reminders': this.renderReminders(); break;
      case 'animals': this.renderAnimals(); break;
      case 'health': this.renderHealth(document.getElementById('healthFilter').value); break;
      case 'feeding': this.renderFeeding(); break;
      case 'production': this.renderProduction(); break;
      case 'reproduction': this.renderReproduction(); break;
    }
  }

  // ---------- Dashboard ----------
  renderDashboard() {
    const stats = data.getStats();
    document.getElementById('todayLabel').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

    document.getElementById('totalAnimals').textContent = stats.totalAnimals;
    document.getElementById('femaleCount').textContent = stats.femaleCount;
    document.getElementById('maleCount').textContent = stats.maleCount;
    document.getElementById('totalProduction').textContent = stats.totalProduction.replace('.', ',') + ' L';
    document.getElementById('averageAge').textContent = stats.averageAge.toLocaleString('fr-FR') + (stats.averageAge < 2 ? ' an' : ' ans');
    document.getElementById('healthyCount').textContent = stats.healthyCount;

    const alert = document.getElementById('reminderAlert');
    const urgent = data.getReminders().filter(r => r.days <= 7);
    alert.innerHTML = urgent.length
      ? `
        <div class="alert" data-action="goto-reminders">
          <span class="alert-icon">📅</span>
          <div>
            <strong>${urgent.length} échéance${urgent.length > 1 ? 's' : ''} à traiter</strong>
            <div class="alert-detail">${urgent.slice(0, 3).map(r =>
              `${escapeHtml(r.animalName)} — ${escapeHtml(r.title.toLowerCase())} ${this.relativeDays(r.days)}`
            ).join(' · ')}${urgent.length > 3 ? ' · …' : ''}</div>
          </div>
          <span class="alert-arrow">→</span>
        </div>
      `
      : '';

    const purges = data.getRecentDewormings();
    document.getElementById('dashboardPurges').innerHTML = purges.length
      ? `<div class="purge-list">
          ${purges.map(p => `
            <div class="purge-row" data-action="animal-detail" data-id="${escapeHtml(p.animalId)}">
              <span class="purge-animal">${p.gender === 'F' ? '🐐' : '🐏'} ${escapeHtml(p.animalName)}</span>
              <span class="purge-produit">${escapeHtml(p.description)}</span>
              <span class="purge-date">
                ${formatDate(p.date)}
                <small>${this.depuisQuand(p.days)}</small>
              </span>
            </div>
          `).join('')}
        </div>`
      : `<p class="empty-message">
           Aucune purge enregistrée. Saisissez un soin avec le type
           « Purge / Vermifuge » pour le voir apparaître ici.
         </p>`;

    const events = data.getRecentEvents(8);
    document.getElementById('recentEvents').innerHTML = events.length
      ? events.map(event => `
          <div class="event-item">
            <div>
              <span class="event-emoji">${event.emoji}</span>
              <strong>${escapeHtml(event.description)}</strong>
              <br>
              <small style="color: var(--gray);">${formatDate(event.date)}</small>
            </div>
          </div>
        `).join('')
      : '<p class="empty-message">Aucun événement pour le moment</p>';
  }

  // Ancienneté d'un soin, pour juger d'un coup d'œil s'il faut y revenir
  depuisQuand(days) {
    if (days === null || days === undefined) return '';
    if (days <= 0) return "aujourd'hui";
    if (days === 1) return 'hier';
    if (days < 31) return `il y a ${days} j`;
    const mois = Math.round(days / 30.4);
    return `il y a ${mois} mois`;
  }

  // ---------- Rappels ----------
  relativeDays(days) {
    if (days < 0) return `en retard de ${Math.abs(days)} j`;
    if (days === 0) return "aujourd'hui";
    if (days === 1) return 'demain';
    return `dans ${days} j`;
  }

  updateReminderBadge() {
    const badge = document.getElementById('navReminderBadge');
    const count = data.getReminders().filter(r => r.days <= 7).length;
    badge.textContent = count;
    badge.hidden = count === 0;
  }

  renderReminders() {
    const list = document.getElementById('remindersList');
    let reminders = data.getReminders();

    if (this.reminderFilter === 'urgent') {
      reminders = reminders.filter(r => r.days <= 7);
    } else if (this.reminderFilter) {
      reminders = reminders.filter(r => r.kind === this.reminderFilter);
    }

    if (!reminders.length) {
      list.innerHTML = `<p class="empty-message">Rien à prévoir. Les échéances apparaissent dès qu'un accouplement ou une vaccination est enregistré.</p>`;
      return;
    }

    list.innerHTML = reminders.map(r => `
      <div class="reminder-item ${r.urgency}">
        <div class="reminder-icon">${REMINDER_ICONS[r.kind] || '📌'}</div>
        <div class="reminder-body">
          <div class="reminder-title">${escapeHtml(r.title)}</div>
          <div class="reminder-animal" data-action="animal-detail" data-id="${escapeHtml(r.animalId)}">
            ${escapeHtml(r.animalName)}
          </div>
          <div class="reminder-detail">${escapeHtml(r.detail)}</div>
        </div>
        <div class="reminder-side">
          <div class="reminder-date">${formatDate(r.date)}</div>
          <div class="reminder-days">${this.relativeDays(r.days)}</div>
          <button class="btn btn-secondary btn-small" data-action="dismiss-reminder" data-id="${escapeHtml(r.id)}">Ignorer</button>
        </div>
      </div>
    `).join('');
  }

  dismissReminder(id) {
    data.dismissReminder(id);
    this.renderReminders();
    this.updateReminderBadge();
  }

  // ---------- Caprins ----------
  renderAnimals() {
    const list = document.getElementById('animalsList');

    let animals = this.animalFilter === 'actifs' ? data.getActiveAnimals()
      : this.animalFilter === 'sortis' ? data.getExitedAnimals()
      : data.animals;

    const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const search = normalize(this.animalSearch.trim());
    if (search) {
      animals = animals.filter(a =>
        normalize(a.name).includes(search) ||
        normalize(a.id).includes(search)
      );
    }

    document.getElementById('matches').textContent = animals.length + (animals.length > 1 ? ' caprins' : ' caprin');
    document.getElementById('resetSearch').hidden = !search && this.animalFilter === 'actifs';
    if (!animals.length) {
      list.innerHTML = search
        ? '<p class="empty-message">Aucun caprin ne correspond à cette recherche</p>'
        : this.animalFilter === 'sortis'
          ? '<p class="empty-message">Aucune sortie enregistrée</p>'
          : `<div class="empty-message">
               <p>Aucun caprin enregistré.</p>
               <button class="btn btn-secondary" data-action="seed-herd" style="margin-top:15px;">
                 Réimporter les caprins du tableur
               </button>
             </div>`;
      return;
    }

    animals.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    list.innerHTML = animals.map(animal => {
      const id = escapeHtml(animal.id);
      const weight = data.getLatestWeight(animal.id);
      const children = data.getChildren(animal.id).length;
      const photo = data.getPhoto(animal.id);

      return `
        <div class="animal-card ${animal.exitDate ? 'exited' : ''}" data-action="animal-detail" data-id="${id}">
          <div class="animal-header">
            <button class="animal-name" data-action="animal-detail" data-id="${id}">
              ${photo
                ? `<img class="animal-thumb" src="${photo}" alt="">`
                : `<span class="animal-thumb animal-thumb-empty">${animal.gender === 'F' ? '🐐' : '🐏'}</span>`}
              ${escapeHtml(animal.name)}
            </button>
            <span class="animal-gender">${animal.gender === 'F' ? '🐐' : '🐏'}</span>
          </div>
          ${animal.exitDate ? `<div class="exit-badge">📤 ${escapeHtml(EXIT_LABELS[animal.exitReason] || animal.exitReason)} le ${formatDate(animal.exitDate)}</div>` : ''}
          <div class="animal-info">
            <span><strong>ID:</strong> ${id}</span>
            <span><strong>Race:</strong> ${escapeHtml(animal.breed || 'Non spécifiée')}</span>
            <span><strong>Âge:</strong> ${formatAge(animal.birthDate)}</span>
            <span><strong>Statut:</strong> ${escapeHtml(animal.status || 'actif')}</span>
            ${weight ? `<span><strong>Poids:</strong> ${weight.weight} kg</span>` : ''}
            ${children ? `<span><strong>Descendants:</strong> ${children}</span>` : ''}
          </div>
          <div class="animal-actions">
            <button class="btn btn-primary btn-small" data-action="animal-edit" data-id="${id}">Modifier</button>
            ${animal.exitDate
              ? `<button class="btn btn-secondary btn-small" data-action="animal-return" data-id="${id}">Annuler la sortie</button>`
              : `<button class="btn btn-secondary btn-small" data-action="animal-exit" data-id="${id}">Sortie</button>`}
            <button class="btn btn-danger btn-small" data-action="animal-delete" data-id="${id}">Suppr.</button>
          </div>
        </div>
      `;
    }).join('');
  }

  showAnimalDetail(animalId) {
    const animal = data.getAnimal(animalId);
    if (!animal) return;

    const id = escapeHtml(animal.id);
    const health = data.getHealthByAnimal(animalId);
    const production = data.getProductionByAnimal(animalId);
    const weights = data.getWeightsByAnimal(animalId);
    const { mother, father } = data.getParents(animal);
    const children = data.getChildren(animalId);
    const gain = data.getDailyGain(animalId);
    const totalMilk = production.reduce((sum, p) => sum + parseFloat(p.quantity || 0), 0);

    const parentLink = (parent, role) => parent
      ? `<span class="pedigree-link" data-action="animal-detail" data-id="${escapeHtml(parent.id)}">${escapeHtml(parent.name)}</span>`
      : `<span class="pedigree-empty">${role} inconnu${role === 'Mère' ? 'e' : ''}</span>`;

    const photo = data.getPhoto(animalId);

    document.getElementById('detailContent').innerHTML = `
      <h2>${animal.gender === 'F' ? '🐐' : '🐏'} ${escapeHtml(animal.name)}</h2>

      <div class="photo-block">
        ${photo
          ? `<img class="animal-photo" src="${photo}" alt="Photo de ${escapeHtml(animal.name)}">`
          : `<div class="animal-photo animal-photo-empty">${animal.gender === 'F' ? '🐐' : '🐏'}</div>`}
        <div class="photo-actions">
          <button class="btn btn-secondary btn-small" data-action="add-photo" data-id="${id}">
            📷 ${photo ? 'Changer la photo' : 'Ajouter une photo'}
          </button>
          ${photo ? `<button class="btn btn-danger btn-small" data-action="delete-photo" data-id="${id}">Supprimer</button>` : ''}
        </div>
      </div>
      ${animal.exitDate ? `<div class="exit-banner">📤 Sorti du troupeau le ${formatDate(animal.exitDate)} — ${escapeHtml(EXIT_LABELS[animal.exitReason] || animal.exitReason)}${animal.exitPrice ? ` (${animal.exitPrice} €)` : ''}${animal.exitNotes ? `<br><small>${escapeHtml(animal.exitNotes)}</small>` : ''}</div>` : ''}

      <div class="detail-block">
        <p><strong>ID:</strong> ${id}</p>
        <p><strong>Sexe:</strong> ${animal.gender === 'F' ? 'Femelle' : 'Mâle'}</p>
        <p><strong>Race:</strong> ${escapeHtml(animal.breed || 'Non spécifiée')}</p>
        <p><strong>Naissance:</strong> ${formatDate(animal.birthDate)} (${formatAge(animal.birthDate)})</p>
        <p><strong>Statut:</strong> ${escapeHtml(animal.status || 'actif')}</p>
        ${animal.notes ? `<p><strong>Notes:</strong> ${escapeHtml(animal.notes)}</p>` : ''}
      </div>

      <h3>🧬 Filiation</h3>
      <div class="pedigree">
        <div class="pedigree-parents">
          <div><span class="pedigree-role">Mère</span> ${parentLink(mother, 'Mère')}</div>
          <div><span class="pedigree-role">Père</span> ${parentLink(father, 'Père')}</div>
        </div>
        <div class="pedigree-children">
          <span class="pedigree-role">Descendants (${children.length})</span>
          ${children.length
            ? `<div class="pedigree-list">${children.map(c => `
                <span class="pedigree-link" data-action="animal-detail" data-id="${escapeHtml(c.id)}">
                  ${c.gender === 'F' ? '🐐' : '🐏'} ${escapeHtml(c.name)} <small>${formatDate(c.birthDate)}</small>
                </span>`).join('')}</div>`
            : '<span class="pedigree-empty">Aucun descendant enregistré</span>'}
        </div>
      </div>

      <div class="detail-heading">
        <h3>⚖️ Croissance (${weights.length} pesée${weights.length > 1 ? 's' : ''})</h3>
        <button class="btn btn-primary btn-small" data-action="add-weight" data-id="${id}">+ Pesée</button>
      </div>
      ${gain !== null ? `<p class="hint">Gain moyen : <strong>${gain} g/jour</strong> depuis la première pesée</p>` : ''}
      ${weights.length
        ? Charts.line(weights.map(w => ({ label: formatDate(w.date), value: w.weight })), { unit: ' kg' })
        : '<p class="empty-message">Aucune pesée enregistrée</p>'}
      ${weights.length ? `
        <div class="weight-list">
          ${weights.slice().reverse().slice(0, 8).map(w => `
            <div class="weight-row">
              <span>${formatDate(w.date)}</span>
              <strong>${w.weight} kg</strong>
              <button class="btn btn-secondary btn-small" data-action="edit-weight" data-id="${escapeHtml(w.id)}" data-animal="${id}">Modifier</button>
              <button class="btn btn-danger btn-small" data-action="delete-weight" data-id="${escapeHtml(w.id)}" data-animal="${id}">×</button>
            </div>
          `).join('')}
        </div>` : ''}

      <div class="detail-heading">
        <h3>🏥 Santé (${health.length})</h3>
        <button class="btn btn-primary btn-small" data-action="add-health" data-id="${id}">+ Soin</button>
      </div>
      ${health.length
        ? health.map(h => `
            <div class="detail-item">
              <strong>${escapeHtml(h.description)}</strong>
              <span class="health-tag ${escapeHtml(h.type)}">${escapeHtml(HEALTH_LABELS[h.type] || h.type)}</span>
              <br><small>${formatDate(h.date)}${h.cost ? ` · ${h.cost} €` : ''}</small>
              ${h.notes ? `<br><small>${escapeHtml(h.notes)}</small>` : ''}
              <div class="item-actions">
                <button class="btn btn-secondary btn-small" data-action="edit-health" data-id="${escapeHtml(h.id)}" data-animal="${id}">Modifier</button>
                <button class="btn btn-danger btn-small" data-action="delete-health" data-id="${escapeHtml(h.id)}" data-animal="${id}">Supprimer</button>
              </div>
            </div>
          `).join('')
        : '<p class="empty-message">Aucun événement de santé</p>'}

      <h3>🥛 Production (${production.length} saisies · ${totalMilk.toFixed(1)} L)</h3>
      ${production.length
        ? production.slice(0, 10).map(p => `
            <div class="detail-item">
              <strong>${p.quantity} L</strong> — ${formatDate(p.date)}
              ${p.quality ? `<br><small>${escapeHtml(p.quality)}</small>` : ''}
            </div>
          `).join('')
        : '<p class="empty-message">Aucune production enregistrée</p>'}

      <div class="form-actions">
        <button class="btn btn-primary" data-action="animal-edit" data-id="${id}">Modifier la fiche</button>
        ${animal.exitDate
          ? `<button class="btn btn-secondary" data-action="animal-return" data-id="${id}">Annuler la sortie</button>`
          : `<button class="btn btn-secondary" data-action="animal-exit" data-id="${id}">Sortie du troupeau</button>`}
      </div>
    `;

    this.openModal('detailModal');
  }

  openAnimalModal() {
    this.editingAnimalId = null;
    this.resetForm('animalForm');
    document.getElementById('animalModalTitle').textContent = 'Ajouter un caprin';
    this.populateAnimalSelect('animalMother', 'F', { placeholder: 'Inconnue' });
    this.populateAnimalSelect('animalFather', 'M', { placeholder: 'Inconnu' });
    this.openModal('animalModal');
  }

  editAnimal(animalId) {
    const animal = data.getAnimal(animalId);
    if (!animal) return;

    this.editingAnimalId = animalId;
    this.resetForm('animalForm');
    document.getElementById('animalModalTitle').textContent = 'Modifier un caprin';

    this.populateAnimalSelect('animalMother', 'F', { placeholder: 'Inconnue', exclude: animalId });
    this.populateAnimalSelect('animalFather', 'M', { placeholder: 'Inconnu', exclude: animalId });

    document.getElementById('animalId').value = animal.id;
    document.getElementById('animalName').value = animal.name || '';
    document.getElementById('animalGender').value = animal.gender || '';
    document.getElementById('animalBreed').value = animal.breed || '';
    document.getElementById('animalBirth').value = animal.birthDate || '';
    document.getElementById('animalWeight').value = data.getLatestWeight(animalId)?.weight ?? '';
    document.getElementById('animalMother').value = animal.motherId || '';
    document.getElementById('animalFather').value = animal.fatherId || '';
    document.getElementById('animalStatus').value = animal.status || 'actif';
    document.getElementById('animalNotes').value = animal.notes || '';

    this.closeModal('detailModal');
    this.openModal('animalModal');
  }

  saveAnimal() {
    const id = document.getElementById('animalId').value.trim();
    const weightValue = parseFloat(document.getElementById('animalWeight').value);

    if (id !== this.editingAnimalId && data.animalIdExists(id)) {
      alert(`L'identifiant "${id}" est déjà utilisé par un autre caprin.`);
      return;
    }

    const animal = {
      id,
      name: document.getElementById('animalName').value.trim(),
      gender: document.getElementById('animalGender').value,
      breed: document.getElementById('animalBreed').value.trim(),
      birthDate: document.getElementById('animalBirth').value,
      status: document.getElementById('animalStatus').value,
      motherId: document.getElementById('animalMother').value || null,
      fatherId: document.getElementById('animalFather').value || null,
      notes: document.getElementById('animalNotes').value.trim()
    };

    if (this.editingAnimalId) {
      data.updateAnimal(this.editingAnimalId, animal);
      // Une nouvelle valeur de poids devient une pesée du jour
      const current = data.getLatestWeight(id);
      if (weightValue > 0 && (!current || current.weight !== weightValue)) {
        data.addWeight({ animalId: id, date: toISODate(today()), weight: weightValue });
      }
    } else {
      data.addAnimal(animal);
      if (weightValue > 0) {
        data.addWeight({ animalId: id, date: animal.birthDate || toISODate(today()), weight: weightValue });
      }
    }

    this.editingAnimalId = null;
    this.closeAllModals();
    this.refresh();
  }

  deleteAnimal(animalId) {
    const animal = data.getAnimal(animalId);
    if (!animal) return;

    const children = data.getChildren(animalId).length;
    const warning = children
      ? `\n\n${children} descendant(s) perdront le lien vers ce parent.`
      : '';

    if (confirm(`Supprimer définitivement ${animal.name} et ses pesées ?${warning}\n\nPour un animal vendu ou mort, préférez "Sortie du troupeau" qui conserve l'historique.`)) {
      data.deleteAnimal(animalId);
      this.closeAllModals();
      this.refresh();
    }
  }

  // ---------- Sortie du troupeau ----------
  openExitModal(animalId) {
    const animal = data.getAnimal(animalId);
    if (!animal) return;

    this.exitingAnimalId = animalId;
    this.resetForm('exitForm');
    document.getElementById('exitAnimalName').textContent = `${animal.name} (${animal.id})`;
    this.setToday('exitDate');
    document.getElementById('exitPriceField').style.display = 'none';
    this.closeModal('detailModal');
    this.openModal('exitModal');
  }

  saveExit() {
    data.recordExit(this.exitingAnimalId, {
      date: document.getElementById('exitDate').value,
      reason: document.getElementById('exitReason').value,
      price: parseFloat(document.getElementById('exitPrice').value) || null,
      notes: document.getElementById('exitNotes').value.trim()
    });

    this.exitingAnimalId = null;
    this.closeAllModals();
    this.refresh();
  }

  cancelExit(animalId) {
    const animal = data.getAnimal(animalId);
    if (!animal) return;

    if (confirm(`Réintégrer ${animal.name} dans le troupeau ?`)) {
      data.cancelExit(animalId);
      this.closeAllModals();
      this.refresh();
    }
  }

  // ---------- Pesées ----------
  openWeightModal(animalId) {
    const animal = data.getAnimal(animalId);
    if (!animal) return;

    this.weighingAnimalId = animalId;
    this.editingWeightId = null;
    this.resetForm('weightForm');
    document.getElementById('weightModalTitle').textContent = '⚖️ Nouvelle pesée';
    document.getElementById('weightAnimalName').textContent = `${animal.name} (${animal.id})`;
    this.setToday('weightDate');
    this.openModal('weightModal');
  }

  editWeight(weightId, animalId) {
    const entry = data.getWeight(weightId);
    const animal = data.getAnimal(animalId);
    if (!entry || !animal) return;

    this.weighingAnimalId = animalId;
    this.editingWeightId = weightId;
    this.resetForm('weightForm');
    document.getElementById('weightModalTitle').textContent = '⚖️ Modifier la pesée';
    document.getElementById('weightAnimalName').textContent = `${animal.name} (${animal.id})`;
    document.getElementById('weightDate').value = entry.date || '';
    document.getElementById('weightValue').value = entry.weight;

    this.closeModal('detailModal');
    this.openModal('weightModal');
  }

  saveWeight() {
    const animalId = this.weighingAnimalId;
    const entry = {
      animalId,
      date: document.getElementById('weightDate').value,
      weight: parseFloat(document.getElementById('weightValue').value)
    };

    if (this.editingWeightId) {
      data.updateWeight(this.editingWeightId, entry);
      this.editingWeightId = null;
    } else {
      data.addWeight(entry);
    }

    this.closeModal('weightModal');
    this.showAnimalDetail(animalId);
    this.refresh();
  }

  deleteWeight(weightId, animalId) {
    data.deleteWeight(weightId);
    this.showAnimalDetail(animalId);
    this.refresh();
  }

  // ---------- Photos ----------
  // Redimensionnée avant stockage: une photo de téléphone pèse plusieurs
  // méga-octets, bien au-delà de ce que le navigateur et la synchronisation
  // peuvent encaisser.
  readPhoto(file, maxSize = 640, quality = 0.7) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Fichier illisible.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Ce fichier n'est pas une image valide."));
        img.onload = () => {
          const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  savePhoto(file) {
    const animalId = this.photoForAnimalId;
    if (!animalId) return;

    this.readPhoto(file)
      .then(dataUrl => {
        data.setPhoto(animalId, dataUrl);
        this.showAnimalDetail(animalId);
        this.renderAnimals();
      })
      .catch(err => {
        // Le quota du navigateur est la limite la plus courante ici
        const plein = err && err.name === 'QuotaExceededError';
        alert(plein
          ? "Plus assez de place pour enregistrer cette photo. Supprimez-en quelques-unes."
          : `Photo non enregistrée : ${err.message}`);
      });
  }

  removePhoto(animalId) {
    if (confirm('Supprimer la photo de ce caprin ?')) {
      data.deletePhoto(animalId);
      this.showAnimalDetail(animalId);
      this.renderAnimals();
    }
  }

  // ---------- Santé ----------
  // Ouvre la saisie d'un soin, éventuellement depuis la fiche d'un animal
  openHealthModal(animalId = null) {
    this.healthForAnimalId = animalId;
    this.editingHealthId = null;
    this.resetForm('healthForm');
    this.populateAnimalSelect('healthAnimal');
    this.setToday('healthDate');
    document.getElementById('healthModalTitle').textContent = 'Ajouter un événement de santé';

    if (animalId) {
      document.getElementById('healthAnimal').value = animalId;
      this.closeModal('detailModal');
    }
    this.openModal('healthModal');
  }

  editHealth(eventId, retourAnimalId = null) {
    const event = data.getHealthEvent(eventId);
    if (!event) return;

    this.editingHealthId = eventId;
    this.healthForAnimalId = retourAnimalId;
    this.resetForm('healthForm');
    this.populateAnimalSelect('healthAnimal');
    document.getElementById('healthModalTitle').textContent = 'Modifier un événement de santé';

    document.getElementById('healthAnimal').value = event.animalId;
    document.getElementById('healthType').value = event.type;
    document.getElementById('healthDescription').value = event.description || '';
    document.getElementById('healthDate').value = event.date || '';
    document.getElementById('healthCost').value = event.cost || '';
    document.getElementById('healthNotes').value = event.notes || '';

    this.closeModal('detailModal');
    this.openModal('healthModal');
  }

  renderHealth(typeFilter = '') {
    const list = document.getElementById('healthList');
    let events = [...data.health];

    if (typeFilter) events = events.filter(h => h.type === typeFilter);
    events.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    if (!events.length) {
      list.innerHTML = '<p class="empty-message">Aucun événement de santé enregistré</p>';
      return;
    }

    list.innerHTML = events.map(event => {
      const animal = data.getAnimal(event.animalId);
      return `
        <div class="health-item ${escapeHtml(event.type)}">
          <div class="health-header">
            <span class="health-type">${escapeHtml(HEALTH_LABELS[event.type] || event.type)}</span>
            <span class="health-date">${formatDate(event.date)}</span>
          </div>
          <div class="health-description">${escapeHtml(event.description)}</div>
          <div class="health-animal">${escapeHtml(animal?.name || 'Inconnu')}</div>
          ${event.cost ? `<small style="color: var(--warning);">Coût: ${event.cost}€</small>` : ''}
          <div class="item-actions">
            <button class="btn btn-primary btn-small" data-action="edit-health" data-id="${escapeHtml(event.id)}">Modifier</button>
            <button class="btn btn-danger btn-small" data-action="delete-health" data-id="${escapeHtml(event.id)}">Supprimer</button>
          </div>
        </div>
      `;
    }).join('');
  }

  saveHealth() {
    const event = {
      animalId: document.getElementById('healthAnimal').value,
      type: document.getElementById('healthType').value,
      description: document.getElementById('healthDescription').value.trim(),
      date: document.getElementById('healthDate').value,
      cost: parseFloat(document.getElementById('healthCost').value) || 0,
      notes: document.getElementById('healthNotes').value.trim()
    };

    if (this.editingHealthId) {
      data.updateHealthEvent(this.editingHealthId, event);
      this.editingHealthId = null;
    } else {
      data.addHealthEvent(event);
    }

    const retour = this.healthForAnimalId;
    this.healthForAnimalId = null;
    this.closeAllModals();
    this.refresh();

    // Saisi depuis une fiche: on y revient pour enchaîner
    if (retour) this.showAnimalDetail(retour);
  }

  deleteHealthEvent(eventId, retourAnimalId = null) {
    if (confirm('Supprimer cet événement?')) {
      data.deleteHealthEvent(eventId);
      this.refresh();
      if (retourAnimalId) this.showAnimalDetail(retourAnimalId);
    }
  }

  // ---------- Production ----------
  renderProduction() {
    const list = document.getElementById('productionList');

    const total = data.production.reduce((sum, p) => sum + parseFloat(p.quantity || 0), 0);
    const days = new Set(data.production.map(p => p.date)).size;

    document.getElementById('totalLitres').textContent = total.toFixed(1) + 'L';
    document.getElementById('averageProduction').textContent =
      (days ? (total / days).toFixed(1) : '0') + 'L';

    document.getElementById('productionChart').innerHTML =
      Charts.bars(data.getMonthlyProduction(12).map(m => ({ label: m.label, value: m.total })), { unit: 'L' });
    document.getElementById('topProducers').innerHTML =
      Charts.ranking(data.getTopProducers(5, 30));

    if (!data.production.length) {
      list.innerHTML = '<p class="empty-message">Aucune production enregistrée</p>';
      return;
    }

    const productions = [...data.production]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .slice(0, 60);

    list.innerHTML = productions.map(prod => {
      const animal = data.getAnimal(prod.animalId);
      return `
        <div class="production-item">
          <div class="production-info">
            <div class="production-animal">${escapeHtml(animal?.name || 'Inconnu')}</div>
            <div class="production-date">${formatDate(prod.date)}</div>
            ${prod.quality ? `<small style="color: var(--gray);">${escapeHtml(prod.quality)}</small>` : ''}
          </div>
          <div class="production-quantity">${prod.quantity}L</div>
          <div class="item-actions">
            <button class="btn btn-primary btn-small" data-action="edit-production" data-id="${escapeHtml(prod.id)}">Modifier</button>
            <button class="btn btn-danger btn-small" data-action="delete-production" data-id="${escapeHtml(prod.id)}">Supprimer</button>
          </div>
        </div>
      `;
    }).join('');
  }

  editProduction(prodId) {
    const prod = data.getProduction(prodId);
    if (!prod) return;

    this.editingProductionId = prodId;
    this.resetForm('productionForm');
    this.populateAnimalSelect('productionAnimal', 'F');
    document.getElementById('productionModalTitle').textContent = 'Modifier une production de lait';

    document.getElementById('productionAnimal').value = prod.animalId;
    document.getElementById('productionDate').value = prod.date || '';
    document.getElementById('productionQuantity').value = prod.quantity;
    document.getElementById('productionQuality').value = prod.quality || '';

    this.openModal('productionModal');
  }

  saveProduction() {
    const prod = {
      animalId: document.getElementById('productionAnimal').value,
      date: document.getElementById('productionDate').value,
      quantity: parseFloat(document.getElementById('productionQuantity').value),
      quality: document.getElementById('productionQuality').value.trim()
    };

    if (this.editingProductionId) {
      data.updateProduction(this.editingProductionId, prod);
      this.editingProductionId = null;
    } else {
      data.addProduction(prod);
    }

    this.closeAllModals();
    this.refresh();
  }

  deleteProduction(prodId) {
    if (confirm('Supprimer cette production?')) {
      data.deleteProduction(prodId);
      this.refresh();
    }
  }

  // ---------- Alimentation ----------
  renderFeeding() {
    const rations = data.getRations();
    const supplements = data.supplements;

    // Quantités totales à préparer
    document.getElementById('feedingTotals').innerHTML = data.getRationTotals().map(t => `
      <div class="total-card">
        <div class="total-value">${this.formatQuantity(t.total, t.unit)}</div>
        <div class="total-label">${escapeHtml(t.name)}</div>
      </div>
    `).join('');

    const table = document.getElementById('feedingTable');
    if (!rations.length) {
      table.innerHTML = '<p class="empty-message">Aucun animal au troupeau. Ajoutez vos caprins pour voir leurs rations.</p>';
    } else {
      const missing = rations.filter(r => !r.weight).length;

      table.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Animal</th>
              <th>Poids</th>
              ${supplements.map(s => `<th>${escapeHtml(s.name)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${rations.map(r => `
              <tr class="${r.weight ? '' : 'row-muted'}">
                <td>
                  <span class="table-link" data-action="animal-detail" data-id="${escapeHtml(r.animalId)}">
                    ${r.gender === 'F' ? '🐐' : '🐏'} ${escapeHtml(r.name)}
                  </span>
                </td>
                <td>${r.weight
                  ? `<strong>${r.weight} kg</strong><br><small>${formatDate(r.weighedOn)}</small>`
                  : '<span class="pedigree-empty">à peser</span>'}</td>
                ${r.doses.map(d => `<td>${d.dose === null ? '—' : this.formatQuantity(d.dose, d.unit)}</td>`).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
        ${missing ? `<p class="hint" style="margin-top:15px;">${missing} animal(aux) sans pesée : leur ration ne peut pas être calculée. Ajoutez une pesée depuis leur fiche.</p>` : ''}
      `;
    }

    this.renderSimulation();

    document.getElementById('feedingRules').innerHTML = supplements.map(s => `
      <div class="rule-item">
        <strong>${escapeHtml(s.name)}</strong>
        <span class="rule-formula">${escapeHtml(this.describeSupplement(s))}</span>
        ${s.note ? `<small>${escapeHtml(s.note)}</small>` : ''}
      </div>
    `).join('');
  }

  // Doses pour un poids saisi à la volée, sans passer par une fiche animal
  renderSimulation() {
    const results = document.getElementById('simResults');
    const weight = parseFloat(document.getElementById('simWeight').value);

    if (!(weight > 0)) {
      results.innerHTML = '<span class="simulation-empty">Saisissez un poids pour voir les doses</span>';
      return;
    }

    results.innerHTML = data.supplements.map(s => {
      const dose = data.computeDose(s, weight);
      return `
        <div class="simulation-chip">
          <span class="simulation-dose">${this.formatQuantity(dose, s.unit || 'g')}</span>
          <span class="simulation-name">${escapeHtml(s.name)}</span>
        </div>
      `;
    }).join('');
  }

  // Affiche les grammes en kg au-delà de 1000 g, pour rester lisible
  formatQuantity(value, unit = 'g') {
    if (value === null || value === undefined) return '—';
    if (unit === 'g' && value >= 1000) {
      return `${(Math.round((value / 1000) * 100) / 100).toLocaleString('fr-FR')} kg`;
    }
    return `${(Math.round(value * 100) / 100).toLocaleString('fr-FR')} ${unit}`;
  }

  describeSupplement(s) {
    if (s.mode === 'proportional') {
      const perTen = Math.round(s.perKg * 10 * 100) / 100;
      return `${s.perKg} ${s.unit || 'g'} par kg (soit ${perTen} ${s.unit || 'g'} pour 10 kg)`;
    }
    if (s.mode === 'fixed') {
      return `${s.value} ${s.unit || 'g'} par jour, quel que soit le poids`;
    }
    if (s.mode === 'threshold') {
      return [...(s.thresholds || [])]
        .sort((a, b) => a.min - b.min)
        .map((t, i, arr) => {
          const next = arr[i + 1];
          const range = next ? `de ${t.min} à ${next.min} kg` : `à partir de ${t.min} kg`;
          return `${range} : ${t.value} ${s.unit || 'g'}`;
        })
        .join(' · ');
    }
    return '';
  }

  // ---------- Éditeur des calculs ----------
  openSupplementsEditor() {
    document.getElementById('supplementsEditor').innerHTML =
      data.supplements.map(s => this.supplementCard(s)).join('');
    this.openModal('supplementsModal');
  }

  supplementCard(s = {}) {
    const mode = s.mode || 'proportional';
    const unit = s.unit || 'g';
    const thresholds = s.thresholds && s.thresholds.length ? s.thresholds : [{ min: 0, value: 0 }];

    return `
      <div class="supp-card" data-id="${escapeHtml(s.id || data.newId())}">
        <div class="supp-head">
          <input type="text" class="supp-name" placeholder="Nom du complément" value="${escapeHtml(s.name || '')}" required>
          <button type="button" class="btn btn-danger btn-small" data-action="delete-supplement">Supprimer</button>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label>Mode de calcul</label>
            <select class="supp-mode">
              <option value="proportional" ${mode === 'proportional' ? 'selected' : ''}>Proportionnel au poids</option>
              <option value="threshold" ${mode === 'threshold' ? 'selected' : ''}>Par palier de poids</option>
              <option value="fixed" ${mode === 'fixed' ? 'selected' : ''}>Quantité fixe</option>
            </select>
          </div>
          <div class="form-group">
            <label>Unité</label>
            <input type="text" class="supp-unit" value="${escapeHtml(unit)}">
          </div>
        </div>

        <div class="supp-fields supp-proportional" ${mode === 'proportional' ? '' : 'hidden'}>
          <div class="form-group">
            <label>Quantité par kg de poids vif</label>
            <input type="number" class="supp-perkg" step="0.01" min="0" value="${s.perKg ?? ''}">
            <small class="hint">Votre tableur utilise 20 pour les granulés (200 g pour 10 kg) et 0,25 pour le Panacur.</small>
          </div>
        </div>

        <div class="supp-fields supp-fixed" ${mode === 'fixed' ? '' : 'hidden'}>
          <div class="form-group">
            <label>Quantité journalière</label>
            <input type="number" class="supp-value" step="0.01" min="0" value="${s.value ?? ''}">
          </div>
        </div>

        <div class="supp-fields supp-threshold" ${mode === 'threshold' ? '' : 'hidden'}>
          <label>Paliers de poids</label>
          <div class="supp-thresholds">
            ${thresholds.map(t => this.thresholdRow(t)).join('')}
          </div>
          <button type="button" class="btn btn-secondary btn-small" data-action="add-threshold">+ Ajouter un palier</button>
        </div>

        <div class="form-group">
          <label>Remarque (facultatif)</label>
          <input type="text" class="supp-note" value="${escapeHtml(s.note || '')}">
        </div>
      </div>
    `;
  }

  thresholdRow(t = { min: 0, value: 0 }) {
    return `
      <div class="supp-threshold-row">
        <span>à partir de</span>
        <input type="number" class="supp-min" step="0.1" min="0" value="${t.min ?? 0}">
        <span>kg →</span>
        <input type="number" class="supp-tvalue" step="0.01" min="0" value="${t.value ?? 0}">
        <button type="button" class="btn btn-danger btn-small" data-action="remove-threshold">×</button>
      </div>
    `;
  }

  addSupplementCard() {
    document.getElementById('supplementsEditor')
      .insertAdjacentHTML('beforeend', this.supplementCard({ mode: 'proportional', unit: 'g' }));
  }

  // Seuls les champs du mode choisi restent visibles, mais tous restent
  // dans le DOM pour ne rien perdre si l'on change d'avis
  toggleSupplementFields(card) {
    const mode = card.querySelector('.supp-mode').value;
    card.querySelectorAll('.supp-fields').forEach(group => {
      group.hidden = !group.classList.contains(`supp-${mode}`);
    });
  }

  saveSupplements() {
    const cards = [...document.querySelectorAll('.supp-card')];
    if (!cards.length) {
      alert('Gardez au moins un complément, ou utilisez « Valeurs du tableur ».');
      return;
    }

    const supplements = cards.map(card => {
      const mode = card.querySelector('.supp-mode').value;
      const supplement = {
        id: card.dataset.id,
        name: card.querySelector('.supp-name').value.trim(),
        unit: card.querySelector('.supp-unit').value.trim() || 'g',
        mode,
        note: card.querySelector('.supp-note').value.trim()
      };

      if (mode === 'proportional') {
        supplement.perKg = parseFloat(card.querySelector('.supp-perkg').value) || 0;
      } else if (mode === 'fixed') {
        supplement.value = parseFloat(card.querySelector('.supp-value').value) || 0;
      } else {
        supplement.thresholds = [...card.querySelectorAll('.supp-threshold-row')]
          .map(row => ({
            min: parseFloat(row.querySelector('.supp-min').value) || 0,
            value: parseFloat(row.querySelector('.supp-tvalue').value) || 0
          }))
          .sort((a, b) => a.min - b.min);
      }

      return supplement;
    });

    const unnamed = supplements.find(s => !s.name);
    if (unnamed) {
      alert('Chaque complément doit avoir un nom.');
      return;
    }

    data.setSupplements(supplements);
    this.closeModal('supplementsModal');
    this.renderFeeding();
  }

  // ---------- Traite rapide ----------
  openQuickMilk() {
    this.setToday('quickMilkDate');
    this.renderQuickMilkList();
    this.openModal('quickMilkModal');
  }

  renderQuickMilkList() {
    const container = document.getElementById('quickMilkList');
    const date = document.getElementById('quickMilkDate').value;
    // On écarte les jeunes femelles, sauf si une traite a déjà été saisie pour elles
    const females = data.getActiveAnimals()
      .filter(a => a.gender === 'F')
      .filter(a => calculateAge(a.birthDate) >= 1 || data.getProductionByAnimal(a.id).length)
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    if (!females.length) {
      container.innerHTML = '<p class="empty-message">Aucune femelle en âge de produire au troupeau</p>';
      this.updateQuickMilkTotal();
      return;
    }

    const existing = data.getProductionOn(date);

    container.innerHTML = females.map(animal => {
      const saved = existing.find(p => p.animalId === animal.id);
      const previous = data.getProductionByAnimal(animal.id).find(p => p.date !== date);

      return `
        <div class="quick-milk-row">
          <div class="quick-milk-animal">
            <strong>${escapeHtml(animal.name)}</strong>
            <small>${previous ? `dernière traite : ${previous.quantity} L` : 'aucune traite enregistrée'}</small>
          </div>
          <div class="quick-milk-input">
            <input type="number" step="0.1" min="0" placeholder="0" inputmode="decimal" aria-label="Lait en litres pour ${escapeHtml(animal.name)} (${escapeHtml(animal.id)})"
                   data-animal-id="${escapeHtml(animal.id)}"
                   value="${saved ? saved.quantity : ''}">
            <span>L</span>
          </div>
        </div>
      `;
    }).join('');

    this.updateQuickMilkTotal();
  }

  updateQuickMilkTotal() {
    const inputs = document.querySelectorAll('#quickMilkList input[data-animal-id]');
    let total = 0;
    inputs.forEach(input => { total += parseFloat(input.value) || 0; });
    document.getElementById('quickMilkTotal').textContent = Math.round(total * 10) / 10;
  }

  saveQuickMilk() {
    const date = document.getElementById('quickMilkDate').value;
    const entries = [...document.querySelectorAll('#quickMilkList input[data-animal-id]')]
      .map(input => ({
        animalId: input.dataset.animalId,
        quantity: parseFloat(input.value) || 0
      }))
      .filter(entry => entry.quantity > 0);

    if (!entries.length) {
      alert('Saisissez au moins une quantité.');
      return;
    }

    data.addProductionBatch(date, entries);
    this.closeAllModals();
    this.refresh();
  }

  // ---------- Reproduction ----------
  renderReproduction() {
    const list = document.getElementById('reproductionList');

    if (!data.reproduction.length) {
      list.innerHTML = '<p class="empty-message">Aucun événement de reproduction enregistré</p>';
      return;
    }

    const events = [...data.reproduction].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    list.innerHTML = events.map(event => {
      const female = data.getAnimal(event.femaleId);
      const male = event.maleId ? data.getAnimal(event.maleId) : null;
      const kids = (event.kidIds || []).map(id => data.getAnimal(id)).filter(Boolean);

      return `
        <div class="repro-item">
          <div class="repro-header">
            <span class="repro-type">${escapeHtml(event.type.toUpperCase())}</span>
            <span class="repro-date">${formatDate(event.date)}</span>
          </div>
          <div class="repro-details">
            <strong>Femelle:</strong> ${escapeHtml(female?.name || 'Inconnu')}
            ${male ? `<br><strong>Mâle:</strong> ${escapeHtml(male.name)}` : ''}
            ${event.type === 'accouplement' ? `<br><small style="color: var(--gray);">Mise bas prévue le ${formatDate(toISODate(addDays(parseDate(event.date), GESTATION_DAYS)))}</small>` : ''}
            ${kids.length ? `<br><strong>Chevreaux:</strong> ${kids.map(k => `
              <span class="pedigree-link" data-action="animal-detail" data-id="${escapeHtml(k.id)}">${k.gender === 'F' ? '🐐' : '🐏'} ${escapeHtml(k.name)}</span>
            `).join(' ')}` : ''}
          </div>
          ${event.notes ? `<small style="color: var(--gray);">${escapeHtml(event.notes)}</small>` : ''}
          <div class="item-actions">
            <button class="btn btn-primary btn-small" data-action="edit-repro" data-id="${escapeHtml(event.id)}">Modifier</button>
            <button class="btn btn-danger btn-small" data-action="delete-repro" data-id="${escapeHtml(event.id)}">Supprimer</button>
          </div>
        </div>
      `;
    }).join('');
  }

  updateReproFields(type) {
    const maleField = document.getElementById('maleField');
    const kidsSection = document.getElementById('kidsSection');

    // Le mâle sert à la saillie, et à la filiation lors de la mise bas
    maleField.style.display = ['accouplement', 'mise-bas'].includes(type) ? 'block' : 'none';

    // En modification, les chevreaux ont déjà leur propre fiche: on ne
    // repropose pas de les créer, ce qui ferait des doublons
    const nouveau = !this.editingReproId;
    kidsSection.style.display = (type === 'mise-bas' && nouveau) ? 'block' : 'none';

    if (type === 'mise-bas' && nouveau) {
      this.onRepoFemaleChange();
      if (!document.querySelectorAll('.kid-row').length) this.addKidRow();
    } else {
      document.getElementById('kidsContainer').innerHTML = '';
      document.getElementById('maleHint').textContent = '';
    }
  }

  // Sur une mise bas, on retrouve le père via le dernier accouplement de la femelle
  onRepoFemaleChange() {
    if (document.getElementById('reproType').value !== 'mise-bas') return;

    const femaleId = document.getElementById('reproFemale').value;
    const date = document.getElementById('reproDate').value;
    const hint = document.getElementById('maleHint');
    if (!femaleId) { hint.textContent = ''; return; }

    const mating = data.getLastMating(femaleId, date);
    if (mating && mating.maleId) {
      document.getElementById('reproMale').value = mating.maleId;
      const male = data.getAnimal(mating.maleId);
      hint.textContent = male
        ? `Proposé d'après l'accouplement du ${formatDate(mating.date)} avec ${male.name}`
        : '';
    } else {
      hint.textContent = 'Aucun accouplement enregistré pour cette femelle';
    }

    this.refreshKidIds();
  }

  addKidRow() {
    const container = document.getElementById('kidsContainer');
    const row = document.createElement('div');
    row.className = 'kid-row';
    row.innerHTML = `
      <input type="text" class="kid-id" placeholder="ID">
      <input type="text" class="kid-name" placeholder="Nom">
      <select class="kid-gender">
        <option value="F">Femelle</option>
        <option value="M">Mâle</option>
      </select>
      <input type="number" class="kid-weight" step="0.1" min="0" placeholder="kg">
      <button type="button" class="btn btn-danger btn-small" data-action="remove-kid">×</button>
    `;
    container.appendChild(row);
    this.refreshKidIds();
  }

  // Propose des identifiants dérivés de la mère pour les lignes encore vides
  refreshKidIds() {
    const motherId = document.getElementById('reproFemale').value;
    const date = document.getElementById('reproDate').value;
    if (!motherId) return;

    const used = [];
    document.querySelectorAll('.kid-row').forEach(row => {
      const input = row.querySelector('.kid-id');

      // Un identifiant saisi à la main n'est jamais écrasé
      if (input.value && !input.dataset.auto) {
        used.push(input.value);
        return;
      }

      const candidate = data.generateKidId(motherId, date, used);
      used.push(candidate);
      input.value = candidate;
      input.dataset.auto = 'true';
    });
  }

  editReproduction(eventId) {
    const event = data.getReproductionEvent(eventId);
    if (!event) return;

    this.editingReproId = eventId;
    this.resetForm('reproductionForm');
    this.populateAnimalSelect('reproFemale', 'F');
    this.populateAnimalSelect('reproMale', 'M');
    document.getElementById('reproModalTitle').textContent = 'Modifier un événement de reproduction';

    document.getElementById('reproType').value = event.type;
    this.updateReproFields(event.type);
    document.getElementById('reproFemale').value = event.femaleId || '';
    document.getElementById('reproMale').value = event.maleId || '';
    document.getElementById('reproDate').value = event.date || '';
    document.getElementById('reproNotes').value = event.notes || '';

    this.openModal('reproductionModal');
  }

  saveReproduction() {
    const type = document.getElementById('reproType').value;
    const femaleId = document.getElementById('reproFemale').value;
    const maleId = document.getElementById('reproMale').value || null;
    const date = document.getElementById('reproDate').value;

    const event = {
      type,
      femaleId,
      maleId: ['accouplement', 'mise-bas'].includes(type) ? maleId : null,
      date,
      notes: document.getElementById('reproNotes').value.trim(),
      kidIds: []
    };

    // En modification, on ne touche ni aux chevreaux ni à leurs fiches
    if (this.editingReproId) {
      const { kidIds, ...sansChevreaux } = event;
      data.updateReproductionEvent(this.editingReproId, sansChevreaux);
      this.editingReproId = null;
      this.closeAllModals();
      this.refresh();
      return;
    }

    if (type === 'mise-bas') {
      const rows = [...document.querySelectorAll('.kid-row')];
      const kids = rows.map(row => ({
        id: row.querySelector('.kid-id').value.trim(),
        name: row.querySelector('.kid-name').value.trim(),
        gender: row.querySelector('.kid-gender').value,
        weight: parseFloat(row.querySelector('.kid-weight').value) || null
      })).filter(kid => kid.name || kid.id);

      const duplicate = kids.find(kid => data.animalIdExists(kid.id));
      if (duplicate) {
        alert(`L'identifiant "${duplicate.id}" est déjà utilisé. Modifiez-le avant d'enregistrer.`);
        return;
      }
      if (new Set(kids.map(k => k.id)).size !== kids.length) {
        alert('Deux chevreaux ont le même identifiant.');
        return;
      }
      const unnamed = kids.find(kid => !kid.name);
      if (unnamed) {
        alert('Donnez un nom à chaque chevreau (ou supprimez la ligne vide).');
        return;
      }

      kids.forEach(kid => {
        data.addAnimal({
          id: kid.id,
          name: kid.name,
          gender: kid.gender,
          breed: data.getAnimal(femaleId)?.breed || '',
          birthDate: date,
          status: 'actif',
          motherId: femaleId,
          fatherId: maleId,
          notes: ''
        });
        if (kid.weight) {
          data.addWeight({ animalId: kid.id, date, weight: kid.weight });
        }
        event.kidIds.push(kid.id);
      });
    }

    data.addReproductionEvent(event);
    this.closeAllModals();
    this.refresh();
  }

  deleteReproduction(eventId) {
    if (confirm('Supprimer cet événement? Les fiches des chevreaux déjà créées sont conservées.')) {
      data.deleteReproductionEvent(eventId);
      this.refresh();
    }
  }

  // ---------- Utilitaires ----------
  populateAnimalSelect(selectId, gender = null, { placeholder = 'Sélectionner un caprin', exclude = null } = {}) {
    const select = document.getElementById(selectId);
    select.innerHTML = `<option value="">${placeholder}</option>`;

    data.getActiveAnimals()
      .filter(a => !gender || a.gender === gender)
      .filter(a => a.id !== exclude)
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      .forEach(animal => {
        const option = document.createElement('option');
        option.value = animal.id;
        option.textContent = `${animal.name} (${animal.id})`;
        select.appendChild(option);
      });
  }

  setToday(inputId) {
    document.getElementById(inputId).value = toISODate(today());
  }

  resetForm(formId) {
    document.getElementById(formId).reset();
  }

  openModal(modalId) {
    const dialog = document.getElementById(modalId);
    if (!dialog.open) {
      dialog.showModal();
      dialog.querySelector('.modal-content').scrollTop = 0;
    }
  }

  closeModal(modalId) {
    document.getElementById(modalId).close();
  }

  closeAllModals() {
    document.querySelectorAll('dialog.modal[open]').forEach(modal => modal.close());
  }
}

// Âge lisible: en mois pour les chevreaux, en années ensuite
function formatAge(birthDate) {
  const years = calculateAge(birthDate);
  if (!birthDate) return '—';
  if (years < 1) {
    const months = Math.max(0, Math.round(years * 12));
    return `${months} mois`;
  }
  const whole = Math.floor(years);
  return `${whole} an${whole > 1 ? 's' : ''}`;
}

// Fermeture depuis les boutons "Annuler" du HTML
function closeModal(modalId) {
  document.getElementById(modalId).close();
}

// Initialize app
const app = new CaprinApp();

// Demande au navigateur de ne pas purger nos données lorsqu'il fait de la
// place. Sans cela, le mot de passe et les données locales peuvent
// disparaître entre deux ouvertures sur mobile.
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persisted()
    .then(dejaPersistant => dejaPersistant || navigator.storage.persist())
    .catch(() => { /* non supporté: le cookie prend le relais */ });
}

// Écran d'accès, troupeau du tableur au premier lancement, puis synchronisation
Lock.guard();
Seed.autoApply();
Sync.init();
app.refresh();
