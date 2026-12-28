import { useState } from 'react';
import { ShieldCheck, Cloud, CloudOff, Activity, RefreshCw, AlertTriangle, Check } from 'lucide-react';
import type {
  CloudConnectionStatus,
  CloudDiagnosticEntry,
  FirebaseWebConfig,
} from '../cloud/contracts';
import { parseFirebaseConfigInput, validateFirebaseConfigObject } from '../cloud/validation';
import { FIRESTORE_RULES_TEMPLATE } from '../cloud/rulesTemplate';

interface CloudPanelProps {
  status: CloudConnectionStatus;
  rememberedConfig: FirebaseWebConfig | null;
  diagnostics: CloudDiagnosticEntry[];
  onConnectFirebase: (config: FirebaseWebConfig) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onSignInAnon: () => Promise<void>;
  onSignInEmail: (email: string, password: string) => Promise<void>;
  onRegisterEmail: (email: string, password: string, displayName: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onRunDiagnostics: () => Promise<void>;
  onSaveNow: () => Promise<void>;
  onLoadFromCloud: () => Promise<void>;
  onOpenDocs: () => void;
}

const SERVICE_STATE_COLOR = {
  available: 'text-[#4fa87e]',
  degraded: 'text-[#d98d3d]',
  unavailable: 'text-[#e05252]',
  unconfigured: 'text-[#7b8fa3]',
};

const SERVICE_STATE_LABEL = {
  available: 'AVAILABLE',
  degraded: 'DEGRADED / PENDING',
  unavailable: 'UNAVAILABLE',
  unconfigured: 'UNCONFIGURED',
};

export function CloudPanel({
  status,
  rememberedConfig,
  diagnostics,
  onConnectFirebase,
  onDisconnect,
  onSignInAnon,
  onSignInEmail,
  onRegisterEmail,
  onSignOut,
  onRunDiagnostics,
  onSaveNow,
  onLoadFromCloud,
  onOpenDocs,
}: CloudPanelProps) {
  const [inputMode, setInputMode] = useState<'paste' | 'fields'>('paste');
  const [rawConfig, setRawConfig] = useState(
    rememberedConfig ? JSON.stringify(rememberedConfig, null, 2) : '',
  );
  const [fields, setFields] = useState({
    apiKey: rememberedConfig?.apiKey ?? '',
    authDomain: rememberedConfig?.authDomain ?? '',
    projectId: rememberedConfig?.projectId ?? '',
    appId: rememberedConfig?.appId ?? '',
    storageBucket: rememberedConfig?.storageBucket ?? '',
    messagingSenderId: rememberedConfig?.messagingSenderId ?? '',
    appCheckSiteKey: rememberedConfig?.appCheckSiteKey ?? '',
  });

  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [validationWarnings, setValidationWarnings] = useState<string[]>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Auth form
  const [authTab, setAuthTab] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [copiedRules, setCopiedRules] = useState(false);

  const runValidation = () => {
    const result =
      inputMode === 'paste'
        ? parseFirebaseConfigInput(rawConfig)
        : validateFirebaseConfigObject(fields);
    setValidationErrors(result.errors);
    setValidationWarnings(result.warnings);
    return result;
  };

  const handleValidateAndConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setActionError(null);
    const result = runValidation();
    if (!result.valid || !result.config) return;

    setBusyAction('connect');
    try {
      await onConnectFirebase(result.config);
      setFeedback(`Initialized Firebase SDK for project "${result.config.projectId}". Sign in below to verify Firestore read/write.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to initialize Firebase.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setActionError(null);
    setBusyAction('auth');
    try {
      if (authTab === 'signin') {
        await onSignInEmail(email, password);
        setFeedback('Authenticated against your Firebase project.');
      } else {
        await onRegisterEmail(email, password, displayName);
        setFeedback('Account created and authenticated in your Firebase project.');
      }
      setPassword('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(FIRESTORE_RULES_TEMPLATE);
      setCopiedRules(true);
      setTimeout(() => setCopiedRules(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="flex-1 overflow-y-auto gp-scroll bg-[#0b0f13] p-4 sm:p-6">
      <div className="max-w-[1200px] mx-auto flex flex-col gap-6">
        {/* Header & Security Notice */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#94a3b8]/16 pb-4">
          <div>
            <h1 className="font-display font-bold text-3xl tracking-[0.04em] text-[#e6edf3]">
              Bring Your Own Cloud (BYOC)
            </h1>
            <p className="text-sm text-[#9fb0c2] mt-1 max-w-2xl">
              Game Portfolio 107 has no shared application database or backend server. Connect your own Firebase Web application to store your identity, settings, and game saves under your own control.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenDocs}
            className="text-xs font-mono-tech text-[#eab05c] hover:underline cursor-pointer"
          >
            Read Security Model & Rules →
          </button>
        </div>

        {/* Live Connection Status Overview */}
        <div className="tactical-panel-solid rounded-sm p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <div className="text-[10px] font-mono-tech tracking-[0.1em] text-[#7b8fa3]">MODE</div>
            <div className="mt-1 flex items-center gap-2 text-sm font-semibold text-[#e6edf3]">
              {status.mode === 'firebase' ? (
                <Cloud size={16} className="text-[#4fa87e]" />
              ) : (
                <CloudOff size={16} className="text-[#d99b43]" />
              )}
              <span>{status.mode === 'firebase' ? 'Firebase BYOC' : 'Guest Mode (Local)'}</span>
            </div>
            <div className="text-[11px] font-mono-tech text-[#7b8fa3] mt-1">
              {status.projectId ? `Project: ${status.projectId}` : 'Browser localStorage'}
            </div>
          </div>

          <div>
            <div className="text-[10px] font-mono-tech tracking-[0.1em] text-[#7b8fa3]">AUTHENTICATION</div>
            <div className="mt-1 text-sm font-semibold text-[#e6edf3] capitalize">
              {status.authState.replace('-', ' ')}
            </div>
            <div className="text-[11px] font-mono-tech text-[#7b8fa3] mt-1 truncate">
              {status.identity ? status.identity.email || status.identity.displayName : 'Not signed in'}
            </div>
          </div>

          <div>
            <div className="text-[10px] font-mono-tech tracking-[0.1em] text-[#7b8fa3]">SERVICES</div>
            <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] font-mono-tech">
              <span className={SERVICE_STATE_COLOR[status.services.auth]}>
                AUTH · {status.services.auth === 'available' ? 'OK' : status.services.auth === 'unconfigured' ? 'OFF' : status.services.auth.slice(0, 4).toUpperCase()}
              </span>
              <span className={SERVICE_STATE_COLOR[status.services.firestore]}>
                DB · {status.services.firestore === 'available' ? 'OK' : status.services.firestore === 'unconfigured' ? 'OFF' : status.services.firestore.slice(0, 4).toUpperCase()}
              </span>
              <span className={SERVICE_STATE_COLOR[status.services.storage]}>
                STG · {status.services.storage === 'available' ? 'OK' : status.services.storage === 'unconfigured' ? 'OFF' : status.services.storage.slice(0, 4).toUpperCase()}
              </span>
              <span className={SERVICE_STATE_COLOR[status.services.appCheck]}>
                CHK · {status.services.appCheck === 'available' ? 'OK' : status.services.appCheck === 'unconfigured' ? 'OFF' : status.services.appCheck.slice(0, 4).toUpperCase()}
              </span>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-2">
            <div className="text-[10px] font-mono-tech tracking-[0.1em] text-[#7b8fa3]">
              LAST SYNC: {status.lastSyncAt ? new Date(status.lastSyncAt).toLocaleTimeString() : 'Never'}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  setBusyAction('diag');
                  setActionError(null);
                  try {
                    await onRunDiagnostics();
                  } catch (e) {
                    setActionError(e instanceof Error ? e.message : 'Diagnostic check failed.');
                  } finally {
                    setBusyAction(null);
                  }
                }}
                disabled={busyAction === 'diag'}
                className="px-3 py-1.5 bg-[#16202a] hover:bg-[#1e2c3a] border border-[#94a3b8]/22 rounded-sm text-[11px] font-mono-tech text-[#e6edf3] flex items-center gap-1.5 cursor-pointer"
              >
                <Activity size={12} className="text-[#eab05c]" />
                {busyAction === 'diag' ? 'Checking…' : 'Diagnostics'}
              </button>

              {status.mode === 'firebase' && (
                <button
                  type="button"
                  onClick={async () => {
                    setBusyAction('disconnect');
                    await onDisconnect();
                    setFeedback('Disconnected from Firebase and returned to Guest Mode.');
                    setBusyAction(null);
                  }}
                  className="px-3 py-1.5 bg-[#291a1a] hover:bg-[#3a2222] border border-[#c95757]/40 rounded-sm text-[11px] font-mono-tech text-[#e6a4a4] cursor-pointer"
                >
                  Disconnect
                </button>
              )}
            </div>
          </div>
        </div>

        {(feedback || actionError || status.lastError) && (
          <div className="flex flex-col gap-2">
            {feedback && (
              <div className="px-4 py-2.5 bg-[#13261d] border border-[#4fa87e]/45 rounded-sm text-xs text-[#9ce0be]">
                {feedback}
              </div>
            )}
            {(actionError || status.lastError) && (
              <div className="px-4 py-2.5 bg-[#2a1717] border border-[#c95757]/50 rounded-sm text-xs text-[#f2b3b3]">
                {actionError || status.lastError}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-6 items-start">
          {/* Left: Connection Form or Active Firebase Controls */}
          <div className="flex flex-col gap-6">
            <div className="tactical-panel-solid rounded-sm p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="font-display font-bold text-xl tracking-[0.04em] text-[#e6edf3]">
                  {status.mode === 'firebase' ? 'Switch / Reconfigure Firebase Project' : 'Connect Your Firebase Project'}
                </h2>
                <div className="flex items-center gap-1 bg-[#0b0f13] p-0.5 rounded-sm border border-[#94a3b8]/16">
                  <button
                    type="button"
                    onClick={() => setInputMode('paste')}
                    className={`px-2.5 py-1 text-[11px] font-mono-tech rounded-[2px] cursor-pointer ${
                      inputMode === 'paste' ? 'bg-[#d99b43] text-[#0b0f13] font-semibold' : 'text-[#9fb0c2]'
                    }`}
                  >
                    Paste Config
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('fields')}
                    className={`px-2.5 py-1 text-[11px] font-mono-tech rounded-[2px] cursor-pointer ${
                      inputMode === 'fields' ? 'bg-[#d99b43] text-[#0b0f13] font-semibold' : 'text-[#9fb0c2]'
                    }`}
                  >
                    Form Fields
                  </button>
                </div>
              </div>

              <div className="mb-4 p-3 bg-[#0b0f13] border border-[#94a3b8]/16 rounded-sm flex items-start gap-2.5 text-xs text-[#9fb0c2]">
                <ShieldCheck size={16} className="text-[#4fa87e] shrink-0 mt-0.5" />
                <span>
                  Only provide your <strong className="text-[#e6edf3]">public Firebase Web App config</strong>. Never paste service-account JSON, Admin SDK credentials, or private keys — the validator explicitly rejects them.
                </span>
              </div>

              <form onSubmit={handleValidateAndConnect} className="flex flex-col gap-4">
                {inputMode === 'paste' ? (
                  <div>
                    <label htmlFor="fb-raw-config" className="block text-[11px] font-mono-tech text-[#9fb0c2] mb-1.5">
                      Firebase Web SDK config (JSON or JS object snippet)
                    </label>
                    <textarea
                      id="fb-raw-config"
                      rows={8}
                      value={rawConfig}
                      onChange={(e) => setRawConfig(e.target.value)}
                      placeholder={`{\n  "apiKey": "AIzaSy...",\n  "authDomain": "my-game-107.firebaseapp.com",\n  "projectId": "my-game-107",\n  "storageBucket": "my-game-107.firebasestorage.app",\n  "messagingSenderId": "1234567890",\n  "appId": "1:1234567890:web:abcdef123456"\n}`}
                      className="w-full p-3 bg-[#0b0f13] border border-[#94a3b8]/22 rounded-sm font-mono-tech text-xs text-[#e6edf3] placeholder-[#4d5e70]"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(
                      [
                        ['apiKey', 'API Key *', 'AIzaSy...'],
                        ['projectId', 'Project ID *', 'my-game-107'],
                        ['authDomain', 'Auth Domain *', 'my-game-107.firebaseapp.com'],
                        ['appId', 'Web App ID *', '1:123:web:abc123'],
                        ['storageBucket', 'Storage Bucket (optional)', 'my-game-107.appspot.com'],
                        ['appCheckSiteKey', 'App Check Site Key (optional)', 'reCAPTCHA v3 key'],
                      ] as const
                    ).map(([key, label, ph]) => (
                      <div key={key}>
                        <label htmlFor={`fb-${key}`} className="block text-[11px] font-mono-tech text-[#9fb0c2] mb-1">
                          {label}
                        </label>
                        <input
                          id={`fb-${key}`}
                          type="text"
                          value={fields[key]}
                          onChange={(e) => setFields((prev) => ({ ...prev, [key]: e.target.value }))}
                          placeholder={ph}
                          className="w-full px-3 py-2 bg-[#0b0f13] border border-[#94a3b8]/22 rounded-sm font-mono-tech text-xs text-[#e6edf3] placeholder-[#4d5e70]"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {validationErrors.length > 0 && (
                  <div
                    role="alert"
                    data-testid="config-validation-errors"
                    className="p-3 bg-[#2a1717] border border-[#c95757]/55 rounded-sm flex flex-col gap-1"
                  >
                    {validationErrors.map((err, i) => (
                      <div key={i} className="text-xs text-[#f2b3b3] flex items-start gap-2">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5 text-[#e05252]" />
                        <span>{err}</span>
                      </div>
                    ))}
                  </div>
                )}

                {validationWarnings.length > 0 && validationErrors.length === 0 && (
                  <div className="p-3 bg-[#261f12] border border-[#d98d3d]/45 rounded-sm flex flex-col gap-1">
                    {validationWarnings.map((w, i) => (
                      <div key={i} className="text-xs text-[#f0cf9e]">{w}</div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={busyAction === 'connect'}
                    className="px-5 py-2.5 bg-[#d99b43] hover:bg-[#eab05c] text-[#0b0f13] font-semibold text-xs tracking-[0.04em] rounded-sm cursor-pointer disabled:opacity-60"
                  >
                    {busyAction === 'connect' ? 'Connecting…' : 'Validate & Connect Firebase'}
                  </button>

                  <button
                    type="button"
                    onClick={runValidation}
                    className="px-4 py-2.5 bg-[#16202a] hover:bg-[#1e2c3a] border border-[#94a3b8]/22 text-xs font-mono-tech text-[#e6edf3] rounded-sm cursor-pointer"
                  >
                    Validate Only
                  </button>

                  {rememberedConfig && status.mode === 'guest' && (
                    <button
                      type="button"
                      onClick={() => onConnectFirebase(rememberedConfig)}
                      className="px-4 py-2.5 bg-[#13261d] hover:bg-[#193326] border border-[#4fa87e]/40 text-xs font-mono-tech text-[#9ce0be] rounded-sm flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw size={12} /> Reconnect ({rememberedConfig.projectId})
                    </button>
                  )}
                </div>
              </form>
            </div>

            {/* Authentication & Cloud Sync (shown when connected to Firebase) */}
            {status.mode === 'firebase' && (
              <div className="tactical-panel-solid rounded-sm p-5">
                <h2 className="font-display font-bold text-xl tracking-[0.04em] text-[#e6edf3] mb-3">
                  Firebase Authentication & Save Sync
                </h2>

                {status.identity ? (
                  <div className="flex flex-col gap-4">
                    <div className="bg-[#0b0f13] border border-[#4fa87e]/35 p-3 rounded-sm flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#e6edf3]">
                          {status.identity.displayName}
                          {status.identity.isAnonymous && ' (Anonymous)'}
                        </div>
                        <div className="text-[11px] font-mono-tech text-[#7b8fa3]">
                          UID: {status.identity.uid}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSignOut()}
                        className="px-3 py-1.5 bg-[#1a242e] hover:bg-[#24313f] border border-[#94a3b8]/22 text-xs font-mono-tech text-[#c6d3df] rounded-sm cursor-pointer"
                      >
                        Sign Out
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          setBusyAction('save');
                          try {
                            await onSaveNow();
                            setFeedback('Saved game state, settings, and world metadata to Firestore.');
                          } catch (e) {
                            setActionError(e instanceof Error ? e.message : 'Save failed.');
                          } finally {
                            setBusyAction(null);
                          }
                        }}
                        className="px-4 py-2 bg-[#d99b43] hover:bg-[#eab05c] text-[#0b0f13] text-xs font-semibold rounded-sm cursor-pointer"
                      >
                        {busyAction === 'save' ? 'Saving…' : 'Push Save to Firestore'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setBusyAction('load');
                          try {
                            await onLoadFromCloud();
                            setFeedback('Loaded latest game state from Firestore.');
                          } catch (e) {
                            setActionError(e instanceof Error ? e.message : 'Load failed.');
                          } finally {
                            setBusyAction(null);
                          }
                        }}
                        className="px-4 py-2 bg-[#16202a] hover:bg-[#1e2c3a] border border-[#94a3b8]/22 text-xs font-mono-tech text-[#e6edf3] rounded-sm cursor-pointer"
                      >
                        {busyAction === 'load' ? 'Loading…' : 'Pull Save from Firestore'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          setBusyAction('anon');
                          setActionError(null);
                          try {
                            await onSignInAnon();
                            setFeedback('Signed in anonymously to your Firebase project.');
                          } catch (e) {
                            setActionError(e instanceof Error ? e.message : 'Anonymous sign-in failed.');
                          } finally {
                            setBusyAction(null);
                          }
                        }}
                        className="px-4 py-2 bg-[#16202a] hover:bg-[#1e2c3a] border border-[#94a3b8]/25 rounded-sm text-xs font-mono-tech text-[#e6edf3] cursor-pointer"
                      >
                        Continue Anonymously
                      </button>
                      <span className="text-[11px] text-[#7b8fa3]">or use Email/Password below</span>
                    </div>

                    <div className="flex gap-1 border-b border-[#94a3b8]/14 pb-2">
                      <button
                        type="button"
                        onClick={() => setAuthTab('signin')}
                        className={`px-3 py-1 text-xs font-mono-tech cursor-pointer ${
                          authTab === 'signin' ? 'text-[#eab05c] border-b border-[#eab05c]' : 'text-[#9fb0c2]'
                        }`}
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuthTab('register')}
                        className={`px-3 py-1 text-xs font-mono-tech cursor-pointer ${
                          authTab === 'register' ? 'text-[#eab05c] border-b border-[#eab05c]' : 'text-[#9fb0c2]'
                        }`}
                      >
                        Register
                      </button>
                    </div>

                    <form onSubmit={handleAuthSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {authTab === 'register' && (
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Callsign / Display Name"
                          aria-label="Display name"
                          className="sm:col-span-2 px-3 py-2 bg-[#0b0f13] border border-[#94a3b8]/22 rounded-sm text-xs text-[#e6edf3]"
                        />
                      )}
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Email address"
                        aria-label="Email address"
                        className="px-3 py-2 bg-[#0b0f13] border border-[#94a3b8]/22 rounded-sm text-xs text-[#e6edf3]"
                      />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password (min 6 chars)"
                        aria-label="Password"
                        className="px-3 py-2 bg-[#0b0f13] border border-[#94a3b8]/22 rounded-sm text-xs text-[#e6edf3]"
                      />
                      <button
                        type="submit"
                        disabled={busyAction === 'auth'}
                        className="sm:col-span-2 py-2 bg-[#d99b43] hover:bg-[#eab05c] text-[#0b0f13] font-semibold text-xs rounded-sm cursor-pointer"
                      >
                        {authTab === 'signin' ? 'Sign In with Email' : 'Create Account'}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Diagnostics + Setup Guide */}
          <div className="flex flex-col gap-5">
            <div className="tactical-panel-solid rounded-sm p-5">
              <h2 className="font-mono-tech text-[11px] tracking-[0.1em] text-[#9fb0c2] mb-3">
                CONNECTION DIAGNOSTICS
              </h2>
              {diagnostics.length === 0 ? (
                <p className="text-xs text-[#7b8fa3]">
                  Click <strong>Diagnostics</strong> above to probe Auth, Firestore, Storage, and App Check status.
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {diagnostics.map((d) => (
                    <div key={d.service} className="bg-[#0b0f13] border border-[#94a3b8]/14 p-3 rounded-sm">
                      <div className="flex items-center justify-between text-[11px] font-mono-tech">
                        <span className="uppercase text-[#e6edf3] font-semibold">{d.service}</span>
                        <span className={SERVICE_STATE_COLOR[d.state]}>
                          {SERVICE_STATE_LABEL[d.state]}
                          {d.latencyMs !== null ? ` · ${d.latencyMs}ms` : ''}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#9fb0c2] mt-1 leading-relaxed">{d.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="tactical-panel-solid rounded-sm p-5">
              <h2 className="font-mono-tech text-[11px] tracking-[0.1em] text-[#9fb0c2] mb-3">
                SETUP GUIDE (OWN FIREBASE PROJECT)
              </h2>
              <ol className="text-xs text-[#c6d3df] space-y-2 list-decimal list-inside leading-relaxed">
                <li>Create a free Spark-plan project at <span className="font-mono-tech text-[#eab05c]">console.firebase.google.com</span>.</li>
                <li>Register a <strong>Web App</strong> and copy the public <span className="font-mono-tech">firebaseConfig</span> object.</li>
                <li>Enable <strong>Authentication</strong> (Anonymous and/or Email/Password).</li>
                <li>Create a <strong>Cloud Firestore</strong> database and apply the owner-scoped rules below.</li>
                <li>Paste your config on the left, validate, sign in, and run Diagnostics.</li>
              </ol>

              <button
                type="button"
                onClick={handleCopyRules}
                className="mt-4 w-full py-2 bg-[#16202a] hover:bg-[#1e2c3a] border border-[#94a3b8]/22 rounded-sm text-xs font-mono-tech text-[#e6edf3] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedRules ? <Check size={13} className="text-[#4fa87e]" /> : <ShieldCheck size={13} className="text-[#eab05c]" />}
                {copiedRules ? 'Copied Firestore Rules' : 'Copy Recommended Firestore Rules'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
