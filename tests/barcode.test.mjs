import test from 'node:test';
import assert from 'node:assert/strict';
import {
  barcodeCheckDigit,
  barcodeDocId,
  barcodeLookupCandidates,
  buildInternalBarcode,
  companyBarcodePrefix,
  findProductByBarcode,
  isDuplicateScan,
  isInternalBarcode,
  isScannerBurst,
  normalizeBarcode,
} from '../lib/utils/barcode.ts';

test('clé modulo 10 : poids 3/1 depuis la gauche', () => {
  assert.equal(barcodeCheckDigit('47000000001'), 8);
  assert.equal(barcodeCheckDigit('03600029145'), 2);
  assert.equal(barcodeCheckDigit('00000000000'), 0);
});

test('préfixe entreprise : stable, 2 chiffres, entre 20 et 99', () => {
  for (const id of ['', 'a', 'bicHoyc4CkcWa1iOmbG6', 'AWycKgByIYYxpZ4rPUZk']) {
    const prefix = companyBarcodePrefix(id);
    assert.ok(prefix >= 20 && prefix <= 99);
    assert.equal(prefix, companyBarcodePrefix(id));
  }
});

test('code interne : 12 chiffres, à clé, séquence complétée par des zéros', () => {
  const code = buildInternalBarcode(47, 1);
  assert.equal(code, '470000000018');
  assert.equal(buildInternalBarcode(20, 123456789), `20123456789${barcodeCheckDigit('20123456789')}`);
  assert.equal(isInternalBarcode(code), true);
  assert.equal(isInternalBarcode('470000000019'), false);
  assert.throws(() => buildInternalBarcode(47, 0));
  assert.throws(() => buildInternalBarcode(47, 1000000000));
});

test('normalisation : trim, sans caractères de contrôle, bornée', () => {
  assert.equal(normalizeBarcode('  4006381333931 \n'), '4006381333931');
  assert.equal(normalizeBarcode(null), '');
  assert.equal(normalizeBarcode('a\u0000b'), 'ab');
  assert.equal(normalizeBarcode('x'.repeat(70)).length, 64);
});

test('id de document d\'index : pas de slash ni de point, réversible', () => {
  assert.equal(barcodeDocId('4006381333931'), '4006381333931');
  assert.equal(barcodeDocId('A/B'), 'A%2FB');
  assert.equal(barcodeDocId('..'), '%2E%2E');
  assert.equal(decodeURIComponent(barcodeDocId('A/B .')), 'A/B .');
});

test('recherche : exacte, puis variantes UPC-A / EAN-13 (zéro initial)', () => {
  const products = [{ id: '1', barcode: '036000291452' }, { id: '2', barcode: 'ABC-1' }];
  assert.equal(findProductByBarcode(products, '36000291452')?.id, '1');
  assert.equal(findProductByBarcode(products, '036000291452')?.id, '1');
  assert.equal(findProductByBarcode(products, ' ABC-1 ')?.id, '2');
  assert.equal(findProductByBarcode(products, 'abc-1'), undefined);
  assert.equal(findProductByBarcode(products, 'X'), undefined);
  assert.deepEqual(barcodeLookupCandidates('36000291452'), ['36000291452', '036000291452']);
  assert.deepEqual(barcodeLookupCandidates('4006381333931'), ['4006381333931']);
});

test('anti-double scan : 1,5 s en caméra, 0,4 s en lecteur', () => {
  const last = { code: 'A', at: 1000 };
  assert.equal(isDuplicateScan(last, 'A', 2000, 'camera'), true);
  assert.equal(isDuplicateScan(last, 'A', 2501, 'camera'), false);
  assert.equal(isDuplicateScan(last, 'A', 1300, 'wedge'), true);
  assert.equal(isDuplicateScan(last, 'A', 1401, 'wedge'), false);
  assert.equal(isDuplicateScan(last, 'B', 1100, 'camera'), false);
  assert.equal(isDuplicateScan(null, 'A', 1100, 'camera'), false);
});

test('détection pistolet : rafale rapide = scan, frappe humaine = recherche', () => {
  const scanner = Array.from({ length: 12 }, (_, i) => 1000 + i * 15);
  assert.equal(isScannerBurst(scanner, 1000 + 12 * 15), true);
  const human = Array.from({ length: 12 }, (_, i) => 1000 + i * 100);
  assert.equal(isScannerBurst(human, 1000 + 12 * 100), false);
  assert.equal(isScannerBurst([1000, 1020, 1040], 1060), false);
  assert.equal(isScannerBurst([], 1060), false);
});
