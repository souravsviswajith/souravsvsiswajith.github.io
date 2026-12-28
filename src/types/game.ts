export type AppMode = 'title' | 'game' | 'world' | 'map' | 'cloud' | 'docs' | 'settings';

export type GameState = 'title' | 'playing' | 'paused';

export type CameraMode = 'third' | 'first';

export type QualityPreset = 'auto' | 'high' | 'balanced' | 'low';

export interface GraphicsSettings {
  quality: QualityPreset;
  dynamicScale: boolean;
  fov: number;
  sensitivity: number;
  invertY: boolean;
  showGridOverlay: boolean;
}

export interface AudioSettings {
  muted: boolean;
  volume: number; // 0..1
}

export interface GameSettings {
  graphics: GraphicsSettings;
  audio: AudioSettings;
  cameraMode: CameraMode;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface BeaconDef {
  id: string;
  code: string;
  name: string;
  x: number;
  z: number;
  sectorCol: number;
  sectorRow: number;
  description: string;
}

export interface DroneSnapshot {
  id: string;
  policy: 'sentinel' | 'orbiter' | 'guard';
  x: number;
  y: number;
  z: number;
  heading: number;
  alerted: boolean;
}

export interface PlayerSnapshot {
  x: number;
  y: number;
  z: number;
  headingDeg: number; // 0 = North (-Z), 90 = East (+X)
  speedMps: number;
  stamina: number; // 0..100
  health: number; // 0..100
  inVehicle: boolean;
  grounded: boolean;
  currentCol: number;
  currentRow: number;
  currentCellId: string;
  elevationM: number;
}

export interface InteractPrompt {
  kind: 'beacon' | 'vehicle';
  id: string;
  label: string;
  sublabel: string;
  key: string;
}

export interface Waypoint {
  col: number;
  row: number;
  x: number;
  z: number;
  label: string;
}

export interface HudSnapshot {
  player: PlayerSnapshot;
  cameraMode: CameraMode;
  beaconsActivated: string[];
  totalBeacons: number;
  discoveredCellCount: number;
  interactPrompt: InteractPrompt | null;
  activeWaypoint: Waypoint | null;
  scanCooldownRatio: number; // 0 ready .. 1 cooling down
  nearbyAlertCount: number;
  drones: DroneSnapshot[];
  vehiclePos: { x: number; z: number; headingDeg: number };
  fps: number;
  renderScale: number;
  isSoftwareGl: boolean;
  playTimeSec: number;
  pulseFeedback: string | null;
}

export interface SavedGameState {
  version: number;
  updatedAt: string;
  playerPos: Vec3;
  headingRad: number;
  cameraMode: CameraMode;
  activatedBeacons: string[];
  discoveredCells: string[];
  activeWaypoint: Waypoint | null;
  playTimeSec: number;
  scansCompleted: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  graphics: {
    quality: 'auto',
    dynamicScale: true,
    fov: 62,
    sensitivity: 1.0,
    invertY: false,
    showGridOverlay: true,
  },
  audio: {
    muted: false,
    volume: 0.65,
  },
  cameraMode: 'third',
};
