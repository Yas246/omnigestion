'use client';

import { ScanBarcode } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CameraScanner } from '@/components/barcode/CameraScanner';

interface BarcodeScannerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDetected: (code: string) => void;
  description?: string;
}

/** Dialogue de scan caméra (recherche rapide) : la caméra n'est démarrée que s'il est ouvert. */
export function BarcodeScannerDialog({ open, onOpenChange, onDetected, description }: BarcodeScannerDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanBarcode className="h-5 w-5" />
            Scanner un code-barres
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {open && (
          <CameraScanner
            onDetected={onDetected}
            onClose={() => onOpenChange(false)}
            hint="Le produit reconnu sera affiché dans la liste"
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
