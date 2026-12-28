import { Volume2, VolumeX, Pause, Radar, Camera } from 'lucide-react';
import type { AppMode, HudSnapshot } from '../types/game';
import type { CloudConnectionStatus } from '../cloud/contracts';

interface TacticalHudProps {
  hud: HudSnapshot;
  cloudStatus: CloudConnectionStatus;
  muted: boolean;
  onNavigate: (mode: AppMode) => void;
  onToggleCamera: () => void;
  onTriggerScan: () => void;
  onInteract: () => void;
  onToggleMute: () => void;
  onPause: () => void;
}

const COMPASS_DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function headingToCardinal(deg: number): string {
  const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return COMPASS_DIRS[idx];
}

export function TacticalHud({
  hud,
  cloudStatus,
  muted,
  onNavigate,
  onToggleCamera,
  onTriggerScan,
  onInteract,
  onToggleMute,
  onPause,
}: TacticalHudProps) {
  const navItems: Array<{ id: AppMode; label: string }> = [
    { id: 'game', label: 'GAME' },
    { id: 'world', label: 'WORLD' },
    { id: 'map', label: 'MAP' },
    { id: 'cloud', label: 'CLOUD' },
    { id: 'docs', label: 'DOCS' },
    { id: 'settings', label: 'SETTINGS' },
  ];

  const wpDist = hud.activeWaypoint
    ? Math.round(Math.hypot(hud.activeWaypoint.x - hud.player.x, hud.activeWaypoint.z - hud.player.z))
    : null;

  const cloudShort =
    cloudStatus.mode === 'firebase' && cloudStatus.projectId
      ? cloudStatus.projectId
      : 'GUEST LOCAL';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* Top Perimeter Strip: Left Coordinates/Compass | Right Compact Nav + Utility */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-left compact compass & sector readout */}
        <div
          className="px-3 py-2 flex items-center gap-4 border border-[#94a3b8]/20 rounded-sm"
          style={{ background: 'rgba(11, 15, 19, 0.84)' }}
        >
          <div>
            <div className="text-[10px] font-mono-tech tracking-[0.12em] text-[#7b8fa3]">SECTOR</div>
            <div className="text-base font-display font-bold tracking-wider text-[#e6edf3] tabular-nums leading-tight">
              {hud.player.currentCellId}
            </div>
          </div>
          <div className="h-6 w-px bg-[#94a3b8]/20" />
          <div>
            <div className="text-[10px] font-mono-tech tracking-[0.12em] text-[#7b8fa3]">HDG</div>
            <div className="text-sm font-mono-tech font-medium text-[#eab05c] tabular-nums leading-tight">
              {String(hud.player.headingDeg).padStart(3, '0')}° {headingToCardinal(hud.player.headingDeg)}
            </div>
          </div>
          <div className="hidden sm:block h-6 w-px bg-[#94a3b8]/20" />
          <div className="hidden sm:block">
            <div className="text-[10px] font-mono-tech tracking-[0.12em] text-[#7b8fa3]">ALT</div>
            <div className="text-sm font-mono-tech font-medium text-[#c6d3df] tabular-nums leading-tight">
              {hud.player.elevationM}m
            </div>
          </div>
          {wpDist !== null && hud.activeWaypoint && (
            <>
              <div className="hidden md:block h-6 w-px bg-[#94a3b8]/20" />
              <div className="hidden md:block">
                <div className="text-[10px] font-mono-tech tracking-[0.12em] text-[#4fa87e]">WPT</div>
                <div className="text-sm font-mono-tech font-medium text-[#4fa87e] tabular-nums leading-tight">
                  {wpDist}m
                </div>
              </div>
            </>
          )}
        </div>

        {/* Top-right compact nav + cloud status + audio/pause */}
        <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
          <div
            className="flex items-center border border-[#94a3b8]/20 rounded-sm overflow-x-auto max-w-[92vw]"
            style={{ background: 'rgba(11, 15, 19, 0.86)' }}
            role="navigation"
            aria-label="Primary modes"
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onNavigate(item.id);
                }}
                className={`px-2.5 sm:px-3 py-1.5 text-[11px] font-mono-tech tracking-[0.08em] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  item.id === 'game'
                    ? 'text-[#0b0f13] bg-[#d99b43] font-semibold'
                    : 'text-[#b8c7d6] hover:text-[#e6edf3] hover:bg-[#1a242e]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onNavigate('cloud');
              }}
              className="px-2.5 py-1 border border-[#94a3b8]/20 rounded-sm text-[10px] font-mono-tech tracking-[0.08em] text-[#c6d3df] hover:text-[#eab05c] cursor-pointer whitespace-nowrap"
              style={{ background: 'rgba(11, 15, 19, 0.84)' }}
              aria-label={`Cloud status: ${cloudShort}`}
            >
              <span className={cloudStatus.mode === 'firebase' ? 'text-[#4fa87e]' : 'text-[#d99b43]'}>
                {cloudStatus.mode === 'firebase' ? 'CLOUD' : 'LOCAL'}
              </span>
              <span className="mx-1.5 text-[#6f8091]">·</span>
              <span>{cloudShort}</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="w-7 h-7 flex items-center justify-center border border-[#94a3b8]/20 rounded-sm text-[#b8c7d6] hover:text-[#eab05c] cursor-pointer"
              style={{ background: 'rgba(11, 15, 19, 0.84)' }}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            >
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="w-7 h-7 flex items-center justify-center border border-[#94a3b8]/20 rounded-sm text-[#b8c7d6] hover:text-[#eab05c] cursor-pointer"
              style={{ background: 'rgba(11, 15, 19, 0.84)' }}
              aria-label="Open pause menu"
            >
              <Pause size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Exact center reticle & contextual interaction prompt */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center">
        <svg viewBox="0 0 28 28" className="w-6 h-6 opacity-65" aria-hidden="true">
          <circle cx="14" cy="14" r="1.5" fill="#e6edf3" />
          <path d="M14 4 V9 M14 19 V24 M4 14 H9 M19 14 H24" stroke="#e6edf3" strokeWidth="1.2" />
        </svg>
      </div>

      {hud.interactPrompt && (
        <div className="fixed left-1/2 bottom-[22%] -translate-x-1/2 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onInteract();
            }}
            className="flex items-center gap-3 px-4 py-2 border border-[#d99b43]/70 rounded-sm text-left cursor-pointer hover:bg-[#19222b]"
            style={{ background: 'rgba(11, 15, 19, 0.92)' }}
          >
            <span className="w-6 h-6 flex items-center justify-center bg-[#d99b43] text-[#0b0f13] font-mono-tech text-xs font-bold rounded-[2px]">
              {hud.interactPrompt.key}
            </span>
            <div>
              <div className="text-xs font-semibold text-[#e6edf3] leading-tight">{hud.interactPrompt.label}</div>
              <div className="text-[10px] font-mono-tech text-[#9fb0c2] leading-tight">{hud.interactPrompt.sublabel}</div>
            </div>
          </button>
        </div>
      )}

      {/* Brief transient scan / relocation notice */}
      {hud.pulseFeedback && (
        <div className="fixed left-1/2 top-16 -translate-x-1/2 pointer-events-none">
          <div
            className="px-4 py-1.5 border border-[#d99b43]/40 rounded-sm font-mono-tech text-[11px] text-[#eab05c] whitespace-nowrap"
            style={{ background: 'rgba(11, 15, 19, 0.9)' }}
          >
            {hud.pulseFeedback}
          </div>
        </div>
      )}

      {/* Bottom Perimeter Strip: Left Vitals/Objective | Right Camera/Scan */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-left Operator Telemetry */}
        <div
          className="px-3.5 py-2.5 border border-[#94a3b8]/20 rounded-sm flex items-center gap-4"
          style={{ background: 'rgba(11, 15, 19, 0.84)' }}
        >
          <div>
            <div className="text-[10px] font-mono-tech tracking-[0.12em] text-[#7b8fa3]">BEACONS</div>
            <div
              className="text-xl font-display font-bold text-[#e6edf3] tabular-nums leading-none mt-0.5"
              data-testid="beacon-counter"
            >
              {hud.beaconsActivated.length}
              <span className="text-sm text-[#7b8fa3] font-medium">/{hud.totalBeacons}</span>
            </div>
          </div>

          <div className="h-7 w-px bg-[#94a3b8]/20" />

          <div className="min-w-[82px]">
            <div className="flex items-center justify-between text-[10px] font-mono-tech text-[#7b8fa3]">
              <span>{hud.player.inVehicle ? 'ROVER' : 'STAMINA'}</span>
              <span className="tabular-nums text-[#c6d3df]">
                {hud.player.inVehicle ? `${Math.round(hud.player.speedMps * 3.6)} km/h` : `${hud.player.stamina}`}
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full bg-[#1d2630] overflow-hidden">
              <div
                className="h-full bg-[#d99b43] transition-transform duration-100 origin-left"
                style={{
                  transform: `scaleX(${
                    hud.player.inVehicle
                      ? Math.min(1, hud.player.speedMps / 22)
                      : hud.player.stamina / 100
                  })`,
                }}
              />
            </div>
          </div>

          <div className="hidden sm:block h-7 w-px bg-[#94a3b8]/20" />
          <div className="hidden sm:block">
            <div className="text-[10px] font-mono-tech tracking-[0.12em] text-[#7b8fa3]">EXPLORED</div>
            <div className="text-sm font-mono-tech font-medium text-[#c6d3df] tabular-nums leading-tight mt-0.5">
              {hud.discoveredCellCount}
              <span className="text-[#6f8091]">/4225</span>
            </div>
          </div>

          {hud.nearbyAlertCount > 0 && (
            <>
              <div className="h-7 w-px bg-[#c95757]/30" />
              <div>
                <div className="text-[10px] font-mono-tech tracking-[0.12em] text-[#c95757]">DRONE</div>
                <div className="text-xs font-mono-tech font-semibold text-[#e07070] tabular-nums">
                  {hud.nearbyAlertCount} NEAR
                </div>
              </div>
            </>
          )}
        </div>

        {/* Bottom-right Compact Controls (Camera & Sonar Scan) */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTriggerScan();
            }}
            disabled={hud.scanCooldownRatio > 0}
            className="px-3 py-2 border border-[#94a3b8]/25 rounded-sm flex items-center gap-2 text-xs font-mono-tech text-[#e6edf3] hover:border-[#d99b43]/60 disabled:opacity-50 cursor-pointer transition-colors"
            style={{ background: 'rgba(11, 15, 19, 0.86)' }}
            aria-label="Trigger sector sonar scan"
          >
            <Radar size={14} className="text-[#eab05c]" />
            <span>{hud.scanCooldownRatio > 0 ? `${(hud.scanCooldownRatio * 3).toFixed(1)}s` : 'SCAN [F]'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCamera();
            }}
            className="px-3 py-2 border border-[#94a3b8]/25 rounded-sm flex items-center gap-2 text-xs font-mono-tech text-[#e6edf3] hover:border-[#d99b43]/60 cursor-pointer transition-colors"
            style={{ background: 'rgba(11, 15, 19, 0.86)' }}
            aria-label="Switch camera mode"
            data-testid="camera-mode-btn"
          >
            <Camera size={14} className="text-[#6894b0]" />
            <span>{hud.cameraMode === 'third' ? '3RD [V]' : '1ST [V]'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
