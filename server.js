// Serveur statique minimal pour l'hébergement (Render, ou tout hôte Node).
// L'application reste 100% front: ce serveur ne fait que livrer les fichiers.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;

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
    let config = 'null';
    let raw = process.env.FIREBASE_CONFIG;

    // En développement, un fichier local (non versionné) évite d'avoir à
    // définir la variable d'environnement à chaque lancement
    if (!raw) {
      try {
        raw = fs.readFileSync(path.join(ROOT, 'firebase-config.local.json'), 'utf8');
      } catch (e) { /* absent: on reste en local seul */ }
    }

    if (raw) {
      try {
        config = JSON.stringify(JSON.parse(raw));
      } catch (e) {
        console.error("Configuration Firebase illisible (JSON invalide):", e.message);
      }
    }

    // Mot de passe d'accès, lui aussi hors dépôt. Absent: pas de verrou.
    const password = process.env.APP_PASSWORD || null;

    res.writeHead(200, {
      'Content-Type': TYPES['.js'],
      'Cache-Control': 'no-store'
    });
    res.end(
      `window.FIREBASE_CONFIG = ${config};\n` +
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
