'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Printer } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth-context';
import { usePermissions } from '@/lib/hooks/usePermissions';
import { useProductsRealtime } from '@/lib/react-query/useProductsRealtime';
import { MissingBarcodesBanner } from '@/components/barcode/MissingBarcodesBanner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NumberInput } from '@/components/ui/number-input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DEFAULT_LABEL_LAYOUT,
  LABEL_LAYOUTS,
  encodeLabelItems,
  labelCapacity,
  labelsPrinted,
  readStoredLabelLayout,
  sheetsFor,
  storeLabelLayout,
  type LabelItem,
  type LabelLayoutId,
} from '@/lib/utils/labels';

const GRID_COLUMNS_CLASS: Record<number, string> = {
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
};
const GRID_ROWS_CLASS: Record<number, string> = {
  8: 'grid-rows-8',
  10: 'grid-rows-10',
  13: 'grid-rows-13',
};

export default function LabelsPage() {
  const { user, loading } = useAuth();
  const { products } = useProductsRealtime();
  const { canAccessModule, getFirstAccessiblePage } = usePermissions();
  const router = useRouter();
  const [layout, setLayout] = useState<LabelLayoutId>(DEFAULT_LABEL_LAYOUT);
  const [search, setSearch] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  useEffect(() => {
    setLayout(readStoredLabelLayout());
  }, []);

  useEffect(() => {
    if (!loading && !canAccessModule('stock')) {
      router.push(getFirstAccessiblePage());
    }
  }, [canAccessModule, getFirstAccessiblePage, loading, router]);

  const printableProducts = useMemo(() => products.filter((product) => !!product.barcode), [products]);

  const visibleProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return printableProducts;
    return printableProducts.filter(
      (product) =>
        product.name.toLowerCase().includes(term) ||
        (product.code && product.code.toLowerCase().includes(term)) ||
        (product.barcode && product.barcode.toLowerCase().includes(term)),
    );
  }, [printableProducts, search]);

  const selectedItems: LabelItem[] = useMemo(
    () =>
      Object.entries(quantities)
        .map(([productId, quantity]) => ({ productId, quantity }))
        .filter((item) => item.quantity > 0 && printableProducts.some((p) => p.id === item.productId)),
    [quantities, printableProducts],
  );

  const capacity = labelCapacity(layout);
  const sheetCount = selectedItems.reduce(
    (sum, item) => sum + sheetsFor(item.quantity, capacity),
    0,
  );

  const setQuantity = (productId: string, quantity: number | undefined) => {
    setQuantities((previous) => {
      const next = { ...previous };
      if (quantity && quantity > 0) {
        next[productId] = quantity;
      } else {
        delete next[productId];
      }
      return next;
    });
  };

  const toggleAllVisible = (checked: boolean) => {
    setQuantities((previous) => {
      const next = { ...previous };
      for (const product of visibleProducts) {
        if (checked) {
          next[product.id] = next[product.id] ?? capacity;
        } else {
          delete next[product.id];
        }
      }
      return next;
    });
  };

  const handlePrint = () => {
    if (selectedItems.length === 0) return;
    storeLabelLayout(layout);
    const url = '/print/labels?layout=' + layout + '&items=' + encodeLabelItems(selectedItems);
    if (!window.open(url, '_blank')) {
      toast.error("Le navigateur a bloqué l'ouverture — autorisez les fenêtres pop-up");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Étiquettes code-barres</h1>
        <p className="text-muted-foreground">
          Une feuille A4 par produit, remplie au maximum. Imprimez, découpez, collez.
        </p>
      </div>

      {user?.currentCompanyId && (
        <MissingBarcodesBanner companyId={user.currentCompanyId} products={products} />
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Disposition</CardTitle>
            <CardDescription>Trois grilles A4, marges de 10 mm</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(LABEL_LAYOUTS) as LabelLayoutId[]).map((id) => {
                const option = LABEL_LAYOUTS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setLayout(id)}
                    className={'rounded-lg border p-2 text-left transition-colors ' + (layout === id ? 'border-primary bg-primary/5' : 'hover:bg-muted')}
                    data-testid={'layout-' + id}
                  >
                    <div className={'mx-auto mb-2 grid h-24 w-16 gap-px ' + GRID_COLUMNS_CLASS[option.cols] + ' ' + GRID_ROWS_CLASS[option.rows]}>
                      {Array.from({ length: option.cols * option.rows }).map((_, index) => (
                        <span key={index} className="rounded-sm bg-current opacity-20" />
                      ))}
                    </div>
                    <p className="text-sm font-medium">{option.name}</p>
                    <p className="text-xs text-muted-foreground">{option.description}</p>
                  </button>
                );
              })}
            </div>

            <div className="rounded-lg border bg-muted/50 p-3 text-sm" data-testid="labels-summary">
              <p>{selectedItems.length} produit(s) sélectionné(s)</p>
              <p className="font-medium">{sheetCount} feuille(s) · {sheetCount * capacity} étiquettes</p>
              <p className="text-xs text-muted-foreground">
                Chaque feuille est imprimée pleine ({capacity} étiquettes).
              </p>
            </div>

            <Button className="w-full" onClick={handlePrint} disabled={selectedItems.length === 0}>
              <Printer className="mr-2 h-4 w-4" />
              Aperçu et impression
            </Button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Produits à étiqueter</CardTitle>
                <CardDescription>Seuls les produits avec un code-barres sont imprimables.</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => toggleAllVisible(true)}>
                Tout cocher
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher par nom, référence ou code-barres…"
              className="mb-2"
            />
            <ul className="max-h-96 divide-y overflow-y-auto">
              {visibleProducts.map((product) => {
                const quantity = quantities[product.id] ?? 0;
                return (
                  <li
                    key={product.id}
                    className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={quantity > 0}
                        onChange={(event) => setQuantity(product.id, event.target.checked ? (quantity || capacity) : 0)}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{product.name}</span>
                        <span className="block text-xs text-muted-foreground">{product.barcode}</span>
                      </span>
                    </label>
                    <div className="flex items-center gap-2 sm:w-64">
                      <NumberInput
                        min={0}
                        value={quantity || undefined}
                        onChange={(value) => setQuantity(product.id, value)}
                        disabled={quantity === 0}
                        className="w-20 text-center"
                        aria-label={'Quantité demandée pour ' + product.name}
                      />
                      {quantity > 0 && (
                        <span className="text-xs text-muted-foreground">
                          → {labelsPrinted(quantity, capacity)} étiquettes · {sheetsFor(quantity, capacity)} feuille(s)
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {visibleProducts.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Aucun produit avec un code-barres ne correspond.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
