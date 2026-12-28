import { useEffect, useRef } from 'react';
import { X, Navigation } from 'lucide-react';
import type { HudSnapshot, Waypoint } from '../types/game';
import { BEACONS, PLAYABLE_RADIUS, WATER_LEVEL, groundHeightAt } from '../game/terrain';
import { worldToCell } from '../spatial/matrix';

interface TacticalMapPanelProps {
  hud: HudSnapshot;
  onSetWaypoint: (wp: Waypoint | null) => void;
  onTeleport: (x: number, z: number, label: string) => void;
}

const MAP_EXTENT = 115; // meters half-span shown on tactical map

export function TacticalMapPanel({ hud, onSetWaypoint, onTeleport }: TacticalMapPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const terrainCacheRef = useRef<HTMLCanvasElement | null>(null);

  // Pre-bake topographic contour background once
  useEffect(() => {
    const size = 600;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const ctx = off.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const wx = ((px / size) * 2 - 1) * MAP_EXTENT;
        const wz = ((py / size) * 2 - 1) * MAP_EXTENT;
        const h = groundHeightAt(wx, wz);
        const idx = (py * size + px) * 4;

        let r = 20;
        let g = 36;
        let b = 48;
        if (h < WATER_LEVEL) {
          r = 16;
          g = 32;
          b = 45;
        } else if (h < 1.0) {
          r = 45;
          g = 56;
          b = 58;
        } else if (h < 6.0) {
          r = 52;
          g = 64;
          b = 50;
        } else if (h < 12.0) {
          r = 68;
          g = 76;
          b = 60;
        } else {
          r = 90;
          g = 88;
          b = 82;
        }

        // Subtle topographic contour lines every 2.5m
        const contour = Math.abs(((h % 2.5) + 2.5) % 2.5);
        if (h >= WATER_LEVEL && contour < 0.14) {
          r += 22;
          g += 22;
          b += 20;
        }

        data[idx] = Math.min(255, r);
        data[idx + 1] = Math.min(255, g);
        data[idx + 2] = Math.min(255, b);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw playable boundary ring
    const center = size / 2;
    const radiusPx = (PLAYABLE_RADIUS / MAP_EXTENT) * (size / 2);
    ctx.strokeStyle = 'rgba(217, 155, 67, 0.35)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(center, center, radiusPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw subtle coordinate grid
    ctx.strokeStyle = 'rgba(230, 237, 243, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      const p = (i / 8) * size;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    terrainCacheRef.current = off;
  }, []);

  // Composite dynamic actors on top of cached terrain
  useEffect(() => {
    const canvas = canvasRef.current;
    const bg = terrainCacheRef.current;
    if (!canvas || !bg) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 600;
    canvas.width = size;
    canvas.height = size;
    ctx.drawImage(bg, 0, 0);

    const toPx = (wx: number, wz: number) => ({
      x: ((wx / MAP_EXTENT + 1) * 0.5) * size,
      y: ((wz / MAP_EXTENT + 1) * 0.5) * size,
    });

    // FOB Plaza & Helipad labels
    const radar = toPx(0, -20);
    ctx.fillStyle = '#e6edf3';
    ctx.fillRect(radar.x - 5, radar.y - 5, 10, 10);
    ctx.font = '600 10px JetBrains Mono, monospace';
    ctx.fillText('RADAR HQ', radar.x + 9, radar.y + 3);

    const heli = toPx(18, 12);
    ctx.strokeStyle = '#9fb0c2';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(heli.x, heli.y, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#9fb0c2';
    ctx.fillText('H', heli.x - 3, heli.y + 3.5);

    // Beacons
    for (const b of BEACONS) {
      const p = toPx(b.x, b.z);
      const active = hud.beaconsActivated.includes(b.id);
      ctx.fillStyle = active ? '#4fa87e' : '#eab05c';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 8);
      ctx.lineTo(p.x + 7, p.y);
      ctx.lineTo(p.x, p.y + 8);
      ctx.lineTo(p.x - 7, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.font = '500 10px JetBrains Mono, monospace';
      ctx.fillText(b.code, p.x + 10, p.y + 3);
    }

    // Active waypoint
    if (hud.activeWaypoint) {
      const wp = toPx(hud.activeWaypoint.x, hud.activeWaypoint.z);
      const pl = toPx(hud.player.x, hud.player.z);
      ctx.strokeStyle = 'rgba(79, 168, 126, 0.75)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(pl.x, pl.y);
      ctx.lineTo(wp.x, wp.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = '#4fa87e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Vehicle position
    const vp = toPx(hud.vehiclePos.x, hud.vehiclePos.z);
    ctx.fillStyle = '#6894b0';
    ctx.fillRect(vp.x - 4.5, vp.y - 4.5, 9, 9);

    // Autonomous drones
    for (const d of hud.drones) {
      const dp = toPx(d.x, d.z);
      ctx.fillStyle = d.alerted ? '#e05252' : '#9fb0c2';
      ctx.beginPath();
      ctx.arc(dp.x, dp.y, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player heading cone + dot
    const pl = toPx(hud.player.x, hud.player.z);
    const rad = ((hud.player.headingDeg - 90) * Math.PI) / 180;
    ctx.fillStyle = 'rgba(234, 176, 92, 0.22)';
    ctx.beginPath();
    ctx.moveTo(pl.x, pl.y);
    ctx.arc(pl.x, pl.y, 28, rad - 0.45, rad + 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#eab05c';
    ctx.strokeStyle = '#0b0f13';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pl.x, pl.y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }, [hud]);

  const handleMapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const wx = Number(((nx * 2 - 1) * MAP_EXTENT).toFixed(1));
    const wz = Number(((ny * 2 - 1) * MAP_EXTENT).toFixed(1));
    const cell = worldToCell(wx, wz);
    onSetWaypoint({ col: cell.col, row: cell.row, x: wx, z: wz, label: cell.id });
  };

  return (
    <div className="flex-1 overflow-y-auto gp-scroll bg-[#0b0f13] p-4 sm:p-6">
      <div className="max-w-[1160px] mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
        <div className="tactical-panel-solid rounded-sm p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h1 className="font-display font-bold text-2xl tracking-[0.04em] text-[#e6edf3]">
                Tactical Peninsula Map
              </h1>
              <p className="text-xs text-[#9fb0c2] mt-0.5">
                Click anywhere on the topographic map to place a live 3D navigation waypoint.
              </p>
            </div>
            {hud.activeWaypoint && (
              <button
                type="button"
                onClick={() => onSetWaypoint(null)}
                className="px-3 py-1.5 bg-[#16202a] hover:bg-[#1e2c3a] border border-[#94a3b8]/22 rounded-sm text-xs font-mono-tech text-[#e6edf3] flex items-center gap-1.5 cursor-pointer"
              >
                <X size={13} /> Clear Waypoint ({hud.activeWaypoint.label})
              </button>
            )}
          </div>

          <div className="bg-[#080b0e] border border-[#94a3b8]/18 p-2 rounded-sm flex justify-center">
            <canvas
              ref={canvasRef}
              onClick={handleMapClick}
              className="w-full max-w-[600px] aspect-square cursor-crosshair"
              aria-label="Interactive topographic tactical map"
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] font-mono-tech text-[#9fb0c2]">
            <span><span className="text-[#eab05c]">●</span> Operator</span>
            <span><span className="text-[#6894b0]">■</span> Recon Vehicle</span>
            <span><span className="text-[#eab05c]">◆</span> Inactive Beacon</span>
            <span><span className="text-[#4fa87e]">◆</span> Online Beacon</span>
            <span><span className="text-[#9fb0c2]">●</span> Patrol Drone</span>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="tactical-panel-solid rounded-sm p-4">
            <h2 className="font-mono-tech text-[11px] tracking-[0.1em] text-[#9fb0c2] mb-3">
              RECON BEACONS ({hud.beaconsActivated.length}/{hud.totalBeacons})
            </h2>
            <div className="flex flex-col gap-2">
              {BEACONS.map((b) => {
                const active = hud.beaconsActivated.includes(b.id);
                const dist = Math.round(Math.hypot(b.x - hud.player.x, b.z - hud.player.z));
                return (
                  <div
                    key={b.id}
                    className="bg-[#0b0f13] border border-[#94a3b8]/15 p-3 rounded-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#e6edf3]">{b.name}</span>
                      <span className={`font-mono-tech text-[10px] ${active ? 'text-[#4fa87e]' : 'text-[#eab05c]'}`}>
                        {active ? 'ONLINE' : 'STANDBY'}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono-tech text-[#7b8fa3] mt-0.5 tabular-nums">
                      {b.code} · {dist}m away
                    </div>
                    <div className="flex items-center gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() =>
                          onSetWaypoint({
                            col: b.sectorCol,
                            row: b.sectorRow,
                            x: b.x,
                            z: b.z,
                            label: b.name,
                          })
                        }
                        className="flex-1 py-1.5 bg-[#16202a] hover:bg-[#1e2c3a] text-[11px] font-mono-tech text-[#e6edf3] rounded-sm flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Navigation size={11} className="text-[#4fa87e]" /> Track
                      </button>
                      <button
                        type="button"
                        onClick={() => onTeleport(b.x + 3.2, b.z + 3.2, b.name)}
                        className="flex-1 py-1.5 bg-[#1a242e] hover:bg-[#23303d] text-[11px] font-mono-tech text-[#eab05c] rounded-sm cursor-pointer"
                      >
                        Deploy
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="tactical-panel-solid rounded-sm p-4">
            <h2 className="font-mono-tech text-[11px] tracking-[0.1em] text-[#9fb0c2] mb-2">
              AIRBORNE DRONES ({hud.drones.length})
            </h2>
            <div className="flex flex-col gap-1.5">
              {hud.drones.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between text-[11px] font-mono-tech py-1 border-b border-[#94a3b8]/10 last:border-b-0"
                >
                  <span className="text-[#c6d3df]">{d.id} · {d.policy}</span>
                  <span className={d.alerted ? 'text-[#e05252]' : 'text-[#7b8fa3]'}>
                    {d.alerted ? 'TRACKING' : 'PATROL'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
