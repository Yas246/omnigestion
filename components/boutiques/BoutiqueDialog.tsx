'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { Warehouse } from '@/types';

interface BoutiqueDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  boutique: Warehouse | null;
  onSave: (data: { name: string; code?: string; address?: string }) => Promise<void>;
}

/** Création/édition d'une boutique (warehouse type:'boutique'). */
export function BoutiqueDialog({ open, onOpenChange, boutique, onSave }: BoutiqueDialogProps) {
  const [name, setName] = useState(boutique?.name ?? '');
  const [code, setCode] = useState(boutique?.code ?? '');
  const [address, setAddress] = useState(boutique?.address ?? '');
  const [saving, setSaving] = useState(false);

  // Réinitialiser les champs à CHAQUE ouverture : le composant reste monté entre deux
  // ouvertures, et des valeurs résiduelles (ex. de la création précédente) seraient
  // sinon soumises sur la boutique éditée.
  useEffect(() => {
    if (open) {
      setName(boutique?.name ?? '');
      setCode(boutique?.code ?? '');
      setAddress(boutique?.address ?? '');
    }
  }, [open, boutique]);

  const handleSubmit = async () => {
    if (!name.trim()) {
      toast.error('Le nom de la boutique est obligatoire');
      return;
    }
    setSaving(true);
    try {
      await onSave({ name: name.trim(), code: code.trim() || undefined, address: address.trim() || undefined });
      onOpenChange(false);
    } catch (e: any) {
      console.error('[BoutiqueDialog] Erreur sauvegarde:', e);
      toast.error(e.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{boutique ? 'Modifier la boutique' : 'Nouvelle boutique'}</DialogTitle>
          <DialogDescription>
            {boutique
              ? 'Modifiez les informations de la boutique.'
              : 'Une caisse dédiée sera créée automatiquement pour cette boutique.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="boutique-name">Nom *</Label>
            <Input
              id="boutique-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex. Boutique Centre"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="boutique-code">Code</Label>
            <Input
              id="boutique-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Ex. BTQ1"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="boutique-address">Adresse</Label>
            <Input
              id="boutique-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
