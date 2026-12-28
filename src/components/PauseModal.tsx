import type { AppMode, HudSnapshot } from '../types/game';

interface PauseModalProps {
  hud: HudSnapshot;
  saving: boolean;
  saveMessage: string | null;
  onResume: () => void;
  onSave: () => void;
  onNavigate: (mode: AppMode) => void;
  onReturnTitle: () => void;
}

export function PauseModal({
  hud,
  saving,
  saveMessage,
  onResume,
  onSave,
  onNavigate,
  onReturnTitle,
}: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ background: 'rgba(6, 9, 12, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Field Menu"
    >
      <div className="w-full max-w-md tactical-panel-solid rounded-sm p-6">
        <div className="flex items-baseline justify-between mb-5">
          <h2 className="font-display font-bold text-3xl tracking-[0.06em] text-[#e6edf3]">
            FIELD PAUSED
          </h2>
          <span className="font-mono-tech text-xs text-[#9fb0c2]">{hud.player.currentCellId}</span>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-6">
          <div className="bg-[#0b0f13] border border-[#94a3b8]/14 p-3 rounded-sm">
            <div className="text-[10px] font-mono-tech text-[#7b8fa3]">BEACONS</div>
            <div className="text-xl font-display font-bold text-[#eab05c] tabular-nums">
              {hud.beaconsActivated.length}/{hud.totalBeacons}
            </div>
          </div>
          <div className="bg-[#0b0f13] border border-[#94a3b8]/14 p-3 rounded-sm">
            <div className="text-[10px] font-mono-tech text-[#7b8fa3]">SECTORS</div>
            <div className="text-xl font-display font-bold text-[#e6edf3] tabular-nums">
              {hud.discoveredCellCount}
            </div>
          </div>
          <div className="bg-[#0b0f13] border border-[#94a3b8]/14 p-3 rounded-sm">
            <div className="text-[10px] font-mono-tech text-[#7b8fa3]">TIME</div>
            <div className="text-xl font-display font-bold text-[#e6edf3] tabular-nums">
              {Math.floor(hud.playTimeSec / 60)}:{String(hud.playTimeSec % 60).padStart(2, '0')}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 bg-[#d99b43] hover:bg-[#eab05c] text-[#0b0f13] font-semibold text-sm tracking-[0.04em] rounded-sm cursor-pointer transition-colors"
          >
            Resume Field
          </button>

          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="w-full py-2.5 bg-[#172029] hover:bg-[#1f2b36] text-[#e6edf3] border border-[#94a3b8]/22 text-sm font-medium rounded-sm cursor-pointer transition-colors disabled:opacity-60"
          >
            {saving ? 'Saving state…' : 'Save Progress Now'}
          </button>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('world')}
              className="py-2 bg-[#121920] hover:bg-[#1a242e] text-[#c6d3df] border border-[#94a3b8]/18 text-xs font-mono-tech rounded-sm cursor-pointer"
            >
              WORLD 65×65
            </button>
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="py-2 bg-[#121920] hover:bg-[#1a242e] text-[#c6d3df] border border-[#94a3b8]/18 text-xs font-mono-tech rounded-sm cursor-pointer"
            >
              TACTICAL MAP
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cloud')}
              className="py-2 bg-[#121920] hover:bg-[#1a242e] text-[#c6d3df] border border-[#94a3b8]/18 text-xs font-mono-tech rounded-sm cursor-pointer"
            >
              CLOUD BYOC
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="py-2 bg-[#121920] hover:bg-[#1a242e] text-[#c6d3df] border border-[#94a3b8]/18 text-xs font-mono-tech rounded-sm cursor-pointer"
            >
              SETTINGS
            </button>
          </div>

          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full py-2 mt-1 text-[#9fb0c2] hover:text-[#e6edf3] text-xs font-medium cursor-pointer"
          >
            Return to Title Screen
          </button>
        </div>

        {saveMessage && (
          <p className="mt-4 text-center font-mono-tech text-[11px] text-[#4fa87e]">{saveMessage}</p>
        )}
      </div>
    </div>
  );
}
