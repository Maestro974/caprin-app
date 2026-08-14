// Serveur statique minimal pour l'hébergement (Render, ou tout hôte Node).
// L'application reste 100% front: ce serveur ne fait que livrer les fichiers.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;

// Identifiants publics du projet Firebase. Ce ne sont pas des secrets: ils
// sont visibles dans le navigateur de toute application web Firebase. Seule
// la clé d'API reste hors dépôt, fournie par FIREBASE_API_KEY.
const FIREBASE_PUBLIC = {
  authDomain: 'caprin-app.firebaseapp.com',
  projectId: 'caprin-app',
  storageBucket: 'caprin-app.firebasestorage.app',
  messagingSenderId: '620316722222',
  appId: '1:620316722222:web:dd1f177ab16cba7fdbcbbf',
  measurementId: 'G-JMDB8LPEKT'
};

const API_KEY_FORMAT = /^AIza[0-9A-Za-z_-]{35}$/;

// Construit la configuration à partir de l'environnement, en signalant
// clairement une clé inutilisable plutôt que de laisser échouer Firebase
// avec un message obscur.
function buildFirebaseConfig() {
  let key = (process.env.FIREBASE_API_KEY || '').trim();

  // Ancien format: la configuration complète en JSON
  if (!key && process.env.FIREBASE_CONFIG) {
    try {
      const parsed = JSON.parse(process.env.FIREBASE_CONFIG);
      key = (parsed.apiKey || '').trim();
    } catch (e) {
      return { config: null, error: "FIREBASE_CONFIG n'est pas un JSON valide." };
    }
  }

  // Fichier local de développement, non versionné
  if (!key) {
    try {
      const local = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase-config.local.json'), 'utf8'));
      key = (local.apiKey || '').trim();
    } catch (e) { /* absent: mode local seul */ }
  }

  if (!key) {
    return { config: null, error: null };
  }
  if (!API_KEY_FORMAT.test(key)) {
    // Cas le plus fréquent: la valeur masquée de l'interface a été recopiée
    const masquee = /[•·]/.test(key);
    return {
      config: null,
      error: masquee
        ? "La clé enregistrée contient des puces: c'est la version masquée de l'interface Render, pas la vraie clé."
        : `Clé d'API invalide (${key.length} caractères, 39 attendus).`
    };
  }

  return { config: { apiKey: key, ...FIREBASE_PUBLIC }, error: null };
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

const server = http.createServer((req, res) => {
  const requested = decodeURIComponent(req.url.split('?')[0]);

  // Configuration Firebase injectée depuis l'environnement, jamais versionnée.
  // Absente, l'application fonctionne en stockage local seul.
  if (requested === '/firebase-config.js') {
    const { config, error } = buildFirebaseConfig();
    if (error) console.error('Configuration Firebase:', error);

    // Mot de passe d'accès, lui aussi hors dépôt. Absent: pas de verrou.
    const password = process.env.APP_PASSWORD || null;

    res.writeHead(200, {
      'Content-Type': TYPES['.js'],
      'Cache-Control': 'no-store'
    });
    res.end(
      `window.FIREBASE_CONFIG = ${config ? JSON.stringify(config) : 'null'};\n` +
      `window.FIREBASE_CONFIG_ERROR = ${JSON.stringify(error)};\n` +
      `window.APP_PASSWORD = ${JSON.stringify(password)};`
    );
    return;
  }
  const file = path.join(ROOT, requested === '/' ? 'index.html' : requested);

  // Empêche de sortir du dossier servi
  if (!path.resolve(file).startsWith(path.resolve(ROOT))) {
    res.writeHead(403).end('Forbidden');
    return;
  }

  fs.readFile(file, (err, content) => {
    if (err) {
      // Toute route inconnue retombe sur l'application
      fs.readFile(path.join(ROOT, 'index.html'), (fallbackErr, html) => {
        if (fallbackErr) {
          res.writeHead(404).end('Not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': TYPES['.html'] });
        res.end(html);
      });
      return;
    }

    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(content);
  });
});

// L'hôte doit être 0.0.0.0 pour être joignable depuis l'extérieur du conteneur
server.listen(PORT, '0.0.0.0', () => {
  console.log(`CaprinTrack démarré sur le port ${PORT}`);
});
