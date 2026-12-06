/**
 * Copie le binaire WASM du lecteur de codes-barres (paquet zxing-wasm) vers public/.
 * La CSP de l'application interdit les CDN : le fichier doit être servi par le domaine.
 * Chaque version de zxing-wasm a son propre binaire — ils doivent toujours correspondre.
 *
 *   node scripts/sync-zxing-wasm.js          copie si le fichier diffère
 *   node scripts/sync-zxing-wasm.js --check  échoue si public/ diffère de node_modules
 */
const fs = require('fs');
const path = require('path');

const source = path.join(__dirname, '..', 'node_modules', 'zxing-wasm', 'dist', 'reader', 'zxing_reader.wasm');
const target = path.join(__dirname, '..', 'public', 'zxing_reader.wasm');

if (!fs.existsSync(source)) {
  console.error(`Introuvable : ${source} (lancez « npm install »)`);
  process.exit(1);
}

const expected = fs.readFileSync(source);
const current = fs.existsSync(target) ? fs.readFileSync(target) : null;

if (current && current.equals(expected)) {
  console.log('public/zxing_reader.wasm est à jour');
  process.exit(0);
}

if (process.argv.includes('--check')) {
  console.error('public/zxing_reader.wasm diffère de celui du paquet zxing-wasm : lancez « npm run sync:wasm »');
  process.exit(1);
}

fs.copyFileSync(source, target);
console.log(`public/zxing_reader.wasm mis à jour (${expected.length} octets)`);
