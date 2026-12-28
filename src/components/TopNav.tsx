import type { AppMode } from '../types/game';
import type { CloudConnectionStatus } from '../cloud/contracts';

interface TopNavProps {
  activeMode: AppMode;
  cloudStatus: CloudConnectionStatus;
  onNavigate: (mode: AppMode) => void;
}

const NAV_ITEMS: Array<{ id: AppMode; label: string }> = [
  { id: 'game', label: 'GAME' },
  { id: 'world', label: 'WORLD' },
  { id: 'map', label: 'MAP' },
  { id: 'cloud', label: 'CLOUD' },
  { id: 'docs', label: 'DOCUMENTATION' },
  { id: 'settings', label: 'SETTINGS' },
];

export function TopNav({ activeMode, cloudStatus, onNavigate }: TopNavProps) {
  const cloudLabel =
    cloudStatus.mode === 'firebase' && cloudStatus.projectId
      ? `Firebase · ${cloudStatus.projectId}`
      : 'Guest Mode · Local';

  return (
    <header className="flex items-center justify-between gap-4 px-4 sm:px-6 h-13 border-b border-[#94a3b8]/18 bg-[#0c1117] shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => onNavigate('game')}
          className="font-display font-bold text-xl tracking-[0.06em] text-[#e6edf3] hover:text-[#eab05c] whitespace-nowrap shrink-0 cursor-pointer"
        >
          GAME PORTFOLIO <span className="text-[#eab05c]">107</span>
        </button>
      </div>

      <nav className="flex items-center gap-1 overflow-x-auto" aria-label="Workspace sections">
        {NAV_ITEMS.map((item) => {
          const active = activeMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`px-2.5 sm:px-3 py-1.5 text-[11px] font-mono-tech tracking-[0.08em] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#d99b43] text-[#0b0f13] font-semibold'
                  : 'text-[#9fb0c2] hover:text-[#e6edf3] hover:bg-[#161f28]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <button
        type="button"
        onClick={() => onNavigate('cloud')}
        className="hidden md:flex items-center gap-2 text-[11px] font-mono-tech text-[#b8c7d6] hover:text-[#eab05c] whitespace-nowrap shrink-0 cursor-pointer"
      >
        <span className={cloudStatus.mode === 'firebase' ? 'text-[#4fa87e]' : 'text-[#d99b43]'}>
          {cloudStatus.mode === 'firebase' ? 'CONNECTED' : 'LOCAL'}
        </span>
        <span className="text-[#6f8091]">·</span>
        <span>{cloudLabel}</span>
      </button>
    </header>
  );
}
