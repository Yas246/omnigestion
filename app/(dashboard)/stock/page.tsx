'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useProductsRealtime } from '@/lib/react-query/useProductsRealtime';
import { useProductsStore } from '@/lib/stores/useProductsStore';
import { useStockMovements } from '@/lib/hooks/useStockMovements';
import { useSettings } from '@/lib/hooks/useSettings';
import { usePermissions } from '@/lib/hooks/usePermissions';
import { useAuth } from '@/lib/auth-context';
import { useBoutiqueContext } from '@/lib/hooks/useBoutiqueContext';
import { PermissionGate } from '@/components/auth';
import type { Product } from '@/types';
import { getStockStatus } from '@/lib/utils/stock';
import { ProductDialog } from '@/components/products/ProductDialog';
import { ProductsTable } from '@/components/products/ProductsTable';
import { TransferDialog } from '@/components/stock/TransferDialog';
import { RestockDialog } from '@/components/stock/RestockDialog';
import { LossDialog } from '@/components/stock/LossDialog';
import { StockMovementsTable } from '@/components/stock/StockMovementsTable';
import { ProductMovementHistoryDialog } from '@/components/stock/ProductMovementHistoryDialog';
import { ImportProductsModal } from '@/components/stock/ImportProductsModal';
import { MissingBarcodesBanner } from '@/components/barcode/MissingBarcodesBanner';
import { BarcodeScannerDialog } from '@/components/barcode/BarcodeScannerDialog';
import { findProductByBarcode } from '@/lib/utils/barcode';
import { encodeLabelItems } from '@/lib/utils/labels';
import { ExportProductsButton } from '@/components/stock/ExportProductsButton';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { KpiCard, KpiCardHeader, KpiCardValue } from '@/components/ui/kpi-card';
import { Plus, Package, AlertTriangle, Upload, RefreshCw, DollarSign, ScanBarcode } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { useCurrency } from '@/lib/hooks/useCurrency';

export default function StockPage() {
  const { user, activeWarehouseId } = useAuth();
  const { mainWarehouse } = useBoutiqueContext();
  const isAdminUser = user?.role === 'admin';
  const { format: formatAmount } = useCurrency();
  const router = useRouter();
  const queryClient = useQueryClient();

  // Utiliser React Query + onSnapshot pour les produits temps réel
  // NOTE: Avec la nouvelle architecture, les produits contiennent déjà leurs warehouseQuantities
  const { products: rawProducts, isLoading } = useProductsRealtime();
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Écouter les changements de filtres dans le store Zustand
  const filters = useProductsStore(state => state.filters);

  // Recherche rapide par scan : le produit scanné est affiché seul, quel que soit le filtre du contexte
  const [focusBarcode, setFocusBarcode] = useState<string | null>(null);

  // Filtrer les produits localement avec useMemo (maintenant filters est dans les dépendances)
  const filteredProducts = useMemo(() => {
    if (focusBarcode) {
      return rawProducts.filter(p => p.barcode === focusBarcode);
    }
    let filtered = rawProducts;

    // Filtrer par entrepôt
    if (filters.warehouseId) {
      filtered = filtered.filter(p => {
        const warehouseQty = p.warehouseQuantities?.find(wq => wq.warehouseId === filters.warehouseId);
        return warehouseQty && warehouseQty.quantity > 0;
      });
    }

    // Filtrer par catégorie
    if (filters.category) {
      filtered = filtered.filter(p => p.category === filters.category);
    }

    // Filtrer par recherche
    if (filters.search) {
      const search = filters.search.toLowerCase();
      filtered = filtered.filter(p =>
        p.name.toLowerCase().includes(search) ||
        (p.code && p.code.toLowerCase().includes(search))
      );
    }

    // Filtrer par plage de prix (retailPrice)
    if (filters.minPrice !== null) {
      filtered = filtered.filter(p => p.retailPrice >= filters.minPrice!);
    }
    if (filters.maxPrice !== null) {
      filtered = filtered.filter(p => p.retailPrice <= filters.maxPrice!);
    }

    return filtered;
  }, [rawProducts, filters, focusBarcode]); // ✅ Maintenant filters est dans les dépendances !

  const { warehouses, settings } = useSettings();
  const { canCreateProduct, canAccessModule, getFirstAccessiblePage } = usePermissions();

  // Vérifier les permissions - rediriger si pas d'accès
  useEffect(() => {
    if (!canAccessModule('stock')) {
      router.push(getFirstAccessiblePage());
    }
  }, [canAccessModule, getFirstAccessiblePage, router]);
  const {
    movements,
    loading: movementsLoading,
    hasMore: movementsHasMore,
    loadMore: loadMoreMovements,
    transferStock,
    recordInMovement,
    recordOutMovement,
    fetchMovements,
  } = useStockMovements();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isTransferDialogOpen, setIsTransferDialogOpen] = useState(false);
  const [isRestockDialogOpen, setIsRestockDialogOpen] = useState(false);
  const [isLossDialogOpen, setIsLossDialogOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [transferringProduct, setTransferringProduct] = useState<Product | null>(null);
  const [restockingProduct, setRestockingProduct] = useState<Product | null>(null);
  const [lossProduct, setLossProduct] = useState<Product | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTransferring, setIsTransferring] = useState(false);
  const [isRestocking, setIsRestocking] = useState(false);
  const [isRecordingLoss, setIsRecordingLoss] = useState(false);
  const [selectedWarehouse, setSelectedWarehouse] = useState<string | null>(null);
  const [isFiltering, setIsFiltering] = useState(false);
  const [showMovementsHistory, setShowMovementsHistory] = useState(false);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [isHistoryDialogOpen, setIsHistoryDialogOpen] = useState(false);

  // Statistiques ventilées sur la vue en cours (contexte du header) :
  // Global = tous les dépôts ; dépôt principal / boutique = ce lieu uniquement.
  // Un produit compte dans la vue d'un lieu si son stock y est > 0.
  const statsBase = useMemo(() => {
    if (!selectedWarehouse) return rawProducts;
    return rawProducts.filter(p =>
      (p.warehouseQuantities?.find(w => w.warehouseId === selectedWarehouse)?.quantity ?? 0) > 0
    );
  }, [rawProducts, selectedWarehouse]);

  const globalStats = useMemo(() => {
    const activeProducts = statsBase.filter(p => p.isActive);
    const lowStock = activeProducts.filter(p => {
      const qty = selectedWarehouse
        ? (p.warehouseQuantities?.find(w => w.warehouseId === selectedWarehouse)?.quantity ?? 0)
        : p.currentStock;
      return qty > 0 && qty <= p.alertThreshold;
    }).length;
    const outOfStock = activeProducts.filter(p => {
      const qty = selectedWarehouse
        ? (p.warehouseQuantities?.find(w => w.warehouseId === selectedWarehouse)?.quantity ?? 0)
        : p.currentStock;
      return qty === 0;
    }).length;
    const inStock = activeProducts.length - lowStock - outOfStock;

    // Bénéfice estimé du stock : (prix vente - prix achat) × stock du lieu
    const estimatedProfit = activeProducts.reduce((sum, p) => {
      const qty = selectedWarehouse
        ? (p.warehouseQuantities?.find(w => w.warehouseId === selectedWarehouse)?.quantity ?? 0)
        : (p.currentStock || 0);
      const profit = ((p.retailPrice || 0) - (p.purchasePrice || 0)) * qty;
      return sum + Math.max(0, profit);
    }, 0);

    return {
      total: statsBase.length,
      totalInCompany: rawProducts.length,
      active: activeProducts.length,
      inStock,
      lowStock,
      outOfStock,
      estimatedProfit,
    };
  }, [statsBase, rawProducts, selectedWarehouse]);

  // Mettre à jour le filtre d'entrepôt dans le store Zustand
  useEffect(() => {
    useProductsStore.getState().setWarehouseFilter(selectedWarehouse);
  }, [selectedWarehouse]);

  // Contexte boutique : tout le monde suit le contexte du header
  // (Global = tous les dépôts ; dépôt principal ou boutique = ce lieu uniquement)
  useEffect(() => {
    setSelectedWarehouse(activeWarehouseId ?? null);
  }, [activeWarehouseId]);

  const handleCreate = async (data: any) => {
    // Vérifier les doublons : même nom
    const normalizedName = data.name.trim().toLowerCase();
    const duplicate = rawProducts.find(p => {
      if (p.deletedAt) return false;
      return p.name.trim().toLowerCase() === normalizedName;
    });

    if (duplicate) {
      throw new Error(`Un produit "${duplicate.name}" existe déjà.`);
    }

    setIsSubmitting(true);
    try {
      // Créer le produit avec l'API Firestore
      const { createProduct: createProductAPI } = await import('@/lib/firestore/products');
      const { currentCompanyId } = user || {};

      if (!currentCompanyId) {
        throw new Error('No company selected');
      }

      const newProduct = await createProductAPI(currentCompanyId, data);

      // Optimistic update dans le store
      useProductsStore.getState().optimisticCreateProduct(newProduct);

      // Les KPI se mettront à jour automatiquement via onSnapshot
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdate = async (data: any) => {
    if (!editingProduct) return;
    setIsSubmitting(true);
    try {
      const { currentCompanyId } = user || {};
      if (!currentCompanyId) {
        throw new Error('No company selected');
      }

      // Séparer les champs stock et code-barres des champs produit
      const { currentStock, stockAllocations, barcode, ...productData } = data;

      // Code-barres d'abord : un conflit arrête la sauvegarde avant toute écriture de stock
      const { updateProductBarcode } = await import('@/lib/services/barcode-service');
      await updateProductBarcode(currentCompanyId, editingProduct.id, barcode);

      // 1. Mettre à jour warehouse_quantities
      const { doc: firestoreDoc, serverTimestamp: fsServerTimestamp, runTransaction: fsRunTransaction, getDoc: fsGetDoc } = await import('firebase/firestore');
      const { db } = await import('@/lib/firebase');

      if (stockAllocations && stockAllocations.length > 0) {
        // Mode multi-dépôt : écrire les valeurs absolues par dépôt
        await fsRunTransaction(db, async (transaction: any) => {
          const wqRef = firestoreDoc(db, `companies/${currentCompanyId}/warehouse_quantities`, editingProduct.id);
          const wqSnap = await fsGetDoc(wqRef);
          let existingQuantities: any[] = wqSnap.exists() ? (wqSnap.data().quantities || []) : [];

          // Construire un map des nouvelles quantités
          const newAllocMap = new Map<string, number>();
          for (const alloc of stockAllocations) {
            newAllocMap.set(alloc.warehouseId, alloc.quantity);
          }

          // Mettre à jour les dépôts existants et ajouter les nouveaux
          const updatedQuantities = existingQuantities.map((q: any) => {
            if (newAllocMap.has(q.warehouseId)) {
              return { ...q, quantity: newAllocMap.get(q.warehouseId)! };
            }
            return q;
          });

          // Ajouter les dépôts pas encore dans les quantités existantes
          const warehouseNameById = new Map((warehouses || []).map((w) => [w.id, w.name]));
          for (const alloc of stockAllocations) {
            if (!updatedQuantities.some((q: any) => q.warehouseId === alloc.warehouseId)) {
              updatedQuantities.push({
                warehouseId: alloc.warehouseId,
                warehouseName: warehouseNameById.get(alloc.warehouseId) ?? alloc.warehouseId,
                quantity: alloc.quantity,
              });
            }
          }

          transaction.set(wqRef, {
            productId: editingProduct.id,
            quantities: updatedQuantities,
            updatedAt: fsServerTimestamp(),
          }, { merge: true });

          // Recalculer le statut depuis la nouvelle répartition (même logique que recordInMovement)
          const productRef = firestoreDoc(db, `companies/${currentCompanyId}/products`, editingProduct.id);
          const productSnap = await fsGetDoc(productRef);
          if (productSnap.exists()) {
            // Nouveau seuil si modifié dans le même formulaire, sinon celui du doc
            const alertThreshold = (productData.alertThreshold ?? productSnap.data().alertThreshold) || 0;
            const newTotalStock = updatedQuantities.reduce((sum: number, q: any) => sum + q.quantity, 0);
            const status = getStockStatus(newTotalStock, alertThreshold);
            transaction.update(productRef, { status, updatedAt: fsServerTimestamp() });
          }
        });
      } else {
        // Mode simple : diff sur le dépôt principal (hub de stock)
        const oldStock = editingProduct.currentStock || 0;
        const newStock = currentStock || 0;
        const primaryWarehouseId = mainWarehouse?.id ?? null;
        if (primaryWarehouseId) {
          if (newStock !== oldStock) {
            const diff = newStock - oldStock;
            const { updateProductStockInWarehouse } = await import('@/lib/firestore/products');
            await updateProductStockInWarehouse(currentCompanyId, editingProduct.id, primaryWarehouseId, diff);
          }
        } else {
          // Pas de dépôt par défaut : le stock du document produit est la source d'affichage
          productData.currentStock = newStock;
        }
        // Recalculer le statut (nouveau seuil si modifié dans le même formulaire)
        productData.status = getStockStatus(
          newStock,
          (productData.alertThreshold ?? editingProduct.alertThreshold) || 0
        );
      }

      // 2. Mettre à jour le document produit (sans currentStock ni stockAllocations)
      const { updateProduct: updateProductAPI } = await import('@/lib/firestore/products');
      await updateProductAPI(currentCompanyId, editingProduct.id, productData);

      // Optimistic update dans le store
      useProductsStore.getState().optimisticUpdateProduct(editingProduct.id, data);
    } catch (error) {
      console.error('[handleUpdate] Erreur:', error);
      throw error;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Êtes-vous sûr de vouloir supprimer ce produit ?')) {
      return;
    }

    try {
      // Optimistic update dans le store
      useProductsStore.getState().optimisticDeleteProduct(id);

      // Supprimer dans Firestore
      const { deleteProduct: deleteProductAPI } = await import('@/lib/firestore/products');
      const { currentCompanyId } = user || {};

      if (!currentCompanyId) {
        throw new Error('No company selected');
      }

      await deleteProductAPI(currentCompanyId, id);
    } catch (error) {
      console.error('Erreur lors de la suppression:', error);
    }
  };

  const handleEdit = (product: Product) => {
    setEditingProduct(product);
    setIsDialogOpen(true);
  };

  const handleOpenDialog = () => {
    setEditingProduct(null);
    setIsDialogOpen(true);
  };

  const [isScannerOpen, setIsScannerOpen] = useState(false);

  const handleScanDetected = (code: string) => {
    const product = findProductByBarcode(rawProducts, code);
    if (!product) {
      toast.error('Aucun produit avec ce code-barres');
      return;
    }
    setFocusBarcode(product.barcode ?? null);
    setIsScannerOpen(false);
    toast.success('Produit trouvé : ' + product.name);
  };

  const handlePrintLabels = (product: Product) => {
    if (!product.barcode) {
      toast.error("Ce produit n'a pas encore de code-barres");
      return;
    }
    // 1 étiquette demandée → la feuille est remplie au maximum
    window.open('/print/labels?items=' + encodeLabelItems([{ productId: product.id, quantity: 1 }]), '_blank');
  };

  // Entrée dans la recherche du tableau = code de lecteur : résolu sur TOUT le catalogue
  const handleLookupBarcode = (code: string) => {
    const product = findProductByBarcode(rawProducts, code.trim());
    if (product) {
      setFocusBarcode(product.barcode ?? null);
      toast.success('Produit trouvé : ' + product.name);
    }
  };

  const handleOpenTransferDialog = (product: Product) => {
    setTransferringProduct(product);
    setIsTransferDialogOpen(true);
  };

  const handleTransfer = async (params: {
    productId: string;
    product: Product;
    fromWarehouseId: string;
    toWarehouseId: string;
    quantity: number;
    reason?: string;
  }) => {
    setIsTransferring(true);
    try {
      await transferStock(params);
      // ⚠️ Plus besoin de recharger - onSnapshot met à jour automatiquement
      await fetchMovements();
    } finally {
      setIsTransferring(false);
    }
  };

  const handleOpenRestockDialog = (product: Product) => {
    setRestockingProduct(product);
    setIsRestockDialogOpen(true);
  };

  const handleRestock = async (params: {
    productId: string;
    warehouseId: string;
    quantity: number;
    reason?: string;
  }) => {
    setIsRestocking(true);
    try {
      await recordInMovement({ ...params, referenceType: 'restock' });
      // ⚠️ Plus besoin de recharger - onSnapshot met à jour automatiquement
      await fetchMovements();
    } finally {
      setIsRestocking(false);
    }
  };

  const handleOpenLossDialog = (product: Product) => {
    setLossProduct(product);
    setIsLossDialogOpen(true);
  };

  const handleRecordLoss = async (params: {
    productId: string;
    warehouseId: string;
    quantity: number;
    reason: string;
  }) => {
    setIsRecordingLoss(true);
    try {
      await recordOutMovement({ ...params, referenceType: 'loss' });
      // ⚠️ Plus besoin de recharger - onSnapshot met à jour automatiquement
      await fetchMovements();
    } finally {
      setIsRecordingLoss(false);
    }
  };

  const handleFilterByWarehouse = async (warehouseId: string | null) => {
    setIsFiltering(true);
    setSelectedWarehouse(warehouseId);

    // Utiliser le filtre local du store (pas de rechargement Firestore)
    useProductsStore.getState().setWarehouseFilter(warehouseId);

    setIsFiltering(false);
  };

  // Recharger manuellement les warehouse quantités
  // NOTE: Avec le listener temps réel, cette fonction est moins nécessaire
  // mais elle peut servir à forcer un re-refresh si besoin
  const handleRefreshWarehouseQuantities = async () => {
    if (!user?.currentCompanyId) return;

    setIsRefreshing(true);
    try {
      console.log('[StockPage] 🔄 Actualisation forcée des données');

      // Invalider les requêtes pour forcer React Query à rafraîchir depuis le cache
      // Les données sont déjà à jour grâce aux listeners onSnapshot
      queryClient.invalidateQueries({
        queryKey: ['companies', user.currentCompanyId, 'products'],
        refetchType: 'none', // Ne pas recharger depuis Firestore, juste utiliser le cache
      });

      console.log('[StockPage] ✅ Données actualisées (depuis le cache temps réel)');
    } catch (error) {
      console.error('[StockPage] ❌ Erreur actualisation:', error);
    } finally {
      setIsRefreshing(false);
    }
  };

  // Calculer les statistiques pour l'affichage (basées sur les produits filtrés)
  const totalProducts = rawProducts.length;
  const activeProducts = rawProducts.filter((p) => p.isActive).length;

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Stock</h1>
          <p className="text-muted-foreground">
            Gérez vos produits et vos niveaux de stock
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={handleRefreshWarehouseQuantities}
            disabled={isRefreshing || isLoading}
            title="Actualiser les données (les données sont synchronisées automatiquement)"
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </Button>
          <PermissionGate module="stock" action="create">
            <Button onClick={handleOpenDialog}>
              <Plus className="mr-2 h-4 w-4" />
              Nouveau produit
            </Button>
          </PermissionGate>
        </div>
      </div>

      {user?.currentCompanyId && (
        <MissingBarcodesBanner companyId={user.currentCompanyId} products={rawProducts} />
      )}

      {/* Statistiques */}
      <div className={`grid gap-4 md:grid-cols-4 ${isAdminUser ? 'lg:grid-cols-5' : ''}`}>
        <KpiCard variant="info">
          <KpiCardHeader
            title="Total produits"
            icon={<Package className="h-5 w-5" />}
            iconVariant="info"
          />
          <KpiCardValue
            value={isLoading ? '...' : globalStats.total}
            label={`${isLoading ? '...' : globalStats.active} actifs`}
            variant="info"
          />
        </KpiCard>

        <KpiCard variant="success">
          <KpiCardHeader
            title="En stock"
            icon={<Package className="h-5 w-5" />}
            iconVariant="success"
          />
          <KpiCardValue
            value={isLoading ? '...' : globalStats.inStock}
            label="Stock normal"
            variant="success"
          />
        </KpiCard>

        <KpiCard variant="warning">
          <KpiCardHeader
            title="Stock faible"
            icon={<AlertTriangle className="h-5 w-5" />}
            iconVariant="warning"
          />
          <KpiCardValue
            value={isLoading ? '...' : globalStats.lowStock}
            label="Sous le seuil d'alerte"
            variant="warning"
          />
        </KpiCard>

        <KpiCard variant="danger">
          <KpiCardHeader
            title="Rupture de stock"
            icon={<AlertTriangle className="h-5 w-5" />}
            iconVariant="danger"
          />
          <KpiCardValue
            value={isLoading ? '...' : globalStats.outOfStock}
            label="Épuisé"
            variant="danger"
          />
        </KpiCard>

        {isAdminUser && (
          <KpiCard variant="success">
            <KpiCardHeader
              title="Bénéfice estimé"
              icon={<DollarSign className="h-5 w-5" />}
              iconVariant="success"
            />
            <KpiCardValue
              value={isLoading ? '...' : formatAmount(globalStats.estimatedProfit)}
              label="Basé sur le stock actuel"
              variant="success"
            />
          </KpiCard>
        )}
      </div>

      {/* Liste des produits */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Produits</CardTitle>
              <CardDescription>
                Liste de tous vos produits avec leurs niveaux de stock
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setIsScannerOpen(true)}>
                <ScanBarcode className="mr-2 h-4 w-4" />
                Scanner
              </Button>
              <PermissionGate module="stock" action="create">
                <Button variant="outline" onClick={() => setIsImportModalOpen(true)}>
                  <Upload className="mr-2 h-4 w-4" />
                  Importer
                </Button>
              </PermissionGate>
              <PermissionGate module="stock" action="read">
                <ExportProductsButton />
              </PermissionGate>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <ProductsTable
            products={filteredProducts}
            warehouses={[]}
            displayWarehouseId={selectedWarehouse}
            focusBarcode={focusBarcode}
            onFocusBarcode={setFocusBarcode}
            onLookupBarcode={handleLookupBarcode}
            onPrintLabels={handlePrintLabels}
            loading={isLoading}
            // NOTE: Plus de pagination - onSnapshot synchronise tout automatiquement
            // Le filtre par lieu est porté par le contexte du header (boutique/Global)
            onFilterByWarehouse={handleFilterByWarehouse}
            onEdit={handleEdit}
            onDelete={handleDelete}
            onTransfer={handleOpenTransferDialog}
            onRestock={handleOpenRestockDialog}
            onRecordLoss={handleOpenLossDialog}
            onViewHistory={(product) => {
              setHistoryProduct(product);
              setIsHistoryDialogOpen(true);
            }}
          />
        </CardContent>
      </Card>

      {/* Historique des mouvements de stock */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Mouvements de stock</CardTitle>
              <CardDescription>
                Historique des transferts et mouvements de stock
              </CardDescription>
            </div>
            <PermissionGate module="stock" action="movements">
              <Button
                variant="outline"
                onClick={() => setShowMovementsHistory(!showMovementsHistory)}
              >
                {showMovementsHistory ? 'Masquer' : 'Afficher'}
              </Button>
            </PermissionGate>
          </div>
        </CardHeader>
        {showMovementsHistory && (
          <CardContent>
            <StockMovementsTable
              movements={movements.map(m => ({
                ...m,
                productName: rawProducts.find(p => p.id === m.productId)?.name,
                warehouseName: warehouses.find(w => w.id === m.warehouseId)?.name,
              }))}
              loading={movementsLoading}
              hasMore={movementsHasMore}
              onLoadMore={loadMoreMovements}
            />
          </CardContent>
        )}
      </Card>

      {/* Dialog création/édition produit */}
      <ProductDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        product={editingProduct}
        warehouses={warehouses}
        defaultWarehouseId={mainWarehouse?.id}
        onSubmit={editingProduct ? handleUpdate : handleCreate}
        isSubmitting={isSubmitting}
      />

      {/* Dialog transfert de stock */}
      {transferringProduct && (
        <TransferDialog
          open={isTransferDialogOpen}
          onOpenChange={setIsTransferDialogOpen}
          product={transferringProduct}
          warehouses={warehouses}
          onTransfer={handleTransfer}
          isTransferring={isTransferring}
        />
      )}

      {/* Dialog approvisionnement */}
      {restockingProduct && (
        <RestockDialog
          open={isRestockDialogOpen}
          onOpenChange={setIsRestockDialogOpen}
          product={restockingProduct}
          warehouses={warehouses}
          onRestock={handleRestock}
          isRestocking={isRestocking}
        />
      )}

      {/* Dialog perte de stock */}
      {lossProduct && (
        <LossDialog
          open={isLossDialogOpen}
          onOpenChange={setIsLossDialogOpen}
          product={lossProduct}
          warehouses={warehouses}
          onRecordLoss={handleRecordLoss}
          isRecording={isRecordingLoss}
        />
      )}

      {/* Scan caméra : recherche rapide d'un produit */}
      <BarcodeScannerDialog
        open={isScannerOpen}
        onOpenChange={setIsScannerOpen}
        onDetected={handleScanDetected}
        description="Le scan filtre la liste sur le produit reconnu. Il ne déclenche aucune opération."
      />

      {/* Modal d'import de produits */}
      <ImportProductsModal
        open={isImportModalOpen}
        onOpenChange={setIsImportModalOpen}
        onImportComplete={() => {
          // Les KPI se mettront à jour automatiquement via onSnapshot
        }}
      />

      {/* Dialog historique mouvements par produit */}
      <ProductMovementHistoryDialog
        open={isHistoryDialogOpen}
        onOpenChange={setIsHistoryDialogOpen}
        product={historyProduct}
      />
    </div>
  );
}
