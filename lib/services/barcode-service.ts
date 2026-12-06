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
