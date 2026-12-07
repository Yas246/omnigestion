'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { useBoutiqueContext } from '@/lib/hooks/useBoutiqueContext';
import { useSettings } from '@/lib/hooks/useSettings';
import { useProductsRealtime } from '@/lib/react-query/useProductsRealtime';
import { useInvoicesRealtime } from '@/lib/react-query/useInvoicesRealtime';
import { BoutiqueDialog } from '@/components/boutiques/BoutiqueDialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { Store, Plus, Pencil, Power, Users } from 'lucide-react';
import { startOfDay, endOfDay } from 'date-fns';
import { resolveWarehouseType } from '@/lib/utils/boutique';
import type { Warehouse } from '@/types';

export default function BoutiquesPage() {
  const { user, loading } = useAuth();
  const { warehouses } = useBoutiqueContext();
  const { createBoutique, updateWarehouse, toggleBoutiqueActive } = useSettings();
  const { products } = useProductsRealtime();
  const { invoices } = useInvoicesRealtime();
  const router = useRouter();

  const isAdminUser = user?.role === 'admin';

  // Gate de rôle : page admin only (spec D10)
  useEffect(() => {
    if (!loading && !isAdminUser) {
      router.push('/dashboard');
    }
  }, [isAdminUser, loading, router]);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingBoutique, setEditingBoutique] = useState<Warehouse | null>(null);
  const [employeeCounts, setEmployeeCounts] = useState<Record<string, number>>({});

  // Compteur d'employés par boutique (liste users de l'entreprise)
  useEffect(() => {
    if (!user?.currentCompanyId) return;
    (async () => {
      try {
        const { getAuth } = await import('firebase/auth');
        const auth = getAuth();
        if (!auth.currentUser) return;
        const token = await auth.currentUser.getIdToken();
        const res = await fetch('/api/users/list', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ companyId: user.currentCompanyId }),
        });
        const data = await res.json();
        const counts: Record<string, number> = {};
        (data.users || []).forEach((u: any) => {
          if (u.role === 'employee' && u.warehouseId) {
            counts[u.warehouseId] = (counts[u.warehouseId] || 0) + 1;
          }
        });
        setEmployeeCounts(counts);
      } catch {
        // silencieux : le compteur est informatif
      }
    })();
  }, [user?.currentCompanyId]);
  const boutiques = warehouses.filter((w) => resolveWarehouseType(w) === 'boutique');

  // CA du jour par boutique (factures non annulées d'aujourd'hui)
  const todayStart = startOfDay(new Date());
  const todayEnd = endOfDay(new Date());
  const todayInvoices = invoices.filter((inv) => {
    if (inv.status === 'cancelled') return false;
    const d = new Date(inv.date as any);
    return d >= todayStart && d <= todayEnd;
  });

  const handleSave = async (data: { name: string; code?: string; address?: string }) => {
    // Laisse remonter l'erreur : le dialog reste ouvert et affiche le toast d'échec
    if (editingBoutique) {
      await updateWarehouse(editingBoutique.id, data);
      toast.success('Boutique mise à jour');
    } else {
      await createBoutique(data);
      toast.success('Boutique créée — sa caisse a été créée automatiquement');
    }
  };

  const handleToggle = async (b: any) => {
    try {
      await toggleBoutiqueActive(b.id, !b.isActive);
      toast.success(b.isActive ? 'Boutique désactivée' : 'Boutique réactivée');
    } catch (e: any) {
      toast.error(e.message || 'Erreur');
    }
  };

  return (
    <div className="space-y-6 p-4 lg:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold flex items-center gap-2">
            <Store className="h-6 w-6" /> Boutiques
          </h1>
          <p className="text-sm text-muted-foreground">
            Le dépôt principal alimente les boutiques par transferts.
          </p>
        </div>
        <Button onClick={() => { setEditingBoutique(null); setIsDialogOpen(true); }}>
          <Plus className="h-4 w-4 mr-2" /> Nouvelle boutique
</Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {boutiques.map((b) => {
          const stockValue = products.reduce((sum, p) => {
            const q = p.warehouseQuantities?.find(wq => wq.warehouseId === b.id)?.quantity ?? 0;
            return sum + q * (p.purchasePrice || 0);
          }, 0);
          const dayRevenue = todayInvoices
            .filter((inv) => inv.warehouseId === b.id)
            .reduce((s, inv) => s + (inv.paidAmount || 0), 0);

          return (
            <Card key={b.id} className={b.isActive ? '' : 'opacity-60'}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Store className="h-4 w-4 text-primary" /> {b.name}
                  </CardTitle>
                  {!b.isActive && <Badge variant="outline">Désactivée</Badge>}
                </div>
                {b.address && <p className="text-xs text-muted-foreground">{b.address}</p>}
              </CardHeader>
              <CardContent className="text-sm space-y-1">
                <p>CA du jour : {dayRevenue.toLocaleString('fr-FR')}</p>
                <p>Valeur stock : {stockValue.toLocaleString('fr-FR')}</p>
                <p className="flex items-center gap-1 text-muted-foreground">
                  <Users className="h-3 w-3" /> {employeeCounts[b.id] ?? 0} employé(s)
                </p>
                <p className="text-xs text-muted-foreground">Stock valorisé au prix d'achat</p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button variant="outline" size="sm" onClick={() => { setEditingBoutique(b); setIsDialogOpen(true); }}>
                    <Pencil className="h-3 w-3 mr-1" /> Éditer
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => handleToggle(b)}>
                    <Power className="h-3 w-3 mr-1" /> {b.isActive ? 'Désactiver' : 'Réactiver'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {boutiques.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Aucune boutique pour l'instant — créez la première boutique du réseau.
          </CardContent>
        </Card>
      )}

      <BoutiqueDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        boutique={editingBoutique}
        onSave={handleSave}
      />
    </div>
  );
}
