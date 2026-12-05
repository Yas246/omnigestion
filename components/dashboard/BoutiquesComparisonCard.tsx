'use client';

import { useBoutiqueContext } from '@/lib/hooks/useBoutiqueContext';
import type { Invoice } from '@/types';

/** Vue Global (admin) : CA encaissé + nb ventes du jour par boutique. */
export function BoutiquesComparisonCard({ invoices }: { invoices: Invoice[] }) {
  const { boutiques, mainWarehouse } = useBoutiqueContext();

  const rows = [mainWarehouse, ...boutiques]
    .filter(Boolean)
    .map((w) => {
      const ws = invoices.filter((inv) => inv.warehouseId === w!.id);
      return {
        id: w!.id,
        name: w!.name,
        count: ws.length,
        revenue: ws.reduce((s, inv) => s + (inv.paidAmount || 0), 0),
      };
    });

  if (rows.length === 0) return null;

  return (
    <div className="rounded-lg border bg-card p-4">
      <h3 className="text-sm font-medium mb-3">Par boutique (aujourd&apos;hui)</h3>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-muted-foreground">
            <th className="py-1">Boutique</th>
            <th className="py-1 hidden sm:table-cell">Ventes</th>
            <th className="py-1 text-right">CA encaissé</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t">
              <td className="py-1">{r.name}</td>
              <td className="py-1 hidden sm:table-cell">{r.count}</td>
              <td className="py-1 text-right">{r.revenue.toLocaleString('fr-FR')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
