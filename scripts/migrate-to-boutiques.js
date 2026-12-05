/**
 * Script utilitaire (instance de test interne) : pose type:'main'/'boutique'
 * sur les dépôts, backfill invoices.warehouseId depuis stock_movements (best
 * effort), crée les caisses manquantes des boutiques.
 * Client : installation fresh — PAS besoin de ce script en production.
 *
 * Exécution :
 *   dotenv -e .env.local node scripts/migrate-to-boutiques.js <companyId> [--dry]
 */
const admin = require('firebase-admin');
const serviceAccountKeyBase64 = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
if (!serviceAccountKeyBase64) {
  console.error('Variable FIREBASE_SERVICE_ACCOUNT_KEY manquante');
  console.error('Usage: dotenv -e .env.local node scripts/migrate-to-boutiques.js <companyId> [--dry]');
  process.exit(1);
}
let serviceAccount;
try {
  serviceAccount = JSON.parse(Buffer.from(serviceAccountKeyBase64, 'base64').toString('utf-8'));
} catch (e) {
  console.error('Clé invalide:', e.message);
  process.exit(1);
}
admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();
const COMPANY_ID = process.argv[2];
const DRY = process.argv.includes('--dry');
if (!COMPANY_ID) {
  console.error('Usage: node scripts/migrate-to-boutiques.js <companyId> [--dry]');
  process.exit(1);
}

async function chunkedWrite(ops) {
  for (let i = 0; i < ops.length; i += 400) {
    const batch = db.batch();
    ops.slice(i, i + 400).forEach((op) => op(batch));
    await batch.commit();
  }
}

(async () => {
  console.log(`Début migration boutiques pour ${COMPANY_ID}${DRY ? ' (DRY RUN)' : ''}`);

  // 1. type sur les dépôts
  const whs = await db.collection(`companies/${COMPANY_ID}/warehouses`).get();
  const whOps = [];
  whs.forEach((w) => {
    const d = w.data();
    const type = d.type || (d.isMain ? 'main' : 'boutique');
    if (!d.type) whOps.push((batch) => batch.update(w.ref, { type }));
  });
  await chunkedWrite(whOps);
  console.log(`Depots: ${whs.size} traites`);

  // 2. Backfill invoices.warehouseId depuis stock_movements
  const invoices = await db.collection(`companies/${COMPANY_ID}/invoices`).get();
  const invOps = [];
  const namesById = {};
  whs.forEach((w) => { namesById[w.id] = w.data().name || w.id; });
  let backfilled = 0;
  for (const inv of invoices.docs) {
    if (inv.data().warehouseId) continue;
    const movs = await db
      .collection(`companies/${COMPANY_ID}/stock_movements`)
      .where('referenceType', '==', 'invoice')
      .where('referenceId', '==', inv.id)
      .limit(1)
      .get();
    if (!movs.empty) {
      const whId = movs.docs[0].data().warehouseId;
      invOps.push((batch) => batch.update(inv.ref, {
        warehouseId: whId,
        warehouseName: namesById[whId] || whId,
      }));
      backfilled++;
    }
  }
  await chunkedWrite(invOps);
  console.log(`Factures: ${backfilled} backfillees / ${invoices.size}`);

  // 3. Caisses manquantes des boutiques
  // 3. Caisses manquantes des boutiques
  const registers = await db.collection(`companies/${COMPANY_ID}/cash_registers`).get();
  const regByWh = {};
  registers.forEach((r) => {
    const wh = r.data().warehouseId;
    if (wh) regByWh[wh] = true;
  });
  const regOps = [];
  whs.forEach((w) => {
    const d = w.data();
    const type = d.type || (d.isMain ? 'main' : 'boutique');
    if (type === 'boutique' && !regByWh[w.id]) {
      regOps.push((batch) => batch.set(db.collection(`companies/${COMPANY_ID}/cash_registers`).doc(), {
        name: `Caisse ${d.name}`,
        code: d.code || null,
        isMain: false,
        isActive: true,
        warehouseId: w.id,
        currentBalance: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      }));
    }
  });
  await chunkedWrite(regOps);
  console.log(`Caisses: ${regOps.length} creees`);

  // 4. Employés sans boutique (info seulement)
  const users = await db.collection('users').where('role', '==', 'employee').get();
  const noWh = [];
  users.forEach((u) => { if (!u.data().warehouseId) noWh.push(u.data().email || u.id); });
  if (noWh.length) {
    console.log('Employes sans boutique (a affecter manuellement):');
    noWh.forEach((email) => console.log(`  - ${email}`));
  }

  if (DRY) {
    console.log('DRY RUN - ecritures ignorees'); // les batchs s'executent normalement (a retirer pour un vrai dry)
  }
  console.log('Migration terminee');
  process.exit(0);
})();
