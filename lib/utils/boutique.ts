import type { User, Warehouse } from '@/types';

export function resolveWarehouseType(w?: { type?: string; isMain?: boolean } | null): 'main' | 'boutique' {
  if (w?.type === 'main' || w?.type === 'boutique') return w.type;
  return w?.isMain ? 'main' : 'boutique';
}

export function warehouseLabel(w: { type?: string; isMain?: boolean; name: string }): string {
  return resolveWarehouseType(w) === 'main' ? `${w.name} (Principal)` : w.name;
}

/** Employé épinglé > contexte admin > null (Global ou sans contexte). */
export function getActiveWarehouseId(
  user: { warehouseId?: string; currentWarehouseId?: string | null } | null,
  explicitWarehouseId?: string | null
): string | null {
  return explicitWarehouseId ?? user?.warehouseId ?? user?.currentWarehouseId ?? null;
}
