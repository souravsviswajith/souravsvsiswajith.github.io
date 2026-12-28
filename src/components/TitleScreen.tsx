import { useEffect } from 'react';
import type { CloudConnectionStatus } from '../cloud/contracts';

interface TitleScreenProps {
  cloudStatus: CloudConnectionStatus;
  onStartGuest: () => void;
  onOpenCloud: () => void;
  onOpenDocs: () => void;
}

export function TitleScreen({
  cloudStatus,
  onStartGuest,
  onOpenCloud,
  onOpenDocs,
}: TitleScreenProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStartGuest();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStartGuest]);

  const cloudSummary =
    cloudStatus.mode === 'firebase' && cloudStatus.projectId
      ? `Firebase connected · ${cloudStatus.projectId}`
      : 'Local guest mode · BYOC Firebase ready';

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none"
      style={{
        background:
          'linear-gradient(90deg, rgba(11,15,19,0.88) 0%, rgba(11,15,19,0.52) 42%, rgba(11,15,19,0.08) 75%, rgba(11,15,19,0.28) 100%)',
      }}
    >
      {/* Top quiet cloud identity line */}
      <div className="flex items-center justify-between px-6 md:px-10 pt-6">
        <span className="font-mono-tech text-[11px] tracking-[0.14em] text-[#9fb0c2] hud-text-shadow">
          SECTOR 65×65 · 4,225 CELLS
        </span>
        <span className="font-mono-tech text-[11px] tracking-[0.06em] text-[#9fb0c2] hud-text-shadow">
          {cloudSummary}
        </span>
      </div>

      {/* Main asymmetric left-third title lockup */}
      <div className="px-6 md:px-12 lg:px-16 max-w-2xl pointer-events-auto">
        {/* Custom bespoke SVG emblem + wordmark */}
        <svg
          viewBox="0 0 540 112"
          className="w-full max-w-[490px] h-auto mb-5"
          role="img"
          aria-label="Game Portfolio 107"
        >
          {/* Tactical reticle emblem mark */}
          <g transform="translate(2, 14)">
            <polygon
              points="36,4 68,22 68,62 36,80 4,62 4,22"
              fill="rgba(15, 21, 27, 0.88)"
              stroke="#d99b43"
              strokeWidth="2.5"
            />
            <polygon
              points="36,15 58,28 58,56 36,69 14,56 14,28"
              fill="none"
              stroke="rgba(230,237,243,0.28)"
              strokeWidth="1.2"
            />
            <path
              d="M36 22 V35 M36 49 V62 M19 42 H29 M43 42 H53"
              stroke="#eab05c"
              strokeWidth="2.2"
              strokeLinecap="square"
            />
            <rect x="33" y="39" width="6" height="6" fill="#eab05c" />
          </g>

          {/* Wordmark */}
          <text
            x="88"
            y="60"
            fill="#e6edf3"
            fontFamily="Barlow Condensed, sans-serif"
            fontWeight="700"
            fontSize="50"
            letterSpacing="2.5"
          >
            GAME PORTFOLIO
          </text>
          <text
            x="442"
            y="60"
            fill="#eab05c"
            fontFamily="Barlow Condensed, sans-serif"
            fontWeight="700"
            fontSize="50"
            letterSpacing="2"
          >
            107
          </text>
          <line x1="88" y1="73" x2="510" y2="73" stroke="rgba(230,237,243,0.24)" strokeWidth="1.5" />
          <text
            x="88"
            y="94"
            fill="#9fb0c2"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="500"
            fontSize="12"
            letterSpacing="2.4"
          >
            BYOC TACTICAL 3D SANDBOX
          </text>
        </svg>

        <p className="text-[15px] leading-relaxed text-[#c6d3df] max-w-[440px] mb-8 hud-text-shadow">
          Browser-playable 3D field sandbox backed by a 65×65 spatial index. Explore in guest mode or connect your own Firebase project to own your saves, identity, and world metadata.
        </p>

        {/* Primary & Secondary Actions (<= 3 menu actions) */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStartGuest}
            className="px-7 py-3 bg-[#d99b43] hover:bg-[#eab05c] text-[#0b0f13] font-semibold text-sm tracking-[0.06em] rounded-sm transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
          >
            {cloudStatus.mode === 'firebase' ? 'Enter Field' : 'Play as Guest'}
          </button>

          <button
            type="button"
            onClick={onOpenCloud}
            className="px-5 py-3 bg-[#121920]/95 hover:bg-[#1a242e] text-[#e6edf3] border border-[#94a3b8]/30 font-medium text-sm rounded-sm transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
          >
            Connect Firebase
          </button>

          <button
            type="button"
            onClick={onOpenDocs}
            className="px-4 py-3 text-[#b8c7d6] hover:text-[#eab05c] text-sm font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
          >
            Documentation
          </button>
        </div>
      </div>

      {/* Bottom flat single-line control hint */}
      <div className="px-6 md:px-10 pb-6 flex items-center justify-between gap-4">
        <p className="font-mono-tech text-[11px] tracking-[0.08em] text-[#9fb0c2] hud-text-shadow">
          WASD Move · Shift Sprint · Space Jump · Drag Look · V Camera · E Interact · F Scan · M Map · Esc Menu
        </p>
        <span className="hidden sm:inline font-mono-tech text-[11px] text-[#7b8fa3] hud-text-shadow">
          Press Enter to start
        </span>
      </div>
    </div>
  );
}
