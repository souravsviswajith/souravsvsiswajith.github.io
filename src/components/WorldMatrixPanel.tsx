import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Navigation, Crosshair } from 'lucide-react';
import type { HudSnapshot, Waypoint } from '../types/game';
import {
  BIOME_COLORS,
  BIOME_LABELS,
  FIXED_POI_CELLS,
  MATRIX_SIZE,
  SpatialMatrixIndex,
  TOTAL_CELLS,
  getCellMetadata,
  parseCoordinateQuery,
  type BiomeType,
  type SpatialCellMeta,
} from '../spatial/matrix';

interface WorldMatrixPanelProps {
  hud: HudSnapshot;
  discoveredCells: ReadonlySet<string>;
  onTeleport: (x: number, z: number, label: string) => void;
  onSetWaypoint: (wp: Waypoint) => void;
}

const THREAT_LABELS: Record<0 | 1 | 2 | 3, string> = {
  0: 'Safe',
  1: 'Low',
  2: 'Moderate',
  3: 'Elevated',
};

export function WorldMatrixPanel({
  hud,
  discoveredCells,
  onTeleport,
  onSetWaypoint,
}: WorldMatrixPanelProps) {
  const indexRef = useRef<SpatialMatrixIndex | null>(null);
  if (!indexRef.current) {
    indexRef.current = new SpatialMatrixIndex();
  }
  const index = indexRef.current;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selected, setSelected] = useState<{ col: number; row: number }>({
    col: hud.player.currentCol,
    row: hud.player.currentRow,
  });
  const [query, setQuery] = useState('');
  const [biomeFilter, setBiomeFilter] = useState<BiomeType | 'all'>('all');
  const [onlyPoi, setOnlyPoi] = useState(false);

  // Simulate lazy chunk residency window around current player sector
  const residentCount = index.updateResidentWindow(hud.player.currentCol, hud.player.currentRow, 4);
  const selectedCell: SpatialCellMeta = index.getCell(selected.col, selected.row);
  const selectedLoadState = index.getLoadState(selected.col, selected.row);

  const searchResults = useMemo(() => {
    if (!query.trim() && biomeFilter === 'all' && !onlyPoi) {
      return FIXED_POI_CELLS.map((p) => index.getCell(p.col, p.row));
    }
    return index.search(
      { query, biome: biomeFilter, onlyPoi, onlyDiscovered: false },
      discoveredCells,
      24,
    );
  }, [index, query, biomeFilter, onlyPoi, discoveredCells]);

  // Draw the 65×65 matrix (4,225 cells) cleanly on a crisp canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 585; // 65 * 9px exact pixel alignment
    const cellPx = size / MATRIX_SIZE;
    canvas.width = size;
    canvas.height = size;

    ctx.fillStyle = '#0b0f13';
    ctx.fillRect(0, 0, size, size);

    for (let r = 0; r < MATRIX_SIZE; r++) {
      for (let c = 0; c < MATRIX_SIZE; c++) {
        const meta = getCellMetadata(c, r);
        const matchesBiome = biomeFilter === 'all' || meta.biome === biomeFilter;
        const matchesPoi = !onlyPoi || Boolean(meta.poiName);
        const dimmed = !matchesBiome || !matchesPoi;

        ctx.fillStyle = BIOME_COLORS[meta.biome];
        ctx.globalAlpha = dimmed ? 0.22 : 1.0;
        ctx.fillRect(c * cellPx, r * cellPx, cellPx - 0.5, cellPx - 0.5);

        // Resident chunk highlight
        if (index.getLoadState(c, r) === 'resident') {
          ctx.globalAlpha = 0.28;
          ctx.strokeStyle = '#e6edf3';
          ctx.lineWidth = 0.7;
          ctx.strokeRect(c * cellPx + 0.5, r * cellPx + 0.5, cellPx - 1.5, cellPx - 1.5);
        }

        // Discovered sector subtle tint
        if (discoveredCells.has(meta.id)) {
          ctx.globalAlpha = 0.35;
          ctx.fillStyle = '#4fa87e';
          ctx.fillRect(c * cellPx + 1.5, r * cellPx + 1.5, cellPx - 3.5, cellPx - 3.5);
        }

        // POI marker
        if (meta.poiName) {
          ctx.globalAlpha = 1.0;
          ctx.fillStyle = meta.poiKind === 'beacon' ? '#eab05c' : '#e6edf3';
          ctx.beginPath();
          ctx.arc(c * cellPx + cellPx / 2, r * cellPx + cellPx / 2, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.globalAlpha = 1.0;

    // Subtle major gridlines every 16 cells
    ctx.strokeStyle = 'rgba(230, 237, 243, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= MATRIX_SIZE; i += 16) {
      const p = i * cellPx;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Active waypoint ring
    if (hud.activeWaypoint) {
      const wx = hud.activeWaypoint.col * cellPx + cellPx / 2;
      const wy = hud.activeWaypoint.row * cellPx + cellPx / 2;
      ctx.strokeStyle = '#4fa87e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wx, wy, cellPx * 0.9, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player current cell marker
    const px = hud.player.currentCol * cellPx + cellPx / 2;
    const py = hud.player.currentRow * cellPx + cellPx / 2;
    ctx.fillStyle = '#d99b43';
    ctx.strokeStyle = '#0b0f13';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Selected cell focus box
    ctx.strokeStyle = '#eab05c';
    ctx.lineWidth = 2;
    ctx.strokeRect(selected.col * cellPx - 0.5, selected.row * cellPx - 0.5, cellPx + 1, cellPx + 1);
  }, [index, selected, biomeFilter, onlyPoi, discoveredCells, hud.player.currentCol, hud.player.currentRow, hud.activeWaypoint]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const col = Math.max(0, Math.min(MATRIX_SIZE - 1, Math.floor(nx * MATRIX_SIZE)));
    const row = Math.max(0, Math.min(MATRIX_SIZE - 1, Math.floor(ny * MATRIX_SIZE)));
    setSelected({ col, row });
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseCoordinateQuery(query);
    if (parsed) {
      setSelected(parsed);
      return;
    }
    if (searchResults.length > 0) {
      setSelected({ col: searchResults[0].col, row: searchResults[0].row });
    }
  };

  return (
    <div className="flex-1 overflow-y-auto gp-scroll bg-[#0b0f13] p-4 sm:p-6">
      <div className="max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        {/* Left: Interactive 65x65 Grid */}
        <div className="tactical-panel-solid rounded-sm p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h1 className="font-display font-bold text-2xl tracking-[0.04em] text-[#e6edf3]">
                65×65 Spatial Matrix
              </h1>
              <p className="text-xs text-[#9fb0c2] font-mono-tech mt-0.5">
                {TOTAL_CELLS.toLocaleString()} addressable cells · {residentCount} resident around player · {index.cachedMetadataCount} metadata cached
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelected({ col: hud.player.currentCol, row: hud.player.currentRow })}
                className="px-3 py-1.5 bg-[#16202a] hover:bg-[#1e2c3a] border border-[#94a3b8]/22 rounded-sm text-xs font-mono-tech text-[#e6edf3] flex items-center gap-1.5 cursor-pointer"
              >
                <Crosshair size={13} className="text-[#eab05c]" />
                Focus Player
              </button>
            </div>
          </div>

          {/* Search & filter controls */}
          <form onSubmit={handleJumpSubmit} className="flex flex-wrap items-center gap-2 mb-4">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6f8091]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump by coordinate (e.g. 41,24 or C32-R28) or POI…"
                aria-label="Search spatial matrix coordinate or point of interest"
                className="w-full pl-9 pr-3 py-2 bg-[#0b0f13] border border-[#94a3b8]/22 rounded-sm text-xs font-mono-tech text-[#e6edf3] placeholder-[#6f8091]"
              />
            </div>

            <select
              value={biomeFilter}
              onChange={(e) => setBiomeFilter(e.target.value as BiomeType | 'all')}
              aria-label="Filter by biome"
              className="px-3 py-2 bg-[#0b0f13] border border-[#94a3b8]/22 rounded-sm text-xs font-mono-tech text-[#e6edf3]"
            >
              <option value="all">All biomes</option>
              {(Object.keys(BIOME_LABELS) as BiomeType[]).map((b) => (
                <option key={b} value={b}>
                  {BIOME_LABELS[b]}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setOnlyPoi((v) => !v)}
              className={`px-3 py-2 border rounded-sm text-xs font-mono-tech cursor-pointer transition-colors ${
                onlyPoi
                  ? 'bg-[#d99b43] text-[#0b0f13] border-[#d99b43] font-semibold'
                  : 'bg-[#0b0f13] text-[#c6d3df] border-[#94a3b8]/22 hover:border-[#d99b43]/50'
              }`}
            >
              POIs only
            </button>

            <button
              type="submit"
              className="px-4 py-2 bg-[#1a242e] hover:bg-[#23303d] border border-[#94a3b8]/25 rounded-sm text-xs font-mono-tech text-[#e6edf3] cursor-pointer"
            >
              Jump
            </button>
          </form>

          {/* Interactive 65×65 Canvas */}
          <div className="bg-[#080b0e] border border-[#94a3b8]/18 p-2 rounded-sm flex justify-center">
            <canvas
              ref={canvasRef}
              onClick={handleCanvasClick}
              data-testid="spatial-matrix-canvas"
              className="w-full max-w-[585px] aspect-square cursor-crosshair"
              style={{ imageRendering: 'pixelated' }}
              aria-label="Interactive 65 by 65 spatial grid"
            />
          </div>

          {/* Quiet legend */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-mono-tech text-[#9fb0c2]">
            {(Object.keys(BIOME_COLORS) as BiomeType[]).map((b) => (
              <span key={b} className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 inline-block" style={{ backgroundColor: BIOME_COLORS[b] }} />
                {BIOME_LABELS[b]}
              </span>
            ))}
          </div>
        </div>

        {/* Right: Cell Inspector & Directory */}
        <div className="flex flex-col gap-4">
          <div className="tactical-panel-solid rounded-sm p-5">
            <div className="flex items-baseline justify-between mb-1">
              <span className="text-[11px] font-mono-tech text-[#eab05c] tracking-[0.1em]">SELECTED CELL</span>
              <span className="text-[11px] font-mono-tech text-[#9fb0c2]">INDEX #{selectedCell.index}</span>
            </div>
            <h2
              className="font-display font-bold text-4xl tracking-wider text-[#e6edf3] tabular-nums"
              data-testid="selected-cell-id"
            >
              {selectedCell.id}
            </h2>
            <p className="text-sm text-[#c6d3df] mt-1">
              {selectedCell.poiName ?? BIOME_LABELS[selectedCell.biome]}
            </p>

            <dl className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-[#94a3b8]/14 text-xs font-mono-tech">
              <div>
                <dt className="text-[#7b8fa3]">LOCAL 3D (M)</dt>
                <dd className="text-[#e6edf3] tabular-nums mt-0.5">
                  X {selectedCell.worldX} · Z {selectedCell.worldZ}
                </dd>
              </div>
              <div>
                <dt className="text-[#7b8fa3]">CONTINENTAL (KM)</dt>
                <dd className="text-[#e6edf3] tabular-nums mt-0.5">
                  {selectedCell.continentalKmX}E · {selectedCell.continentalKmZ}S
                </dd>
              </div>
              <div>
                <dt className="text-[#7b8fa3]">ELEVATION</dt>
                <dd className="text-[#e6edf3] tabular-nums mt-0.5">{selectedCell.elevationM} m</dd>
              </div>
              <div>
                <dt className="text-[#7b8fa3]">THREAT RATING</dt>
                <dd className="text-[#e6edf3] mt-0.5">{THREAT_LABELS[selectedCell.threatLevel]}</dd>
              </div>
              <div>
                <dt className="text-[#7b8fa3]">GEOMETRY STATE</dt>
                <dd className={`mt-0.5 ${selectedLoadState === 'resident' ? 'text-[#4fa87e]' : 'text-[#c6d3df]'}`}>
                  {selectedLoadState === 'resident' ? 'Resident (streamed)' : 'Metadata only (lazy)'}
                </dd>
              </div>
              <div>
                <dt className="text-[#7b8fa3]">DISCOVERY</dt>
                <dd className={`mt-0.5 ${discoveredCells.has(selectedCell.id) ? 'text-[#4fa87e]' : 'text-[#9fb0c2]'}`}>
                  {discoveredCells.has(selectedCell.id) ? 'Visited' : 'Unexplored'}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-2 mt-5">
              <button
                type="button"
                onClick={() =>
                  onTeleport(
                    selectedCell.worldX,
                    selectedCell.worldZ,
                    selectedCell.poiName ?? selectedCell.id,
                  )
                }
                className="w-full py-2.5 bg-[#d99b43] hover:bg-[#eab05c] text-[#0b0f13] font-semibold text-xs tracking-[0.06em] rounded-sm cursor-pointer transition-colors"
              >
                Deploy Operator to {selectedCell.id}
              </button>
              <button
                type="button"
                onClick={() =>
                  onSetWaypoint({
                    col: selectedCell.col,
                    row: selectedCell.row,
                    x: selectedCell.worldX,
                    z: selectedCell.worldZ,
                    label: selectedCell.poiName ?? selectedCell.id,
                  })
                }
                className="w-full py-2 bg-[#16202a] hover:bg-[#1e2c3a] border border-[#94a3b8]/22 text-[#e6edf3] text-xs font-mono-tech rounded-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Navigation size={13} className="text-[#4fa87e]" />
                Set Navigation Waypoint
              </button>
            </div>
          </div>

          {/* Search results / POI Directory */}
          <div className="tactical-panel-solid rounded-sm p-4">
            <h3 className="font-mono-tech text-[11px] tracking-[0.1em] text-[#9fb0c2] mb-3">
              {query.trim() || biomeFilter !== 'all' || onlyPoi
                ? `MATCHING SECTORS (${searchResults.length})`
                : 'KEY POINTS OF INTEREST'}
            </h3>
            <div className="flex flex-col gap-1 max-h-[260px] overflow-y-auto gp-scroll">
              {searchResults.length === 0 ? (
                <p className="text-xs text-[#6f8091] py-4 text-center">No sectors match your filter.</p>
              ) : (
                searchResults.map((cell) => {
                  const isSel = cell.col === selected.col && cell.row === selected.row;
                  return (
                    <button
                      key={cell.id}
                      type="button"
                      onClick={() => setSelected({ col: cell.col, row: cell.row })}
                      className={`w-full text-left px-3 py-2 rounded-sm flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                        isSel
                          ? 'bg-[#d99b43]/18 border border-[#d99b43]/55 text-[#e6edf3]'
                          : 'bg-[#0b0f13] border border-transparent hover:border-[#94a3b8]/20 text-[#c6d3df]'
                      }`}
                    >
                      <span className="truncate">{cell.poiName ?? BIOME_LABELS[cell.biome]}</span>
                      <span className="font-mono-tech text-[11px] text-[#eab05c] shrink-0">{cell.id}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
