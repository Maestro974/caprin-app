// Synchronisation multi-appareils via Firestore.
//
// Le stockage local reste la source de travail: l'application fonctionne
// intégralement sans réseau. La synchronisation vient par-dessus, réplique
// chaque écriture et diffuse les modifications des autres appareils.

// La configuration Firebase n'est pas versionnée: elle est fournie à
// l'exécution par /firebase-config.js, que le serveur génère à partir de
// la variable d'environnement FIREBASE_CONFIG. Le dépôt étant public, une
// clé en dur exposerait aussi les autres applications du même projet.
const FIREBASE_CONFIG = typeof window !== 'undefined' ? window.FIREBASE_CONFIG : null;

const SYNC_COLLECTION = 'zotzanimos';

// Clé de stockage local -> propriété de l'instance CaprinData
const SYNC_KEYS = {
  animals: 'animals',
  health: 'health',
  production: 'production',
  reproduction: 'reproduction',
  weights: 'weights',
  supplements: 'supplements',
  dismissedReminders: 'dismissed'
};

const Sync = {
  db: null,
  status: 'off',
  error: null,
  pending: {},
  timer: null,
  firstSnapshot: {},

  enabled() {
    return localStorage.getItem('syncEnabled') !== 'false';
  },

  setEnabled(on) {
    localStorage.setItem('syncEnabled', on ? 'true' : 'false');
    location.reload();
  },

  init() {
    if (!this.enabled()) {
      this.setStatus('off');
      return;
    }
    if (!FIREBASE_CONFIG || !FIREBASE_CONFIG.apiKey) {
      // Pas encore configurée: l'app fonctionne en local seul
      this.setStatus('unconfigured');
      return;
    }
    if (typeof firebase === 'undefined') {
      // Le SDK n'a pas pu être chargé: l'app continue en local seul
      this.setStatus('offline');
      return;
    }

    try {
      firebase.initializeApp(FIREBASE_CONFIG);
      this.db = firebase.firestore();
      this.setStatus('connecting');

      // Cache hors ligne: les écritures faites sans réseau partent au retour
      this.db.enablePersistence({ synchronizeTabs: true }).catch(() => {});

      data.onChange = (key, value) => this.queue(key, value);
      Object.keys(SYNC_KEYS).forEach(key => this.listen(key));
    } catch (e) {
      console.error('Synchronisation indisponible', e);
      this.error = e.message;
      this.setStatus('error');
    }
  },

  doc(key) {
    return this.db.collection(SYNC_COLLECTION).doc(key);
  },

  listen(key) {
    this.doc(key).onSnapshot(
      snapshot => this.applyRemote(key, snapshot),
      err => {
        console.error(`Écoute impossible sur "${key}"`, err);
        this.error = err.code === 'permission-denied'
          ? "Règles Firestore à publier pour la collection " + SYNC_COLLECTION
          : err.message;
        this.setStatus('error');
      }
    );
  },

  applyRemote(key, snapshot) {
    const prop = SYNC_KEYS[key];
    const remote = snapshot.exists && Array.isArray(snapshot.data().items)
      ? snapshot.data().items
      : null;

    // Au tout premier échange, on fusionne pour ne perdre aucune donnée
    // saisie hors ligne sur cet appareil; ensuite le cloud fait foi, sinon
    // les suppressions faites ailleurs ne se propageraient jamais.
    const isFirst = !this.firstSnapshot[key];
    this.firstSnapshot[key] = true;

    let next;
    if (isFirst) {
      next = this.merge(data[prop] || [], remote || []);
    } else {
      next = remote || [];
    }

    const changed = JSON.stringify(next) !== JSON.stringify(data[prop]);
    if (changed) {
      data.applyingRemote = true;
      data[prop] = next;
      localStorage.setItem(key, JSON.stringify(next));
      data.applyingRemote = false;
    }

    // L'appareil pousse sa fusion si elle apporte quelque chose au cloud
    if (isFirst && JSON.stringify(next) !== JSON.stringify(remote || [])) {
      this.push(key, next);
    }

    this.setStatus('synced');
    if (changed && typeof app !== 'undefined') app.refresh();
  },

  // Union par identifiant: l'entrée distante l'emporte en cas de conflit
  merge(local, remote) {
    const byId = new Map();
    local.forEach(item => { if (item && item.id) byId.set(item.id, item); });
    remote.forEach(item => { if (item && item.id) byId.set(item.id, item); });

    // Les rappels ignorés sont de simples chaînes, pas des objets
    if (![...byId.values()].length && (local.length || remote.length)) {
      return [...new Set([...local, ...remote])];
    }
    return [...byId.values()];
  },

  // Les écritures sont regroupées: une rafale de modifications ne
  // déclenche qu'un envoi
  queue(key, value) {
    if (!this.db || !SYNC_KEYS[key]) return;
    this.pending[key] = value;
    this.setStatus('syncing');

    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const batch = this.pending;
      this.pending = {};
      Object.entries(batch).forEach(([k, v]) => this.push(k, v));
    }, 400);
  },

  push(key, items) {
    if (!this.db) return;
    this.doc(key)
      .set({ items, updatedAt: new Date().toISOString() })
      .then(() => this.setStatus('synced'))
      .catch(err => {
        console.error(`Envoi impossible pour "${key}"`, err);
        this.error = err.code === 'permission-denied'
          ? "Règles Firestore à publier pour la collection " + SYNC_COLLECTION
          : err.message;
        this.setStatus('error');
      });
  },

  setStatus(status) {
    this.status = status;
    const el = document.getElementById('syncStatus');
    if (!el) return;

    // Libellé court dans la barre, détail complet en infobulle
    const labels = {
      off: ['⛔', 'Local', 'Synchronisation désactivée'],
      unconfigured: ['📴', 'Local', 'Synchronisation non configurée — données sur cet appareil uniquement'],
      offline: ['📴', 'Hors ligne', 'Données conservées sur cet appareil'],
      connecting: ['⏳', 'Connexion…', 'Connexion au cloud'],
      syncing: ['🔄', 'Envoi…', 'Enregistrement en cours'],
      synced: ['☁️', 'Synchronisé', 'Données partagées entre vos appareils'],
      error: ['⚠️', 'Synchro KO', this.error || 'Erreur de synchronisation']
    };

    const [icon, text, detail] = labels[status] || labels.offline;
    el.className = `sync-status sync-${status}`;
    el.title = detail;
    el.innerHTML = `<span class="sync-icon">${icon}</span><span class="sync-text">${text}</span>`;
  }
};
