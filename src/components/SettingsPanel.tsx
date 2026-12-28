import type { GameSettings, HudSnapshot, QualityPreset } from '../types/game';

interface SettingsPanelProps {
  settings: GameSettings;
  hud: HudSnapshot;
  onChange: (next: GameSettings) => void;
  onResetWorld: () => void;
}

export function SettingsPanel({ settings, hud, onChange, onResetWorld }: SettingsPanelProps) {
  const updateGraphics = <K extends keyof GameSettings['graphics']>(
    key: K,
    value: GameSettings['graphics'][K],
  ) => {
    onChange({ ...settings, graphics: { ...settings.graphics, [key]: value } });
  };

  const updateAudio = <K extends keyof GameSettings['audio']>(
    key: K,
    value: GameSettings['audio'][K],
  ) => {
    onChange({ ...settings, audio: { ...settings.audio, [key]: value } });
  };

  return (
    <div className="flex-1 overflow-y-auto gp-scroll bg-[#0b0f13] p-4 sm:p-6">
      <div className="max-w-3xl mx-auto flex flex-col gap-6">
        <div className="border-b border-[#94a3b8]/16 pb-4">
          <h1 className="font-display font-bold text-3xl tracking-[0.04em] text-[#e6edf3]">
            Settings
          </h1>
          <p className="text-sm text-[#9fb0c2] mt-1">
            Configure rendering quality, camera controls, audio synthesis, and local world state.
          </p>
        </div>

        {/* Graphics */}
        <section className="tactical-panel-solid rounded-sm p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-mono-tech text-[11px] tracking-[0.1em] text-[#eab05c]">
              GRAPHICS & RENDERING
            </h2>
            <span className="font-mono-tech text-[11px] text-[#7b8fa3] tabular-nums">
              {hud.fps} FPS · {hud.isSoftwareGl ? 'Software WebGL' : 'Hardware GPU'}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-[#e6edf3]">Quality Preset</div>
              <div className="text-xs text-[#7b8fa3]">Controls pixel ratio and render scale.</div>
            </div>
            <div className="flex items-center gap-1 bg-[#0b0f13] p-1 rounded-sm border border-[#94a3b8]/16">
              {(['auto', 'high', 'balanced', 'low'] as QualityPreset[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => updateGraphics('quality', q)}
                  className={`px-3 py-1.5 text-[11px] font-mono-tech uppercase rounded-[2px] cursor-pointer ${
                    settings.graphics.quality === q
                      ? 'bg-[#d99b43] text-[#0b0f13] font-semibold'
                      : 'text-[#9fb0c2] hover:text-[#e6edf3]'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="fov-slider" className="text-sm font-medium text-[#e6edf3]">
                Field of View (FOV)
              </label>
              <span className="font-mono-tech text-xs text-[#eab05c] tabular-nums">
                {settings.graphics.fov}°
              </span>
            </div>
            <input
              id="fov-slider"
              type="range"
              min={50}
              max={88}
              value={settings.graphics.fov}
              onChange={(e) => updateGraphics('fov', Number(e.target.value))}
              className="w-full accent-[#d99b43]"
            />
          </div>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-[#e6edf3]">65×65 World Grid Overlay</div>
              <div className="text-xs text-[#7b8fa3]">Render subtle sector boundaries over the terrain.</div>
            </div>
            <input
              type="checkbox"
              checked={settings.graphics.showGridOverlay}
              onChange={(e) => updateGraphics('showGridOverlay', e.target.checked)}
              className="w-4 h-4 accent-[#d99b43]"
            />
          </label>
        </section>

        {/* Camera & Controls */}
        <section className="tactical-panel-solid rounded-sm p-5 space-y-5">
          <h2 className="font-mono-tech text-[11px] tracking-[0.1em] text-[#eab05c]">
            CAMERA & INPUT
          </h2>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-[#e6edf3]">Default Camera Mode</div>
              <div className="text-xs text-[#7b8fa3]">Press V during gameplay to switch instantly.</div>
            </div>
            <div className="flex items-center gap-1 bg-[#0b0f13] p-1 rounded-sm border border-[#94a3b8]/16">
              {(['third', 'first'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChange({ ...settings, cameraMode: m })}
                  className={`px-3 py-1.5 text-[11px] font-mono-tech uppercase rounded-[2px] cursor-pointer ${
                    settings.cameraMode === m
                      ? 'bg-[#d99b43] text-[#0b0f13] font-semibold'
                      : 'text-[#9fb0c2] hover:text-[#e6edf3]'
                  }`}
                >
                  {m === 'third' ? 'Third-Person' : 'First-Person'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="sens-slider" className="text-sm font-medium text-[#e6edf3]">
                Look Sensitivity
              </label>
              <span className="font-mono-tech text-xs text-[#eab05c] tabular-nums">
                {settings.graphics.sensitivity.toFixed(1)}×
              </span>
            </div>
            <input
              id="sens-slider"
              type="range"
              min={0.4}
              max={2.4}
              step={0.1}
              value={settings.graphics.sensitivity}
              onChange={(e) => updateGraphics('sensitivity', Number(e.target.value))}
              className="w-full accent-[#d99b43]"
            />
          </div>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-[#e6edf3]">Invert Vertical Look (Y)</div>
              <div className="text-xs text-[#7b8fa3]">Reverse pitch direction when dragging camera.</div>
            </div>
            <input
              type="checkbox"
              checked={settings.graphics.invertY}
              onChange={(e) => updateGraphics('invertY', e.target.checked)}
              className="w-4 h-4 accent-[#d99b43]"
            />
          </label>
        </section>

        {/* Audio */}
        <section className="tactical-panel-solid rounded-sm p-5 space-y-4">
          <h2 className="font-mono-tech text-[11px] tracking-[0.1em] text-[#eab05c]">
            PROCEDURAL AUDIO
          </h2>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="text-sm font-medium text-[#e6edf3]">Mute All Effects</span>
            <input
              type="checkbox"
              checked={settings.audio.muted}
              onChange={(e) => updateAudio('muted', e.target.checked)}
              className="w-4 h-4 accent-[#d99b43]"
            />
          </label>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="vol-slider" className="text-sm font-medium text-[#e6edf3]">
                Master Volume
              </label>
              <span className="font-mono-tech text-xs text-[#eab05c] tabular-nums">
                {Math.round(settings.audio.volume * 100)}%
              </span>
            </div>
            <input
              id="vol-slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.audio.volume}
              onChange={(e) => updateAudio('volume', Number(e.target.value))}
              className="w-full accent-[#d99b43]"
            />
          </div>
        </section>

        {/* World Data Reset */}
        <section className="tactical-panel-solid rounded-sm p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-[#e6edf3]">Reset Field Progress</div>
            <div className="text-xs text-[#7b8fa3]">
              Returns operator to Forward Ops Plaza and clears discovered sectors and beacons locally.
            </div>
          </div>
          <button
            type="button"
            onClick={onResetWorld}
            className="px-4 py-2 bg-[#291a1a] hover:bg-[#3a2222] border border-[#c95757]/45 text-xs font-mono-tech text-[#f2b3b3] rounded-sm cursor-pointer"
          >
            Reset World State
          </button>
        </section>
      </div>
    </div>
  );
}
