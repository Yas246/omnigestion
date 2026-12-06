import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LABEL_LAYOUT,
  LABEL_LAYOUTS,
  barWidthMm,
  encodeLabelItems,
  isLabelLayoutId,
  labelCapacity,
  labelsPrinted,
  parseLabelItems,
  sheetsFor,
} from '../lib/utils/labels.ts';

test('capacités : 24 / 40 / 65 étiquettes par feuille', () => {
  assert.equal(labelCapacity('confort'), 24);
  assert.equal(labelCapacity('standard'), 40);
  assert.equal(labelCapacity('compact'), 65);
  assert.equal(DEFAULT_LABEL_LAYOUT, 'standard');
});

test('remplissage maximal : la feuille est toujours pleine', () => {
  assert.equal(sheetsFor(5, 40), 1);
  assert.equal(labelsPrinted(5, 40), 40);
  assert.equal(sheetsFor(40, 40), 1);
  assert.equal(sheetsFor(41, 40), 2);
  assert.equal(labelsPrinted(41, 40), 80);
  assert.equal(sheetsFor(0, 40), 0);
});

test('dispositions : les cellules remplissent la zone imprimable A4 (190 × 277 mm)', () => {
  for (const layout of Object.values(LABEL_LAYOUTS)) {
    assert.ok(Math.abs(layout.cols * layout.cellWidthMm - 190) < 1e-9, layout.id);
    assert.ok(Math.abs(layout.rows * layout.cellHeightMm - 277) < 1e-9, layout.id);
  }
});

test('largeur de barre : plus le code est long, plus les barres sont fines', () => {
  assert.equal(barWidthMm(44.5, 121).toFixed(3), '0.368');
  assert.equal(barWidthMm(10, 0), 0);
});

test('items : aller-retour URL, entrées invalides rejetées', () => {
  const items = [{ productId: 'abc', quantity: 5 }, { productId: 'def', quantity: 1 }];
  assert.equal(encodeLabelItems(items), 'abc:5,def:1');
  assert.deepEqual(parseLabelItems('abc:5,def:1'), items);
  assert.deepEqual(
    parseLabelItems('abc:0,def:x,ghi'),
    [{ productId: 'abc', quantity: 1 }, { productId: 'def', quantity: 1 }, { productId: 'ghi', quantity: 1 }],
  );
  assert.deepEqual(parseLabelItems(':3'), []);
  assert.deepEqual(parseLabelItems(null), []);
  assert.deepEqual(parseLabelItems(''), []);
});

test('identifiants de disposition : seules les 3 valeurs connues sont acceptées', () => {
  assert.equal(isLabelLayoutId('confort'), true);
  assert.equal(isLabelLayoutId('standard'), true);
  assert.equal(isLabelLayoutId('compact'), true);
  assert.equal(isLabelLayoutId('toString'), false);
  assert.equal(isLabelLayoutId('standard '), false);
  assert.equal(isLabelLayoutId(null), false);
});
