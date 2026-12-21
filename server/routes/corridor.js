// Les mesures environnementales du corridor, derriere l authentification.
//
// LE DEPOT GITHUB EST PUBLIC. C est la raison de toute l architecture de ce
// module: tout fichier suivi par git est lisible par n importe qui sur
// raw.githubusercontent.com, sans passer par l application ni par son login.
// Les chiffres ne peuvent donc voyager ni dans client/public/ (servi en
// statique) ni dans le code source lui-meme.
//
// Ils vivent dans le bucket Supabase PRIVE "Data-room", sous corridor/, verses
// par scripts/upload-corridor-data.js. Seul le serveur les lit, avec la clef
// de service, et seulement pour un compte connecte dont le role porte le
// module. Rien d autre n y accede.
//
// Les jeux sont telecharges une fois et gardes en memoire: ils ne changent
// qu au versement suivant, et 760 Ko par ouverture de page couteraient cher
// sans rien apporter.

const express = require('express');
const { requireAuth, requireModule } = require('../auth');
const { workspaceSlug } = require('../workspace');
const supabase = require('../db');
const { BUCKET } = require('../storage');

const router = express.Router();

router.use(requireAuth);
// Les mesures du corridor sont celles des routes de Hitech : un autre espace
// n a pas de corridor. 204 -- le panneau dit "rien pour cet espace" -- jamais
// les mesures d un client sous le nom d un autre. Avant requireModule, pour
// que la reponse ne depende que de l espace, pas du role.
router.use(async (req, res, next) => {
  try {
    if (await workspaceSlug(req) !== 'hitech') return res.status(204).end();
  } catch {
    return res.status(204).end();
  }
  next();
});
router.use(requireModule('corridor'));

const SETS = ['ratio', 'profile', 'texture'];
const PREFIX = 'corridor/';

let cache = null;
let pending = null;

// Une seule descente meme si dix onglets ouvrent la page en meme temps: la
// promesse est partagee, puis oubliee si elle echoue, pour que l appel suivant
// reessaye au lieu de servir une erreur pour toujours.
function load() {
  if (cache) return Promise.resolve(cache);
  if (pending) return pending;
  pending = (async () => {
    const out = {};
    for (const name of SETS) {
      const { data, error } = await supabase.storage.from(BUCKET).download(PREFIX + name + '.json');
      if (error) throw new Error(name + ': ' + error.message);
      out[name] = JSON.parse(await data.text());
    }
    cache = out;
    return out;
  })();
  pending.catch(() => {}).then(() => { pending = null; });
  return pending;
}

function fail(res, err) {
  // Un jeu absent est une erreur de versement, pas une erreur de l utilisateur.
  console.error('corridor: jeux illisibles:', err.message);
  res.status(500).json({ error: 'An internal error occurred' });
}

// Les trois jeux d un coup: la page les veut tous, et trois allers-retours a
// travers une fonction serverless coutent plus que les 760 Ko d un seul.
router.get('/', async (req, res) => {
  try { res.json(await load()); } catch (err) { fail(res, err); }
});

// Un seul jeu, pour qui n en veut qu un.
router.get('/:set', async (req, res) => {
  const name = String(req.params.set || '');
  if (SETS.indexOf(name) < 0) return res.status(404).json({ error: 'Unknown dataset' });
  try { res.json((await load())[name]); } catch (err) { fail(res, err); }
});

module.exports = router;
