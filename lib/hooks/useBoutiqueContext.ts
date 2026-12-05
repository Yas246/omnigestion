'use client';
import { useAuth } from './useAuth';
import { useWarehousesRealtime } from '@/lib/react-query/useWarehousesRealtime';
import { resolveWarehouseType } from '@/lib/utils/boutique';
import type { Warehouse } from '@/types';

/**
 * Contexte boutique courant : dérivé de useAuth (activeWarehouseId) +
 * cache realtime des dépôts. Admin : Global / principal / boutique ;
 * employé : épinglé à sa boutique.
 */
export function useBoutiqueContext() {
  const { user, activeWarehouseId } = useAuth();
  const { warehouses, isLoading } = useWarehousesRealtime();

  const boutiques = warehouses.filter((w) => resolveWarehouseType(w) === 'boutique' && w.isActive);
  const mainWarehouse = warehouses.find((w) => resolveWarehouseType(w) === 'main') ?? null;
  const currentWarehouse = activeWarehouseId
    ? (warehouses.find((w) => w.id === activeWarehouseId) ?? null)
    : null;
  const isGlobalView = user?.role === 'admin' && !activeWarehouseId;

  return { currentWarehouse, isGlobalView, mainWarehouse, boutiques, warehouses, loading: isLoading };
}
