import type { BeaconDef } from '../types/game';
import { cellToWorld, worldToCell } from '../spatial/matrix';

export const PLAYABLE_RADIUS = 104; // Natural cliff/coast boundary inside the 130m terrain mesh
export const TERRAIN_SIZE = 276; // Slightly larger than playable area so horizon blends into fog
export const WATER_LEVEL = -1.6;

/** Fixed spawn coordinate facing the Radar Command Tower landmark vista. */
export const SPAWN_POINT = { x: 0, z: 22 };
export const SPAWN_HEADING_RAD = 0; // Facing North (-Z) directly toward the Radar Command Tower

/** Landmark footprint positions so ground flattens gently beneath structures. */
export interface FlatPad {
  x: number;
  z: number;
  radius: number;
  blend: number;
  targetY: number;
}

export const FLAT_PADS: ReadonlyArray<FlatPad> = [
  // Forward Operating Plaza (Spawn & vehicle bay)
  { x: 0, z: 4, radius: 17, blend: 12, targetY: 2.2 },
  // Radar Command Tower hill
  { x: 0, z: -20, radius: 12, blend: 11, targetY: 6.4 },
  // Helipad Alpha
  { x: 18, z: 12, radius: 9.5, blend: 8, targetY: 2.2 },
];

/** Four interactive recon beacons distributed across the tactical peninsula. */
export const BEACONS: ReadonlyArray<BeaconDef> = (() => {
  const specs = [
    { id: 'b-nw', code: 'BCN-01', name: 'Vanguard Relay', col: 25, row: 24, description: 'North-west ridge telemetry node.' },
    { id: 'b-ne', code: 'BCN-02', name: 'Kestrel Array', col: 41, row: 24, description: 'North-east highland signal tower.' },
    { id: 'b-sw', code: 'BCN-03', name: 'Sable Post', col: 23, row: 39, description: 'South-west coastal monitoring pylon.' },
    { id: 'b-se', code: 'BCN-04', name: 'Meridian Spire', col: 43, row: 38, description: 'South-east granite overlook relay.' },
  ];
  return specs.map((s) => {
    const pos = cellToWorld(s.col, s.row);
    return {
      id: s.id,
      code: s.code,
      name: s.name,
      x: pos.x,
      z: pos.z,
      sectorCol: s.col,
      sectorRow: s.row,
      description: s.description,
    };
  });
})();

/** Solid structure collider circles/boxes for grounded player/vehicle collision. */
export interface WorldCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export const STRUCTURE_COLLIDERS: ReadonlyArray<WorldCollider> = [
  { id: 'radar-tower-base', x: 0, z: -20, radius: 4.8 },
  { id: 'fob-bunker-west', x: -11.5, z: 2.5, radius: 4.6 },
  { id: 'fob-comms-hut', x: 9.5, z: -4.5, radius: 3.1 },
  { id: 'b-nw-base', x: BEACONS[0].x, z: BEACONS[0].z, radius: 1.15 },
  { id: 'b-ne-base', x: BEACONS[1].x, z: BEACONS[1].z, radius: 1.15 },
  { id: 'b-sw-base', x: BEACONS[2].x, z: BEACONS[2].z, radius: 1.15 },
  { id: 'b-se-base', x: BEACONS[3].x, z: BEACONS[3].z, radius: 1.15 },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic heightfield shared by terrain mesh generation, prop grounding,
 * actor physics, vehicle suspension, and unit tests.
 */
export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);

  // Rolling alpine-arid topography
  const h1 = Math.sin(x * 0.028 + 0.4) * Math.cos(z * 0.024 - 0.3) * 7.2;
  const h2 = Math.sin(x * 0.062 - z * 0.048) * 2.6;
  const h3 = Math.cos(x * 0.11 + z * 0.095) * 0.75;

  // Natural perimeter amphitheater ring beyond playable radius so world feels vast, never boxed
  const outerRidge = smoothstep(82, 128, dist) * (16 + Math.sin(Math.atan2(z, x) * 5) * 5.5);

  // Gentle dip toward the southern sea bay
  const southBay = z > 42 ? smoothstep(42, 126, z) * -6.5 : 0;

  let h = 2.6 + h1 + h2 + h3 + outerRidge + southBay;

  // Flatten structural pads seamlessly
  for (let i = 0; i < FLAT_PADS.length; i++) {
    const pad = FLAT_PADS[i];
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d < pad.radius + pad.blend) {
      const w = 1 - smoothstep(pad.radius, pad.radius + pad.blend, d);
      h = h * (1 - w) + pad.targetY * w;
    }
  }

  // Keep beacon pads level within a small radius so beacons sit flush
  for (let i = 0; i < BEACONS.length; i++) {
    const b = BEACONS[i];
    const d = Math.hypot(x - b.x, z - b.z);
    if (d < 8) {
      const w = 1 - smoothstep(3.2, 8, d);
      // Sample base height near center without recursion
      const base = 2.6 + Math.sin(b.x * 0.028 + 0.4) * Math.cos(b.z * 0.024 - 0.3) * 7.2 + Math.sin(b.x * 0.062 - b.z * 0.048) * 2.6;
      const target = Math.max(1.2, Math.min(11, base));
      h = h * (1 - w) + target * w;
    }
  }

  return Math.max(-3.6, h);
}

/** Clamps a point cleanly inside the playable tactical peninsula radius. */
export function clampToPlayableArea(x: number, z: number): { x: number; z: number; clamped: boolean } {
  const dist = Math.hypot(x, z);
  if (dist <= PLAYABLE_RADIUS) {
    return { x, z, clamped: false };
  }
  const scale = PLAYABLE_RADIUS / dist;
  return { x: x * scale, z: z * scale, clamped: true };
}

/** Resolves horizontal circle-vs-circle collisions against world structures. */
export function resolveCollisions(
  x: number,
  z: number,
  actorRadius: number,
): { x: number; z: number } {
  let rx = x;
  let rz = z;
  for (let i = 0; i < STRUCTURE_COLLIDERS.length; i++) {
    const c = STRUCTURE_COLLIDERS[i];
    const dx = rx - c.x;
    const dz = rz - c.z;
    const d = Math.hypot(dx, dz);
    const minDist = c.radius + actorRadius;
    if (d < minDist) {
      if (d < 0.0001) {
        rz = c.z + minDist;
      } else {
        const push = minDist - d;
        rx += (dx / d) * push;
        rz += (dz / d) * push;
      }
    }
  }
  const clamped = clampToPlayableArea(rx, rz);
  return { x: clamped.x, z: clamped.z };
}

/** Returns compass sector id and coordinates for a world position. */
export function describeWorldLocation(x: number, z: number) {
  const cell = worldToCell(x, z);
  return {
    ...cell,
    elevationM: Math.round(groundHeightAt(x, z) * 12 + 120),
  };
}
