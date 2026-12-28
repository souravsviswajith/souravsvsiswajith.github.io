import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BEACONS,
  PLAYABLE_RADIUS,
  SPAWN_POINT,
  STRUCTURE_COLLIDERS,
  clampToPlayableArea,
  groundHeightAt,
  resolveCollisions,
} from './terrain';

test('groundHeightAt is finite, continuous, and flattened at spawn plaza', () => {
  const spawnY = groundHeightAt(SPAWN_POINT.x, SPAWN_POINT.z);
  assert.ok(Number.isFinite(spawnY));

  const plazaCenter = groundHeightAt(0, 4);
  const plazaOffset = groundHeightAt(4, 4);
  assert.ok(Math.abs(plazaCenter - plazaOffset) < 0.05);
});

test('clampToPlayableArea keeps positions inside tactical peninsula radius', () => {
  const inside = clampToPlayableArea(10, 12);
  assert.equal(inside.clamped, false);

  const outside = clampToPlayableArea(500, 0);
  assert.equal(outside.clamped, true);
  assert.ok(Math.hypot(outside.x, outside.z) <= PLAYABLE_RADIUS + 0.001);
});

test('resolveCollisions pushes operator clear of structure colliders', () => {
  const radar = STRUCTURE_COLLIDERS.find((c) => c.id === 'radar-tower-base')!;
  const resolved = resolveCollisions(radar.x, radar.z, 0.5);
  const dist = Math.hypot(resolved.x - radar.x, resolved.z - radar.z);
  assert.ok(dist >= radar.radius + 0.49);
});

test('spawn point is clear of solid structures and beacons are inside playable area', () => {
  for (const c of STRUCTURE_COLLIDERS) {
    assert.ok(Math.hypot(SPAWN_POINT.x - c.x, SPAWN_POINT.z - c.z) > c.radius + 2.0);
  }
  assert.equal(BEACONS.length, 4);
  for (const b of BEACONS) {
    assert.ok(Math.hypot(b.x, b.z) < PLAYABLE_RADIUS);
  }
});
