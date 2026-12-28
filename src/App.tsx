import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type AppMode,
  type CameraMode,
  type GameSettings,
  type HudSnapshot,
  type SavedGameState,
  type Waypoint,
} from './types/game';
import type {
  CloudConnectionStatus,
  CloudDiagnosticEntry,
  CloudProvider,
  FirebaseWebConfig,
} from './cloud/contracts';
import { GuestCloudProvider, clearGuestLocalData } from './cloud/guestProvider';
import {
  FirebaseByocProvider,
  loadRememberedFirebaseConfig,
  saveRememberedFirebaseConfig,
} from './cloud/firebaseProvider';
import { TacticalSandboxEngine } from './game/engine';
import { BEACONS, SPAWN_POINT, groundHeightAt } from './game/terrain';
import { MATRIX_SIZE, TOTAL_CELLS, worldToCell } from './spatial/matrix';
import { TitleScreen } from './components/TitleScreen';
import { TacticalHud } from './components/TacticalHud';
import { TopNav } from './components/TopNav';
import { PauseModal } from './components/PauseModal';
import { WorldMatrixPanel } from './components/WorldMatrixPanel';
import { TacticalMapPanel } from './components/TacticalMapPanel';
import { CloudPanel } from './components/CloudPanel';
import { DocsPanel } from './components/DocsPanel';
import { SettingsPanel } from './components/SettingsPanel';

const WORLD_ID = 'peninsula-01';

const INITIAL_CELL = worldToCell(SPAWN_POINT.x, SPAWN_POINT.z);

const INITIAL_HUD: HudSnapshot = {
  player: {
    x: SPAWN_POINT.x,
    y: groundHeightAt(SPAWN_POINT.x, SPAWN_POINT.z),
    z: SPAWN_POINT.z,
    headingDeg: 0,
    speedMps: 0,
    stamina: 100,
    health: 100,
    inVehicle: false,
    grounded: true,
    currentCol: INITIAL_CELL.col,
    currentRow: INITIAL_CELL.row,
    currentCellId: INITIAL_CELL.id,
    elevationM: 145,
  },
  cameraMode: 'third',
  beaconsActivated: [],
  totalBeacons: BEACONS.length,
  discoveredCellCount: 1,
  interactPrompt: null,
  activeWaypoint: null,
  scanCooldownRatio: 0,
  nearbyAlertCount: 0,
  drones: [],
  vehiclePos: { x: 5.4, z: 9.0, headingDeg: 20 },
  fps: 60,
  renderScale: 1,
  isSoftwareGl: false,
  playTimeSec: 0,
  pulseFeedback: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TacticalSandboxEngine | null>(null);
  const cloudRef = useRef<CloudProvider | null>(null);
  const unsubCloudRef = useRef<(() => void) | null>(null);
  const discoveredRef = useRef<Set<string>>(new Set([INITIAL_CELL.id]));

  const [mode, setMode] = useState<AppMode>('title');
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [discoveredVersion, setDiscoveredVersion] = useState(0);
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
  const [webglError, setWebglError] = useState<string | null>(null);

  const [rememberedConfig, setRememberedConfig] = useState<FirebaseWebConfig | null>(() =>
    loadRememberedFirebaseConfig(),
  );
  const [cloudStatus, setCloudStatus] = useState<CloudConnectionStatus>({
    mode: 'guest',
    connected: true,
    projectId: null,
    authState: 'guest-local',
    identity: {
      uid: 'guest-local-operator',
      email: null,
      displayName: 'Local Operator',
      isAnonymous: true,
      provider: 'guest',
    },
    services: {
      auth: 'unconfigured',
      firestore: 'unconfigured',
      storage: 'unconfigured',
      appCheck: 'unconfigured',
    },
    lastSyncAt: null,
    lastError: null,
    errorCode: null,
  });
  const [diagnostics, setDiagnostics] = useState<CloudDiagnosticEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const bindCloudProvider = useCallback((provider: CloudProvider) => {
    if (unsubCloudRef.current) {
      unsubCloudRef.current();
      unsubCloudRef.current = null;
    }
    cloudRef.current = provider;
    unsubCloudRef.current = provider.onStatusChange((st) => {
      setCloudStatus(st);
    });
  }, []);

  // Initialize Guest provider + isolated Three.js engine once
  useEffect(() => {
    const guest = new GuestCloudProvider();
    bindCloudProvider(guest);

    let initialSave: SavedGameState | null = null;
    let initialSettings: GameSettings = DEFAULT_SETTINGS;

    // Synchronously check local guest storage before mounting engine
    const loadAndMount = async () => {
      const uid = guest.getStatus().identity!.uid;
      try {
        const savedS = await guest.loadSettings(uid);
        if (savedS) {
          initialSettings = savedS;
          setSettings(savedS);
        }
        initialSave = await guest.loadGameState(uid);
        if (initialSave?.discoveredCells?.length) {
          discoveredRef.current = new Set(initialSave.discoveredCells);
          setDiscoveredVersion((v) => v + 1);
        }
      } catch {
        // start fresh
      }

      if (!mountRef.current || engineRef.current) return;

      const engine = new TacticalSandboxEngine(
        mountRef.current,
        initialSettings,
        initialSave,
        {
          onHudUpdate: (snap) => setHud(snap),
          onBeaconActivated: () => {
            // Auto-persist when milestone achieved
            const provider = cloudRef.current;
            const id = provider?.getStatus().identity;
            if (provider && id && engineRef.current) {
              const state = engineRef.current.getSavedGameState();
              provider.saveGameState(id.uid, state).catch(() => {});
            }
          },
          onCellDiscovered: (cellId) => {
            discoveredRef.current.add(cellId);
            setDiscoveredVersion((v) => v + 1);
          },
          onPauseRequest: () => {
            setPaused((prev) => !prev);
          },
          onToggleMap: () => {
            setMode((prev) => (prev === 'map' ? 'game' : 'map'));
          },
          onCameraModeChanged: (cam: CameraMode) => {
            setSettings((prev) => ({ ...prev, cameraMode: cam }));
          },
          onWebglError: (msg) => {
            setWebglError(msg || null);
          },
        },
      );
      engineRef.current = engine;

      // Support ?autostart=1 for instant gameplay boot
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        setMode('game');
        setPaused(false);
        engine.setGameState('playing');
      }
    };

    loadAndMount();

    return () => {
      if (unsubCloudRef.current) unsubCloudRef.current();
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, [bindCloudProvider]);

  // Keep engine simulation state and document.body.dataset.state synced
  useEffect(() => {
    const engineState = mode === 'title' ? 'title' : mode === 'game' && !paused ? 'playing' : 'paused';
    document.body.dataset.state = engineState === 'playing' ? 'playing' : engineState === 'title' ? 'title' : 'paused';
    engineRef.current?.setGameState(engineState);
  }, [mode, paused]);

  const handleNavigate = useCallback((next: AppMode) => {
    setMode(next);
    if (next === 'game') {
      setPaused(false);
    }
    setSaveMessage(null);
  }, []);

  const handleStartGame = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setMode('game');
    setPaused(false);
  }, []);

  const handleSaveProgress = useCallback(async () => {
    const engine = engineRef.current;
    const provider = cloudRef.current;
    const identity = provider?.getStatus().identity;
    if (!engine || !provider || !identity) {
      throw new Error('Sign in first to save progress to your Firebase project.');
    }
    setSaving(true);
    setSaveMessage(null);
    try {
      const save = engine.getSavedGameState();
      await provider.saveGameState(identity.uid, save);
      await provider.saveSettings(identity.uid, settings);
      await provider.saveProfile({
        uid: identity.uid,
        displayName: identity.displayName,
        callsign: identity.displayName.toUpperCase().slice(0, 14),
        createdAt: save.updatedAt,
        lastSeenAt: save.updatedAt,
        totalBeaconsActivated: save.activatedBeacons.length,
        discoveredSectorCount: save.discoveredCells.length,
        preferredCamera: save.cameraMode,
      });
      await provider.saveWorldMetadata(identity.uid, {
        worldId: WORLD_ID,
        matrixSize: MATRIX_SIZE,
        totalCells: TOTAL_CELLS,
        seedVersion: 'v1.0',
        lastSectorId: worldToCell(save.playerPos.x, save.playerPos.z).id,
        updatedAt: save.updatedAt,
      });
      setSaveMessage(`Saved to ${provider.providerName} at ${new Date().toLocaleTimeString()}`);
    } finally {
      setSaving(false);
    }
  }, [settings]);

  const handleLoadFromCloud = useCallback(async () => {
    const provider = cloudRef.current;
    const identity = provider?.getStatus().identity;
    if (!provider || !identity || !engineRef.current) {
      throw new Error('Sign in first to load saved state.');
    }
    const save = await provider.loadGameState(identity.uid);
    if (save) {
      engineRef.current.restoreSave(save);
      discoveredRef.current = new Set(save.discoveredCells);
      setDiscoveredVersion((v) => v + 1);
    }
    const remoteSettings = await provider.loadSettings(identity.uid);
    if (remoteSettings) {
      setSettings(remoteSettings);
      engineRef.current.updateSettings(remoteSettings);
    }
  }, []);

  const handleConnectFirebase = useCallback(
    async (config: FirebaseWebConfig) => {
      if (cloudRef.current) {
        await cloudRef.current.disconnect();
      }
      const fb = new FirebaseByocProvider(config);
      saveRememberedFirebaseConfig(config);
      setRememberedConfig(config);
      setDiagnostics([]);
      bindCloudProvider(fb);
    },
    [bindCloudProvider],
  );

  const handleDisconnectFirebase = useCallback(async () => {
    if (cloudRef.current) {
      await cloudRef.current.disconnect();
    }
    const guest = new GuestCloudProvider();
    bindCloudProvider(guest);
    setDiagnostics([]);
  }, [bindCloudProvider]);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    engineRef.current?.updateSettings(next);
    const provider = cloudRef.current;
    const id = provider?.getStatus().identity;
    if (provider && id) {
      provider.saveSettings(id.uid, next).catch(() => {});
    }
  }, []);

  const handleTeleport = useCallback((x: number, z: number, label: string) => {
    engineRef.current?.teleportToWorld(x, z, label);
    setMode('game');
    setPaused(false);
  }, []);

  const handleSetWaypoint = useCallback((wp: Waypoint | null) => {
    engineRef.current?.setWaypoint(wp);
  }, []);

  const handleResetWorld = useCallback(() => {
    clearGuestLocalData();
    discoveredRef.current = new Set([INITIAL_CELL.id]);
    setDiscoveredVersion((v) => v + 1);
    engineRef.current?.resetWorld();
    setMode('game');
    setPaused(false);
  }, []);

  // Re-reference discoveredVersion so WorldMatrixPanel updates cleanly
  void discoveredVersion;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b0f13]">
      {/* Isolated permanent WebGL viewport container — never torn down by React overlay switches */}
      <div
        ref={mountRef}
        className="fixed inset-0 w-full h-full"
        aria-label="3D tactical sandbox viewport"
      />

      {webglError && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-[#2a1717] border border-[#c95757]/60 text-xs font-mono-tech text-[#f2b3b3] rounded-sm">
          {webglError}
        </div>
      )}

      {/* Title Screen over live atmospheric camera tour */}
      {mode === 'title' && (
        <TitleScreen
          cloudStatus={cloudStatus}
          onStartGuest={handleStartGame}
          onOpenCloud={() => handleNavigate('cloud')}
          onOpenDocs={() => handleNavigate('docs')}
        />
      )}

      {/* Active Gameplay Perimeter HUD */}
      {mode === 'game' && (
        <>
          <TacticalHud
            hud={hud}
            cloudStatus={cloudStatus}
            muted={settings.audio.muted}
            onNavigate={handleNavigate}
            onToggleCamera={() => engineRef.current?.toggleCameraMode()}
            onTriggerScan={() => engineRef.current?.triggerSonarPulse()}
            onInteract={() => engineRef.current?.triggerInteract()}
            onToggleMute={() =>
              handleSettingsChange({
                ...settings,
                audio: { ...settings.audio, muted: !settings.audio.muted },
              })
            }
            onPause={() => setPaused(true)}
          />
          {paused && (
            <PauseModal
              hud={hud}
              saving={saving}
              saveMessage={saveMessage}
              onResume={() => setPaused(false)}
              onSave={() => {
                handleSaveProgress().catch((e) =>
                  setSaveMessage(e instanceof Error ? e.message : 'Save failed'),
                );
              }}
              onNavigate={handleNavigate}
              onReturnTitle={() => {
                setPaused(false);
                setMode('title');
              }}
            />
          )}
        </>
      )}

      {/* Secondary Workspaces (World Matrix, Map, Cloud BYOC, Documentation, Settings) */}
      {mode !== 'title' && mode !== 'game' && (
        <div className="fixed inset-0 z-20 flex flex-col bg-[#0b0f13]">
          <TopNav activeMode={mode} cloudStatus={cloudStatus} onNavigate={handleNavigate} />

          {mode === 'world' && (
            <WorldMatrixPanel
              hud={hud}
              discoveredCells={discoveredRef.current}
              onTeleport={handleTeleport}
              onSetWaypoint={(wp) => handleSetWaypoint(wp)}
            />
          )}

          {mode === 'map' && (
            <TacticalMapPanel
              hud={hud}
              onSetWaypoint={handleSetWaypoint}
              onTeleport={handleTeleport}
            />
          )}

          {mode === 'cloud' && (
            <CloudPanel
              status={cloudStatus}
              rememberedConfig={rememberedConfig}
              diagnostics={diagnostics}
              onConnectFirebase={handleConnectFirebase}
              onDisconnect={handleDisconnectFirebase}
              onSignInAnon={async () => {
                if (cloudRef.current) await cloudRef.current.signInAnonymously();
              }}
              onSignInEmail={async (email, password) => {
                if (cloudRef.current) await cloudRef.current.signInWithEmail(email, password);
              }}
              onRegisterEmail={async (email, password, displayName) => {
                if (cloudRef.current) {
                  await cloudRef.current.registerWithEmail(email, password, displayName);
                }
              }}
              onSignOut={async () => {
                if (cloudRef.current) await cloudRef.current.signOut();
              }}
              onRunDiagnostics={async () => {
                if (cloudRef.current) {
                  const res = await cloudRef.current.runDiagnostics();
                  setDiagnostics(res);
                }
              }}
              onSaveNow={handleSaveProgress}
              onLoadFromCloud={handleLoadFromCloud}
              onOpenDocs={() => handleNavigate('docs')}
            />
          )}

          {mode === 'docs' && <DocsPanel />}

          {mode === 'settings' && (
            <SettingsPanel
              settings={settings}
              hud={hud}
              onChange={handleSettingsChange}
              onResetWorld={handleResetWorld}
            />
          )}
        </div>
      )}
    </div>
  );
}
