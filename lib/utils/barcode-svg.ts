// Mesure d'un code-barres rendu par JsBarcode (navigateur uniquement).
// Sert à prévenir les étiquettes dont les barres seraient trop fines pour être scannées.

/** Largeur totale du symbole en px (1 px = 1 module, marges de silence incluses). */
export async function measureBarcodeModules(value: string): Promise<number | null> {
  if (typeof document === 'undefined' || !value) return null;
  try {
    const { default: JsBarcode } = await import('jsbarcode');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    JsBarcode(svg, value, { format: 'CODE128', width: 1, height: 1, margin: 10, displayValue: false });
    const width = parseFloat(svg.getAttribute('width') || '');
    return Number.isFinite(width) && width > 0 ? width : null;
  } catch (error) {
    console.error('[measureBarcodeModules] Code non mesurable :', value, error);
    return null;
  }
}
