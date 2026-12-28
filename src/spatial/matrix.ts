export const MATRIX_SIZE = 65;
export const TOTAL_CELLS = MATRIX_SIZE * MATRIX_SIZE; // 4,225 addressable cells
export const WORLD_HALF_EXTENT = 130; // Local playable 3D terrain spans [-130, 130] (260m)
export const CELL_WORLD_SPAN = (WORLD_HALF_EXTENT * 2) / MATRIX_SIZE; // 4m per local sector cell

export type BiomeType =
  | 'ocean'
  | 'coast'
  | 'basin'
  | 'highland'
  | 'ridge'
  | 'alpine'
  | 'facility';

export type CellLoadState = 'unloaded' | 'metadata' | 'resident';

export interface SpatialCellMeta {
  col: number; // 0..64 (west -> east)
  row: number; // 0..64 (north -> south)
  id: string; // e.g. "C32-R32"
  index: number; // 0..4224
  worldX: number; // center X in 3D scene
  worldZ: number; // center Z in 3D scene
  continentalKmX: number; // continent-scale conceptual coordinate
  continentalKmZ: number;
  biome: BiomeType;
  elevationM: number;
  threatLevel: 0 | 1 | 2 | 3; // 0 safe, 1 low, 2 moderate, 3 elevated
  poiName: string | null;
  poiKind: 'command' | 'beacon' | 'helipad' | 'depot' | 'relay' | 'outpost' | null;
  seed: number;
}

export interface SpatialFilter {
  query: string;
  biome: BiomeType | 'all';
  onlyPoi: boolean;
  onlyDiscovered: boolean;
}

/** Deterministic integer hash for stable cell metadata across sessions. */
export function hashCell(col: number, row: number): number {
  let h = (col * 374761393 + row * 668265263) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Formats stable coordinate identifier (e.g. "C32-R32"). */
export function formatCellId(col: number, row: number): string {
  const c = Math.max(0, Math.min(MATRIX_SIZE - 1, Math.floor(col)));
  const r = Math.max(0, Math.min(MATRIX_SIZE - 1, Math.floor(row)));
  return `C${String(c).padStart(2, '0')}-R${String(r).padStart(2, '0')}`;
}

/** Computes flat row-major spatial index 0..4224. */
export function cellIndex(col: number, row: number): number {
  if (!isValidCell(col, row)) {
    throw new RangeError(`Cell coordinates out of 65x65 bounds: (${col}, ${row})`);
  }
  return row * MATRIX_SIZE + col;
}

/** Bounds check for the 65×65 matrix. */
export function isValidCell(col: number, row: number): boolean {
  return (
    Number.isInteger(col) &&
    Number.isInteger(row) &&
    col >= 0 &&
    col < MATRIX_SIZE &&
    row >= 0 &&
    row < MATRIX_SIZE
  );
}

/** Parses user search input such as "32,32", "32:32", "C32-R32", "c10 r20". */
export function parseCoordinateQuery(raw: string): { col: number; row: number } | null {
  const s = raw.trim().toUpperCase();
  if (!s) return null;

  const crMatch = s.match(/^C?(\d{1,2})\s*[-,:;/\s]\s*R?(\d{1,2})$/);
  if (crMatch) {
    const col = Number(crMatch[1]);
    const row = Number(crMatch[2]);
    if (isValidCell(col, row)) return { col, row };
  }
  return null;
}

/** Maps a cell coordinate to the center point in local 3D world meters. */
export function cellToWorld(col: number, row: number): { x: number; z: number } {
  const clampedCol = Math.max(0, Math.min(MATRIX_SIZE - 1, col));
  const clampedRow = Math.max(0, Math.min(MATRIX_SIZE - 1, row));
  return {
    x: -WORLD_HALF_EXTENT + (clampedCol + 0.5) * CELL_WORLD_SPAN,
    z: -WORLD_HALF_EXTENT + (clampedRow + 0.5) * CELL_WORLD_SPAN,
  };
}

/** Maps local 3D world meters back to the containing 65×65 cell. */
export function worldToCell(x: number, z: number): { col: number; row: number; id: string } {
  const rawCol = Math.floor((x + WORLD_HALF_EXTENT) / CELL_WORLD_SPAN);
  const rawRow = Math.floor((z + WORLD_HALF_EXTENT) / CELL_WORLD_SPAN);
  const col = Math.max(0, Math.min(MATRIX_SIZE - 1, rawCol));
  const row = Math.max(0, Math.min(MATRIX_SIZE - 1, rawRow));
  return { col, row, id: formatCellId(col, row) };
}

/** Named points of interest mapped onto specific cells in the 65×65 index. */
export const FIXED_POI_CELLS: ReadonlyArray<{
  col: number;
  row: number;
  name: string;
  kind: NonNullable<SpatialCellMeta['poiKind']>;
}> = [
  { col: 32, row: 28, name: 'Radar Command Tower', kind: 'command' },
  { col: 32, row: 32, name: 'Forward Ops Plaza', kind: 'depot' },
  { col: 35, row: 34, name: 'Helipad Alpha', kind: 'helipad' },
  { col: 25, row: 24, name: 'Beacon North-West (Vanguard)', kind: 'beacon' },
  { col: 41, row: 24, name: 'Beacon North-East (Kestrel)', kind: 'beacon' },
  { col: 23, row: 39, name: 'Beacon South-West (Sable)', kind: 'beacon' },
  { col: 43, row: 38, name: 'Beacon South-East (Meridian)', kind: 'beacon' },
  { col: 14, row: 16, name: 'Western Coastal Relay', kind: 'relay' },
  { col: 51, row: 19, name: 'North Ridge Outpost', kind: 'outpost' },
  { col: 18, row: 50, name: 'South Basin Depot', kind: 'depot' },
  { col: 50, row: 48, name: 'Eastern Overwatch', kind: 'outpost' },
];

const POI_LOOKUP = new Map<string, (typeof FIXED_POI_CELLS)[number]>(
  FIXED_POI_CELLS.map((p) => [formatCellId(p.col, p.row), p]),
);

function fbm2(x: number, y: number): number {
  const n1 = Math.sin(x * 0.14 + Math.cos(y * 0.11) * 1.4) * 0.5;
  const n2 = Math.cos(y * 0.17 - Math.sin(x * 0.13) * 1.2) * 0.3;
  const n3 = Math.sin((x + y) * 0.23 + 0.7) * 0.2;
  return n1 + n2 + n3;
}

/**
 * Generates deterministic metadata for a single spatial cell on demand.
 * Demonstrates separation between lightweight spatial indexing and 3D geometry streaming.
 */
export function getCellMetadata(col: number, row: number): SpatialCellMeta {
  const c = Math.max(0, Math.min(MATRIX_SIZE - 1, Math.floor(col)));
  const r = Math.max(0, Math.min(MATRIX_SIZE - 1, Math.floor(row)));
  const id = formatCellId(c, r);
  const seed = hashCell(c, r);
  const { x: worldX, z: worldZ } = cellToWorld(c, r);

  const dx = (c - 32) / 32;
  const dy = (r - 32) / 32;
  const dist = Math.hypot(dx, dy);
  const noise = fbm2(c, r);

  // Continent-scale height model
  const radialFalloff = Math.max(0, 1 - dist * 1.05);
  const rawHeight = radialFalloff * 95 + noise * 28;
  const elevationM = Math.round(rawHeight);

  const poi = POI_LOOKUP.get(id) ?? null;

  let biome: BiomeType;
  if (poi && (poi.kind === 'command' || poi.kind === 'depot' || poi.kind === 'helipad')) {
    biome = 'facility';
  } else if (elevationM < 2) {
    biome = 'ocean';
  } else if (elevationM < 12) {
    biome = 'coast';
  } else if (elevationM < 34) {
    biome = 'basin';
  } else if (elevationM < 62) {
    biome = 'highland';
  } else if (elevationM < 84) {
    biome = 'ridge';
  } else {
    biome = 'alpine';
  }

  let threatLevel: 0 | 1 | 2 | 3 = 0;
  if (biome === 'facility') {
    threatLevel = 0;
  } else if (dist > 0.65 && biome !== 'ocean') {
    threatLevel = ((seed % 3) + 1) as 1 | 2 | 3;
  } else if (seed % 11 === 0 && biome !== 'ocean') {
    threatLevel = 2;
  } else if (seed % 5 === 0 && biome !== 'ocean') {
    threatLevel = 1;
  }

  // Continental conceptual coordinates (each cell represents 4km x 4km on strategic scale)
  const continentalKmX = (c - 32) * 4;
  const continentalKmZ = (r - 32) * 4;

  return {
    col: c,
    row: r,
    id,
    index: r * MATRIX_SIZE + c,
    worldX: Number(worldX.toFixed(1)),
    worldZ: Number(worldZ.toFixed(1)),
    continentalKmX,
    continentalKmZ,
    biome,
    elevationM,
    threatLevel,
    poiName: poi ? poi.name : null,
    poiKind: poi ? poi.kind : null,
    seed,
  };
}

/** Lazy cache for spatial cell metadata so we never pre-build geometry for all 4,225 cells. */
export class SpatialMatrixIndex {
  private cache = new Map<number, SpatialCellMeta>();
  private residentSet = new Set<number>();

  getCell(col: number, row: number): SpatialCellMeta {
    const idx = cellIndex(col, row);
    let cell = this.cache.get(idx);
    if (!cell) {
      cell = getCellMetadata(col, row);
      this.cache.set(idx, cell);
    }
    return cell;
  }

  /** Marks nearby cells around player as resident (simulating chunk streaming window). */
  updateResidentWindow(centerCol: number, centerRow: number, radius = 4): number {
    this.residentSet.clear();
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const c = centerCol + dc;
        const r = centerRow + dr;
        if (isValidCell(c, r) && Math.hypot(dc, dr) <= radius + 0.35) {
          this.residentSet.add(r * MATRIX_SIZE + c);
        }
      }
    }
    return this.residentSet.size;
  }

  getLoadState(col: number, row: number): CellLoadState {
    const idx = cellIndex(col, row);
    if (this.residentSet.has(idx)) return 'resident';
    if (this.cache.has(idx)) return 'metadata';
    return 'unloaded';
  }

  get residentCount(): number {
    return this.residentSet.size;
  }

  get cachedMetadataCount(): number {
    return this.cache.size;
  }

  /** Searches matching cells by coordinate, POI name, biome, or discovery state. */
  search(filter: SpatialFilter, discoveredIds: ReadonlySet<string>, limit = 60): SpatialCellMeta[] {
    const coord = parseCoordinateQuery(filter.query);
    if (coord) {
      return [this.getCell(coord.col, coord.row)];
    }

    const q = filter.query.trim().toLowerCase();
    const results: SpatialCellMeta[] = [];

    for (let r = 0; r < MATRIX_SIZE; r++) {
      for (let c = 0; c < MATRIX_SIZE; c++) {
        const cell = this.getCell(c, r);
        if (filter.biome !== 'all' && cell.biome !== filter.biome) continue;
        if (filter.onlyPoi && !cell.poiName) continue;
        if (filter.onlyDiscovered && !discoveredIds.has(cell.id)) continue;
        if (q) {
          const hay = `${cell.id} ${cell.biome} ${cell.poiName ?? ''}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        results.push(cell);
        if (results.length >= limit) return results;
      }
    }
    return results;
  }
}

export const BIOME_COLORS: Record<BiomeType, string> = {
  ocean: '#152534',
  coast: '#2d4752',
  basin: '#364d3b',
  highland: '#4d5d43',
  ridge: '#625e52',
  alpine: '#8a8e94',
  facility: '#b5843c',
};

export const BIOME_LABELS: Record<BiomeType, string> = {
  ocean: 'Oceanic Shelf',
  coast: 'Coastal Margin',
  basin: 'Lowland Basin',
  highland: 'Alpine Highland',
  ridge: 'Granite Ridge',
  alpine: 'Summit Peak',
  facility: 'Operations Zone',
};
