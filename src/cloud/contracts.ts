import type { GameSettings, SavedGameState } from '../types/game';

export type CloudMode = 'guest' | 'firebase';

export type ServiceState = 'available' | 'degraded' | 'unavailable' | 'unconfigured';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
  appCheckSiteKey?: string;
}

export interface PlayerIdentity {
  uid: string;
  email: string | null;
  displayName: string;
  isAnonymous: boolean;
  provider: CloudMode;
}

export interface PlayerProfile {
  uid: string;
  displayName: string;
  callsign: string;
  createdAt: string;
  lastSeenAt: string;
  totalBeaconsActivated: number;
  discoveredSectorCount: number;
  preferredCamera: 'first' | 'third';
}

export interface WorldMetadata {
  worldId: string;
  matrixSize: number;
  totalCells: number;
  seedVersion: string;
  lastSectorId: string;
  updatedAt: string;
}

export interface CloudDiagnosticEntry {
  service: 'auth' | 'firestore' | 'storage' | 'appCheck' | 'session';
  state: ServiceState;
  latencyMs: number | null;
  message: string;
  checkedAt: string;
}

export interface CloudConnectionStatus {
  mode: CloudMode;
  connected: boolean;
  projectId: string | null;
  authState: 'signed-out' | 'anonymous' | 'authenticated' | 'guest-local';
  identity: PlayerIdentity | null;
  services: {
    auth: ServiceState;
    firestore: ServiceState;
    storage: ServiceState;
    appCheck: ServiceState;
  };
  lastSyncAt: string | null;
  lastError: string | null;
  errorCode: string | null;
}

export interface StoredAssetInfo {
  path: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface CloudSessionMeta {
  sessionId: string;
  ownerUid: string;
  worldId: string;
  startedAt: string;
  mode: 'single-player';
}

/**
 * Provider-independent Cloud Abstraction Layer.
 * The game runtime depends ONLY on this interface — never directly on Firebase SDK APIs.
 */
export interface CloudProvider {
  readonly mode: CloudMode;
  readonly providerName: string;

  getStatus(): CloudConnectionStatus;
  onStatusChange(listener: (status: CloudConnectionStatus) => void): () => void;

  // Auth
  signInAnonymously(): Promise<PlayerIdentity>;
  signInWithEmail(email: string, password: string): Promise<PlayerIdentity>;
  registerWithEmail(email: string, password: string, displayName: string): Promise<PlayerIdentity>;
  signOut(): Promise<void>;

  // Profile & Settings
  loadProfile(uid: string): Promise<PlayerProfile | null>;
  saveProfile(profile: PlayerProfile): Promise<void>;
  loadSettings(uid: string): Promise<GameSettings | null>;
  saveSettings(uid: string, settings: GameSettings): Promise<void>;

  // Save/Load Game State
  loadGameState(uid: string, slot?: string): Promise<SavedGameState | null>;
  saveGameState(uid: string, state: SavedGameState, slot?: string): Promise<void>;

  // World Metadata
  loadWorldMetadata(uid: string, worldId: string): Promise<WorldMetadata | null>;
  saveWorldMetadata(uid: string, meta: WorldMetadata): Promise<void>;

  // Session Coordination (Single-player placeholder contract for future LAN/WebRTC)
  registerSession(uid: string, worldId: string): Promise<CloudSessionMeta>;

  // Optional Asset Storage
  checkStorageAvailability(): Promise<CloudDiagnosticEntry>;
  listAssets(uid: string): Promise<StoredAssetInfo[]>;

  // Diagnostics & Lifecycle
  runDiagnostics(): Promise<CloudDiagnosticEntry[]>;
  disconnect(): Promise<void>;
}
