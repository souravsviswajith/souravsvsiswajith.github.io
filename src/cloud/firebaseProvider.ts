import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously as fbSignInAnonymously,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut as fbSignOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import {
  getStorage,
  ref,
  listAll,
  getMetadata,
  type FirebaseStorage,
} from 'firebase/storage';
import type { GameSettings, SavedGameState } from '../types/game';
import type {
  CloudConnectionStatus,
  CloudDiagnosticEntry,
  CloudProvider,
  CloudSessionMeta,
  FirebaseWebConfig,
  PlayerIdentity,
  PlayerProfile,
  ServiceState,
  StoredAssetInfo,
  WorldMetadata,
} from './contracts';
import { classifyCloudError } from './validation';

const SAVED_CONFIG_KEY = 'gp107.byoc.firebaseConfig';

export function saveRememberedFirebaseConfig(config: FirebaseWebConfig): void {
  try {
    // Only public web SDK config — never private keys or credentials.
    window.localStorage.setItem(SAVED_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

export function loadRememberedFirebaseConfig(): FirebaseWebConfig | null {
  try {
    const raw = window.localStorage.getItem(SAVED_CONFIG_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as FirebaseWebConfig;
  } catch {
    return null;
  }
}

export function clearRememberedFirebaseConfig(): void {
  try {
    window.localStorage.removeItem(SAVED_CONFIG_KEY);
  } catch {
    // ignore
  }
}

/**
 * Dynamic BYOC Firebase Provider.
 * Initializes an isolated named FirebaseApp strictly against the player's own Firebase Web config.
 */
export class FirebaseByocProvider implements CloudProvider {
  readonly mode = 'firebase' as const;
  readonly providerName: string;

  private readonly config: FirebaseWebConfig;
  private app: FirebaseApp;
  private auth: Auth;
  private db: Firestore;
  private storage: FirebaseStorage | null = null;
  private listeners = new Set<(status: CloudConnectionStatus) => void>();
  private unsubscribeAuth: (() => void) | null = null;

  private status: CloudConnectionStatus;

  constructor(config: FirebaseWebConfig) {
    this.config = config;
    this.providerName = `Firebase (${config.projectId})`;

    const appName = `byoc-${config.projectId}-${Date.now()}`;
    this.app = initializeApp(
      {
        apiKey: config.apiKey,
        authDomain: config.authDomain,
        projectId: config.projectId,
        storageBucket: config.storageBucket,
        messagingSenderId: config.messagingSenderId,
        appId: config.appId,
        measurementId: config.measurementId,
      },
      appName,
    );

    this.auth = getAuth(this.app);
    this.db = getFirestore(this.app);
    if (config.storageBucket) {
      try {
        this.storage = getStorage(this.app);
      } catch {
        this.storage = null;
      }
    }

    this.status = {
      mode: 'firebase',
      connected: true,
      projectId: config.projectId,
      authState: 'signed-out',
      identity: null,
      services: {
        auth: 'available',
        firestore: 'degraded',
        storage: this.storage ? 'degraded' : 'unconfigured',
        appCheck: config.appCheckSiteKey ? 'degraded' : 'unconfigured',
      },
      lastSyncAt: null,
      lastError: null,
      errorCode: null,
    };

    this.unsubscribeAuth = onAuthStateChanged(
      this.auth,
      (user) => {
        if (user) {
          this.status.identity = this.mapUser(user);
          this.status.authState = user.isAnonymous ? 'anonymous' : 'authenticated';
          this.status.services.auth = 'available';
        } else {
          this.status.identity = null;
          this.status.authState = 'signed-out';
        }
        this.emit();
      },
      (err) => {
        const classified = classifyCloudError(err);
        this.status.services.auth = 'unavailable';
        this.status.lastError = classified.userMessage;
        this.status.errorCode = classified.code;
        this.emit();
      },
    );
  }

  private mapUser(user: User): PlayerIdentity {
    return {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName || (user.isAnonymous ? 'Anonymous Operator' : user.email?.split('@')[0] || 'Operator'),
      isAnonymous: user.isAnonymous,
      provider: 'firebase',
    };
  }

  private emit(): void {
    const snap: CloudConnectionStatus = {
      ...this.status,
      services: { ...this.status.services },
      identity: this.status.identity ? { ...this.status.identity } : null,
    };
    this.listeners.forEach((l) => l(snap));
  }

  private recordError(err: unknown, service?: 'auth' | 'firestore' | 'storage'): never {
    const classified = classifyCloudError(err);
    this.status.lastError = `${classified.userMessage} ${classified.remediation}`;
    this.status.errorCode = classified.code;
    if (service) {
      this.status.services[service] = classified.category === 'quota' ? 'degraded' : 'unavailable';
    }
    this.emit();
    throw new Error(`${classified.userMessage} (${classified.code})`);
  }

  getStatus(): CloudConnectionStatus {
    return {
      ...this.status,
      services: { ...this.status.services },
      identity: this.status.identity ? { ...this.status.identity } : null,
    };
  }

  onStatusChange(listener: (status: CloudConnectionStatus) => void): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.listeners.delete(listener);
    };
  }

  async signInAnonymously(): Promise<PlayerIdentity> {
    try {
      const cred = await fbSignInAnonymously(this.auth);
      this.status.lastError = null;
      this.status.errorCode = null;
      this.status.services.auth = 'available';
      const id = this.mapUser(cred.user);
      this.status.identity = id;
      this.status.authState = 'anonymous';
      this.emit();
      return id;
    } catch (err) {
      return this.recordError(err, 'auth');
    }
  }

  async signInWithEmail(email: string, password: string): Promise<PlayerIdentity> {
    try {
      const cred = await signInWithEmailAndPassword(this.auth, email.trim(), password);
      this.status.lastError = null;
      this.status.errorCode = null;
      this.status.services.auth = 'available';
      const id = this.mapUser(cred.user);
      this.status.identity = id;
      this.status.authState = 'authenticated';
      this.emit();
      return id;
    } catch (err) {
      return this.recordError(err, 'auth');
    }
  }

  async registerWithEmail(email: string, password: string, displayName: string): Promise<PlayerIdentity> {
    try {
      const cred = await createUserWithEmailAndPassword(this.auth, email.trim(), password);
      if (displayName.trim()) {
        await updateProfile(cred.user, { displayName: displayName.trim() });
      }
      this.status.lastError = null;
      this.status.errorCode = null;
      this.status.services.auth = 'available';
      const id = this.mapUser(cred.user);
      id.displayName = displayName.trim() || id.displayName;
      this.status.identity = id;
      this.status.authState = 'authenticated';
      this.emit();
      return id;
    } catch (err) {
      return this.recordError(err, 'auth');
    }
  }

  async signOut(): Promise<void> {
    try {
      await fbSignOut(this.auth);
      this.status.identity = null;
      this.status.authState = 'signed-out';
      this.emit();
    } catch (err) {
      this.recordError(err, 'auth');
    }
  }

  async loadProfile(uid: string): Promise<PlayerProfile | null> {
    try {
      const snap = await getDoc(doc(this.db, 'players', uid));
      this.status.services.firestore = 'available';
      this.status.lastError = null;
      this.emit();
      return snap.exists() ? (snap.data() as PlayerProfile) : null;
    } catch (err) {
      return this.recordError(err, 'firestore');
    }
  }

  async saveProfile(profile: PlayerProfile): Promise<void> {
    try {
      await setDoc(doc(this.db, 'players', profile.uid), profile, { merge: true });
      this.status.services.firestore = 'available';
      this.status.lastSyncAt = new Date().toISOString();
      this.status.lastError = null;
      this.emit();
    } catch (err) {
      this.recordError(err, 'firestore');
    }
  }

  async loadSettings(uid: string): Promise<GameSettings | null> {
    try {
      const snap = await getDoc(doc(this.db, 'players', uid, 'settings', 'client'));
      this.status.services.firestore = 'available';
      return snap.exists() ? (snap.data() as GameSettings) : null;
    } catch (err) {
      return this.recordError(err, 'firestore');
    }
  }

  async saveSettings(uid: string, settings: GameSettings): Promise<void> {
    try {
      await setDoc(doc(this.db, 'players', uid, 'settings', 'client'), settings);
      this.status.services.firestore = 'available';
      this.status.lastSyncAt = new Date().toISOString();
      this.emit();
    } catch (err) {
      this.recordError(err, 'firestore');
    }
  }

  async loadGameState(uid: string, slot = 'primary'): Promise<SavedGameState | null> {
    try {
      const snap = await getDoc(doc(this.db, 'players', uid, 'saves', slot));
      this.status.services.firestore = 'available';
      return snap.exists() ? (snap.data() as SavedGameState) : null;
    } catch (err) {
      return this.recordError(err, 'firestore');
    }
  }

  async saveGameState(uid: string, state: SavedGameState, slot = 'primary'): Promise<void> {
    try {
      await setDoc(doc(this.db, 'players', uid, 'saves', slot), state);
      this.status.services.firestore = 'available';
      this.status.lastSyncAt = new Date().toISOString();
      this.status.lastError = null;
      this.emit();
    } catch (err) {
      this.recordError(err, 'firestore');
    }
  }

  async loadWorldMetadata(uid: string, worldId: string): Promise<WorldMetadata | null> {
    try {
      const snap = await getDoc(doc(this.db, 'players', uid, 'worlds', worldId));
      this.status.services.firestore = 'available';
      return snap.exists() ? (snap.data() as WorldMetadata) : null;
    } catch (err) {
      return this.recordError(err, 'firestore');
    }
  }

  async saveWorldMetadata(uid: string, meta: WorldMetadata): Promise<void> {
    try {
      await setDoc(doc(this.db, 'players', uid, 'worlds', meta.worldId), meta);
      this.status.services.firestore = 'available';
      this.status.lastSyncAt = new Date().toISOString();
      this.emit();
    } catch (err) {
      this.recordError(err, 'firestore');
    }
  }

  async registerSession(uid: string, worldId: string): Promise<CloudSessionMeta> {
    const session: CloudSessionMeta = {
      sessionId: `sess-${Date.now()}`,
      ownerUid: uid,
      worldId,
      startedAt: new Date().toISOString(),
      mode: 'single-player',
    };
    try {
      await setDoc(doc(this.db, 'players', uid, 'sessions', session.sessionId), session);
      return session;
    } catch (err) {
      return this.recordError(err, 'firestore');
    }
  }

  async checkStorageAvailability(): Promise<CloudDiagnosticEntry> {
    const now = new Date().toISOString();
    if (!this.storage || !this.config.storageBucket) {
      return {
        service: 'storage',
        state: 'unconfigured',
        latencyMs: null,
        message: 'No storageBucket configured. Storage is optional for Game Portfolio 107.',
        checkedAt: now,
      };
    }
    const user = this.auth.currentUser;
    if (!user) {
      return {
        service: 'storage',
        state: 'degraded',
        latencyMs: null,
        message: 'Sign in first to probe player-scoped Storage access.',
        checkedAt: now,
      };
    }
    const t0 = performance.now();
    try {
      await listAll(ref(this.storage, `players/${user.uid}`));
      const latencyMs = Math.round(performance.now() - t0);
      this.status.services.storage = 'available';
      this.emit();
      return {
        service: 'storage',
        state: 'available',
        latencyMs,
        message: `Storage bucket "${this.config.storageBucket}" reachable.`,
        checkedAt: now,
      };
    } catch (err) {
      const classified = classifyCloudError(err);
      this.status.services.storage = 'unavailable';
      this.emit();
      return {
        service: 'storage',
        state: 'unavailable',
        latencyMs: Math.round(performance.now() - t0),
        message: `${classified.userMessage} (${classified.code})`,
        checkedAt: now,
      };
    }
  }

  async listAssets(uid: string): Promise<StoredAssetInfo[]> {
    if (!this.storage) return [];
    try {
      const res = await listAll(ref(this.storage, `players/${uid}`));
      const items = await Promise.all(
        res.items.slice(0, 20).map(async (item) => {
          const meta = await getMetadata(item);
          return {
            path: item.fullPath,
            sizeBytes: meta.size,
            updatedAt: meta.updated,
          };
        }),
      );
      return items;
    } catch (err) {
      return this.recordError(err, 'storage');
    }
  }

  async runDiagnostics(): Promise<CloudDiagnosticEntry[]> {
    const entries: CloudDiagnosticEntry[] = [];
    const now = new Date().toISOString();

    // 1. Auth check
    const user = this.auth.currentUser;
    entries.push({
      service: 'auth',
      state: user ? 'available' : 'degraded',
      latencyMs: null,
      message: user
        ? `Authenticated as ${user.isAnonymous ? 'Anonymous' : user.email ?? user.uid} (UID: ${user.uid.slice(0, 8)}...).`
        : 'Firebase Auth initialized. Sign in to run authenticated Firestore & Storage probes.',
      checkedAt: now,
    });

    // 2. Firestore read/write probe
    if (!user) {
      entries.push({
        service: 'firestore',
        state: 'degraded',
        latencyMs: null,
        message: 'Sign in required before probing owner-scoped Firestore rules (/players/{uid}/diagnostics/ping).',
        checkedAt: now,
      });
    } else {
      const t0 = performance.now();
      try {
        const pingRef = doc(this.db, 'players', user.uid, 'diagnostics', 'ping');
        await setDoc(pingRef, { checkedAt: now, client: 'game-portfolio-107' });
        await getDoc(pingRef);
        const latencyMs = Math.round(performance.now() - t0);
        this.status.services.firestore = 'available';
        this.status.lastError = null;
        this.status.errorCode = null;
        entries.push({
          service: 'firestore',
          state: 'available',
          latencyMs,
          message: `Firestore read/write probe succeeded against project "${this.config.projectId}".`,
          checkedAt: now,
        });
      } catch (err) {
        const classified = classifyCloudError(err);
        const state: ServiceState = classified.category === 'quota' ? 'degraded' : 'unavailable';
        this.status.services.firestore = state;
        this.status.lastError = classified.userMessage;
        this.status.errorCode = classified.code;
        entries.push({
          service: 'firestore',
          state,
          latencyMs: Math.round(performance.now() - t0),
          message: `${classified.userMessage} ${classified.remediation}`,
          checkedAt: now,
        });
      }
    }

    // 3. Storage probe
    entries.push(await this.checkStorageAvailability());

    // 4. App Check status
    entries.push({
      service: 'appCheck',
      state: this.config.appCheckSiteKey ? 'degraded' : 'unconfigured',
      latencyMs: null,
      message: this.config.appCheckSiteKey
        ? 'Site key recorded. Enable reCAPTCHA v3/Enterprise enforcement in Firebase Console when deploying publicly.'
        : 'Optional App Check is not configured. Recommended for production deployments.',
      checkedAt: now,
    });

    this.emit();
    return entries;
  }

  async disconnect(): Promise<void> {
    if (this.unsubscribeAuth) {
      this.unsubscribeAuth();
      this.unsubscribeAuth = null;
    }
    try {
      await deleteApp(this.app);
    } catch {
      // ignore if already deleted
    }
    this.status.connected = false;
    this.status.identity = null;
    this.status.authState = 'signed-out';
    this.listeners.clear();
  }
}
