'use client';

import { Check, Minus, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Product } from '@/types';

export interface ScanLine {
  productId: string;
  qty: number;
}

interface ScanSessionListProps {
  lines: ScanLine[];
  products: Product[];
  /** Stock disponible dans la boutique de la vente. */
  stockOf: (productId: string) => number;
  formatAmount: (amount: number) => string;
  highlightProductId?: string | null;
  onChangeQty: (productId: string, qty: number) => void;
  onRemove: (productId: string) => void;
  onClear: () => void;
  onMerge: () => void;
}

export function ScanSessionList({
  lines,
  products,
  stockOf,
  formatAmount,
  highlightProductId = null,
  onChangeQty,
  onRemove,
  onClear,
  onMerge,
}: ScanSessionListProps) {
  const productOf = (productId: string) => products.find((product) => product.id === productId);
  const count = lines.reduce((sum, line) => sum + line.qty, 0);
  const total = lines.reduce((sum, line) => {
    const product = productOf(line.productId);
    return sum + (product ? product.retailPrice * line.qty : 0);
  }, 0);

  return (
    <div className="rounded-lg border border-primary/30 bg-primary/5" data-testid="scan-session">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <p className="text-sm font-medium">Produits scannés — vérifiez puis ajoutez à la vente</p>
        <Badge variant="secondary">{count} article(s)</Badge>
      </div>

      <ul className="divide-y">
        {lines.map((line) => {
          const product = productOf(line.productId);
          if (!product) return null;
          const stock = stockOf(line.productId);
          return (
            <li
              key={line.productId}
              className={cn(
                'flex flex-col gap-2 px-3 py-2 transition-colors sm:flex-row sm:items-center sm:justify-between',
                highlightProductId === line.productId && 'bg-green-100',
              )}
              data-testid="scan-line"
              data-product-id={line.productId}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{product.name}</p>
                <p className="text-xs text-muted-foreground">
                  {formatAmount(product.retailPrice)} / {product.unit || 'pièce'} — stock boutique : {stock}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => onChangeQty(line.productId, line.qty - 1)}
                  disabled={line.qty <= 0.5}
                  aria-label={'Retirer un exemplaire de ' + product.name}
                >
                  <Minus className="h-4 w-4" />
                </Button>
                <span className="w-10 text-center text-sm font-medium tabular-nums">{line.qty}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => onChangeQty(line.productId, line.qty + 1)}
                  disabled={line.qty >= stock}
                  aria-label={'Ajouter un exemplaire de ' + product.name}
                >
                  <Plus className="h-4 w-4" />
                </Button>
                <span className="w-24 text-right text-sm tabular-nums">
                  {formatAmount(product.retailPrice * line.qty)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => onRemove(line.productId)}
                  aria-label={'Retirer ' + product.name + ' de la liste'}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col gap-2 border-t px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-medium">Total scan : {formatAmount(total)}</p>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            Vider
          </Button>
          <Button type="button" size="sm" onClick={onMerge}>
            <Check className="mr-2 h-4 w-4" />
            Ajouter à la vente ({count})
          </Button>
        </div>
      </div>
    </div>
  );
}
