// App Controller
const el = id => document.getElementById(id);
const normalized = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const animalMatches = (a, q) => a && [a.name, animalNumber(a)].some(field => normalized(field).includes(q));
const showName = a => a ? `${a.name} · ${animalNumber(a)}` : 'Fiche indisponible';
const timeNow = () => new Date().toTimeString().slice(0, 5);
const countLabel = (n, name, plural = name + 's') => `${n} ${n > 1 ? plural : name}`;
const REPRO_LABELS = { accouplement: 'Saillie', 'mise-bas': 'Mise bas', 'diagnostic-gestation': 'Diagnostic de gestation' };
const DIAGNOSES = { positive: 'Positif', negative: 'Négatif', pending: 'À confirmer' };

const REMINDER_ICONS = {
  'suivi': '📋',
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
  archive: 'Archivé',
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
    this.drafts = new WeakMap();
    this.animalFilter = 'actifs';
    this.animalSearch = '';
    this.reminderFilter = '';
    this.init();
  }

  init() {
    this.setupEventListeners();
    if (Lock.guard()) this.start();
  }

  start() {
    if (this.started) return;
    this.started = true;
    document.querySelector('.app').hidden = false;
    Sync.init();
    this.refresh();
    // L'écran peut rester ouvert d'un jour à l'autre.
    let day = toISODate(today());
    const checkDate = () => {
      if (day !== toISODate(today())) {
        day = toISODate(today());
        this.refresh();
      }
    };
    setInterval(checkDate, 60000);
    window.addEventListener('focus', checkDate);
  }

  save(work, message) {
    for (const modal of document.querySelectorAll('dialog[open]')) {
      const draft = this.drafts.get(modal);
      if (draft && !sameValue(draft.initial, draft.read())) {
        alert('Cette fiche a changé sur un autre appareil. Vos saisies restent visibles. Notez-les puis rouvrez le formulaire pour vérifier la nouvelle version.');
        return false;
      }
    }
    try {
      data.change(work);
    } catch (error) {
      alert(error.name === 'QuotaExceededError'
        ? 'Mémoire pleine. Enregistrement annulé. Téléchargez une sauvegarde dans « Mes données ».'
        : error.message);
      return false;
    }
    const note = el('feedback');
    clearTimeout(this.feedbackTimer);
    note.textContent = message;
    note.hidden = false;
    this.feedbackTimer = setTimeout(() => { note.hidden = true; }, 3000);
    return true;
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

    el('animalWeight').oninput = () => { el('firstWeightDate').required = !!el('animalWeight').value; };
    el('startWeight').onclick = () => this.openWeightModal();
    el('weightAnimal').onchange = () => this.showPreviousWeight();
    el('groupCare').onchange = () => this.toggleCareGroup();
    el('careGroup').onchange = event => {
      if (event.target === el('careAll')) {
        el('careAnimals').querySelectorAll('input').forEach(box => { box.checked = event.target.checked; });
      }
      this.showCareCount();
    };
    el('healthCost').oninput = () => this.showCareCount();
    el('healthSearch').oninput = () => this.renderHealth();
    el('reproSearch').oninput = () => this.renderReproduction();
    el('milkDay').onchange = el('milkAnimal').onchange = () => this.renderMilkHistory();
    el('milkToday').onclick = () => {
      this.setToday('milkDay');
      this.renderMilkHistory();
    };
    el('milkReset').onclick = () => {
      el('milkDay').value = el('milkAnimal').value = '';
      this.renderMilkHistory();
    };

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
      el('productionTime').required = true;
      el('productionTime').value = timeNow();
      document.getElementById('productionModalTitle').textContent = 'Ajouter une production de lait';
      this.openModal('productionModal');
    });
    document.getElementById('productionForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveProduction();
    });

    // Traite rapide
    document.getElementById('quickMilkBtn').addEventListener('click', () => this.openQuickMilk());
    el('quickMilkDate').onchange = () => this.renderQuickMilkList(true);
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
        el('lockScreen').hidden = true;
        document.body.style.overflow = '';
        field.value = '';
        this.start();
      } else {
        document.getElementById('lockError').hidden = false;
        field.select();
      }
    });

    el('syncStatus').onclick = () => this.openBackups();
    el('acknowledgeCopy').onclick = () => {
      localStorage.setItem('caprin.copyNoted', '1');
      Sync.setStatus(Sync.status);
    };
    el('retrySync').onclick = () => Sync.retry();
    el('keepRemote').onclick = () => this.resolveSync(false);
    el('keepLocal').onclick = () => this.resolveSync(true);
    el('downloadBackup').onclick = () => this.downloadBackup();
    el('checkBackup').onchange = () => this.checkBackup();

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
      if (!confirm('Réafficher tous les rappels ignorés ?')) return;
      if (!this.save(() => data.restoreReminders(), 'Rappels réaffichés')) return;
      this.reminderFilter = el('reminderFilter').value = '';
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
      this.showHerd('actifs');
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
      dialog.querySelector('.close').onclick = () => closeModal(dialog.id);
      dialog.addEventListener('input', () => { if (dialog.querySelector('form')) dialog.dataset.dirty = 'true'; });
      dialog.addEventListener('cancel', event => {
        event.preventDefault();
        closeModal(dialog.id);
      });
    });
  }

  handleAction(action, id, element) {
    switch (action) {
      case 'animal-detail': this.showAnimalDetail(id); break;
      case 'animal-edit': this.editAnimal(id); break;
      case 'backups': this.openBackups(); break;
      case 'present': this.showHerd('actifs'); break;
      case 'unweighed': this.showHerd('missing'); break;
      case 'today-milk':
        this.setToday('milkDay');
        el('milkAnimal').value = '';
        this.switchPage('production');
        break;
      case 'more-milk': this.renderMilkHistory(this.milkLimit + 40); break;
      case 'history-milk':
        this.closeAllModals();
        el('milkDay').value = '';
        this.switchPage('production');
        el('milkAnimal').value = id;
        this.renderMilkHistory();
        break;
      case 'follow': this.followReminder(id); break;
      case 'restore-one':
        if (this.save(() => {
          data.dismissed = data.dismissed.filter(key => key !== id);
          data.saveDismissed();
        }, 'Rappel réaffiché')) this.refresh();
        break;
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
      case 'edit-weight': this.openWeightModal(element.dataset.animal, id); break;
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
      case 'all-reminders':
      case 'goto-reminders':
        el('reminderFilter').value = this.reminderFilter = action === 'goto-reminders' ? 'urgent' : '';
        this.switchPage('reminders');
        break;
    }
  }

  showHerd(filter) {
    this.animalFilter = el('animalFilter').value = filter;
    this.animalSearch = el('searchAnimals').value = '';
    this.switchPage('animals');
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

    this.refresh();
  }

  // Rafraîchit la page courante + les indicateurs globaux
  refresh() {
    const reminders = data.getReminders();
    this.updateReminderBadge(reminders);
    if (el('quickMilkModal').open) this.updateQuickMilkTotal();
    switch (this.currentPage) {
      case 'dashboard': this.renderDashboard(reminders); break;
      case 'reminders': this.renderReminders(); break;
      case 'animals': this.renderAnimals(); break;
      case 'health': this.renderHealth(document.getElementById('healthFilter').value); break;
      case 'feeding': this.renderFeeding(); break;
      case 'production': this.renderProduction(); break;
      case 'reproduction': this.renderReproduction(); break;
    }
  }

  // ---------- Dashboard ----------
  renderDashboard(reminders = data.getReminders()) {
    const stats = data.getStats(reminders);
    document.getElementById('todayLabel').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

    document.getElementById('totalAnimals').textContent = stats.totalAnimals;
    el('herdBreakdown').textContent = countLabel(stats.femaleCount, 'femelle') + ' · ' + countLabel(stats.maleCount, 'mâle');
    el('totalProduction').textContent = litres(stats.totalProduction);
    const milk = data.getProductionOn(toISODate(today()));
    el('milkCaption').textContent = milk.length ? countLabel(milk.length, 'traite') : 'Aucune saisie';
    const missing = data.getActiveAnimals().filter(a => !data.getLatestWeight(a.id)).length;
    el('noWeight').textContent = missing;
    el('weightCaption').textContent = missing ? 'Voir les fiches →' : 'Aucune fiche à compléter';
    const age = stats.averageAge;
    el('herdSummary').textContent = stats.totalAnimals
      ? (age === null ? '' : `Âge moyen : ${age.toLocaleString('fr-FR')} ${age < 2 ? 'an' : 'ans'} · `) +
        `${stats.healthyCount} sans traitement ni visite vétérinaire sur 30 jours` : '';
    const late = reminders.filter(r => r.days < 0).length;
    el('dueCount').textContent = stats.urgentReminders;
    el('dueDetails').textContent = late ? `${late} en retard` : 'Aucun retard';
    el('dueDetails').classList.toggle('late-text', !!late);
    el('reminderAlert').innerHTML = reminders.length ? reminders.slice(0, 4).map(r => `
      <button class="journal-row" data-action="all-reminders">
        <span><strong>${escapeHtml(r.animalName)}</strong><small>${escapeHtml(r.title)}</small></span>
        <span class="deadline ${r.urgency}">${this.relativeDays(r.days)}</span>
      </button>`).join('') :
      (stats.totalAnimals ? '<p class="hint">Aucune échéance en cours. Un soin avec suivi ou une saillie ajoutera un rappel ici.</p>' :
        '<p class="hint">Aucun caprin présent. Consultez le troupeau pour ajouter une fiche ou retrouver les sorties.</p>');

    const purges = data.getRecentDewormings();
    document.getElementById('dashboardPurges').innerHTML = purges.length
      ? `<div class="purge-list">
          ${purges.map(p => `
            <button class="purge-row" data-action="animal-detail" data-id="${escapeHtml(p.animalId)}">
              <span class="purge-animal">${p.gender === 'F' ? '🐐' : '🐏'} ${escapeHtml(p.animalName)}</span>
              <span class="purge-produit">${escapeHtml(p.description)}</span>
              <span class="purge-date">
                ${formatDate(p.date)}
                <small>${this.depuisQuand(p.days)}</small>
              </span>
            </button>
          `).join('')}
        </div>`
      : `<p class="empty-message">
           Aucune purge enregistrée. Saisissez un soin avec le type
           « Purge / Vermifuge » pour le voir apparaître ici.
         </p>`;

    const events = data.getRecentEvents(5);
    el('recentEvents').innerHTML = events.length ? events.map(event => `
      <button class="journal-row" data-action="animal-detail" data-id="${escapeHtml(event.animalId)}"
        ${data.getAnimal(event.animalId) ? '' : 'disabled'}>
        <span>${escapeHtml(event.description)}</span><small>${formatDate(event.date)}</small>
      </button>`).join('') : '<p class="hint">Les prochains soins, pesées et traites apparaîtront ici.</p>';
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

  updateReminderBadge(reminders = data.getReminders()) {
    const badge = document.getElementById('navReminderBadge');
    const count = reminders.filter(r => r.days <= 7).length;
    badge.textContent = count;
    badge.hidden = count === 0;
  }

  renderReminders() {
    const list = document.getElementById('remindersList');
    const hidden = this.reminderFilter === 'hidden';
    const all = data.getReminders(true);
    const ignored = all.filter(r => data.dismissed.includes(r.id));
    el('restoreRemindersBtn').hidden = !ignored.length;
    let reminders = hidden ? ignored : all.filter(r => !data.dismissed.includes(r.id));

    if (this.reminderFilter === 'urgent') {
      reminders = reminders.filter(r => r.days <= 7);
    } else if (this.reminderFilter && !hidden) {
      reminders = reminders.filter(r => r.kind === this.reminderFilter);
    }

    if (!reminders.length) {
      list.innerHTML = this.reminderFilter
        ? '<p class="empty-message">Aucun rappel pour ce filtre. <button class="text-btn" data-action="all-reminders">Voir tous les rappels</button></p>'
        : '<p class="empty-message">Aucun rappel en cours.</p>';
      return;
    }

    list.innerHTML = reminders.map(r => `
      <div class="reminder-item ${r.urgency}">
        <div class="reminder-icon">${REMINDER_ICONS[r.kind] || '📌'}</div>
        <div class="reminder-body">
          <div class="reminder-title">${escapeHtml(r.title)}</div>
          <button class="reminder-animal text-btn" data-action="animal-detail" data-id="${escapeHtml(r.animalId)}">
            ${escapeHtml(r.animalName)}
          </button>
          <div class="reminder-detail">${escapeHtml(r.detail)}</div>
        </div>
        <div class="reminder-side">
          <div class="reminder-date">${formatDate(r.date)}</div>
          <div class="reminder-days">${this.relativeDays(r.days)}</div>
          ${hidden ? `<button class="btn btn-secondary" data-action="restore-one" data-id="${escapeHtml(r.id)}">Réafficher</button>` :
          `<div class="item-actions">
            ${r.kind !== 'tarissement' ? `<button class="btn btn-primary btn-small" data-action="follow" data-id="${escapeHtml(r.id)}">${['vaccination', 'suivi'].includes(r.kind) ? 'Saisir le soin' : 'Enregistrer'}</button>` : ''}
            <button class="btn btn-secondary btn-small" data-action="dismiss-reminder" data-id="${escapeHtml(r.id)}">Ignorer</button>
          </div>`}

        </div>
      </div>
    `).join('');
  }

  followReminder(id) {
    const reminder = data.getReminders().find(r => r.id === id);
    if (!reminder) return;
    if (['suivi', 'vaccination'].includes(reminder.kind)) {
      const source = data.health.find(h => h.id + '-' + reminder.kind === id);
      if (!source) return;
      this.openHealthModal(source.animalId);
      this.followUpOf = source.id;
      el('healthType').value = source.type;
      el('healthDescription').value = source.description;
      el('groupChoice').hidden = true;
      el('healthAnimal').disabled = true;
    } else {
      el('addReproductionBtn').click();
      el('reproFemale').value = reminder.animalId;
      el('reproType').value = reminder.kind === 'diagnostic' ? 'diagnostic-gestation' : 'mise-bas';
      this.updateReproFields(el('reproType').value);
    }
  }

  dismissReminder(id) {
    if (!this.save(() => data.dismissReminder(id), 'Rappel ignoré · disponible dans le filtre « Rappels ignorés »')) return;
    this.renderReminders();
    this.updateReminderBadge();
  }

  // ---------- Caprins ----------
  renderAnimals() {
    const list = document.getElementById('animalsList');

    let animals = this.animalFilter === 'tous' ? [...data.animals]
      : this.animalFilter === 'sortis' ? data.getExitedAnimals() : data.getActiveAnimals();
    if (this.animalFilter === 'missing') animals = animals.filter(a => !data.getLatestWeight(a.id));
    if (['M', 'F'].includes(this.animalFilter)) animals = animals.filter(a => a.gender === this.animalFilter);
    const search = normalized(this.animalSearch);
    if (search) animals = animals.filter(a => animalMatches(a, search));

    document.getElementById('matches').textContent = animals.length + (animals.length > 1 ? ' caprins' : ' caprin');
    document.getElementById('resetSearch').hidden = !search && this.animalFilter === 'actifs';
    if (!animals.length) {
      list.innerHTML = data.animals.length
        ? '<p class="empty-message">Aucun caprin pour ces critères.</p>'
        : '<p class="empty-message">Aucune fiche sur cet appareil. Vérifiez la synchronisation avant de créer votre première fiche.</p>';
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
            <span class="animal-name">
              ${photo
                ? `<img class="animal-thumb" src="${photo}" alt="">`
                : `<span class="animal-thumb animal-thumb-empty">${animal.gender === 'F' ? '🐐' : '🐏'}</span>`}
              ${escapeHtml(animal.name)}
            </span>
            <span class="gender-label">${animal.gender === 'F' ? 'Femelle' : 'Mâle'}</span>
          </div>
          ${animal.exitDate ? `<div class="exit-badge">📤 ${escapeHtml(EXIT_LABELS[animal.exitReason] || animal.exitReason)} le ${formatDate(animal.exitDate)}</div>` : ''}
          <div class="animal-info">
            <span><strong>N°</strong> ${escapeHtml(animalNumber(animal))}</span>
            <span><strong>Race:</strong> ${escapeHtml(animal.breed || 'Non spécifiée')}</span>
            <span><strong>Âge:</strong> ${formatAge(animal.birthDate)}</span>
            <span><strong>Statut:</strong> ${escapeHtml(animal.status || 'actif')}</span>
            ${weight ? `<span><strong>Poids:</strong> ${escapeHtml(weight.weight)} kg · ${formatDate(weight.date)}</span>` : '<span>Sans pesée</span>'}
            ${children ? `<span><strong>Descendants:</strong> ${children}</span>` : ''}
          </div>
          <div class="animal-actions">
            <button class="btn btn-primary btn-small" data-action="animal-detail" aria-label="Fiche de ${escapeHtml(showName(animal))}" data-id="${id}">Fiche</button>
            ${animal.exitDate
              ? `<button class="btn btn-secondary btn-small" data-action="animal-return" data-id="${id}">Réintégrer</button>`
              : `<button class="btn btn-secondary btn-small" data-action="add-weight" data-id="${id}">+ Pesée</button>
                 <button class="btn btn-secondary btn-small" data-action="add-health" data-id="${id}">+ Soin</button>`}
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
    const totalMilk = milkTotal(production);
    const related = data.reproduction.filter(r => r.femaleId === animalId || r.maleId === animalId).sort(byLatest);
    const openSections = this.detailId === animalId && el('detailModal').open
      ? [...el('detailContent').querySelectorAll('details[open]')].map(d => d.id) : [];
    this.detailId = animalId;

    const parentLink = (parent, role) => parent
      ? `<button class="pedigree-link" data-action="animal-detail" data-id="${escapeHtml(parent.id)}">${escapeHtml(parent.name)}</button>`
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
      ${animal.exitDate ? `<div class="exit-banner">📤 Sorti du troupeau le ${formatDate(animal.exitDate)} — ${escapeHtml(EXIT_LABELS[animal.exitReason] || animal.exitReason)}${animal.exitPrice ? ` (${escapeHtml(animal.exitPrice)} €)` : ''}${animal.exitNotes ? `<br><small>${escapeHtml(animal.exitNotes)}</small>` : ''}</div>` : ''}

      <div class="detail-block">
        <p><strong>N°</strong> ${escapeHtml(animalNumber(animal))}</p>
        <p><strong>Sexe:</strong> ${animal.gender === 'F' ? 'Femelle' : 'Mâle'}</p>
        <p><strong>Race:</strong> ${escapeHtml(animal.breed || 'Non spécifiée')}</p>
        <p><strong>Naissance:</strong> ${formatDate(animal.birthDate)} (${formatAge(animal.birthDate)})</p>
        <p><strong>Statut:</strong> ${escapeHtml(animal.status || 'actif')}</p>
        ${animal.notes ? `<p><strong>Notes:</strong> ${escapeHtml(animal.notes)}</p>` : ''}
      </div>

      <details id="familyDetails">
      <summary>Filiation · ${countLabel(children.length, 'descendant')}</summary>
      <div class="pedigree">
        <div class="pedigree-parents">
          <div><span class="pedigree-role">Mère</span> ${parentLink(mother, 'Mère')}</div>
          <div><span class="pedigree-role">Père</span> ${parentLink(father, 'Père')}</div>
        </div>
        <div class="pedigree-children">
          <span class="pedigree-role">Descendants (${children.length})</span>
          ${children.length
            ? `<div class="pedigree-list">${children.map(c => `
                <button class="pedigree-link" data-action="animal-detail" data-id="${escapeHtml(c.id)}">
                  ${c.gender === 'F' ? '🐐' : '🐏'} ${escapeHtml(c.name)} <small>${formatDate(c.birthDate)}</small>
                </button>`).join('')}</div>`
            : '<span class="pedigree-empty">Aucun descendant enregistré</span>'}
        </div>
      </div>

      </details>
      <details id="weightDetails">
      <summary>Croissance · ${countLabel(weights.length, 'pesée')}${weights.length ? ' · ' + escapeHtml(weights.at(-1).weight) + ' kg' : ''}</summary>
      <div class="detail-heading">
        <button class="btn btn-primary btn-small" data-action="add-weight" data-id="${id}">+ Pesée</button>
      </div>
      ${gain !== null ? `<p class="hint">Gain moyen : <strong>${gain} g/jour</strong> depuis la première pesée</p>` : ''}
      ${weights.length
        ? Charts.line(weights.map(w => ({ label: formatDate(w.date), value: Number(w.weight) })), { unit: ' kg' })
        : '<p class="empty-message">Aucune pesée enregistrée</p>'}
      ${weights.length ? `
        <div class="weight-list">
          ${weights.slice().reverse().map(w => `
            <div class="weight-row">
              <span>${formatDate(w.date)}</span>
              <strong>${escapeHtml(w.weight)} kg</strong>
              <button class="btn btn-secondary btn-small" data-action="edit-weight" data-id="${escapeHtml(w.id)}" data-animal="${id}">Modifier</button>
              <button class="btn btn-danger btn-small" aria-label="Supprimer cette pesée" data-action="delete-weight" data-id="${escapeHtml(w.id)}" data-animal="${id}">×</button>
            </div>
          `).join('')}
        </div>` : ''}

      </details>
      <details id="healthDetails">
      <summary>Santé · ${countLabel(health.length, 'soin')}</summary>
      <div class="detail-heading">
        <button class="btn btn-primary btn-small" data-action="add-health" data-id="${id}">+ Soin</button>
      </div>
      ${health.length
        ? health.map(h => `
            <div class="detail-item">
              <strong>${escapeHtml(h.description)}</strong>
              <span class="health-tag ${escapeHtml(h.type)}">${escapeHtml(HEALTH_LABELS[h.type] || h.type)}</span>
              <br><small>${formatDate(h.date)}${h.cost ? ` · ${escapeHtml(h.cost)} €` : ''}</small>
              ${h.notes ? `<br><small>${escapeHtml(h.notes)}</small>` : ''}
              <div class="item-actions">
                <button class="btn btn-secondary btn-small" data-action="edit-health" data-id="${escapeHtml(h.id)}" data-animal="${id}">Modifier</button>
                <button class="btn btn-danger btn-small" data-action="delete-health" data-id="${escapeHtml(h.id)}" data-animal="${id}">Supprimer</button>
              </div>
            </div>
          `).join('')
        : '<p class="empty-message">Aucun événement de santé</p>'}

      </details>
      <details id="reproDetails">
        <summary>Reproduction · ${countLabel(related.length, 'événement')}</summary>
        ${related.map(event => `<p class="detail-item">${formatDate(event.date)} · ${escapeHtml(REPRO_LABELS[event.type] || event.type)}
          ${event.result ? ' · ' + escapeHtml(DIAGNOSES[event.result]) : ''}
          <br>${escapeHtml(event.notes)}</p>`).join('') || '<p class="hint">Aucun événement enregistré.</p>'}
      </details>
      ${animal.gender === 'F' || production.length ? `
        <details id="milkDetails">
          <summary>Lait · ${countLabel(production.length, 'traite')} · ${litres(totalMilk)}</summary>
          ${production.slice(0, 5).map(p => `<p class="detail-item">${formatDate(p.date)} · ${escapeHtml(p.time || 'Heure non renseignée')} · ${litres(Number(p.quantity))}</p>`).join('')}
          <button class="text-btn" data-action="history-milk" data-id="${id}">Journal complet →</button>
        </details>` : ''}
      <div class="form-actions">
        <button class="btn btn-primary" data-action="animal-edit" data-id="${id}">Modifier la fiche</button>
        ${animal.exitDate
          ? `<button class="btn btn-secondary" data-action="animal-return" data-id="${id}">Annuler la sortie</button>`
          : `<button class="btn btn-secondary" data-action="animal-exit" data-id="${id}">Sortie ou archivage</button>`}
      </div>
    `;

    openSections.forEach(key => { if (el(key)) el(key).open = true; });
    this.openModal('detailModal');
  }

  openAnimalModal() {
    this.editingAnimalId = null;
    this.resetForm('animalForm');
    el('initialWeight').hidden = !!this.editingAnimalId;
    el('firstWeightDate').required = false;
    this.setToday('firstWeightDate');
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
    el('initialWeight').hidden = !!this.editingAnimalId;
    el('firstWeightDate').required = false;
    this.setToday('firstWeightDate');
    document.getElementById('animalModalTitle').textContent = 'Modifier un caprin';

    this.populateAnimalSelect('animalMother', 'F', { placeholder: 'Inconnue', exclude: animalId });
    this.populateAnimalSelect('animalFather', 'M', { placeholder: 'Inconnu', exclude: animalId });

    el('animalId').value = animalNumber(animal);
    document.getElementById('animalName').value = animal.name || '';
    document.getElementById('animalGender').value = animal.gender || '';
    document.getElementById('animalBreed').value = animal.breed || '';
    document.getElementById('animalBirth').value = animal.birthDate || '';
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

    const editing = this.editingAnimalId;
    if (!id || !el('animalName').value.trim()) return alert('Le numéro et le nom sont obligatoires.');
    if (editing && !data.getAnimal(editing)) return alert('Cette fiche n’existe plus.');
    if (id !== data.getAnimal(editing)?.number && data.animalIdExists(id, editing)) {
      alert(`L'identifiant "${id}" est déjà utilisé par un autre caprin.`);
      return;
    }

    const animal = {
      number: id,
      name: document.getElementById('animalName').value.trim(),
      gender: document.getElementById('animalGender').value,
      breed: document.getElementById('animalBreed').value.trim(),
      birthDate: document.getElementById('animalBirth').value,
      status: document.getElementById('animalStatus').value,
      motherId: document.getElementById('animalMother').value || null,
      fatherId: document.getElementById('animalFather').value || null,
      notes: document.getElementById('animalNotes').value.trim()
    };

    if (data.wouldCycle(editing || id, [animal.motherId, animal.fatherId])) {
      return alert('Filiation impossible. Un parent ne peut pas être un descendant de ce caprin.');
    }
    const weighedOn = el('firstWeightDate').value;
    if (!editing && weightValue > 0 && (!weighedOn || weighedOn < animal.birthDate)) {
      return alert('La première pesée doit avoir lieu à partir de la naissance.');
    }
    if (editing && animal.birthDate !== data.getAnimal(editing).birthDate &&
        data.getWeightsByAnimal(editing).some(w => w.date < animal.birthDate)) {
      return alert('Une pesée précède cette date de naissance. Vérifiez l’historique.');
    }
    if (!this.save(() => {
      if (editing) data.updateAnimal(editing, animal);
      else {
        data.addAnimal({ ...animal, id });
        if (weightValue > 0) data.addWeight({ animalId: id, date: weighedOn, weight: weightValue });
      }
    }, editing ? 'Fiche modifiée' : 'Caprin ajouté')) return;

    this.editingAnimalId = null;
    this.closeAllModals();
    if (!editing && this.currentPage === 'animals') this.showHerd('actifs');
    else this.refresh();
  }

  // ---------- Sortie du troupeau ----------
  openExitModal(animalId) {
    const animal = data.getAnimal(animalId);
    if (!animal) return;

    this.exitingAnimalId = animalId;
    this.resetForm('exitForm');
    document.getElementById('exitAnimalName').textContent = showName(animal);
    this.setToday('exitDate');
    document.getElementById('exitPriceField').style.display = 'none';
    this.closeModal('detailModal');
    this.openModal('exitModal');
  }

  saveExit() {
    const animal = data.getAnimal(this.exitingAnimalId);
    if (!animal || el('exitDate').value < animal.birthDate) return alert('Vérifiez la fiche et la date de sortie.');
    if (!this.save(() => data.recordExit(this.exitingAnimalId, {
      date: document.getElementById('exitDate').value,
      reason: document.getElementById('exitReason').value,
      price: el('exitReason').value === 'vendu' ? parseFloat(el('exitPrice').value) || null : null,
      notes: document.getElementById('exitNotes').value.trim()
    }), 'Fiche conservée parmi les sorties et archives')) return;

    this.exitingAnimalId = null;
    this.closeAllModals();
    this.refresh();
  }

  cancelExit(animalId) {
    const animal = data.getAnimal(animalId);
    if (!animal) return;

    if (confirm(`Réintégrer ${animal.name} dans le troupeau ?`)) {
      if (!this.save(() => data.cancelExit(animalId), 'Caprin réintégré')) return;
      this.closeAllModals();
      this.refresh();
    }
  }

  // ---------- Pesées ----------
  openWeightModal(animalId = '', weightId = null) {
    const entry = weightId ? data.getWeight(weightId) : null;
    this.editingWeightId = weightId;
    this.returnToDetail = el('detailModal').open;
    this.resetForm('weightForm');
    this.populateAnimalSelect('weightAnimal', null, { include: animalId });
    el('weightAnimal').disabled = !!animalId;
    el('weightAnimal').value = animalId;
    el('weightModalTitle').textContent = entry ? 'Modifier la pesée' : 'Nouvelle pesée';
    el('weightDate').value = entry?.date || toISODate(today());
    el('weightValue').value = entry?.weight ?? '';
    this.showPreviousWeight();
    this.openModal('weightModal');
  }

  showPreviousWeight() {
    const id = el('weightAnimal').value;
    const last = data.getLatestWeight(id);
    el('previousWeight').textContent = last ? `Dernière pesée : ${last.weight} kg le ${formatDate(last.date)}` : '';
  }

  saveWeight() {
    const animalId = el('weightAnimal').value;
    const animal = data.getAnimal(animalId);
    const entry = { animalId, date: el('weightDate').value, weight: Number(el('weightValue').value) };
    if (!animal || entry.date < animal.birthDate || (animal.exitDate && entry.date > animal.exitDate)) {
      return alert('La date de pesée doit correspondre à la présence du caprin.');
    }
    const edit = this.editingWeightId;
    if (edit && !data.getWeight(edit)) return alert('Cette pesée n’existe plus.');
    if (data.getWeightsByAnimal(animalId).some(w => w.id !== edit && w.date === entry.date) &&
        !confirm('Une pesée existe déjà à cette date. Enregistrer une autre mesure ?')) return;
    if (!this.save(() => edit ? data.updateWeight(edit, entry) : data.addWeight(entry),
      `${animal.name} · ${entry.weight} kg enregistrés`)) return;
    this.closeModal('weightModal');
    if (this.returnToDetail) this.showAnimalDetail(animalId);
    this.refresh();
  }

  deleteWeight(weightId, animalId) {
    const w = data.getWeight(weightId);
    if (!w || !confirm(`Supprimer la pesée de ${w.weight} kg du ${formatDate(w.date)} ?`)) return;
    if (!this.save(() => data.deleteWeight(weightId), 'Pesée supprimée')) return;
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
        if (!this.save(() => data.setPhoto(animalId, dataUrl), 'Photo ajoutée')) return;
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
      if (!this.save(() => data.deletePhoto(animalId), 'Photo supprimée')) return;
      this.showAnimalDetail(animalId);
      this.renderAnimals();
    }
  }

  // ---------- Santé ----------
  openHealthModal(animalId = null, event = null) {
    this.healthForAnimalId = el('detailModal').open ? animalId : null;
    this.editingHealthId = event?.id || null;
    this.followUpOf = event?.followUpOf || null;
    this.resetForm('healthForm');
    this.populateAnimalSelect('healthAnimal', null, { include: event?.animalId || animalId });
    el('groupChoice').hidden = !!event || !!animalId;
    el('groupCare').checked = false;
    el('careAnimals').replaceChildren();
    this.toggleCareGroup();
    el('healthModalTitle').textContent = event ? 'Modifier le soin' : 'Ajouter un soin';
    el('healthDate').value = event?.date || toISODate(today());
    el('healthAnimal').value = event?.animalId || animalId || '';
    el('healthAnimal').disabled = !!this.followUpOf;
    el('healthType').value = event?.type || '';
    el('healthDescription').value = event?.description || '';
    el('healthCost').value = event?.cost || '';
    el('healthNotes').value = event?.notes || '';
    el('nextCare').value = event?.nextDate || '';
    this.openModal('healthModal');
  }

  editHealth(id, animalId = null) {
    const event = data.getHealthEvent(id);
    if (event) this.openHealthModal(animalId, event);
  }

  toggleCareGroup() {
    const group = el('groupCare').checked;
    el('singleCare').hidden = group;
    el('healthAnimal').required = !group;
    el('careGroup').hidden = !group;
    if (group && !el('careAnimals').children.length) {
      el('careAnimals').innerHTML = data.getActiveAnimals().sort((a,b) => a.name.localeCompare(b.name)).map(a =>
        `<label class="choice"><input type="checkbox" value="${escapeHtml(a.id)}">${escapeHtml(showName(a))}</label>`
      ).join('');
    }
    this.showCareCount();
  }

  selectedCare() {
    return [...el('careAnimals').querySelectorAll('input:checked')].map(box => box.value);
  }

  showCareCount() {
    const count = this.selectedCare().length;
    el('careAll').checked = count > 0 && count === el('careAnimals').children.length;
    el('careAll').indeterminate = count > 0 && !el('careAll').checked;
    el('careCount').textContent = countLabel(count, 'caprin') + ' · ' +
      (count * Number(el('healthCost').value)).toLocaleString('fr-FR', {style:'currency', currency:'EUR'}) + ' au total';
  }

  renderHealth(typeFilter = el('healthFilter').value) {
    const list = document.getElementById('healthList');
    let events = [...data.health];

    if (typeFilter) events = events.filter(h => h.type === typeFilter);
    const query = normalized(el('healthSearch').value);
    if (query) events = events.filter(h => animalMatches(data.getAnimal(h.animalId), query)
      || normalized(h.description).includes(query) || normalized(h.notes).includes(query));
    events.sort(byLatest);
    const cost = events.reduce((sum, e) => sum + (Number(e.cost) || 0), 0);
    el('careSummary').textContent = countLabel(events.length, 'soin') + ' · ' +
      cost.toLocaleString('fr-FR', {style:'currency', currency:'EUR'}) + ' pour la sélection';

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
          <button class="text-btn" data-action="animal-detail" data-id="${escapeHtml(event.animalId)}">${escapeHtml(showName(animal))}</button>
          ${event.notes ? `<p>${escapeHtml(event.notes)}</p>` : ''}
          ${event.nextDate ? `<small>Suivi prévu le ${formatDate(event.nextDate)}</small>` : ''}
          ${event.cost ? `<small>Coût : ${escapeHtml(event.cost)} €</small>` : ''}
          <div class="item-actions">
            <button class="btn btn-primary btn-small" data-action="edit-health" data-id="${escapeHtml(event.id)}">Modifier</button>
            <button class="btn btn-danger btn-small" data-action="delete-health" data-id="${escapeHtml(event.id)}">Supprimer</button>
          </div>
        </div>
      `;
    }).join('');
  }

  saveHealth() {
    const ids = el('groupCare').checked ? this.selectedCare() : [el('healthAnimal').value];
    if (!ids.length) return alert('Sélectionnez au moins un caprin.');
    const event = {
      type: el('healthType').value, description: el('healthDescription').value.trim(),
      date: el('healthDate').value, cost: Number(el('healthCost').value),
      notes: el('healthNotes').value.trim(), nextDate: el('nextCare').value || null,
      followUpOf: this.followUpOf
    };
    if (!event.description) return alert('Précisez le soin.');
    if (event.nextDate && event.nextDate <= event.date) return alert('Choisissez une date de suivi après le soin.');
    const previous = this.editingHealthId && data.getHealthEvent(this.editingHealthId);
    if (this.editingHealthId && !previous) return alert('Le soin n’existe plus.');
    const affected = ids.map(id => data.getAnimal(id));
    if (this.followUpOf && !previous) {
      const origin = data.getHealthEvent(this.followUpOf);
      if (!origin || origin.date > event.date || data.health.some(h => h.followUpOf === this.followUpOf)) {
        return alert('Vérifiez la date et le soin d’origine. Ce rappel est peut-être déjà traité.');
      }
    }
    const invalid = affected.filter(a => !a || a.birthDate > event.date || (a.exitDate && a.exitDate < event.date));
    if (invalid.length) return alert('Vérifiez la présence à cette date de : ' + invalid.map(showName).join(', '));
    const duplicates = affected.filter(a => data.getHealthByAnimal(a.id).some(h =>
      h.id !== this.editingHealthId && h.date === event.date && h.type === event.type &&
      normalized(h.description) === normalized(event.description)));
    if (duplicates.length && !confirm('Soin identique déjà enregistré pour ' + duplicates.map(showName).join(', ') +
      '. Confirmer une autre intervention ?')) return;
    if (ids.length > 1 && !confirm(`${event.description} · ${formatDate(event.date)}
${ids.length} caprins · ${(event.cost * ids.length).toFixed(2)} € au total. Enregistrer ?`)) return;
    if (!this.save(() => {
      if (previous) data.updateHealthEvent(previous.id, { ...event, animalId: ids[0] });
      else ids.forEach(animalId => data.addHealthEvent({ ...event, animalId }));
    }, countLabel(ids.length, 'soin enregistré', 'soins enregistrés'))) return;
    this.closeModal('healthModal');
    this.refresh();
    if (this.healthForAnimalId) this.showAnimalDetail(this.healthForAnimalId);
  }

  deleteHealthEvent(eventId, retourAnimalId = null) {
    if (confirm('Supprimer cet événement?')) {
      if (!this.save(() => data.deleteHealthEvent(eventId), 'Soin supprimé')) return;
      this.refresh();
      if (retourAnimalId) this.showAnimalDetail(retourAnimalId);
    }
  }

  // ---------- Production ----------
  renderProduction() {
    const filter = el('milkAnimal').value;
    this.populateAnimalSelect('milkAnimal', 'F', { all: true, placeholder: 'Toutes les chèvres' });
    if (filter && data.getAnimal(filter)) el('milkAnimal').value = filter;
    const total = milkTotal(data.production);
    const days = new Set(data.production.map(p => p.date)).size;
    el('totalLitres').textContent = litres(total);
    el('averageProduction').textContent = days ? litres(total / days) : '—';
    el('productionChart').innerHTML =
      Charts.bars(data.getMonthlyProduction(12).map(m => ({ label: m.label, value: m.total })), { unit: ' L' });
    el('topProducers').innerHTML = Charts.ranking(data.getTopProducers(5, 30));
    this.renderMilkHistory();
  }

  renderMilkHistory(limit = 40) {
    this.milkLimit = limit;
    const date = el('milkDay').value;
    const id = el('milkAnimal').value;
    const records = data.production.filter(p => (!date || date === p.date) && (!id || id === p.animalId)).sort(byLatest);
    el('milkSummary').textContent = countLabel(records.length, 'traite') + ' · ' + litres(milkTotal(records)) + ' pour la sélection';
    const days = new Map();
    for (const record of records) {
      if (!days.has(record.date)) days.set(record.date, []);
      days.get(record.date).push(record);
    }
    let html = '';
    let displayed = 0;
    for (const [day, entries] of days) {
      if (displayed >= limit) break;
      html += `<div class="milk-day"><strong>${formatDate(day)}</strong>
        <span>${countLabel(entries.length, 'traite')} · ${litres(milkTotal(entries))}</span></div>`;
      displayed += entries.length;
      html += entries.map(prod => `
        <div class="production-item">
          <div class="production-info">
            <div class="production-animal">${escapeHtml(showName(data.getAnimal(prod.animalId)))}</div>
            <div class="production-date">${escapeHtml(prod.time || 'Heure non renseignée')}</div>
            ${prod.quality ? `<small>${escapeHtml(prod.quality)}</small>` : ''}
          </div>
          <div class="production-quantity">${litres(Number(prod.quantity))}</div>
          <div class="item-actions">
            <button class="btn btn-secondary btn-small" data-action="edit-production" data-id="${escapeHtml(prod.id)}">Modifier</button>
            <button class="text-btn danger" data-action="delete-production" data-id="${escapeHtml(prod.id)}">Supprimer</button>
          </div>
        </div>`).join('');
    }
    this.milkLimit = displayed;
    if (displayed < records.length) html += '<button class="btn btn-secondary" data-action="more-milk">Voir les jours précédents</button>';
    el('productionList').innerHTML = html || '<p class="empty-message">Aucune traite pour cette sélection.</p>';
  }

  editProduction(prodId) {
    const prod = data.getProduction(prodId);
    if (!prod) return;
    this.editingProductionId = prodId;
    this.resetForm('productionForm');
    this.populateAnimalSelect('productionAnimal', 'F', { include: prod.animalId });
    el('productionModalTitle').textContent = 'Modifier cette traite';
    el('productionAnimal').value = prod.animalId;
    el('productionDate').value = prod.date;
    el('productionTime').required = !!prod.time;
    el('productionTime').value = prod.time || '';
    el('productionQuantity').value = prod.quantity;
    el('productionQuality').value = prod.quality || '';
    this.openModal('productionModal');
  }

  saveProduction() {
    const prod = {
      animalId: el('productionAnimal').value, date: el('productionDate').value,
      time: el('productionTime').value, quantity: Number(el('productionQuantity').value),
      quality: el('productionQuality').value.trim()
    };
    if (!this.save(() => this.editingProductionId
      ? data.updateProduction(this.editingProductionId, prod)
      : data.addProduction(prod), 'Traite enregistrée · ' + litres(prod.quantity))) return;
    el('milkDay').value = prod.date;
    el('milkAnimal').value = '';
    this.closeModal('productionModal');
    this.refresh();
  }

  deleteProduction(prodId) {
    const p = data.getProduction(prodId);
    if (!p || !confirm(`Supprimer uniquement la traite de ${litres(Number(p.quantity))} du ${formatDate(p.date)} ${p.time || ''} ?`)) return;
    if (this.save(() => data.deleteProduction(prodId), 'Traite supprimée')) this.refresh();
  }

  // ---------- Alimentation ----------
  renderFeeding() {
    const rations = data.getRations();
    const supplements = data.dailySupplements();
    const excluded = data.supplements.filter(s => !supplements.includes(s));
    el('feedingNote').textContent = 'Estimations selon vos paramètres, à valider avec votre vétérinaire.' +
      (excluded.length ? ' Exclus des rations et de la simulation : ' + excluded.map(s => s.name).join(', ') + '.' : '');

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
                  <button class="table-link" data-action="animal-detail" data-id="${escapeHtml(r.animalId)}">
                    ${r.gender === 'F' ? '🐐' : '🐏'} ${escapeHtml(r.name)}
                  </button>
                </td>
                <td>${r.weight
                  ? `<strong>${escapeHtml(r.weight)} kg</strong><br><small>${formatDate(r.weighedOn)}</small>`
                  : `<button class="text-btn" data-action="add-weight" data-id="${escapeHtml(r.animalId)}">Peser</button>`}</td>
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

    results.innerHTML = data.dailySupplements().map(s => {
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
    return `${(Math.round(value * 100) / 100).toLocaleString('fr-FR')} ${escapeHtml(unit)}`;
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
            <input type="number" class="supp-perkg" step="0.01" min="0" value="${escapeHtml(s.perKg ?? '')}">

          </div>
        </div>

        <div class="supp-fields supp-fixed" ${mode === 'fixed' ? '' : 'hidden'}>
          <div class="form-group">
            <label>Quantité journalière</label>
            <input type="number" class="supp-value" step="0.01" min="0" value="${escapeHtml(s.value ?? '')}">
          </div>
        </div>

        <div class="supp-fields supp-threshold" ${mode === 'threshold' ? '' : 'hidden'}>
          <label>Paliers de poids</label>
          <div class="supp-thresholds">
            ${thresholds.map(t => this.thresholdRow(t)).join('')}
          </div>
          <button type="button" class="btn btn-secondary btn-small" data-action="add-threshold">+ Ajouter un palier</button>
        </div>

        <label class="choice"><input type="checkbox" class="supp-exclude"
          ${s.id === 'panacur' ? 'checked disabled' : s.excluded ? 'checked' : ''}> Exclure des rations quotidiennes</label>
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
        <input type="number" class="supp-min" step="0.1" min="0" value="${escapeHtml(t.min ?? 0)}">
        <span>kg →</span>
        <input type="number" class="supp-tvalue" step="0.01" min="0" value="${escapeHtml(t.value ?? 0)}">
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
        excluded: card.querySelector('.supp-exclude').checked,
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

    if (!this.save(() => data.setSupplements(supplements), 'Paramètres enregistrés')) return;
    this.closeModal('supplementsModal');
    this.renderFeeding();
  }

  // ---------- Traite rapide ----------
  openQuickMilk() {
    this.setToday('quickMilkDate');
    el('quickMilkTime').value = timeNow();
    this.renderQuickMilkList();
    this.openModal('quickMilkModal');
  }

  renderQuickMilkList(preserve = false) {
    const container = el('quickMilkList');
    const date = el('quickMilkDate').value;
    const values = new Map();
    if (preserve) container.querySelectorAll('input').forEach(i => values.set(i.dataset.animalId, i.value));
    const females = data.getActiveAnimals().filter(a => a.gender === 'F')
      .sort((a,b) => a.name.localeCompare(b.name));
    const existing = data.getProductionOn(date);
    container.innerHTML = females.map(animal => {
      const entries = existing.filter(p => p.animalId === animal.id);
      return `<label class="quick-milk-row">
        <span class="quick-milk-animal">
          <strong>${escapeHtml(showName(animal))}</strong>
          <small>${entries.length ? litres(milkTotal(entries)) + ' déjà saisis · ' +
            entries.map(p => escapeHtml(p.time || 'heure inconnue')).join(', ') : 'Aucune traite ce jour'}</small>
        </span>
        <span class="quick-milk-input">
          <input type="number" step="0.001" min="0.001" placeholder="—" inputmode="decimal"
            aria-label="Litres pour ${escapeHtml(showName(animal))}" data-animal-id="${escapeHtml(animal.id)}"
            value="${escapeHtml(values.get(animal.id) || '')}">
          <span>L</span>
        </span>
      </label>`;
    }).join('') || '<p class="empty-message">Aucune femelle présente.</p>';
    this.updateQuickMilkTotal();
  }

  milkEntries() {
    return [...el('quickMilkList').querySelectorAll('input')].filter(i => i.value !== '')
      .map(i => ({ animalId: i.dataset.animalId, time: el('quickMilkTime').value, quantity: Number(i.value) }));
  }

  updateQuickMilkTotal() {
    const added = milkTotal(this.milkEntries());
    const existing = milkTotal(data.getProductionOn(el('quickMilkDate').value));
    el('quickMilkTotal').textContent = litres(added);
    el('quickDayTotal').textContent = 'Total du jour après saisie · ' + litres(existing + added);
  }

  saveQuickMilk() {
    const date = el('quickMilkDate').value;
    const entries = this.milkEntries();
    if (!entries.length) return alert('Indiquez les litres de cette séance pour au moins une chèvre.');
    if (!this.save(() => data.addProductionBatch(date, entries), 'Traite ajoutée · ' + litres(milkTotal(entries)))) return;
    el('milkDay').value = date;
    el('milkAnimal').value = '';
    this.closeModal('quickMilkModal');
    this.refresh();
  }

  // ---------- Reproduction ----------
  renderReproduction() {
    const list = document.getElementById('reproductionList');

    if (!data.reproduction.length) {
      list.innerHTML = '<p class="empty-message">Aucun événement de reproduction enregistré</p>';
      return;
    }

    const q = normalized(el('reproSearch').value);
    const events = data.reproduction.filter(r => !q || animalMatches(data.getAnimal(r.femaleId), q)
      || animalMatches(data.getAnimal(r.maleId), q)).sort(byLatest);
    if (!events.length) {
      list.innerHTML = '<p class="empty-message">Aucun événement pour cette recherche.</p>';
      return;
    }

    list.innerHTML = events.map(event => {
      const female = data.getAnimal(event.femaleId);
      const male = event.maleId ? data.getAnimal(event.maleId) : null;
      const state = event.type === 'accouplement' ? data.cycleState(event) : null;
      const summary = { birth: 'Mise bas enregistrée', negative: 'Diagnostic négatif', previous: 'Saillie antérieure' }[state];
      const kids = (event.kidIds || []).map(id => data.getAnimal(id)).filter(Boolean);

      return `
        <div class="repro-item">
          <div class="repro-header">
            <span class="repro-type">${escapeHtml(REPRO_LABELS[event.type] || event.type)}</span>
            <span class="repro-date">${formatDate(event.date)}</span>
          </div>
          <div class="repro-details">
            <strong>Femelle:</strong> ${escapeHtml(female?.name || 'Inconnu')}
            ${male ? `<br><strong>Mâle:</strong> ${escapeHtml(male.name)}` : ''}
            ${event.type === 'accouplement' && isValidDate(event.date)
              ? `<br><small>${summary || 'Mise bas estimée le ' + formatDate(toISODate(addDays(parseDate(event.date), GESTATION_DAYS)))}</small>` : ''}
            ${event.type === 'diagnostic-gestation' ? `<br>Résultat : ${escapeHtml(DIAGNOSES[event.result] || 'Non renseigné')}` : ''}
            ${kids.length ? `<br><strong>Chevreaux:</strong> ${kids.map(k => `
              <button class="pedigree-link" data-action="animal-detail" data-id="${escapeHtml(k.id)}">${k.gender === 'F' ? '🐐' : '🐏'} ${escapeHtml(k.name)}</button>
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
    el('diagnosisField').hidden = type !== 'diagnostic-gestation';
    el('diagnosisResult').required = !el('diagnosisField').hidden;
    el('cycleHint').textContent = '';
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
    if (type === 'diagnostic-gestation') this.onRepoFemaleChange();
  }

  // Sur une mise bas, on retrouve le père via le dernier accouplement de la femelle
  onRepoFemaleChange() {
    const type = el('reproType').value;
    if (type === 'accouplement') return;
    const femaleId = el('reproFemale').value;
    const date = el('reproDate').value;
    const mating = data.matingFor({ type, femaleId, date });
    el('cycleHint').textContent = !femaleId || !date ? '' : mating
      ? 'Saillie associée du ' + formatDate(mating.date)
      : 'Aucune saillie compatible. Cet événement restera indépendant.';
    if (type !== 'mise-bas') return;
    el('reproMale').value = mating?.maleId || '';
    el('maleHint').textContent = mating?.maleId ? 'Père proposé selon la saillie. Vérifiez la filiation.' : '';
    this.refreshKidIds();
  }

  addKidRow() {
    const container = document.getElementById('kidsContainer');
    const row = document.createElement('div');
    row.className = 'kid-row';
    row.innerHTML = `
      <input type="text" class="kid-id" aria-label="Numéro du chevreau" placeholder="Numéro">
      <input type="text" class="kid-name" aria-label="Nom du chevreau" placeholder="Nom">
      <select class="kid-gender" aria-label="Sexe du chevreau">
        <option value="F">Femelle</option>
        <option value="M">Mâle</option>
      </select>
      <input type="number" class="kid-weight" aria-label="Poids de naissance en kg" step="0.1" min="0.1" placeholder="kg">
      <button type="button" class="btn btn-danger btn-small" aria-label="Retirer ce chevreau" data-action="remove-kid">×</button>
    `;
    row.querySelector('.kid-id').oninput = event => { delete event.target.dataset.auto; };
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
    this.populateAnimalSelect('reproFemale', 'F', { include: event.femaleId });
    this.populateAnimalSelect('reproMale', 'M', { include: event.maleId });
    document.getElementById('reproModalTitle').textContent = 'Modifier un événement de reproduction';

    document.getElementById('reproType').value = event.type;
    this.updateReproFields(event.type);
    document.getElementById('reproFemale').value = event.femaleId || '';
    document.getElementById('reproMale').value = event.maleId || '';
    document.getElementById('reproDate').value = event.date || '';
    document.getElementById('reproNotes').value = event.notes || '';
    el('diagnosisResult').value = event.result || '';
    const mating = data.matingFor(event);
    el('cycleHint').textContent = mating ? 'Saillie associée du ' + formatDate(mating.date) : '';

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
      result: type === 'diagnostic-gestation' ? el('diagnosisResult').value : null,
      kidIds: []
    };
    const previous = data.getReproductionEvent(this.editingReproId);
    if (this.editingReproId && !previous) return alert('Événement introuvable.');
    const unchanged = previous && previous.femaleId === femaleId && previous.date === date && previous.type === type;
    const mating = data.matingFor(unchanged ? previous : event);
    event.matingId = mating?.id || null;
    const female = data.getAnimal(femaleId);
    if (!female || female.birthDate > date || (female.exitDate && female.exitDate < date)) {
      return alert('Vérifiez la date et la présence de la femelle.');
    }
    if (event.type === 'accouplement' && data.reproduction.some(r =>
        r.id !== previous?.id && r.femaleId === femaleId && r.type === 'accouplement' && r.date === date)) {
      return alert('Une saillie est déjà enregistrée à cette date. Vérifiez la fiche de la femelle.');
    }
    if (data.reproduction.some(r => r.id !== previous?.id && r.date === date && r.type === type && r.femaleId === femaleId)
      && !confirm('Un événement de même type existe déjà ce jour pour cette femelle. Continuer ?')) return;
    if (previous?.kidIds?.length && (!unchanged || (previous.maleId || null) !== event.maleId)) {
      return alert('Cette naissance a déjà des fiches de chevreaux liées. Conservez la date et les parents pour éviter de rompre la filiation.');
    }
    if (previous?.type === 'accouplement' && data.linkedEvents(previous).length &&
        (!unchanged || (previous.maleId || null) !== event.maleId)) {
      return alert('Cette saillie est liée à un diagnostic ou à une naissance. Vérifiez d’abord les événements liés.');
    }

    // En modification, on ne touche ni aux chevreaux ni à leurs fiches
    if (this.editingReproId) {
      const { kidIds, ...sansChevreaux } = event;
      if (!this.save(() => data.updateReproductionEvent(this.editingReproId, sansChevreaux), 'Événement modifié')) return;
      this.editingReproId = null;
      this.closeAllModals();
      this.refresh();
      return;
    }

    let kids = [];
    if (type === 'mise-bas') {
      const rows = [...document.querySelectorAll('.kid-row')];
      kids = rows.map(row => ({
        id: row.querySelector('.kid-id').value.trim(),
        name: row.querySelector('.kid-name').value.trim(),
        gender: row.querySelector('.kid-gender').value,
        weight: parseFloat(row.querySelector('.kid-weight').value) || null
      })).filter(kid => kid.name || kid.id);

      if (kids.some(kid => !kid.id)) return alert('Chaque chevreau doit avoir un numéro.');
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

    }
    if (!this.save(() => {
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
      data.addReproductionEvent(event);
    }, 'Événement enregistré')) return;
    this.closeAllModals();
    this.refresh();
  }

  deleteReproduction(eventId) {
    const event = data.getReproductionEvent(eventId);
    if (!event) return;
    if (event.type === 'accouplement' && data.linkedEvents(event).length) return alert('Cette saillie a des événements liés.');
    if (confirm('Supprimer cet événement ? Les fiches des chevreaux déjà créées sont conservées.')) {
      if (!this.save(() => data.deleteReproductionEvent(eventId), 'Événement supprimé')) return;
      this.refresh();
    }
  }

  // ---------- Sauvegarde privée, sans import automatique ----------
  openBackups() {
    el('checkBackup').value = '';
    el('backupResult').textContent = '';
    this.showBackupStatus();
    this.openModal('backupModal');
  }

  resolveSync(local) {
    if (!confirm(local ? 'Envoyer votre version à tous les appareils ?' : 'Reprendre la version en ligne sur cet appareil ?')) return;
    try {
      Sync.resolve(local);
    } catch (error) {
      alert('Impossible de conserver une copie des versions. ' + error.message);
    }
  }

  compareConflict() {
    el('conflict').hidden = !Sync.conflict;
    if (!Sync.conflict) return;
    const { key, edit, remote } = Sync.conflict;
    const manual = key === 'animals' && (!edit.from || !remote || recordKey(remote) !== edit.id);
    el('manualConflict').hidden = !manual;
    el('keepRemote').hidden = manual;
    el('keepLocal').hidden = manual || !edit.to || !remote || recordKey(remote) !== edit.id;
    const labels = {
      name: 'Nom', number: 'Numéro', date: 'Date', time: 'Heure', birthDate: 'Naissance',
      weight: 'Poids', quantity: 'Litres', description: 'Soin', cost: 'Coût', notes: 'Notes',
      status: 'Statut', gender: 'Sexe', quality: 'Qualité', animalId: 'Caprin', breed: 'Race'
    };
    const fields = new Set([...Object.keys(edit.to || {}), ...Object.keys(remote || {})]);
    const box = el('comparison');
    box.replaceChildren();
    for (const [title, entry] of [['Sur cet appareil', edit.to], ['En ligne', remote]]) {
      const panel = document.createElement('div');
      const heading = document.createElement('strong');
      heading.textContent = title;
      panel.append(heading);
      if (!entry) panel.append(' · Supprimé');
      else if (key === 'photos') {
        if (/^data:image\/(jpeg|png|webp);base64,/.test(entry.dataUrl)) {
          const image = new Image(90);
          image.alt = title;
          image.src = entry.dataUrl;
          panel.append(image);
        }
      } else {
        for (const field of fields) {
          if (!['name','animalId','date','time','description','number'].includes(field) && sameValue(edit.to?.[field], remote?.[field])) continue;
          const line = document.createElement('p');
          const value = entry[field];
          line.textContent = (labels[field] || field) + ' · ' + (value == null ? '—' :
            typeof value === 'object' ? JSON.stringify(value) : value);
          panel.append(line);
        }
      }
      box.append(panel);
    }
  }

  showBackupStatus() {
    el('syncDetail').textContent = Sync.detail;
    this.compareConflict();
    el('retrySync').hidden = !Sync.db || !Sync.errors.size;
    el('backupCounts').textContent = [
      countLabel(data.animals.length, 'fiche'), countLabel(data.weights.length, 'pesée'),
      countLabel(data.health.length, 'soin'), countLabel(data.production.length, 'traite'),
      countLabel(data.reproduction.length, 'événement de reproduction', 'événements de reproduction'),
      countLabel(data.photos.length, 'photo'), countLabel(data.dismissed.length, 'rappel ignoré', 'rappels ignorés')
    ].join(' · ');
    const warnings = [];
    const size = Sync.queue().length;
    if (size) warnings.push(countLabel(size, 'envoi en attente', 'envois en attente') + '.');
    if (data.unreadable.size) warnings.push('Copie de secours uniquement. Certaines données sont illisibles.');
    if (Sync.status !== 'synced') warnings.push('Cette copie locale peut différer des autres appareils.');
    const extra = Object.keys(COLLECTIONS).filter(k => localStorage.getItem(FIRST_COPY + k));
    el('acknowledgeCopy').hidden = !extra.length || !!localStorage.getItem('caprin.copyNoted');
    if (extra.length) warnings.push('Anciennes valeurs locales différentes du serveur conservées dans la section « localBeforeSync » du fichier.');
    el('backupWarning').textContent = warnings.join(' ');
  }

  downloadBackup() {
    const copy = data.exportData();
    copy.syncStatus = Sync.status;
    copy.pending = Sync.queue();
    copy.resolutions = JSON.parse(localStorage.getItem('caprin.resolutions') || '[]');
    if (Sync.conflict) copy.conflict = { ...Sync.conflict };
    copy.localBeforeSync = {};
    for (const key of Object.keys(COLLECTIONS)) {
      const raw = localStorage.getItem(FIRST_COPY + key);
      if (raw) copy.localBeforeSync[key] = JSON.parse(raw);
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.download = `CaprinTrack-${toISODate(today())}-${timeNow().replace(':', 'h')}.json`;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async checkBackup() {
    const file = el('checkBackup').files[0];
    if (!file) return;
    try {
      if (file.size > 32 * 1024 * 1024) throw new Error('Fichier trop volumineux.');
      const copy = JSON.parse(await file.text());
      verifyBackup(copy);
      const exported = new Date(copy.exportedAt).toLocaleString('fr-FR');
      const differences = Object.keys(COLLECTIONS).filter(k => !sameValue(copy[k], data[COLLECTIONS[k]])).length;
      el('backupResult').textContent = `Structure et références vérifiées · ${exported} · ${countLabel(copy.animals.length, 'fiche')} · ${countLabel(copy.photos.length, 'photo')}. ` +
        (differences ? countLabel(differences, 'catégorie différente', 'catégories différentes') + ' sur 8.' : 'Les 8 catégories correspondent à cet appareil.');
    } catch (error) {
      el('backupResult').textContent = 'Vérification impossible. ' +
        (error instanceof SyntaxError ? 'Fichier JSON illisible.' : error.message);
    }
  }

  // ---------- Utilitaires ----------
  populateAnimalSelect(selectId, gender = null, { placeholder = 'Sélectionner un caprin', exclude = null, include = null, all = false } = {}) {
    const select = document.getElementById(selectId);
    select.innerHTML = `<option value="">${placeholder}</option>`;

    data.animals
      .filter(a => all || !a.exitDate || a.id === include || ['animalMother', 'animalFather', 'reproMale'].includes(selectId))
      .filter(a => !gender || a.gender === gender || a.id === include)
      .filter(a => a.id !== exclude)
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      .forEach(animal => {
        const option = document.createElement('option');
        option.value = animal.id;
        option.textContent = showName(animal) + (animal.exitDate ? ' (sorti)' : '');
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
      delete dialog.dataset.dirty;
      const watch = {
        animalModal: () => data.getAnimal(this.editingAnimalId),
        healthModal: () => data.getHealthEvent(this.editingHealthId),
        productionModal: () => data.getProduction(this.editingProductionId),
        reproductionModal: () => data.getReproductionEvent(this.editingReproId),
        exitModal: () => data.getAnimal(this.exitingAnimalId),
        weightModal: () => data.getWeight(this.editingWeightId),
        supplementsModal: () => data.supplements
      }[modalId];
      if (watch) this.drafts.set(dialog, { read: watch, initial: structuredClone(watch()) });
      dialog.querySelectorAll('input[type=date]').forEach(field => {
        if (field.id !== 'nextCare') field.max = toISODate(today());
      });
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
  const dialog = el(modalId);
  if (!dialog.dataset.dirty || confirm('Quitter sans enregistrer les modifications ?')) dialog.close();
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
