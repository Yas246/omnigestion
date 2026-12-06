'use client';

import { useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { usePermissions } from '@/lib/hooks/usePermissions';
import { generateMissingBarcodes } from '@/lib/services/barcode-service';
import { normalizeBarcode } from '@/lib/utils/barcode';
import { Button } from '@/components/ui/button';
import type { Product } from '@/types';

interface MissingBarcodesBannerProps {
  companyId: string;
  products: Array<Pick<Product, 'id' | 'name' | 'barcode' | 'isActive'>>;
}

/** Produits sans code-barres : proposition de les générer (permission de modifier le stock). */
export function MissingBarcodesBanner({ companyId, products }: MissingBarcodesBannerProps) {
  const { hasPermission } = usePermissions();
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const missing = products.filter(
    (product) => product.isActive !== false && !normalizeBarcode(product.barcode),
  );

  if (missing.length === 0 || !hasPermission('stock', 'update')) return null;

  const handleGenerate = async () => {
    setIsRunning(true);
    try {
      const result = await generateMissingBarcodes(
        companyId,
        missing,
        (done, total) => setProgress({ done, total }),
      );
      toast.success(result.updated + ' code(s)-barres généré(s)');
    } catch (error: any) {
      console.error('[MissingBarcodesBanner] Échec de la génération :', error);
      toast.error(error?.message || 'Erreur lors de la génération des codes-barres');
    } finally {
      setIsRunning(false);
      setProgress(null);
    }
  };

  return (
    <div
      className="flex flex-col gap-3 rounded-lg border border-amber-500/40 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between"
      data-testid="missing-barcodes-banner"
    >
      <div className="text-sm">
        <p className="font-medium text-amber-900">{missing.length} produit(s) sans code-barres</p>
        <p className="text-amber-800">
          Générez leurs codes pour pouvoir les scanner et imprimer leurs étiquettes.
        </p>
      </div>
      <Button onClick={handleGenerate} disabled={isRunning}>
        {isRunning ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Sparkles className="mr-2 h-4 w-4" />
        )}
        {progress
          ? 'Génération ' + progress.done + '/' + progress.total + '…'
          : isRunning
            ? 'Génération…'
            : 'Générer les codes manquants'}
      </Button>
    </div>
  );
}
