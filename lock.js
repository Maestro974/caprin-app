// Verrou d'accès par mot de passe unique.
//
// Attention: ce contrôle est côté navigateur. Il masque l'application à
// qui tombe sur l'adresse, mais ne protège pas la base de données — cette
// protection-là dépend uniquement des règles Firestore.
//
// Le mot de passe vient de la variable d'environnement APP_PASSWORD,
// servie par /firebase-config.js. Sans elle, l'application est ouverte.

const UNLOCK_KEY = 'appUnlocked';

const Lock = {
  password() {
    return typeof window !== 'undefined' ? window.APP_PASSWORD : null;
  },

  required() {
    return !!this.password();
  },

  unlocked() {
    // Une fois déverrouillé, l'appareil le reste: pas de mot de passe à
    // ressaisir à chaque passage dans l'enclos
    return localStorage.getItem(UNLOCK_KEY) === this.password();
  },

  unlock(value) {
    if (value !== this.password()) return false;
    localStorage.setItem(UNLOCK_KEY, value);
    return true;
  },

  relock() {
    localStorage.removeItem(UNLOCK_KEY);
    location.reload();
  },

  // Affiche l'écran de saisie tant que l'accès n'est pas accordé.
  // Renvoie true si l'application peut démarrer.
  guard() {
    const screen = document.getElementById('lockScreen');
    if (!screen) return true;

    if (!this.required() || this.unlocked()) {
      screen.hidden = true;
      document.body.style.overflow = '';
      return true;
    }

    screen.hidden = false;
    // Empêche le défilement de l'application derrière l'écran d'accès
    document.body.style.overflow = 'hidden';
    document.getElementById('lockPassword').focus();
    return false;
  }
};
