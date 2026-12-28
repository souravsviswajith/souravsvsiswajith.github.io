import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { FIRESTORE_RULES_TEMPLATE, STORAGE_RULES_TEMPLATE } from '../cloud/rulesTemplate';

type DocStatus = 'Implemented' | 'Partial' | 'Planned';

interface DocSection {
  id: string;
  num: string;
  title: string;
  status: DocStatus;
  body: React.ReactNode;
}

function StatusTag({ status }: { status: DocStatus }) {
  const cls =
    status === 'Implemented'
      ? 'text-[#4fa87e]'
      : status === 'Partial'
        ? 'text-[#d98d3d]'
        : 'text-[#6894b0]';
  return (
    <span className={`font-mono-tech text-[11px] tracking-[0.06em] ${cls}`}>
      {status.toUpperCase()}
    </span>
  );
}

function CodeBlock({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="bg-[#080b0e] border border-[#94a3b8]/18 rounded-sm overflow-hidden my-3">
      {label && (
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#94a3b8]/14 bg-[#0f151b]">
          <span className="font-mono-tech text-[10px] text-[#9fb0c2]">{label}</span>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(code);
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              } catch {
                // ignore
              }
            }}
            className="text-[10px] font-mono-tech text-[#eab05c] flex items-center gap-1 cursor-pointer"
          >
            {copied ? <Check size={11} /> : <Copy size={11} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}
      <pre className="p-3 overflow-x-auto gp-scroll font-mono-tech text-[11px] leading-relaxed text-[#c6d3df]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const SECTIONS: DocSection[] = [
  {
    id: 'overview',
    num: '01',
    title: 'System Overview',
    status: 'Implemented',
    body: (
      <div className="space-y-3 text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
        <p>
          <strong>Game Portfolio 107</strong> is a browser-playable 3D tactical sandbox designed to demonstrate game-engine architecture, deterministic spatial indexing, and Bring-Your-Own-Cloud (BYOC) persistence without any centrally operated backend database or paid hosting dependencies.
        </p>
        <p>
          The static application bundle deploys cleanly to GitHub Pages. When a player launches the app, they can immediately enter <strong>Guest Mode</strong> (backed by browser <code className="font-mono-tech text-[#eab05c]">localStorage</code>) or connect their own Firebase Web project for cloud authentication, profile storage, settings sync, and saved world states.
        </p>
      </div>
    ),
  },
  {
    id: 'architecture',
    num: '02',
    title: 'Architecture Diagram',
    status: 'Implemented',
    body: (
      <div className="space-y-4">
        <p className="text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
          The application isolates the real-time Three.js runtime from React reconciliation and isolates Firebase SDK calls behind a provider-independent <code className="font-mono-tech text-[#eab05c]">CloudProvider</code> contract.
        </p>
        <div className="bg-[#080b0e] border border-[#94a3b8]/18 rounded-sm p-4 overflow-x-auto">
          <svg viewBox="0 0 820 290" className="w-full min-w-[640px] h-auto" role="img" aria-label="Layered BYOC architecture diagram">
            {/* Layer 1: UI Shell */}
            <rect x="20" y="18" width="780" height="58" fill="#121a22" stroke="#94a3b8" strokeOpacity="0.3" />
            <text x="36" y="42" fill="#eab05c" fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="600">PRESENTATION SHELL (REACT 19)</text>
            <text x="36" y="61" fill="#c6d3df" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="12">TitleScreen · TacticalHud · WorldMatrixPanel (65×65) · TacticalMapPanel · CloudPanel · DocsPanel · SettingsPanel</text>

            {/* Layer 2: Game Client Runtime & Spatial Index */}
            <rect x="20" y="102" width="376" height="82" fill="#121a22" stroke="#d99b43" strokeOpacity="0.55" />
            <text x="36" y="126" fill="#eab05c" fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="600">GAME CLIENT RUNTIME (THREE.JS)</text>
            <text x="36" y="146" fill="#c6d3df" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="12">Isolated WebGL canvas · 1st/3rd cameras</text>
            <text x="36" y="165" fill="#9fb0c2" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">Composite PBR models · Drone AI · Rover · Web Audio</text>

            <rect x="424" y="102" width="376" height="82" fill="#121a22" stroke="#6894b0" strokeOpacity="0.55" />
            <text x="440" y="126" fill="#6894b0" fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="600">CLOUD ABSTRACTION LAYER (CONTRACT)</text>
            <text x="440" y="146" fill="#c6d3df" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="12">CloudProvider Interface · Config Validator</text>
            <text x="440" y="165" fill="#9fb0c2" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">Auth · Profile · Saves · WorldMeta · Diagnostics</text>

            {/* Arrows */}
            <line x1="208" y1="76" x2="208" y2="102" stroke="#eab05c" strokeWidth="1.5" />
            <line x1="612" y1="76" x2="612" y2="102" stroke="#6894b0" strokeWidth="1.5" />
            <line x1="396" y1="143" x2="424" y2="143" stroke="#94a3b8" strokeOpacity="0.5" strokeWidth="1.5" strokeDasharray="4 3" />

            {/* Layer 3: Providers */}
            <rect x="20" y="210" width="244" height="62" fill="#0f151b" stroke="#94a3b8" strokeOpacity="0.26" />
            <text x="36" y="234" fill="#e6edf3" fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="600">SPATIAL INDEX (65×65)</text>
            <text x="36" y="254" fill="#9fb0c2" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">4,225 cells · Lazy metadata cache</text>

            <rect x="288" y="210" width="244" height="62" fill="#0f151b" stroke="#d99b43" strokeOpacity="0.35" />
            <text x="304" y="234" fill="#d99b43" fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="600">GUEST PROVIDER (LOCAL)</text>
            <text x="304" y="254" fill="#9fb0c2" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">Browser localStorage fallback</text>

            <rect x="556" y="210" width="244" height="62" fill="#0f151b" stroke="#4fa87e" strokeOpacity="0.5" />
            <text x="572" y="234" fill="#4fa87e" fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="600">PLAYER FIREBASE (BYOC)</text>
            <text x="572" y="254" fill="#9fb0c2" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">Auth · Firestore · Optional Storage</text>

            <line x1="142" y1="184" x2="142" y2="210" stroke="#94a3b8" strokeOpacity="0.5" strokeWidth="1.5" />
            <line x1="510" y1="184" x2="410" y2="210" stroke="#d99b43" strokeOpacity="0.6" strokeWidth="1.5" />
            <line x1="678" y1="184" x2="678" y2="210" stroke="#4fa87e" strokeOpacity="0.7" strokeWidth="1.5" />
          </svg>
        </div>
      </div>
    ),
  },
  {
    id: 'runtime',
    num: '03',
    title: 'Game Runtime',
    status: 'Implemented',
    body: (
      <div className="space-y-3 text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
        <p>
          The simulation loop runs inside <code className="font-mono-tech text-[#eab05c]">TacticalSandboxEngine</code> (<code className="font-mono-tech">src/game/engine.ts</code>) mounted to an isolated DOM container outside React re-render boundaries. Frame delta is clamped to <code className="font-mono-tech">0.05s</code> to prevent tunneling on tab switches.
        </p>
        <ul className="list-disc list-inside space-y-1.5 text-[#b8c7d6]">
          <li><strong>Implemented:</strong> Third-person and first-person cameras with exponential damping, WASD + Shift sprint, buffered jumping with coyote time, drivable 4×4 armored recon vehicle, 4 interactive telemetry beacons, sonar pulse scanning, zero-GC pooled particles, 3 autonomous drone policies, procedural Web Audio synthesis.</li>
          <li><strong>Planned:</strong> Combat weapons/projectiles, destructible environmental props, dynamic weather cycle, and skeletal GLTF character imports.</li>
        </ul>
      </div>
    ),
  },
  {
    id: 'spatial',
    num: '04',
    title: 'Spatial Indexing (65 × 65 Matrix)',
    status: 'Implemented',
    body: (
      <div className="space-y-3 text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
        <p>
          <code className="font-mono-tech text-[#eab05c]">src/spatial/matrix.ts</code> defines a stable <strong>65 × 65</strong> addressable coordinate matrix (4,225 cells, indexed <code className="font-mono-tech">0..4224</code>, IDs <code className="font-mono-tech">C00-R00</code> to <code className="font-mono-tech">C64-R64</code>).
        </p>
        <p>
          The matrix serves strictly as a spatial indexing, search, and navigation abstraction — not as the authoritative simulation store for actor physics. Cell metadata (biome, elevation, threat rating, deterministic seed, POIs) is generated lazily and cached on demand, while rendered residency simulates a radius-4 chunk window around the operator.
        </p>
      </div>
    ),
  },
  {
    id: 'byoc-setup',
    num: '05',
    title: 'Firebase BYOC Setup',
    status: 'Implemented',
    body: (
      <div className="space-y-3 text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
        <p>
          Each player creates their own Firebase project (Spark free tier works for personal single-player persistence). Register a Web App in Firebase Console, enable Anonymous or Email/Password Authentication, create a Cloud Firestore database, and paste the public Web SDK config into the <strong>CLOUD</strong> tab.
        </p>
        <p>
          The client initializes an isolated named <code className="font-mono-tech">FirebaseApp</code> instance at runtime. Disconnecting cleanly calls <code className="font-mono-tech">deleteApp()</code> and returns to Guest Mode.
        </p>
      </div>
    ),
  },
  {
    id: 'security',
    num: '06',
    title: 'Security Model',
    status: 'Implemented',
    body: (
      <div className="space-y-3 text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
        <p>
          A Firebase Web SDK config (<code className="font-mono-tech">apiKey</code>, <code className="font-mono-tech">projectId</code>, <code className="font-mono-tech">appId</code>) is <strong>public client configuration, not a security boundary</strong>. Real security must be enforced by Firebase Authentication, owner-scoped Firestore Security Rules, and optional App Check.
        </p>
        <p>
          Our validator (<code className="font-mono-tech">src/cloud/validation.ts</code>) explicitly rejects service-account JSON, Admin SDK tokens, and private keys so privileged credentials are never accepted in the browser.
        </p>
        <CodeBlock label="firestore.rules (recommended owner-scoped template)" code={FIRESTORE_RULES_TEMPLATE} />
        <CodeBlock label="storage.rules (optional asset bucket template)" code={STORAGE_RULES_TEMPLATE} />
      </div>
    ),
  },
  {
    id: 'schema',
    num: '07',
    title: 'Firestore Data Schema',
    status: 'Implemented',
    body: (
      <div className="space-y-3 text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
        <p>
          All documents in a player's Firestore database live strictly under <code className="font-mono-tech text-[#eab05c]">/players/{'{uid}'}</code>. High-frequency simulation updates (60Hz positions/physics) are <strong>never</strong> streamed to Firestore.
        </p>
        <CodeBlock
          label="Document Paths"
          code={`/players/{uid}                     // PlayerProfile (callsign, beacons, sectors)
/players/{uid}/settings/client     // GameSettings (graphics, audio, cameraMode)
/players/{uid}/saves/primary       // SavedGameState (checkpoint, beacons, cells)
/players/{uid}/worlds/peninsula-01 // WorldMetadata (matrixSize=65, seedVersion)
/players/{uid}/sessions/{sessId}   // CloudSessionMeta (single-player record)
/players/{uid}/diagnostics/ping    // Read/write probe document`}
        />
      </div>
    ),
  },
  {
    id: 'adapters',
    num: '08',
    title: 'Cloud Adapter Interfaces',
    status: 'Implemented',
    body: (
      <div className="space-y-3 text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
        <p>
          <code className="font-mono-tech text-[#eab05c]">src/cloud/contracts.ts</code> defines the <code className="font-mono-tech">CloudProvider</code> interface. Current implementations:
        </p>
        <ul className="list-disc list-inside space-y-1 text-[#b8c7d6]">
          <li><code className="font-mono-tech">GuestCloudProvider</code> — Local browser <code className="font-mono-tech">localStorage</code> persistence (zero network required).</li>
          <li><code className="font-mono-tech">FirebaseByocProvider</code> — Dynamic Firebase Web SDK v11+ adapter supporting Auth, Firestore, optional Storage probing, error classification, and clean disconnect.</li>
        </ul>
      </div>
    ),
  },
  {
    id: 'multiplayer',
    num: '09',
    title: 'Multiplayer Architecture',
    status: 'Planned',
    body: (
      <div className="space-y-3 text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
        <p>
          Independent players&apos; Firebase projects cannot securely read or write each other&apos;s databases, and untrusted client-authoritative Firestore state is unsuitable for competitive multiplayer.
        </p>
        <p>
          This initial release intentionally delivers <strong>single-player exploration and BYOC cloud persistence</strong>. Future extensions can layer LAN/WebRTC peer sessions or an optional dedicated authoritative relay server without modifying the game runtime contracts.
        </p>
      </div>
    ),
  },
  {
    id: 'performance',
    num: '10',
    title: 'Performance Strategy',
    status: 'Implemented',
    body: (
      <div className="space-y-3 text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
        <ul className="list-disc list-inside space-y-1.5 text-[#b8c7d6]">
          <li><strong>Implemented:</strong> <code className="font-mono-tech">InstancedMesh</code> foliage and basalt boulders (200+ props in minimal draw calls), zero-GC pre-allocated scratch math helpers &amp; particle ring buffer, procedural <code className="font-mono-tech">CanvasTexture</code> bump/roughness maps (zero external texture 404s), software-WebGL detection with adaptive pixel ratio and <code className="font-mono-tech">afterDraw</code> pacing, zero <code className="font-mono-tech">backdrop-filter</code> over WebGL.</li>
          <li><strong>Planned:</strong> KTX2/Basis compressed textures, true terrain chunk LOD streaming for full continent-scale meshes, and Web Worker noise generation.</li>
        </ul>
      </div>
    ),
  },
  {
    id: 'dev',
    num: '11',
    title: 'Local Development',
    status: 'Implemented',
    body: (
      <div className="space-y-3 text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
        <CodeBlock
          label="Commands"
          code={`npm install
npm run dev                  # Start local Vite dev server
npm run build                # Build static bundle to dist/
npx --yes tsx --test src/spatial/matrix.test.ts
npx --yes tsx --test src/cloud/validation.test.ts
npx --yes tsx --test src/game/terrain.test.ts`}
        />
      </div>
    ),
  },
  {
    id: 'deploy',
    num: '12',
    title: 'GitHub Pages Deployment',
    status: 'Implemented',
    body: (
      <div className="space-y-3 text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
        <p>
          The repository includes <code className="font-mono-tech text-[#eab05c]">.github/workflows/deploy.yml</code>. On push to <code className="font-mono-tech">main</code>, GitHub Actions builds the static bundle with <code className="font-mono-tech">VITE_BASE_PATH=/&lt;repo&gt;/</code> so asset URLs resolve cleanly on project pages, and deploys directly to GitHub Pages with no server credentials.
        </p>
      </div>
    ),
  },
  {
    id: 'troubleshooting',
    num: '13',
    title: 'Troubleshooting',
    status: 'Implemented',
    body: (
      <div className="space-y-3 text-sm text-[#c6d3df] leading-relaxed max-w-[74ch]">
        <ul className="list-disc list-inside space-y-1.5 text-[#b8c7d6]">
          <li><strong>permission-denied on Firestore:</strong> Ensure you signed in first and deployed the owner-scoped rules template in Section 06.</li>
          <li><strong>operation-not-allowed on Auth:</strong> Enable Anonymous or Email/Password sign-in under Firebase Console → Authentication → Sign-in method.</li>
          <li><strong>Security rejection when pasting config:</strong> You pasted a service-account JSON containing <code className="font-mono-tech">private_key</code>. Copy only the public Web SDK object from Project Settings → Your Apps.</li>
          <li><strong>Quota exhausted (resource-exhausted):</strong> Verify Spark/Blaze limits in Firebase Console. Switch to Guest Mode or pause saves to keep exploring locally.</li>
        </ul>
      </div>
    ),
  },
];

export function DocsPanel() {
  const [activeId, setActiveId] = useState(SECTIONS[0].id);
  const current = SECTIONS.find((s) => s.id === activeId) ?? SECTIONS[0];

  return (
    <div className="flex-1 overflow-hidden bg-[#0b0f13] flex flex-col md:flex-row">
      {/* Left sidebar navigation */}
      <aside className="md:w-72 border-b md:border-b-0 md:border-r border-[#94a3b8]/16 bg-[#0d1218] overflow-y-auto gp-scroll shrink-0 p-3">
        <div className="px-2 py-1.5 text-[10px] font-mono-tech tracking-[0.12em] text-[#7b8fa3]">
          ENGINEERING DOCUMENTATION
        </div>
        <div className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible mt-1">
          {SECTIONS.map((s) => {
            const active = s.id === activeId;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveId(s.id)}
                className={`text-left px-3 py-2 rounded-sm flex items-center justify-between gap-2 text-xs transition-colors whitespace-nowrap md:whitespace-normal shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#d99b43]/16 border border-[#d99b43]/45 text-[#e6edf3]'
                    : 'border border-transparent text-[#9fb0c2] hover:text-[#e6edf3] hover:bg-[#141c24]'
                }`}
              >
                <span className="truncate">
                  <span className="font-mono-tech text-[#7b8fa3] mr-2">{s.num}</span>
                  {s.title}
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main doc content */}
      <main className="flex-1 overflow-y-auto gp-scroll p-6 sm:p-10">
        <div className="max-w-4xl">
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <span className="font-mono-tech text-xs text-[#eab05c]">SECTION {current.num}</span>
            <span className="text-[#6f8091]">·</span>
            <StatusTag status={current.status} />
          </div>
          <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-[0.03em] text-[#e6edf3] mb-6">
            {current.title}
          </h1>

          <div>{current.body}</div>

          <div className="mt-10 pt-5 border-t border-[#94a3b8]/14 flex items-center justify-between text-xs font-mono-tech">
            <button
              type="button"
              disabled={SECTIONS.indexOf(current) === 0}
              onClick={() => {
                const idx = SECTIONS.indexOf(current);
                if (idx > 0) setActiveId(SECTIONS[idx - 1].id);
              }}
              className="text-[#9fb0c2] hover:text-[#eab05c] disabled:opacity-30 cursor-pointer"
            >
              ← Previous Section
            </button>
            <button
              type="button"
              disabled={SECTIONS.indexOf(current) === SECTIONS.length - 1}
              onClick={() => {
                const idx = SECTIONS.indexOf(current);
                if (idx < SECTIONS.length - 1) setActiveId(SECTIONS[idx + 1].id);
              }}
              className="text-[#9fb0c2] hover:text-[#eab05c] disabled:opacity-30 cursor-pointer"
            >
              Next Section →
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
