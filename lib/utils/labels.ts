// Dispositions d'étiquettes A4 et pagination « 1 feuille = 1 produit, remplie au maximum ».
// Module PUR (aucun import exécutable) : il est lu tel quel par tests/labels.test.mjs.

export type LabelLayoutId = 'confort' | 'standard' | 'compact';

export interface LabelLayout {
  id: LabelLayoutId;
  name: string;
  description: string;
  cols: number;
  rows: number;
  cellWidthMm: number;
  cellHeightMm: number;
  paddingMm: number;
  namePt: number;
  barcodeHeightMm: number;
  footerPt: number;
}

export interface LabelItem {
  productId: string;
  /** Quantité demandée (la feuille est ensuite remplie au maximum). */
  quantity: number;
}

/** Zone imprimable d'une feuille A4 avec 10 mm de marges. */
export const SHEET_WIDTH_MM = 190;
export const SHEET_HEIGHT_MM = 277;

export const LABEL_LAYOUTS: Record<LabelLayoutId, LabelLayout> = {
  confort: {
    id: 'confort',
    name: 'Confort',
    description: '24 étiquettes par feuille · 63 × 35 mm',
    cols: 3,
    rows: 8,
    cellWidthMm: SHEET_WIDTH_MM / 3,
    cellHeightMm: SHEET_HEIGHT_MM / 8,
    paddingMm: 2,
    namePt: 9,
    barcodeHeightMm: 12,
    footerPt: 8,
  },
  standard: {
    id: 'standard',
    name: 'Standard',
    description: '40 étiquettes par feuille · 48 × 28 mm',
    cols: 4,
    rows: 10,
    cellWidthMm: SHEET_WIDTH_MM / 4,
    cellHeightMm: SHEET_HEIGHT_MM / 10,
    paddingMm: 1.5,
    namePt: 7,
    barcodeHeightMm: 10,
    footerPt: 7,
  },
  compact: {
    id: 'compact',
    name: 'Compact',
    description: '65 étiquettes par feuille · 38 × 21 mm',
    cols: 5,
    rows: 13,
    cellWidthMm: SHEET_WIDTH_MM / 5,
    cellHeightMm: SHEET_HEIGHT_MM / 13,
    paddingMm: 1.2,
    namePt: 6,
    barcodeHeightMm: 8,
    footerPt: 6,
  },
};

export const DEFAULT_LABEL_LAYOUT: LabelLayoutId = 'standard';
export const LABEL_LAYOUT_STORAGE_KEY = 'omnigestion.labels.layout';

export const MIN_BAR_WIDTH_MM = 0.2;

export function isLabelLayoutId(value: unknown): value is LabelLayoutId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(LABEL_LAYOUTS, value);
}

export function labelCapacity(layout: LabelLayoutId): number {
  return LABEL_LAYOUTS[layout].cols * LABEL_LAYOUTS[layout].rows;
}

/** Nombre de feuilles nécessaires ; les surplus d'une feuille sont imprimés. */
export function sheetsFor(requested: number, capacity: number): number {
  if (!(requested > 0) || !(capacity > 0)) return 0;
  return Math.ceil(requested / capacity);
}

export function labelsPrinted(requested: number, capacity: number): number {
  return sheetsFor(requested, capacity) * capacity;
}

/** « id:quantité,id:quantité » pour l'URL de la page d'impression. */
export function encodeLabelItems(items: LabelItem[]): string {
  return items
    .map((item) => item.productId + ':' + Math.max(1, Math.floor(item.quantity) || 1))
    .join(',');
}

export function parseLabelItems(param: string | null | undefined): LabelItem[] {
  if (!param) return [];
  const items: LabelItem[] = [];
  for (const part of param.split(',')) {
    const [productId, rawQuantity] = part.split(':');
    if (!productId) continue;
    const quantity = Math.floor(Number(rawQuantity));
    items.push({ productId, quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1 });
  }
  return items;
}

/** Largeur d'un module (barre la plus fine) pour un code de N modules. */
export function barWidthMm(availableWidthMm: number, modules: number): number {
  return modules > 0 ? availableWidthMm / modules : 0;
}

/** Dernière disposition choisie sur cet appareil. */
export function readStoredLabelLayout(): LabelLayoutId {
  if (typeof window === 'undefined') return DEFAULT_LABEL_LAYOUT;
  const stored = window.localStorage.getItem(LABEL_LAYOUT_STORAGE_KEY);
  return isLabelLayoutId(stored) ? stored : DEFAULT_LABEL_LAYOUT;
}

export function storeLabelLayout(layout: LabelLayoutId): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(LABEL_LAYOUT_STORAGE_KEY, layout);
  }
}
