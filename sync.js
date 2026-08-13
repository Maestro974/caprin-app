// Synchronisation multi-appareils via Firestore, avec authentification.
//
// Le stockage local reste la source de travail: l'application fonctionne
// intégralement sans réseau et sans compte. La synchronisation vient
// par-dessus et partage les données entre les appareils connectés au
// MÊME compte — les règles Firestore cloisonnent les données par
// utilisateur (/users/{uid}/...), donc l'identifiant de compte est ce qui
// relie le téléphone et l'ordinateur.

// La configuration Firebase n'est pas versionnée: elle est fournie à
// l'exécution par /firebase-config.js, que le serveur génère à partir de
// la variable d'environnement FIREBASE_CONFIG.
const FIREBASE_CONFIG = typeof window !== 'undefined' ? window.FIREBASE_CONFIG : null;

// Clé de stockage local -> propriété de l'instance CaprinData.
// Chaque clé devient une sous-collection: /users/{uid}/{clé}/all
const SYNC_KEYS = {
  animals: 'animals',
  health: 'health',
  production: 'production',
  reproduction: 'reproduction',
  weights: 'weights',
  supplements: 'supplements',
  dismissedReminders: 'dismissed'
};

const AUTH_ERRORS = {
  'auth/invalid-email': "Adresse e-mail invalide.",
  'auth/user-not-found': "Aucun compte pour cette adresse. Utilisez « Créer un compte ».",
  'auth/wrong-password': "Mot de passe incorrect.",
  'auth/invalid-credential': "E-mail ou mot de passe incorrect.",
  'auth/email-already-in-use': "Un compte existe déjà pour cette adresse. Connectez-vous.",
  'auth/weak-password': "Mot de passe trop court (6 caractères minimum).",
  'auth/network-request-failed': "Pas de connexion. Vos données restent enregistrées sur cet appareil.",
  'auth/too-many-requests': "Trop de tentatives. Réessayez dans quelques minutes.",
  'auth/operation-not-allowed': "Connexion par e-mail non activée dans la console Firebase."
};

const Sync = {
  db: null,
  auth: null,
  user: null,
  status: 'off',
  error: null,
  pending: {},
  timer: null,
  firstSnapshot: {},
  unsubscribers: [],

  init() {
    if (!FIREBASE_CONFIG || !FIREBASE_CONFIG.apiKey) {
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
      this.auth = firebase.auth();

      // Cache hors ligne: les écritures faites sans réseau partent au retour
      this.db.enablePersistence({ synchronizeTabs: true }).catch(() => {});

      this.setStatus('connecting');
      this.auth.onAuthStateChanged(user => this.onAuthChanged(user));
    } catch (e) {
      console.error('Synchronisation indisponible', e);
      this.error = e.message;
      this.setStatus('error');
    }
  },

  // ---------- Authentification ----------
  onAuthChanged(user) {
    this.stopListening();
    this.user = user;

    if (!user) {
      data.onChange = null;
      this.setStatus('signed-out');
      return;
    }

    data.onChange = (key, value) => this.queue(key, value);
    this.firstSnapshot = {};
    this.setStatus('connecting');
    Object.keys(SYNC_KEYS).forEach(key => this.listen(key));
  },

  signIn(email, password) {
    return this.auth.signInWithEmailAndPassword(email, password);
  },

  signUp(email, password) {
    return this.auth.createUserWithEmailAndPassword(email, password);
  },

  signOut() {
    // Les données restent sur l'appareil, seule la synchronisation s'arrête
    return this.auth.signOut();
  },

  authMessage(err) {
    return AUTH_ERRORS[err.code] || err.message || "Connexion impossible.";
  },

  // ---------- Écoute ----------
  doc(key) {
    return this.db
      .collection('users').doc(this.user.uid)
      .collection(key).doc('all');
  },

  listen(key) {
    const unsub = this.doc(key).onSnapshot(
      snapshot => this.applyRemote(key, snapshot),
      err => this.reportError(key, err)
    );
    this.unsubscribers.push(unsub);
  },

  stopListening() {
    this.unsubscribers.forEach(unsub => {
      try { unsub(); } catch (e) { /* déjà détaché */ }
    });
    this.unsubscribers = [];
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

    const next = isFirst
      ? this.merge(data[prop] || [], remote || [])
      : (remote || []);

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
    // Les rappels ignorés sont de simples chaînes, pas des objets
    if (local.every(i => typeof i === 'string') && remote.every(i => typeof i === 'string')) {
      return [...new Set([...local, ...remote])];
    }

    const byId = new Map();
    local.forEach(item => { if (item && item.id) byId.set(item.id, item); });
    remote.forEach(item => { if (item && item.id) byId.set(item.id, item); });
    return [...byId.values()];
  },

  // ---------- Envoi ----------
  // Les écritures sont regroupées: une rafale de modifications ne
  // déclenche qu'un envoi
  queue(key, value) {
    if (!this.db || !this.user || !SYNC_KEYS[key]) return;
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
    if (!this.db || !this.user) return;
    this.doc(key)
      .set({ items, updatedAt: new Date().toISOString() })
      .then(() => this.setStatus('synced'))
      .catch(err => this.reportError(key, err));
  },

  reportError(key, err) {
    console.error(`Synchronisation impossible pour "${key}"`, err);
    this.error = err.code === 'permission-denied'
      ? `Règles Firestore à compléter: la collection « ${key} » est refusée.`
      : err.message;
    this.setStatus('error');
  },

  // ---------- État affiché ----------
  setStatus(status) {
    this.status = status;
    const el = document.getElementById('syncStatus');
    if (!el) return;

    // Libellé court dans la barre, détail complet en infobulle
    const labels = {
      off: ['⛔', 'Local', 'Synchronisation désactivée'],
      unconfigured: ['📴', 'Local', 'Synchronisation non configurée — données sur cet appareil uniquement'],
      offline: ['📴', 'Local', 'Hors ligne — données conservées sur cet appareil'],
      'signed-out': ['🔐', 'Connexion', 'Connectez-vous pour partager vos données entre appareils'],
      connecting: ['⏳', 'Connexion…', 'Connexion au cloud'],
      syncing: ['🔄', 'Envoi…', 'Enregistrement en cours'],
      synced: ['☁️', 'Synchronisé', `Données partagées entre vos appareils${this.user ? ` — ${this.user.email}` : ''}`],
      error: ['⚠️', 'Synchro KO', this.error || 'Erreur de synchronisation']
    };

    const [icon, text, detail] = labels[status] || labels.offline;
    el.className = `sync-status sync-${status}`;
    el.title = detail;
    el.innerHTML = `<span class="sync-icon">${icon}</span><span class="sync-text">${text}</span>`;

    if (typeof app !== 'undefined' && app.updateAuthUI) app.updateAuthUI();
  }
};
