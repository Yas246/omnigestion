// Codes-barres côté Firestore (SDK client) : compteur séquentiel + index d'unicité.
// Toute attribution d'un code passe par une transaction (jamais de read-modify-write),
// et toutes les lectures d'une transaction précèdent ses écritures (contrainte Firestore).

import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
  type Transaction,
  type WriteBatch,
} from 'firebase/firestore';
import { db, COLLECTIONS } from '@/lib/firebase';
import { barcodeDocId, buildInternalBarcode, companyBarcodePrefix, normalizeBarcode } from '@/lib/utils/barcode';

/** Code déjà utilisé par un autre produit de l'entreprise. */
export class BarcodeConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BarcodeConflictError';
  }
}

interface BarcodeIndexEntry {
  productId?: string;
  productName?: string;
}

const counterRef = (companyId: string) => doc(db, COLLECTIONS.companyBarcodeCounter(companyId));
const indexRef = (companyId: string, barcode: string) =>
  doc(db, COLLECTIONS.companyBarcodeIndex(companyId), barcodeDocId(barcode));

/** Réserve `count` numéros du compteur en une transaction et retourne le premier numéro réservé. */
export async function reserveBarcodeNumbers(companyId: string, count: number): Promise<number> {
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(counterRef(companyId));
    const start = (snapshot.exists() ? Number(snapshot.data().nextNumber) : 1) || 1;
    transaction.set(counterRef(companyId), { nextNumber: start + count }, { merge: true });
    return start;
  });
}

/** Dans une transaction : écrit l'index du code pour ce produit, ou lève BarcodeConflictError. */
async function claimIndex(
  transaction: Transaction,
  companyId: string,
  barcode: string,
  productId: string,
  productName: string,
): Promise<void> {
  const ref = indexRef(companyId, barcode);
  const snapshot = await transaction.get(ref);
  if (snapshot.exists()) {
    const owner = snapshot.data() as BarcodeIndexEntry;
    if (owner.productId && owner.productId !== productId) {
      throw new BarcodeConflictError(
        'Ce code-barres est déjà utilisé par « ' + (owner.productName || 'un autre produit') + ' »',
      );
    }
  }
  transaction.set(ref, { productId, productName, createdAt: serverTimestamp() });
}

/**
 * Dans une transaction : attribue un code-barres au produit et réserve son index.
 * - `requested` renseigné → utilisé tel quel (conflit refusé)
 * - `requested` vide → code interne généré (premier numéro libre)
 */
export async function assignBarcodeInTransaction(
  transaction: Transaction,
  companyId: string,
  productId: string,
  productName: string,
  requested?: string | null,
): Promise<string> {
  const requestedCode = normalizeBarcode(requested);
  if (requestedCode) {
    await claimIndex(transaction, companyId, requestedCode, productId, productName);
    return requestedCode;
  }

  const prefix = companyBarcodePrefix(companyId);
  const counterSnapshot = await transaction.get(counterRef(companyId));
  const next = (counterSnapshot.exists() ? Number(counterSnapshot.data().nextNumber) : 1) || 1;

  // Trois candidats lus : un code saisi pourrait avoir le format d'un code généré
  const candidates = [0, 1, 2].map((offset) => buildInternalBarcode(prefix, next + offset));
  const taken: boolean[] = [];
  for (const code of candidates) {
    const snapshot = await transaction.get(indexRef(companyId, code));
    taken.push(snapshot.exists());
  }
  const freeIndex = taken.findIndex((exists) => !exists);
  if (freeIndex === -1) {
    throw new BarcodeConflictError('Impossible de générer un code-barres unique — réessayez');
  }

  const code = candidates[freeIndex];
  transaction.set(counterRef(companyId), { nextNumber: next + freeIndex + 1 }, { merge: true });
  transaction.set(indexRef(companyId, code), { productId, productName, createdAt: serverTimestamp() });
  return code;
}

/**
 * Remplace le code-barres d'un produit existant et renvoie le code appliqué.
 * `nextBarcode` vide → nouveau code généré. L'ancien index est libéré.
 * Sans effet (aucune écriture) si le code demandé est déjà celui du produit.
 */
export async function updateProductBarcode(
  companyId: string,
  productId: string,
  nextBarcode?: string | null,
): Promise<string> {
  return runTransaction(db, async (transaction) => {
    const productRef = doc(db, COLLECTIONS.companyProducts(companyId), productId);
    const productSnapshot = await transaction.get(productRef);
    if (!productSnapshot.exists()) {
      throw new Error('Produit introuvable');
    }
    const data = productSnapshot.data() as { name?: string; barcode?: string };
    const current = normalizeBarcode(data.barcode);
    const requested = normalizeBarcode(nextBarcode);
    if (requested && requested === current) {
      return current;
    }

    const assigned = await assignBarcodeInTransaction(
      transaction,
      companyId,
      productId,
      data.name || 'Produit',
      requested,
    );
    if (current && current !== assigned) {
      transaction.delete(indexRef(companyId, current));
    }
    transaction.update(productRef, { barcode: assigned, updatedAt: serverTimestamp() });
    return assigned;
  });
}

/** Index existant de chaque code : Map(code → entrée) (lectures par lots de 10). */
async function getBarcodeOwners(companyId: string, barcodes: string[]): Promise<Map<string, BarcodeIndexEntry>> {
  const owners = new Map<string, BarcodeIndexEntry>();
  const unique = Array.from(new Set(barcodes));
  for (let i = 0; i < unique.length; i += 10) {
    const chunk = unique.slice(i, i + 10);
    const snapshot = await getDocs(
      query(
        collection(db, COLLECTIONS.companyBarcodeIndex(companyId)),
        where('__name__', 'in', chunk.map((code) => barcodeDocId(code))),
      ),
    );
    for (const document of snapshot.docs) {
      owners.set(decodeURIComponent(document.id), document.data() as BarcodeIndexEntry);
    }
  }
  return owners;
}

export interface BarcodePlanInput {
  productId: string;
  productName: string;
  /** Code fourni (saisi ou importé) ; vide → code généré. */
  barcode?: string | null;
}

export interface BarcodePlan {
  /** Code attribué à chaque ligne ('' si conflit). */
  barcodes: string[];
  conflicts: Array<{ index: number; message: string }>;
}

/**
 * Planifie les codes d'un lot (import, rétrofit) : réserve un bloc de numéros en une
 * transaction, puis détecte les conflits (doublon dans le lot, code déjà pris en base).
 * N'écrit rien : l'appelant écrit produits et index dans son propre batch.
 */
export async function planBarcodes(companyId: string, items: BarcodePlanInput[]): Promise<BarcodePlan> {
  const barcodes = items.map(() => '');
  const conflicts: BarcodePlan['conflicts'] = [];
  const requested = items.map((item) => normalizeBarcode(item.barcode));

  const firstSeen = new Set<string>();
  requested.forEach((code, index) => {
    if (!code) return;
    if (firstSeen.has(code)) {
      conflicts.push({ index, message: 'Code-barres « ' + code + ' » en doublon dans le lot' });
    } else {
      firstSeen.add(code);
    }
  });
  const isBlocked = (index: number) => conflicts.some((conflict) => conflict.index === index);

  const toGenerate = items
    .map((item, index) => (!requested[index] && !isBlocked(index) ? index : -1))
    .filter((index) => index >= 0);
  if (toGenerate.length > 0) {
    const start = await reserveBarcodeNumbers(companyId, toGenerate.length);
    const prefix = companyBarcodePrefix(companyId);
    toGenerate.forEach((index, rank) => {
      barcodes[index] = buildInternalBarcode(prefix, start + rank);
    });
  }
  requested.forEach((code, index) => {
    if (code && !isBlocked(index)) barcodes[index] = code;
  });

  const toCheck = barcodes.map((code, index) => (code ? index : -1)).filter((index) => index >= 0);
  const owners = await getBarcodeOwners(
    companyId,
    toCheck.map((index) => barcodes[index]),
  );
  for (const index of toCheck) {
    const code = barcodes[index];
    const owner = owners.get(code);
    if (owner?.productId && owner.productId !== items[index].productId) {
      conflicts.push({
        index,
        message: 'Code-barres « ' + code + ' » déjà utilisé par « ' + (owner.productName || 'un autre produit') + ' »',
      });
      barcodes[index] = '';
    }
  }

  return { barcodes, conflicts };
}

/** Ajoute l'écriture de l'index d'un code au batch de l'appelant. */
export function addBarcodeIndexToBatch(
  batch: WriteBatch,
  companyId: string,
  productId: string,
  productName: string,
  barcode: string,
): void {
  batch.set(doc(db, COLLECTIONS.companyBarcodeIndex(companyId), barcodeDocId(barcode)), {
    productId,
    productName,
    createdAt: serverTimestamp(),
  });
}

/**
 * Attribue un code-barres à chaque produit qui n'en a pas (« Générer les codes manquants »).
 * Réserve un bloc de numéros, puis écrit produits et index par lots.
 */
export async function generateMissingBarcodes(
  companyId: string,
  products: Array<{ id: string; name: string; barcode?: string }>,
  onProgress?: (done: number, total: number) => void,
): Promise<{ updated: number; conflicts: number }> {
  const missing = products.filter((product) => !normalizeBarcode(product.barcode));
  if (missing.length === 0) return { updated: 0, conflicts: 0 };

  const plan = await planBarcodes(
    companyId,
    missing.map((product) => ({ productId: product.id, productName: product.name })),
  );

  let batch: WriteBatch = writeBatch(db);
  let operations = 0;
  const flush = async () => {
    if (operations === 0) return;
    await batch.commit();
    batch = writeBatch(db);
    operations = 0;
  };

  let updated = 0;
  let conflicts = 0;
  for (let index = 0; index < missing.length; index++) {
    const product = missing[index];
    const barcode = plan.barcodes[index];
    if (!barcode) {
      conflicts++;
      continue;
    }
    batch.update(doc(db, COLLECTIONS.companyProducts(companyId), product.id), {
      barcode,
      updatedAt: serverTimestamp(),
    });
    addBarcodeIndexToBatch(batch, companyId, product.id, product.name, barcode);
    operations += 2;
    updated++;
    if (operations >= 480) {
      await flush();
      onProgress?.(index + 1, missing.length);
    }
  }
  await flush();
  return { updated, conflicts };
}
