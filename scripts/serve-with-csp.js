#!/usr/bin/env node
/* ---------------------------------------------------------------------------
 * Sert client/public AVEC l en-tete Content-Security-Policy de production,
 * lu dans vercel.json plutot que recopie: une copie divergerait au premier
 * changement, et c est exactement la divergence qu on cherche a exclure.
 *
 * Pourquoi: la politique stricte arrivee avec le durcissement interdit eval
 * et new Function. d3 en contient un (son constructeur de lignes CSV). La
 * page ne lit aucun CSV a l execution, mais le raisonner ne suffit pas:
 * il faut le charger sous la vraie politique et regarder.
 *
 *   node scripts/serve-with-csp.js [port]
 * ------------------------------------------------------------------------- */
const http = require('http');
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..', 'client', 'public');
const PORT = Number(process.argv[2] || 4310);

const vercel = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
let CSP = null;
for (const h of vercel.headers || []) {
  for (const k of h.headers || []) {
    if (k.key && k.key.toLowerCase() === 'content-security-policy' && !CSP) CSP = k.value;
  }
}
if (!CSP) { console.error('CSP introuvable dans vercel.json'); process.exit(1); }

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};

http.createServer((req, res) => {
  // Pas de query, pas de remontee: ce serveur ne sert qu un dossier connu.
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '');

  // Le paquet reel, servi sous la MEME origine, mais lu dans server/data/ et
  // non dans client/public/: la politique interdit connect-src vers un autre
  // port, et les mesures reelles n ont rien a faire dans un dossier servi en
  // statique. En production c est /api/corridor, derriere le login, qui joue
  // ce role -- meme origine lui aussi.
  const paquet = rel.match(/^corridor-data\/(ratio|profile|texture)\.json$/);
  if (paquet) {
    const p = path.join(__dirname, '..', 'server', 'data', 'corridor', paquet[1] + '.json');
    return fs.readFile(p, (e, b) => {
      if (e) { res.writeHead(404).end('pas de paquet local'); return; }
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Security-Policy': CSP, 'Cache-Control': 'no-store',
      });
      res.end(b);
    });
  }

  const abs = path.join(RACINE, rel);
  if (!abs.startsWith(RACINE)) { res.writeHead(403).end('no'); return; }
  fs.readFile(abs, (err, buf) => {
    if (err) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(abs).toLowerCase()] || 'application/octet-stream',
      'Content-Security-Policy': CSP,
      'Cache-Control': 'no-store',
    });
    res.end(buf);
  });
}).listen(PORT, '127.0.0.1', () => {
  console.log('CSP de production servie sur http://127.0.0.1:' + PORT);
  console.log('script-src: ' + (CSP.match(/script-src[^;]*/) || ['(absent)'])[0]);
});
