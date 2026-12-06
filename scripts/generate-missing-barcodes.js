/**
 * Rétrofit des codes-barres (Admin SDK) : attribue un code interne aux produits qui n'en ont pas.
 * Les produits créés par l'application en ont déjà un — utile pour les données antérieures.
 *
 *   node scripts/generate-missing-barcodes.js <companyId>             inventaire, rien n'est écrit
 *   node scripts/generate-missing-barcodes.js <companyId> --write    écrit les codes + l'index
 *
 * Mêmes codes et même index que l'application : lib/utils/barcode.ts est importé tel quel
 * (Node >= 22.18 requis, lecture native de TypeScript).
 */
require('dotenv').config({ path: '.env.local' });

const admin = require('firebase-admin');
const serviceAccountKeyBase64 = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
if (!serviceAccountKeyBase64) {
  console.error('Variable FIREBASE_SERVICE_ACCOUNT_KEY manquante dans .env.local');
  process.exit(1);
}

(async () => {
  const { barcodeDocId, buildInternalBarcode, companyBarcodePrefix } = await import('../lib/utils/barcode.ts');
  admin.initializeApp({
    credential: admin.credential.cert(
      JSON.parse(Buffer.from(serviceAccountKeyBase64, 'base64').toString('utf-8'))
    ),
  });
  const db = admin.firestore();
  const COMPANY_ID = process.argv[2];
  const WRITE = process.argv.includes('--write');
  if (!COMPANY_ID) {
    console.error('Usage: node scripts/generate-missing-barcodes.js <companyId> [--write]');
    process.exit(1);
  }

  const productsSnap = await db.collection('companies/' + COMPANY_ID + '/products').get();
  const missing = productsSnap.docs.filter((d) => !d.data().deletedAt && !(d.data().barcode || '').trim());
  console.log('Entreprise ' + COMPANY_ID + ' : ' + productsSnap.size + ' produits, ' + missing.length + ' sans code-barres');
  missing.slice(0, 10).forEach((d) => console.log('  - ' + d.data().name));
  if (missing.length > 10) console.log('  ... et ' + (missing.length - 10) + ' autres');

  if (!WRITE || missing.length === 0) {
    console.log(WRITE ? 'Rien a faire' : 'Inventaire seul - ajoutez --write pour ecrire');
    process.exit(0);
  }

  // 1. Reserver un bloc de numeros
  const start = await db.runTransaction(async (t) => {
    const counterRef = db.doc('companies/' + COMPANY_ID + '/settings/barcode');
    const counterSnap = await t.get(counterRef);
    // Admin SDK v13 (Firestore v7) : exists est une propriété, pas une méthode
    const next = (counterSnap.exists ? Number(counterSnap.data().nextNumber) : 1) || 1;
    t.set(counterRef, { nextNumber: next + missing.length }, { merge: true });
    return next;
  });

  // 2. Codes et conflits avec l'index existant
  const prefix = companyBarcodePrefix(COMPANY_ID);
  const candidates = missing.map((d, i) => buildInternalBarcode(prefix, start + i));
  const indexCollection = db.collection('companies/' + COMPANY_ID + '/barcode_index');
  const taken = new Set();
  for (let i = 0; i < candidates.length; i += 10) {
    const chunk = candidates.slice(i, i + 10).map((code) => barcodeDocId(code));
    const snap = await indexCollection.where(admin.firestore.FieldPath.documentId(), 'in', chunk).get();
    snap.docs.forEach((d) => taken.add(d.id));
  }

  // 3. Ecritures par lots de 400 operations
  let batch = db.batch();
  let operations = 0;
  let written = 0;
  for (let i = 0; i < missing.length; i++) {
    const code = candidates[i];
    if (taken.has(barcodeDocId(code))) {
      console.warn('  Conflit pour ' + missing[i].data().name + ' (' + code + ') : non traite');
      continue;
    }
    batch.update(missing[i].ref, {
      barcode: code,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    batch.set(indexCollection.doc(barcodeDocId(code)), {
      productId: missing[i].id,
      productName: missing[i].data().name,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    operations += 2;
    written++;
    if (operations >= 400) {
      await batch.commit();
      batch = db.batch();
      operations = 0;
    }
  }
  await batch.commit();
  console.log(written + ' code(s)-barres ecrit(s) (sequence ' + start + ' -> ' + (start + missing.length - 1) + ')');
  process.exit(0);
})().catch((error) => {
  console.error('Erreur :', error.message);
  process.exit(1);
});
