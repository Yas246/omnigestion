import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { getAuthenticatedAdmin, forbiddenResponse } from '@/lib/api-auth';

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getAuthenticatedAdmin(req);
    if (!currentUser) {
      return forbiddenResponse('Seuls les administrateurs peuvent créer des entreprises');
    }

    const body = await req.json();
    const { name, businessSector, currency, ...rest } = body;

    if (!name || !businessSector) {
      return NextResponse.json(
        { error: 'Le nom et le secteur d\'activité sont obligatoires' },
        { status: 400 }
      );
    }

    const companyRef = adminDb.collection('companies').doc();
    const companyId = companyRef.id;

    const userRef = adminDb.collection('users').doc(currentUser.uid);

    await adminDb.runTransaction(async (transaction) => {
      // READ en premier — obligatoire avant tout write
      const userDoc = await transaction.get(userRef);

      if (!userDoc.exists) {
        throw new Error('Document utilisateur introuvable');
      }

      const existingCompanyIds: string[] = userDoc.data()?.companyIds || [];

      // WRITES ensuite
      transaction.set(companyRef, {
        name,
        businessSector,
        currency: currency || 'XAF',
        ...rest,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      transaction.update(userRef, {
        companyIds: [...existingCompanyIds, companyId],
        currentCompanyId: companyId,
        updatedAt: new Date(),
      });

      // Sème les défauts : dépôt principal (type main) + caisse principale + settings
      const whRef = adminDb.collection('companies').doc(companyId).collection('warehouses').doc();
      transaction.set(whRef, {
        name: 'Dépôt principal', code: 'MAIN', address: null,
        type: 'main', isMain: true, isActive: true,
        createdAt: new Date(), updatedAt: new Date(),
      });

      const crRef = adminDb.collection('companies').doc(companyId).collection('cash_registers').doc();
      transaction.set(crRef, {
        name: 'Caisse principale', code: 'MAIN', isMain: true, isActive: true,
        warehouseId: null, currentBalance: 0,
        createdAt: new Date(), updatedAt: new Date(),
      });

      transaction.set(
        adminDb.collection('companies').doc(companyId).collection('settings').doc('config'),
        {
          invoice: { prefix: 'FAC', nextNumber: 1, showTax: false, showUnitPrice: true, template: 'standard' },
          stock: { defaultAlertThreshold: 0 },
          backup: { autoBackupEnabled: false },
          system: { theme: 'system', language: 'fr' },
          updatedAt: new Date(),
        },
        { merge: true }
      );
    });

    return NextResponse.json({ success: true, companyId });
  } catch (error: any) {
    console.error('Erreur lors de la création de l\'entreprise:', error);
    return NextResponse.json(
      { error: error.message || 'Erreur lors de la création de l\'entreprise' },
      { status: 500 }
    );
  }
}
