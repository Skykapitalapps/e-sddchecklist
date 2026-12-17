// Verse les trois jeux du corridor dans Supabase Storage.
//
// POURQUOI PAS DANS GIT: le depot GitHub est PUBLIC. Tout fichier suivi par
// git est lisible par n importe qui sur raw.githubusercontent.com, sans
// passer par l application ni par son login. L authentification de
// /api/corridor protege l application en marche, pas le code source.
//
// Les jeux vivent donc dans le bucket prive "Data-room", sous corridor/, et
// server/routes/corridor.js les y lit avec la clef de service, cote serveur.
//
// Usage:  node scripts/upload-corridor-data.js
//         (apres avoir lance build-corridor-data.js)

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const supabase = require('../server/db');
const { BUCKET } = require('../server/storage');

const DIR = path.join(__dirname, '..', 'server', 'data', 'corridor');
const SETS = ['ratio', 'profile', 'texture'];
const PREFIX = 'corridor/';

(async () => {
  let ok = 0;
  for (const name of SETS) {
    const file = path.join(DIR, name + '.json');
    if (!fs.existsSync(file)) {
      console.error('manquant: ' + file + '  (lancer build-corridor-data.js)');
      process.exitCode = 1;
      continue;
    }
    const body = fs.readFileSync(file);
    const { error } = await supabase.storage.from(BUCKET).upload(PREFIX + name + '.json', body, {
      contentType: 'application/json',
      upsert: true,
    });
    if (error) {
      console.error(name + ' : ' + error.message);
      process.exitCode = 1;
      continue;
    }
    console.log(name.padEnd(10) + Math.round(body.length / 1024) + ' Ko  ->  ' + BUCKET + '/' + PREFIX + name + '.json');
    ok += 1;
  }
  console.log('');
  console.log(ok + '/' + SETS.length + ' verses dans un bucket PRIVE.');
  console.log('Le serveur les lit avec la clef de service; personne ne les atteint sans session.');
})();
