// Codes-barres : génération du code interne, normalisation, recherche, détection pistolet.
// Module PUR (aucun import exécutable) : il est lu tel quel par tests/barcode.test.mjs
// via `node --test`.

/** Longueur du code interne : préfixe (2) + séquence (9) + clé (1). */
export const INTERNAL_BARCODE_LENGTH = 12;
/** Longueur maximale d'un code saisi ou importé. */
export const MAX_BARCODE_LENGTH = 64;

/** Préfixe entreprise : 2 chiffres entre 20 et 99, dérivés de l'id entreprise (hash stable). */
export function companyBarcodePrefix(companyId: string): number {
  let hash = 0;
  for (let i = 0; i < companyId.length; i++) {
    hash = (hash * 31 + companyId.charCodeAt(i)) >>> 0;
  }
  return 20 + (hash % 80);
}

/** Clé modulo 10 (poids 3/1 depuis la gauche, convention UPC-A). */
export function barcodeCheckDigit(data: string): number {
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    sum += (data.charCodeAt(i) - 48) * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

/** Code interne à 12 chiffres (pair : encodage Code 128 « C » pur). `sequence` : 1 → 999 999 999. */
export function buildInternalBarcode(prefix: number, sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 999999999) {
    throw new Error(`Numéro de séquence invalide : ${sequence}`);
  }
  const data = `${String(prefix).padStart(2, '0')}${String(sequence).padStart(9, '0')}`;
  return `${data}${barcodeCheckDigit(data)}`;
}

/** Vrai si la valeur a le format d'un code interne ET une clé valide. */
export function isInternalBarcode(value: string): boolean {
  if (!/^\d{12}$/.test(value)) return false;
  return barcodeCheckDigit(value.slice(0, 11)) === Number(value[11]);
}

/** Trimme, retire les caractères de contrôle, borne la longueur. '' si vide. */
export function normalizeBarcode(input: string | null | undefined): string {
  return (input ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_BARCODE_LENGTH);
}

/** Identifiant du document d'index : `/` est interdit dans un id Firestore. */
export function barcodeDocId(barcode: string): string {
  return encodeURIComponent(barcode).replace(/\./g, '%2E');
}

/** Variantes de recherche : certains lecteurs retirent ou ajoutent le 0 initial (UPC-A / EAN-13). */
export function barcodeLookupCandidates(code: string): string[] {
  const value = code.trim();
  const candidates = [value];
  if (/^0\d{12}$/.test(value)) candidates.push(value.slice(1));
  if (/^\d{11}$/.test(value)) candidates.push(`0${value}`);
  return candidates;
}

/** Recherche exacte dans le catalogue en mémoire (tous les produits sont chargés en temps réel). */
export function findProductByBarcode<T extends { barcode?: string }>(
  products: T[],
  code: string,
): T | undefined {
  const candidates = barcodeLookupCandidates(code);
  return products.find((product) => !!product.barcode && candidates.includes(product.barcode));
}

export type ScanSource = 'camera' | 'wedge' | 'manual';

/** Délai pendant lequel un même code est ignoré (anti-double scan). */
export const SCAN_DEDUPE_MS: Record<ScanSource, number> = { camera: 1500, wedge: 400, manual: 400 };

/** Vrai si le même code vient d'être traité par cette source. */
export function isDuplicateScan(
  last: { code: string; at: number } | null,
  code: string,
  now: number,
  source: ScanSource,
): boolean {
  return !!last && last.code === code && now - last.at < SCAN_DEDUPE_MS[source];
}

/** Longueur minimale pour qu'une frappe rapide soit considérée comme un code de lecteur. */
export const SCANNER_BURST_MIN_CHARS = 4;
/** Intervalle moyen maximal par touche (un humain tape à plus de 80 ms par touche). */
export const SCANNER_BURST_MAX_AVG_MS = 50;

/**
 * Détecte une frappe « pistolet » (lecteur USB/Bluetooth = clavier en rafale).
 * `keyTimes` : instants des touches depuis le début de la saisie ; `enterTime` : instant de Entrée.
 */
export function isScannerBurst(keyTimes: number[], enterTime: number): boolean {
  if (keyTimes.length < SCANNER_BURST_MIN_CHARS) return false;
  return (enterTime - keyTimes[0]) / (keyTimes.length + 1) < SCANNER_BURST_MAX_AVG_MS;
}
