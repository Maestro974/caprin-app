// Les huit documents et leurs tableaux "items" restent compatibles avec la
// version précédente. Seules les actions de cet appareil produisent un envoi.
const FIREBASE_CONFIG = window.FIREBASE_CONFIG;
const OUTBOX = 'caprin.pending.v1';
const FIRST_COPY = 'caprin.beforeSync.';
const SYNC_COLLECTION = 'troupeau';
const recordKey = record => typeof record === 'string' ? record : record.id;
const indexItems = items => new Map(items.map(item => [recordKey(item), item]));

function sameValue(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  return Array.isArray(a) === Array.isArray(b) && keys.length === Object.keys(b).length &&
    keys.every(k => Object.hasOwn(b, k) && sameValue(a[k], b[k]));
}

function differences(before, after) {
  const old = indexItems(before);
  const next = indexItems(after);
  const delta = [];
  for (const id of new Set([...old.keys(), ...next.keys()])) {
    if (!sameValue(old.get(id), next.get(id))) {
      delta.push({ id, from: old.get(id) ?? null, to: next.get(id) ?? null });
    }
  }
  return delta;
}

function readItems(key, snapshot) {
  if (!snapshot.exists) return [];
  const items = snapshot.data().items;
  if (!Array.isArray(items) || items.some(item => key === 'dismissedReminders'
    ? typeof item !== 'string' : !item || typeof item.id !== 'string' || !item.id) ||
    indexItems(items).size !== items.length) {
    throw new Error('Données inattendues pour ' + key + '. Copie locale conservée.');
  }
  return items;
}

const CATEGORIES = {
  animals: 'Troupeau', production: 'Traites', health: 'Santé', reproduction: 'Reproduction',
  weights: 'Pesées', photos: 'Photos', supplements: 'Alimentation', dismissedReminders: 'Rappels'
};

class SyncConflict extends Error {
  constructor(key, edit, remote) {
    super(`Modifications concurrentes · ${CATEGORIES[key]}. Envoi suspendu. Conservez une sauvegarde des deux versions.`);
    this.key = key;
    this.edit = edit;
    this.remote = remote;
  }
}

// Réapplication idempotente après une fermeture ou une nouvelle tentative
// Firestore. Ne pas écraser une édition du même enregistrement sur un autre appareil.
function reconcile(key, remote, changes) {
  const result = indexItems(remote);
  for (const { id, from, to } of changes) {
    const current = result.get(id) ?? null;
    if (sameValue(current, to)) continue;
    if (!sameValue(current, from)) throw new SyncConflict(key, {id, from, to}, current);
    if (to === null) result.delete(id);
    else result.set(id, to);
  }
  const items = [...result.values()];
  for (const edit of changes) {
    const { to } = edit;
    if (key === 'production' && to?.time) {
      const match = items.find(p => p.id !== to.id && p.date === to.date &&
        p.animalId === to.animalId && p.time === to.time);
      if (match) throw new SyncConflict(key, edit, match);
    }
    if (key === 'animals' && to) {
      const match = items.find(a => a.id !== to.id && (a.id === animalNumber(to) || animalNumber(a) === animalNumber(to)));
      if (match) throw new SyncConflict(key, edit, match);
    }
  }
  return items;
}

const Sync = {
  status: 'off',
  db: null,
  listeners: new Map(),
  confirmed: new Set(),
  errors: new Map(),
  sending: false,
  detail: '',

  queue() {
    const batch = JSON.parse(localStorage.getItem(OUTBOX) || '[]');
    if (!Array.isArray(batch)) throw new Error('Envois locaux illisibles.');
    return batch;
  },

  init() {
    if (data.unreadable.size) return this.reportError('storage', new Error('Stockage local illisible. Exportez cet appareil.'));
    if (!FIREBASE_CONFIG?.apiKey && !window.FIREBASE_CONFIG_ERROR && !localStorage.getItem(OUTBOX)) {
      return this.setStatus('unconfigured');
    }
    data.prepareSync = (changes, writes, before) => this.prepare(changes, writes, before);
    data.onChange = () => this.schedule();
    if (window.FIREBASE_CONFIG_ERROR || !FIREBASE_CONFIG?.apiKey) {
      return this.reportError('config', new Error('Configuration indisponible. Envois conservés sur cet appareil.'));
    }
    if (typeof firebase === 'undefined') return this.setStatus('offline');
    try {
      firebase.initializeApp(FIREBASE_CONFIG);
      this.db = firebase.firestore();
      this.db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
      window.addEventListener('online', () => this.retry());
      window.addEventListener('offline', () => this.updateStatus());
      // Un autre onglet peut avoir ajouté une action ou terminé son envoi.
      window.addEventListener('storage', e => {
        if (e.key === OUTBOX) this.schedule();
      });
      this.retry();
    } catch (error) {
      this.reportError('init', error);
    }
  },

  prepare(changes, writes, before) {
    const delta = {};
    const existing = [];
    for (const [key, items] of changes) {
      if (key === 'photos' && new Blob([writes.get(key)]).size > 1000000 &&
          writes.get(key).length > (localStorage.getItem(key) || '').length) {
        throw new Error('Le stockage partagé des photos approche sa limite. Sauvegardez vos photos avant de poursuivre.');
      }
      const current = localStorage.getItem(key);
      const old = before?.[key] || JSON.parse(current || '[]');
      if (current !== null && !sameValue(JSON.parse(current), old)) {
        throw new Error('Un autre onglet a modifié ces données. Vérifiez la fiche après actualisation.');
      }
      const edits = differences(old, items);
      if (edits.length) {
        delta[key] = edits;
        if (key !== 'supplements' && old.length) existing.push(key);
      }
    }
    if (!Object.keys(delta).length) return;
    const queue = this.queue();
    queue.push({ id: data.newId(), changes: delta, existing });
    writes.set(OUTBOX, JSON.stringify(queue));
  },

  retry() {
    if (!this.db) return;
    this.errors.delete('write');
    this.conflict = null;
    for (const key of Object.keys(COLLECTIONS)) this.listen(key);
    this.schedule();
  },

  doc(key) {
    return this.db.collection(SYNC_COLLECTION).doc(key);
  },

  listen(key) {
    this.listeners.get(key)?.();
    this.confirmed.delete(key);
    const unsub = this.doc(key).onSnapshot({ includeMetadataChanges: true },
      snapshot => {
        try {
          this.applyRemote(key, snapshot);
        } catch (err) {
          this.reportError(key, err);
        }
      }, err => this.reportError(key, err));
    this.listeners.set(key, unsub);
  },

  applyRemote(key, snapshot) {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
      this.confirmed.delete(key);
      this.updateStatus();
      return;
    }
    if (this.queue().some(batch => Object.hasOwn(batch.changes, key))) return;
    const items = readItems(key, snapshot);
    const prop = COLLECTIONS[key];
    const current = data[prop];
    if (!snapshot.exists && current.length && key !== 'supplements') {
      throw new Error(CATEGORIES[key] + ' : catégorie absente du serveur. Données locales conservées, vérifiez la sauvegarde.');
    }
    const marker = 'caprin.received.' + key;
    // Au passage depuis l'ancienne version, une fiche locale absente du
    // serveur peut être une suppression OU une saisie hors ligne. Garder
    // les écarts dans une copie séparée, sans réimporter automatiquement.
    if (!localStorage.getItem(marker) && !localStorage.getItem(FIRST_COPY + key)) {
      const saved = JSON.parse(localStorage.getItem(key) || '[]');
      const remote = indexItems(items);
      const localOnly = saved.filter(item => !sameValue(remote.get(recordKey(item)), item));
      if (localOnly.length) {
        localStorage.setItem(FIRST_COPY + key, JSON.stringify(localOnly));
        localStorage.removeItem('caprin.copyNoted');
      }
    }
    localStorage.setItem(marker, '1');
    const next = key === 'supplements' && !items.length ? structuredClone(DEFAULT_SUPPLEMENTS) : items;
    const changed = !sameValue(current, next);
    if (changed) {
      localStorage.setItem(key, JSON.stringify(next));
      data[prop] = next;
    }
    this.confirmed.add(key);
    this.errors.delete(key);
    this.updateStatus();
    if (changed) app.refresh();
  },

  schedule() {
    if (!this.db) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 150);
    this.updateStatus();
  },

  async send(batch) {
    await this.db.runTransaction(async tx => {
      const writes = [];
      for (const [key, edits] of Object.entries(batch.changes)) {
        if (!Object.hasOwn(COLLECTIONS, key)) throw new Error('Catégorie inconnue.');
        const doc = this.doc(key);
        const snapshot = await tx.get(doc);
        if (!snapshot.exists && batch.existing?.includes(key)) {
          throw new Error(CATEGORIES[key] + ' : document absent du serveur. Envoi conservé sur cet appareil.');
        }
        const remote = readItems(key, snapshot);
        const base = key === 'supplements' && !remote.length ? DEFAULT_SUPPLEMENTS : remote;
        const items = reconcile(key, base, edits);
        if (!sameValue(items, remote)) writes.push({ doc, items });
      }
      // Les lectures doivent toutes précéder les écritures dans Firestore.
      for (const { doc, items } of writes) {
        tx.set(doc, { items, updatedAt: new Date().toISOString() }, { merge: true });
      }
    });
  },

  async flush() {
    if (this.sending || !this.db || !navigator.onLine || this.errors.has('write')) return;
    this.sending = true;
    try {
      while (this.queue().length) {
        const batch = this.queue()[0];
        await this.send(batch);
        const remaining = this.queue().filter(b => b.id !== batch.id);
        localStorage.setItem(OUTBOX, JSON.stringify(remaining));
        for (const key of Object.keys(batch.changes)) {
          if (!remaining.some(b => Object.hasOwn(b.changes, key))) this.listen(key);
        }
      }
    } catch (error) {
      if (error instanceof SyncConflict) this.conflict = error;
      this.reportError('write', error);
    } finally {
      this.sending = false;
      this.updateStatus();
    }
  },

  resolve(preferLocal) {
    const { key, edit, remote } = this.conflict;
    const queue = this.queue();
    const first = queue[0];
    const edits = first?.changes[key];
    const index = edits?.findIndex(e => sameValue(e, edit)) ?? -1;
    if (index < 0) return this.retry();
    // Une création de fiche peut avoir des pesées liées dans la même action.
    // Ne jamais réattribuer ces historiques à un autre animal automatiquement.
    if (key === 'animals' && (!edit.from || !remote || edit.id !== recordKey(remote))) return;
    if (preferLocal && (!remote || !edit.to || edit.id !== recordKey(remote))) return;
    const history = JSON.parse(localStorage.getItem('caprin.resolutions') || '[]');
    history.push({ at: new Date().toISOString(), key, edit, remote, preferLocal });
    localStorage.setItem('caprin.resolutions', JSON.stringify(history));
    if (preferLocal) {
      // La transaction revérifie cette version précise avant toute écriture.
      edits[index].from = remote;
    } else {
      edits.splice(index, 1);
      if (!edits.length) delete first.changes[key];
      if (!Object.keys(first.changes).length) queue.shift();
    }
    localStorage.setItem(OUTBOX, JSON.stringify(queue));
    this.retry();
  },

  reportError(key, error) {
    this.errors.set(key, error.code === 'permission-denied' ? 'Accès refusé par Firestore. Copie locale conservée.' : error.message);
    this.updateStatus();
  },

  updateStatus() {
    if (this.errors.size) return this.setStatus('error');
    if (!navigator.onLine) return this.setStatus('offline');
    if (this.sending || this.queue().length) return this.setStatus('syncing');
    this.setStatus(this.confirmed.size === Object.keys(COLLECTIONS).length ? 'synced' : 'connecting');
  },

  setStatus(status) {
    this.status = status;
    const labels = {
      unconfigured: ['📴', 'Local', 'Synchronisation non configurée. Données sur cet appareil uniquement.'],
      offline: ['📴', 'Hors ligne', 'Hors ligne. Les saisies restent sur cet appareil.'],
      connecting: ['⏳', 'Connexion…', 'En attente de confirmation du serveur.'],
      syncing: ['🔄', 'Envoi…', 'Enregistrement local effectué. Envoi au serveur en attente.'],
      synced: ['☁️', 'Synchronisé', 'Les huit catégories ont été confirmées par le serveur.'],
      error: ['⚠️', 'À vérifier', [...this.errors.values()].join(' ')]
    };
    const [icon, text, detail] = labels[status];
    this.detail = detail;
    const button = document.getElementById('syncStatus');
    button.className = 'sync-status sync-' + status;
    button.title = detail;
    button.setAttribute('aria-label', text + ' · Mes données');
    button.innerHTML = `<span class="sync-icon">${icon}</span><span class="sync-text">${text}</span>`;
    const notice = document.getElementById('storageNotice');
    const hasCopy = Object.keys(COLLECTIONS).some(k => localStorage.getItem(FIRST_COPY + k));
    notice.hidden = (!hasCopy || !!localStorage.getItem('caprin.copyNoted')) && !['error', 'offline'].includes(status);
    notice.textContent = ['error', 'offline'].includes(status)
      ? text + ' · Consultez les envois et la sauvegarde de cet appareil →'
      : 'Des différences locales ont été conservées à part. Voir la sauvegarde →';
    if (document.getElementById('backupModal').open) app.showBackupStatus();
  }
};
