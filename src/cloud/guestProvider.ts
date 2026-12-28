import type { GameSettings, SavedGameState } from '../types/game';
import { MATRIX_SIZE, TOTAL_CELLS } from '../spatial/matrix';
import type {
  CloudConnectionStatus,
  CloudDiagnosticEntry,
  CloudProvider,
  CloudSessionMeta,
  PlayerIdentity,
  PlayerProfile,
  StoredAssetInfo,
  WorldMetadata,
} from './contracts';

const PREFIX = 'gp107.guest.';
const GUEST_UID = 'guest-local-operator';

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors in restricted browsing modes
  }
}

/**
 * Local-first Guest provider backed solely by browser localStorage.
 * Allows immediate exploration without any Firebase project or network calls.
 */
export class GuestCloudProvider implements CloudProvider {
  readonly mode = 'guest' as const;
  readonly providerName = 'Guest Mode (Local Storage)';

  private listeners = new Set<(status: CloudConnectionStatus) => void>();
  private lastSyncAt: string | null = null;

  private readonly identity: PlayerIdentity = {
    uid: GUEST_UID,
    email: null,
    displayName: 'Local Operator',
    isAnonymous: true,
    provider: 'guest',
  };

  getStatus(): CloudConnectionStatus {
    return {
      mode: 'guest',
      connected: true,
      projectId: null,
      authState: 'guest-local',
      identity: this.identity,
      services: {
        auth: 'unconfigured',
        firestore: 'unconfigured',
        storage: 'unconfigured',
        appCheck: 'unconfigured',
      },
      lastSyncAt: this.lastSyncAt,
      lastError: null,
      errorCode: null,
    };
  }

  onStatusChange(listener: (status: CloudConnectionStatus) => void): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const status = this.getStatus();
    this.listeners.forEach((l) => l(status));
  }

  async signInAnonymously(): Promise<PlayerIdentity> {
    this.emit();
    return this.identity;
  }

  async signInWithEmail(): Promise<PlayerIdentity> {
    throw new Error('Email authentication requires connecting your own Firebase project (Cloud → Connect Firebase).');
  }

  async registerWithEmail(): Promise<PlayerIdentity> {
    throw new Error('Account registration requires connecting your own Firebase project (Cloud → Connect Firebase).');
  }

  async signOut(): Promise<void> {
    this.emit();
  }

  async loadProfile(uid: string): Promise<PlayerProfile | null> {
    return readJson<PlayerProfile>(`profile.${uid}`);
  }

  async saveProfile(profile: PlayerProfile): Promise<void> {
    writeJson(`profile.${profile.uid}`, profile);
    this.lastSyncAt = new Date().toISOString();
    this.emit();
  }

  async loadSettings(uid: string): Promise<GameSettings | null> {
    return readJson<GameSettings>(`settings.${uid}`);
  }

  async saveSettings(uid: string, settings: GameSettings): Promise<void> {
    writeJson(`settings.${uid}`, settings);
    this.lastSyncAt = new Date().toISOString();
    this.emit();
  }

  async loadGameState(uid: string, slot = 'primary'): Promise<SavedGameState | null> {
    return readJson<SavedGameState>(`save.${uid}.${slot}`);
  }

  async saveGameState(uid: string, state: SavedGameState, slot = 'primary'): Promise<void> {
    writeJson(`save.${uid}.${slot}`, state);
    this.lastSyncAt = new Date().toISOString();
    this.emit();
  }

  async loadWorldMetadata(uid: string, worldId: string): Promise<WorldMetadata | null> {
    const existing = readJson<WorldMetadata>(`world.${uid}.${worldId}`);
    if (existing) return existing;
    return {
      worldId,
      matrixSize: MATRIX_SIZE,
      totalCells: TOTAL_CELLS,
      seedVersion: 'v1.0',
      lastSectorId: 'C32-R37',
      updatedAt: new Date().toISOString(),
    };
  }

  async saveWorldMetadata(uid: string, meta: WorldMetadata): Promise<void> {
    writeJson(`world.${uid}.${meta.worldId}`, meta);
    this.lastSyncAt = new Date().toISOString();
    this.emit();
  }

  async registerSession(uid: string, worldId: string): Promise<CloudSessionMeta> {
    return {
      sessionId: `local-${Date.now()}`,
      ownerUid: uid,
      worldId,
      startedAt: new Date().toISOString(),
      mode: 'single-player',
    };
  }

  async checkStorageAvailability(): Promise<CloudDiagnosticEntry> {
    return {
      service: 'storage',
      state: 'unconfigured',
      latencyMs: null,
      message: 'Guest Mode uses browser localStorage only. Connect Firebase to enable optional Storage.',
      checkedAt: new Date().toISOString(),
    };
  }

  async listAssets(): Promise<StoredAssetInfo[]> {
    return [];
  }

  async runDiagnostics(): Promise<CloudDiagnosticEntry[]> {
    const now = new Date().toISOString();
    let storageOk = true;
    try {
      const probeKey = PREFIX + 'probe';
      window.localStorage.setItem(probeKey, '1');
      window.localStorage.removeItem(probeKey);
    } catch {
      storageOk = false;
    }

    return [
      {
        service: 'auth',
        state: 'unconfigured',
        latencyMs: null,
        message: 'Local Guest identity active. Connect your own Firebase project for cloud authentication.',
        checkedAt: now,
      },
      {
        service: 'firestore',
        state: storageOk ? 'available' : 'unavailable',
        latencyMs: 0,
        message: storageOk
          ? 'Browser localStorage read/write verified (Guest fallback persistence).'
          : 'Browser localStorage unavailable or blocked by privacy settings.',
        checkedAt: now,
      },
      {
        service: 'storage',
        state: 'unconfigured',
        latencyMs: null,
        message: 'No Firebase Storage bucket configured in Guest Mode.',
        checkedAt: now,
      },
      {
        service: 'appCheck',
        state: 'unconfigured',
        latencyMs: null,
        message: 'App Check applies when connected to a Firebase project.',
        checkedAt: now,
      },
    ];
  }

  async disconnect(): Promise<void> {
    this.emit();
  }
}

export function clearGuestLocalData(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(PREFIX)) keys.push(k);
    }
    keys.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // ignore
  }
}
