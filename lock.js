// Verrou d'accès par mot de passe unique.
//
// Attention: ce contrôle est côté navigateur. Il masque l'application à
// qui tombe sur l'adresse, mais ne protège pas la base de données — cette
// protection-là dépend uniquement des règles Firestore.
//
// Le mot de passe vient de la variable d'environnement APP_PASSWORD,
// servie par /firebase-config.js. Sans elle, l'application est ouverte.
//
// La mémorisation s'appuie sur DEUX supports: le stockage local et un
// cookie d'un an. Les navigateurs mobiles, Safari en particulier, purgent
// volontiers le stockage local des sites web; le cookie prend alors le
// relais, et inversement. L'un des deux suffit à rester déverrouillé.

const UNLOCK_KEY = 'appUnlocked';
const UNLOCK_COOKIE = 'caprin_unlock';
const UNLOCK_MAX_AGE = 60 * 60 * 24 * 365;   // un an

const Lock = {
  password() {
    return typeof window !== 'undefined' ? window.APP_PASSWORD : null;
  },

  required() {
    return !!this.password();
  },

  // Marqueur dérivé du mot de passe: évite de le conserver en clair, et
  // reverrouille automatiquement si le mot de passe change côté serveur
  token() {
    const password = this.password();
    if (!password) return null;
    try {
      return btoa(unescape(encodeURIComponent(password))).replace(/=/g, '').slice(0, 16);
    } catch (e) {
      return password.slice(0, 16);
    }
  },

  readStorage() {
    try {
      return localStorage.getItem(UNLOCK_KEY);
    } catch (e) {
      return null;   // navigation privée: le stockage peut être inaccessible
    }
  },

  readCookie() {
    const found = document.cookie
      .split(';')
      .map(part => part.trim())
      .find(part => part.startsWith(`${UNLOCK_COOKIE}=`));
    return found ? decodeURIComponent(found.slice(UNLOCK_COOKIE.length + 1)) : null;
  },

  remember(token) {
    try {
      localStorage.setItem(UNLOCK_KEY, token);
    } catch (e) { /* stockage indisponible: le cookie suffira */ }

    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie =
      `${UNLOCK_COOKIE}=${encodeURIComponent(token)}; Max-Age=${UNLOCK_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
  },

  forget() {
    try { localStorage.removeItem(UNLOCK_KEY); } catch (e) { /* rien à faire */ }
    document.cookie = `${UNLOCK_COOKIE}=; Max-Age=0; Path=/`;
  },

  unlocked() {
    const token = this.token();
    if (!token) return true;
    return this.readStorage() === token || this.readCookie() === token;
  },

  unlock(value) {
    if (value !== this.password()) return false;
    this.remember(this.token());

    // Un support a pu échouer: on renforce l'autre au prochain passage
    return true;
  },

  relock() {
    this.forget();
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

      // Rafraîchit la mémorisation à chaque ouverture: le cookie repart
      // pour un an, et un support effacé entre-temps est rétabli
      if (this.required()) this.remember(this.token());
      return true;
    }

    screen.hidden = false;
    // Empêche le défilement de l'application derrière l'écran d'accès
    document.body.style.overflow = 'hidden';
    document.getElementById('lockPassword').focus();
    return false;
  }
};
