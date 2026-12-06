'use client';

import { useEffect, useRef, useState } from 'react';

interface BarcodeSvgProps {
  /** Contenu du code-barres. */
  value: string;
  className?: string;
}

/**
 * Rend un code-barres Code 128 en SVG (vectoriel : net à l'impression).
 * Le SVG est étiré aux dimensions de son conteneur, marges de silence incluses.
 */
export function BarcodeSvg({ value, className }: BarcodeSvgProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const svg = svgRef.current;
    if (!svg || !value) return;

    import('jsbarcode')
      .then(({ default: JsBarcode }) => {
        if (cancelled || svgRef.current !== svg) return;
        try {
          JsBarcode(svg, value, { format: 'CODE128', width: 1, height: 40, margin: 10, displayValue: false });
          svg.setAttribute('preserveAspectRatio', 'none');
          setIsReady(true);
        } catch (error) {
          console.error('[BarcodeSvg] Code non imprimable :', value, error);
          setIsReady(false);
        }
      })
      .catch((error) => console.error('[BarcodeSvg] Impossible de charger JsBarcode :', error));

    return () => {
      cancelled = true;
    };
  }, [value]);

  return (
    <svg
      ref={svgRef}
      className={className}
      role="img"
      aria-label={'Code-barres ' + value}
      style={{ visibility: isReady ? 'visible' : 'hidden' }}
    />
  );
}
