'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2, Printer } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { fetchProductsByIds } from '@/lib/firestore/products';
import { measureBarcodeModules } from '@/lib/utils/barcode-svg';
import {
  DEFAULT_LABEL_LAYOUT,
  LABEL_LAYOUTS,
  MIN_BAR_WIDTH_MM,
  barWidthMm,
  isLabelLayoutId,
  labelCapacity,
  labelsPrinted,
  parseLabelItems,
  readStoredLabelLayout,
  sheetsFor,
  storeLabelLayout,
  type LabelItem,
  type LabelLayoutId,
} from '@/lib/utils/labels';
import LabelSheet, { LABELS_PRINT_CSS } from '@/components/labels/LabelSheet';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NumberInput } from '@/components/ui/number-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Product } from '@/types';

function PrintLabelsContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, currentCompany, loading: authLoading } = useAuth();
  const [items, setItems] = useState<LabelItem[]>([]);
  const [layout, setLayout] = useState<LabelLayoutId>(DEFAULT_LABEL_LAYOUT);
  const [products, setProducts] = useState<Product[]>([]);
  const [thinBarcodeNames, setThinBarcodeNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isParsed, setIsParsed] = useState(false);

  useEffect(() => {
    document.title = 'Étiquettes code-barres';
  }, []);

  useEffect(() => {
    const layoutParam = searchParams.get('layout');
    setItems(parseLabelItems(searchParams.get('items')));
    setLayout(isLabelLayoutId(layoutParam) ? layoutParam : readStoredLabelLayout());
    setIsParsed(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const idsKey = items.map((item) => item.productId).join(',');

  useEffect(() => {
    if (!isParsed || authLoading) return;
    if (!user?.currentCompanyId) {
      setError('Session expirée — rouvrez cette page depuis Omnigestion.');
      setLoading(false);
      return;
    }
    const productIds = idsKey ? idsKey.split(',') : [];
    if (productIds.length === 0) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchProductsByIds(user.currentCompanyId, productIds)
      .then((list) => {
        if (!cancelled) setProducts(list);
      })
      .catch((err) => {
        console.error('[PrintLabels] Chargement impossible :', err);
        if (!cancelled) setError('Impossible de charger les produits.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.currentCompanyId, authLoading, idsKey, isParsed]);

  // Barres trop fines pour cette disposition
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const availableWidthMm = LABEL_LAYOUTS[layout].cellWidthMm - 2 * LABEL_LAYOUTS[layout].paddingMm;
      const thin: string[] = [];
      for (const product of products) {
        if (!product.barcode) continue;
        const modules = await measureBarcodeModules(product.barcode);
        if (modules && barWidthMm(availableWidthMm, modules) < MIN_BAR_WIDTH_MM) {
          thin.push(product.name);
        }
      }
      if (!cancelled) setThinBarcodeNames(thin);
    })();
    return () => {
      cancelled = true;
    };
  }, [products, layout]);

  const capacity = labelCapacity(layout);

  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const sheets = items.flatMap((item) => {
    const product = productById.get(item.productId);
    if (!product?.barcode) return [];
    return Array.from({ length: sheetsFor(item.quantity, capacity) }, (_, index) => ({
      product,
      key: item.productId + '-' + index,
    }));
  });

  const handleLayoutChange = (value: string) => {
    if (!isLabelLayoutId(value)) return;
    setLayout(value);
    storeLabelLayout(value);
  };

  const updateQuantity = (productId: string, quantity: number | undefined) => {
    setItems((previous) =>
      previous.map((item) =>
        item.productId === productId
          ? { ...item, quantity: quantity && quantity > 0 ? quantity : 1 }
          : item,
      ),
    );
  };

  return (
    <div>
      <style>{LABELS_PRINT_CSS}</style>

      <div className="no-print sticky top-0 z-10 border-b bg-background p-3">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => router.back()}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Retour
            </Button>
            <h1 className="text-base font-semibold">Étiquettes code-barres</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="labels-layout" className="text-xs text-muted-foreground">
              Disposition
            </Label>
            <Select value={layout} onValueChange={handleLayoutChange}>
              <SelectTrigger id="labels-layout" className="w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.values(LABEL_LAYOUTS).map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.name} — {option.description}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={() => window.print()}>
              <Printer className="mr-2 h-4 w-4" />
              Imprimer
            </Button>
          </div>
        </div>

        {items.length > 0 && !loading && !error && (
          <div className="mx-auto mt-3 grid max-w-5xl gap-2 md:grid-cols-2">
            {items.map((item) => {
              const product = productById.get(item.productId);
              if (!product) return null;
              return (
                <div
                  key={item.productId}
                  className="flex flex-col gap-2 rounded-lg border p-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{product.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {product.barcode
                        ? labelsPrinted(item.quantity, capacity) + ' étiquettes · ' + sheetsFor(item.quantity, capacity) + ' feuille(s)'
                        : 'Sans code-barres : non imprimable'}
                    </p>
                  </div>
                  {product.barcode && (
                    <NumberInput
                      min={1}
                      value={item.quantity}
                      onChange={(value) => updateQuantity(item.productId, value)}
                      className="w-20 text-center"
                      aria-label={'Quantité demandée pour ' + product.name}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        <p className="mx-auto mt-2 max-w-5xl text-xs text-muted-foreground">
          Impression : format A4, marges « Par défaut », échelle 100 %. Découpez le long des traits.
        </p>

        {thinBarcodeNames.length > 0 && (
          <p
            className="mx-auto mt-1 max-w-5xl rounded-lg border border-amber-500/40 bg-amber-50 p-2 text-xs text-amber-900"
            data-testid="thin-barcode-warning"
          >
            Code trop long pour la disposition « {LABEL_LAYOUTS[layout].name} » (barres sous
            {' '}{MIN_BAR_WIDTH_MM} mm) : {thinBarcodeNames.join(', ')}. Préférez une disposition plus grande.
          </p>
        )}
      </div>

      {loading && (
        <div className="flex items-center justify-center gap-2 p-24 text-sm text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
          Chargement des étiquettes…
        </div>
      )}
      {error && (
        <div className="flex flex-col items-center gap-3 p-24 text-center text-sm">
          <p className="text-destructive">{error}</p>
          <Button variant="outline" onClick={() => router.push('/labels')}>
            Retour aux étiquettes
          </Button>
        </div>
      )}
      {!loading && !error && sheets.length === 0 && (
        <div className="p-24 text-center text-sm text-muted-foreground">
          Aucune étiquette à imprimer — sélectionnez des produits ayant un code-barres.
        </div>
      )}

      <main className="print-labels-main bg-neutral-200 py-6">
        {sheets.map(({ product, key }, index) => (
          <LabelSheet
            key={key}
            product={product}
            layoutId={layout}
            currency={currentCompany?.currency}
            sheetIndex={index}
          />
        ))}
      </main>
    </div>
  );
}

export default function PrintLabelsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-24 text-center text-sm text-muted-foreground">Chargement…</div>
      }
    >
      <PrintLabelsContent />
    </Suspense>
  );
}
