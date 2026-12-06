import { memo, type CSSProperties } from 'react';
import { BarcodeSvg } from '@/components/barcode/BarcodeSvg';
import { formatMoney } from '@/lib/utils';
import { LABEL_LAYOUTS, type LabelLayoutId } from '@/lib/utils/labels';
import type { Product } from '@/types';

/**
 * Feuille d'étiquettes : une page A4, un seul produit, remplie au maximum.
 * La feuille fait 1 mm de moins que la zone imprimable pour éviter une page blanche
 * de débordement à l'impression.
 */
export const LABELS_PRINT_CSS = `
@page { size: A4; margin: 10mm; }

.label-sheet {
  width: 189mm;
  height: 276mm;
  display: grid;
  grid-template-columns: repeat(var(--cols), 1fr);
  grid-template-rows: repeat(var(--rows), 1fr);
  background: #ffffff;
  color: #000000;
  margin: 0 auto 8mm;
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.25);
}

.label-cell {
  border: 0.2mm solid #a3a3a3;
  padding: var(--pad);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.label-name {
  margin: 0;
  font-size: var(--name-pt);
  font-weight: 600;
  line-height: 1.15;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.label-barcode {
  width: 100%;
  height: var(--bc-h);
  margin-top: 0.8mm;
  flex: none;
}

.label-footer {
  margin: auto 0 0;
  display: flex;
  justify-content: space-between;
  gap: 1mm;
  font-size: var(--footer-pt);
  line-height: 1.15;
}

.label-ref { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.label-price { font-weight: 700; white-space: nowrap; }

@media print {
  html, body { background: #ffffff !important; margin: 0 !important; padding: 0 !important; }
  .no-print { display: none !important; }
  main.print-labels-main { padding: 0 !important; background: #ffffff !important; }
  .label-sheet { box-shadow: none; margin: 0; break-after: page; page-break-after: always; }
  .label-sheet:last-of-type { break-after: auto; page-break-after: auto; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

interface LabelSheetProps {
  product: Product;
  layoutId: LabelLayoutId;
  currency: string | undefined;
  sheetIndex: number;
}

function LabelSheet({ product, layoutId, currency, sheetIndex }: LabelSheetProps) {
  const layout = LABEL_LAYOUTS[layoutId];
  const labels = Array.from({ length: layout.cols * layout.rows });
  const style = {
    '--cols': layout.cols,
    '--rows': layout.rows,
    '--pad': layout.paddingMm + 'mm',
    '--name-pt': layout.namePt + 'pt',
    '--bc-h': layout.barcodeHeightMm + 'mm',
    '--footer-pt': layout.footerPt + 'pt',
  } as CSSProperties;

  return (
    <section
      className="label-sheet"
      style={style}
      data-testid="label-sheet"
      data-product-id={product.id}
      aria-label={'Feuille ' + (sheetIndex + 1) + ' — ' + product.name}
    >
      {labels.map((_, index) => (
        <div className="label-cell" key={index}>
          <p className="label-name">{product.name}</p>
          <BarcodeSvg value={product.barcode ?? ''} className="label-barcode" />
          <p className="label-footer">
            <span className="label-ref">{product.code || product.barcode}</span>
            <span className="label-price">{formatMoney(product.retailPrice, currency)}</span>
          </p>
        </div>
      ))}
    </section>
  );
}

export default memo(LabelSheet);
