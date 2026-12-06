import {
  addDoc, collection, doc, serverTimestamp, setDoc,
  type Transaction,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';

/**
 * Sème les défauts d'une entreprise neuve : dépôt principal (type 'main'),
 * caisse principale (isMain, sans warehouseId), settings/config
 * (invoice: compteur FAC, stock: seuil 0, backup/system vides).
 *
 * Avec opts.trx → trx.set (déjà dans un runTransaction) ; sinon écritures directes.
 * Le compteur de factures (doc settings/'invoice') est auto-créé à la première
 * vente par createInvoice — pas besoin de le semer ici.
 */
export async function seedCompanyDefaults(
  companyId: string,
  opts?: { trx?: Transaction }
): Promise<{ mainWarehouseId: string; mainCashRegisterId: string }> {
  const warehousesPath = `companies/${companyId}/warehouses`;
  const registersPath = `companies/${companyId}/cash_registers`;

  const mainWarehouseData = {
    name: 'Dépôt principal',
    code: 'MAIN',
    address: null,
    type: 'main' as const,
    isMain: true,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const mainCashRegisterData = {
    name: 'Caisse principale',
    code: 'MAIN',
    isMain: true,
    isActive: true,
    warehouseId: null,
    currentBalance: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const settingsData = {
    invoice: {
      prefix: 'FAC',
      nextNumber: 1,
      showTax: false,
      showUnitPrice: true,
      template: 'standard',
    },
    stock: { defaultAlertThreshold: 0 },
    backup: { autoBackupEnabled: false },
    system: { theme: 'system', language: 'fr' },
    updatedAt: serverTimestamp(),
  };

  if (opts?.trx) {
    const whRef = doc(collection(db, warehousesPath));
    const crRef = doc(collection(db, registersPath));
    opts.trx.set(whRef, mainWarehouseData);
    opts.trx.set(crRef, mainCashRegisterData);
    // Le stock saisi en mode simple doit savoir où se ranger : le dépôt principal
    // est la destination par défaut de createProduct (settings.stock.defaultWarehouseId).
    opts.trx.set(
      doc(db, `companies/${companyId}/settings/config`),
      { ...settingsData, stock: { ...settingsData.stock, defaultWarehouseId: whRef.id } },
      { merge: true },
    );
    return { mainWarehouseId: whRef.id, mainCashRegisterId: crRef.id };
  }

  const whRef = await addDoc(collection(db, warehousesPath), mainWarehouseData);
  const crRef = await addDoc(collection(db, registersPath), mainCashRegisterData);
  await setDoc(
    doc(db, `companies/${companyId}/settings/config`),
    { ...settingsData, stock: { ...settingsData.stock, defaultWarehouseId: whRef.id } },
    { merge: true },
  );
  return { mainWarehouseId: whRef.id, mainCashRegisterId: crRef.id };
}
