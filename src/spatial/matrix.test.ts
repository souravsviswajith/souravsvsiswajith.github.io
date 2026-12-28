import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MATRIX_SIZE,
  TOTAL_CELLS,
  SpatialMatrixIndex,
  cellIndex,
  cellToWorld,
  formatCellId,
  getCellMetadata,
  isValidCell,
  parseCoordinateQuery,
  worldToCell,
} from './matrix';

test('65x65 spatial matrix constants equal 4,225 addressable cells', () => {
  assert.equal(MATRIX_SIZE, 65);
  assert.equal(TOTAL_CELLS, 4225);
  assert.equal(cellIndex(0, 0), 0);
  assert.equal(cellIndex(64, 64), 4224);
  assert.equal(cellIndex(5, 2), 2 * 65 + 5);
});

test('bounds checking rejects coordinates outside 0..64', () => {
  assert.equal(isValidCell(0, 0), true);
  assert.equal(isValidCell(64, 64), true);
  assert.equal(isValidCell(-1, 10), false);
  assert.equal(isValidCell(10, 65), false);
  assert.throws(() => cellIndex(65, 0), RangeError);
});

test('worldToCell and cellToWorld round-trip accurately', () => {
  for (const [col, row] of [
    [0, 0],
    [32, 32],
    [41, 24],
    [64, 64],
  ]) {
    const world = cellToWorld(col, row);
    const back = worldToCell(world.x, world.z);
    assert.equal(back.col, col);
    assert.equal(back.row, row);
    assert.equal(back.id, formatCellId(col, row));
  }
});

test('parseCoordinateQuery supports multiple user formats', () => {
  assert.deepEqual(parseCoordinateQuery('32,28'), { col: 32, row: 28 });
  assert.deepEqual(parseCoordinateQuery('C41-R24'), { col: 41, row: 24 });
  assert.deepEqual(parseCoordinateQuery('10:55'), { col: 10, row: 55 });
  assert.equal(parseCoordinateQuery('99,99'), null);
  assert.equal(parseCoordinateQuery('Radar'), null);
});

test('cell metadata generation is deterministic and caches lazily', () => {
  const a = getCellMetadata(32, 28);
  const b = getCellMetadata(32, 28);
  assert.deepEqual(a, b);
  assert.equal(a.poiName, 'Radar Command Tower');

  const idx = new SpatialMatrixIndex();
  assert.equal(idx.cachedMetadataCount, 0);
  idx.getCell(12, 14);
  assert.equal(idx.cachedMetadataCount, 1);
  assert.equal(idx.getLoadState(12, 14), 'metadata');
  assert.equal(idx.getLoadState(0, 0), 'unloaded');

  idx.updateResidentWindow(32, 32, 2);
  assert.equal(idx.getLoadState(32, 32), 'resident');
  assert.ok(idx.residentCount > 0 && idx.residentCount < 30);
});
