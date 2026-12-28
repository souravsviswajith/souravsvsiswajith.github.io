import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  CameraMode,
  DroneSnapshot,
  GameSettings,
  GameState,
  HudSnapshot,
  InteractPrompt,
  SavedGameState,
  Waypoint,
} from '../types/game';
import { CELL_WORLD_SPAN, MATRIX_SIZE, WORLD_HALF_EXTENT, worldToCell } from '../spatial/matrix';
import {
  BEACONS,
  PLAYABLE_RADIUS,
  SPAWN_HEADING_RAD,
  SPAWN_POINT,
  TERRAIN_SIZE,
  WATER_LEVEL,
  groundHeightAt,
  resolveCollisions,
} from './terrain';
import {
  createContactShadowTexture,
  createHelipadTexture,
  createIndustrialPanelTexture,
  createPlazaTexture,
  createTerrainDetailTexture,
} from './textures';
import {
  buildBeaconPylon,
  buildCommsHut,
  buildFobBunker,
  buildOperatorModel,
  buildPatrolDrone,
  buildRadarTower,
  buildReconVehicle,
  type MaterialPalette,
} from './models';
import { TacticalAudio } from './audio';

// Module-scope scratch math helpers (zero GC inside render loop)
const _vec3 = new THREE.Vector3();
const _vec3b = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onBeaconActivated: (beaconId: string, allActivated: string[]) => void;
  onCellDiscovered: (cellId: string, allDiscovered: string[]) => void;
  onPauseRequest: () => void;
  onToggleMap: () => void;
  onCameraModeChanged: (mode: CameraMode) => void;
  onWebglError?: (message: string) => void;
}

interface DroneRuntime {
  id: string;
  policy: 'sentinel' | 'orbiter' | 'guard';
  group: THREE.Group;
  rotors: THREE.Object3D[];
  eyeMat: THREE.MeshStandardMaterial;
  x: number;
  y: number;
  z: number;
  heading: number;
  phase: number;
  orbitCenterX: number;
  orbitCenterZ: number;
  orbitRadius: number;
  baseAlt: number;
  speed: number;
  alerted: boolean;
}

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
}

const PARTICLE_COUNT = 96;

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class TacticalSandboxEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly audio: TacticalAudio;
  private readonly isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private resizeObserver: ResizeObserver;
  private gridOverlayGroup: THREE.Group;
  private sunLight: THREE.DirectionalLight;
  private waterMesh: THREE.Mesh;

  // World actors
  private operator: ReturnType<typeof buildOperatorModel>;
  private vehicle: ReturnType<typeof buildReconVehicle>;
  private radarDish: THREE.Object3D;
  private beaconNodes: Array<{
    def: (typeof BEACONS)[number];
    ringMesh: THREE.Mesh;
    coreMesh: THREE.Mesh;
    beamMesh: THREE.Mesh;
  }> = [];
  private drones: DroneRuntime[] = [];
  private waypointMarker: THREE.Group;
  private sonarRing: THREE.Mesh;
  private particlesMesh: THREE.InstancedMesh;
  private particlePool: ParticleSlot[] = [];
  private particleCursor = 0;

  // Simulation state (authoritative single runtime state)
  private gameState: GameState = 'title';
  private settings: GameSettings;
  private cameraMode: CameraMode = 'third';

  private playerX = SPAWN_POINT.x;
  private playerY = groundHeightAt(SPAWN_POINT.x, SPAWN_POINT.z);
  private playerZ = SPAWN_POINT.z;
  private playerVy = 0;
  private playerGrounded = true;
  private playerHeading = SPAWN_HEADING_RAD; // 0 faces North (-Z)
  private cameraYaw = SPAWN_HEADING_RAD;
  private cameraPitch = 0.08;
  private playerSpeed = 0;
  private stamina = 100;
  private health = 100;
  private stepAccum = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;

  private inVehicle = false;
  private vehicleX = 5.4;
  private vehicleZ = 4.6;
  private vehicleHeading = -0.26;
  private vehicleSpeed = 0;
  private vehicleWheelSpin = 0;

  private activatedBeacons = new Set<string>();
  private discoveredCells = new Set<string>();
  private activeWaypoint: Waypoint | null = null;
  private scanCooldown = 0;
  private sonarTimer = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private pulseFeedback: string | null = null;
  private pulseFeedbackTimer = 0;
  private playTimeSec = 0;
  private scansCompleted = 0;

  // Input state
  private keys = new Set<string>();
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Loop & perf
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private titleElapsed = 0;
  private hudEmitAccum = 0;
  private fpsSamples = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private renderScale = 1.0;

  // Cleanup refs
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundBlur: () => void;
  private boundVisibility: () => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: () => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;
  private boundWheel: (e: WheelEvent) => void;

  private thirdPersonDist = 8.4;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    initialSave: SavedGameState | null,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.settings = initialSettings;
    this.callbacks = callbacks;
    this.cameraMode = initialSettings.cameraMode;
    this.audio = new TacticalAudio();
    this.audio.setMuted(initialSettings.audio.muted);
    this.audio.setVolume(initialSettings.audio.volume);

    this.isSoftwareGl = detectSoftwareGl();

    // Restore saved state if present
    if (initialSave) {
      this.playerX = initialSave.playerPos.x;
      this.playerZ = initialSave.playerPos.z;
      this.playerY = groundHeightAt(this.playerX, this.playerZ);
      this.playerHeading = initialSave.headingRad;
      this.cameraYaw = initialSave.headingRad;
      this.cameraMode = initialSave.cameraMode;
      this.activatedBeacons = new Set(initialSave.activatedBeacons);
      this.discoveredCells = new Set(initialSave.discoveredCells);
      this.activeWaypoint = initialSave.activeWaypoint;
      this.playTimeSec = initialSave.playTimeSec || 0;
      this.scansCompleted = initialSave.scansCompleted || 0;
    }

    // Ensure starting cell is always discovered
    const startCell = worldToCell(this.playerX, this.playerZ);
    this.discoveredCells.add(startCell.id);

    // 1. Renderer setup with software-WebGL guard & ACESFilmicToneMapping
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyQualitySettings();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    this.renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');

    // 2. Scene, horizon-matched atmospheric fog, sky dome, and mandatory RoomEnvironment
    this.scene = new THREE.Scene();
    const horizonHex = 0x5c7084;
    this.scene.background = new THREE.Color(horizonHex);
    this.scene.fog = new THREE.FogExp2(horizonHex, 0.0046);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Sky gradient dome
    this.scene.add(this.createSkyDome());

    // 3. Camera
    this.camera = new THREE.PerspectiveCamera(initialSettings.graphics.fov, width / height, 0.15, 480);

    // 4. Warm/cool 3-point outdoor lighting rig
    const hemi = new THREE.HemisphereLight(0x9fc2e0, 0x454135, 0.92);
    hemi.position.set(0, 80, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffdfb0, 2.25);
    this.sunLight.position.set(62, 58, 44);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 210;
    const d = 72;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0x7ca7cc, 0.65);
    rimLight.position.set(-55, 28, -60);
    this.scene.add(rimLight);

    // 5. Shared PBR material palette
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const concreteTex = createIndustrialPanelTexture(maxAniso, '#454c54');
    const contactTex = createContactShadowTexture();

    const palette: MaterialPalette = {
      hullOlive: new THREE.MeshStandardMaterial({ color: 0x4f5a44, roughness: 0.78, metalness: 0.16 }),
      hullSlate: new THREE.MeshStandardMaterial({ color: 0x3b4752, roughness: 0.68, metalness: 0.25 }),
      armorDark: new THREE.MeshStandardMaterial({ color: 0x222930, roughness: 0.56, metalness: 0.38 }),
      brushedSteel: new THREE.MeshStandardMaterial({ color: 0x8f9aa5, roughness: 0.28, metalness: 0.85 }),
      concrete: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: concreteTex.map,
        bumpMap: concreteTex.bumpMap,
        bumpScale: 0.06,
        roughness: 0.88,
        metalness: 0.06,
      }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x1a1e22, roughness: 0.92, metalness: 0.04 }),
      glassVisor: new THREE.MeshPhysicalMaterial({
        color: 0x192d3d,
        roughness: 0.12,
        metalness: 0.2,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
      }),
      amberEmissive: new THREE.MeshStandardMaterial({
        color: 0xe6a64c,
        emissive: 0xd99b43,
        emissiveIntensity: 1.5,
        roughness: 0.3,
        metalness: 0.2,
      }),
      cyanActive: new THREE.MeshStandardMaterial({
        color: 0x4fa87e,
        emissive: 0x4fa87e,
        emissiveIntensity: 1.6,
        roughness: 0.28,
        metalness: 0.2,
      }),
      beaconIdle: new THREE.MeshStandardMaterial({
        color: 0xeab05c,
        emissive: 0xd99b43,
        emissiveIntensity: 1.4,
        roughness: 0.25,
        metalness: 0.3,
      }),
      alertRed: new THREE.MeshStandardMaterial({
        color: 0xe05252,
        emissive: 0xc94242,
        emissiveIntensity: 1.9,
        roughness: 0.25,
        metalness: 0.1,
      }),
      contactShadow: new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    };

    // 6. Terrain, water, plaza, helipad, and 65×65 grid overlay
    this.buildTerrain(maxAniso);
    this.waterMesh = this.buildWater();
    this.buildGroundPads(maxAniso);
    this.gridOverlayGroup = this.buildGridOverlay();
    this.gridOverlayGroup.visible = initialSettings.graphics.showGridOverlay;
    this.scene.add(this.gridOverlayGroup);

    // 7. Landmarks & composite props
    const radar = buildRadarTower(palette);
    radar.group.position.set(0, groundHeightAt(0, -20), -20);
    this.scene.add(radar.group);
    this.radarDish = radar.dishPivot;

    const bunker = buildFobBunker(palette);
    bunker.position.set(-11.5, groundHeightAt(-11.5, 2.5), 2.5);
    bunker.rotation.y = 0.22;
    this.scene.add(bunker);

    const commsHut = buildCommsHut(palette);
    commsHut.position.set(13.5, groundHeightAt(13.5, -13.5) - 0.35, -13.5);
    commsHut.rotation.y = -0.45;
    this.scene.add(commsHut);

    // 8. Interactive Beacons
    for (const b of BEACONS) {
      const built = buildBeaconPylon(palette);
      built.group.position.set(b.x, groundHeightAt(b.x, b.z), b.z);
      this.scene.add(built.group);
      this.beaconNodes.push({ def: b, ...built });
    }
    this.syncBeaconVisuals();

    // 9. Instanced alpine pines & basalt boulders (natural perimeter & cover)
    this.buildInstancedEnvironment();

    // 10. Drivable Armored Recon Vehicle
    this.vehicle = buildReconVehicle(palette);
    this.vehicle.group.position.set(this.vehicleX, groundHeightAt(this.vehicleX, this.vehicleZ), this.vehicleZ);
    this.vehicle.group.rotation.y = this.vehicleHeading;
    this.scene.add(this.vehicle.group);

    // 11. Tactical Operator
    this.operator = buildOperatorModel(palette);
    this.operator.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.operator.group.rotation.y = this.playerHeading;
    this.scene.add(this.operator.group);

    // 12. Autonomous Patrol Drones (3 distinct policies)
    this.buildDrones(palette);

    // 13. Waypoint marker & sonar pulse ring
    this.waypointMarker = this.buildWaypointMarker();
    this.waypointMarker.visible = false;
    this.scene.add(this.waypointMarker);
    this.syncWaypointMarker();

    const sonarGeo = new THREE.RingGeometry(0.85, 1.0, 48);
    sonarGeo.rotateX(-Math.PI / 2);
    this.sonarRing = new THREE.Mesh(
      sonarGeo,
      new THREE.MeshBasicMaterial({
        color: 0xeab05c,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.sonarRing.visible = false;
    this.scene.add(this.sonarRing);

    // 14. Zero-GC pooled particle buffer
    const pGeo = new THREE.OctahedronGeometry(0.14, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xeab05c });
    this.particlesMesh = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_COUNT);
    this.particlesMesh.frustumCulled = false;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.particlePool.push({ active: false, life: 0, maxLife: 1, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, size: 0 });
      _mat4.makeScale(0, 0, 0);
      this.particlesMesh.setMatrixAt(i, _mat4);
    }
    this.particlesMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particlesMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 15. Event bindings
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundBlur = this.clearInputs.bind(this);
    this.boundVisibility = () => {
      if (document.hidden) this.clearInputs();
    };
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerUp = () => {
      this.draggingLook = false;
    };
    this.boundWheel = this.handleWheel.bind(this);
    this.boundContextLost = (e: Event) => {
      e.preventDefault();
      this.callbacks.onWebglError?.('WebGL rendering context was lost. Attempting recovery…');
    };
    this.boundContextRestored = () => {
      this.callbacks.onWebglError?.('');
    };

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibility);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    dom.addEventListener('wheel', this.boundWheel, { passive: true });
    dom.addEventListener('webglcontextlost', this.boundContextLost);
    dom.addEventListener('webglcontextrestored', this.boundContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Position initial title camera
    this.updateCamera(0, true);
    this.emitHud();

    // Start loop (software-WebGL paced via afterDraw)
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  private createSkyDome(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(400, 28, 18);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x1f3145) },
        midColor: { value: new THREE.Color(0x3a546d) },
        horizonColor: { value: new THREE.Color(0x6d8194) },
        sunDir: { value: new THREE.Vector3(62, 58, 44).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.30, h));
          col = mix(col, topColor, smoothstep(0.24, 0.88, h));
          float sunAmt = max(dot(dir, sunDir), 0.0);
          col += vec3(0.95, 0.68, 0.36) * pow(sunAmt, 24.0) * 0.42;
          col += vec3(1.0, 0.86, 0.62) * pow(sunAmt, 180.0) * 0.85;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    return new THREE.Mesh(geo, mat);
  }

  private buildTerrain(maxAniso: number): void {
    const segs = 112;
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = groundHeightAt(x, z);
      pos.setY(i, y);

      // Elevation & biome vertex color ramp
      const dist = Math.hypot(x, z);
      if (y < -0.8) {
        _color.setHex(0x3a4347); // coastal gravel/sand
      } else if (y < 1.2) {
        _color.setHex(0x565947); // dry shore scrub
      } else if (y < 5.5) {
        _color.setHex(dist < 22 ? 0x4b5149 : 0x3f4e39); // muted alpine sage/olive
      } else if (y < 10.5) {
        _color.setHex(0x4d5446); // highland moss
      } else if (y < 16.5) {
        _color.setHex(0x5e5a50); // granite ridge
      } else {
        _color.setHex(0x7c7f82); // high slate cliff
      }

      // Subtle deterministic variation
      const v = (Math.sin(x * 0.25 + z * 0.19) * 0.04);
      colors[i * 3] = THREE.MathUtils.clamp(_color.r + v, 0, 1);
      colors[i * 3 + 1] = THREE.MathUtils.clamp(_color.g + v, 0, 1);
      colors[i * 3 + 2] = THREE.MathUtils.clamp(_color.b + v, 0, 1);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const { bumpMap, roughnessMap } = createTerrainDetailTexture(maxAniso);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      bumpMap,
      bumpScale: 0.24,
      roughnessMap,
      roughness: 0.94,
      metalness: 0.03,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private buildWater(): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE + 80, TERRAIN_SIZE + 80, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x1e3848,
      roughness: 0.18,
      metalness: 0.25,
      clearcoat: 0.9,
      clearcoatRoughness: 0.14,
      transparent: true,
      opacity: 0.88,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = WATER_LEVEL;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  private buildGroundPads(maxAniso: number): void {
    // Forward Operations Plaza
    const plazaTex = createPlazaTexture(maxAniso);
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: plazaTex,
      roughness: 0.86,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(22, 0.24, 18), plazaMat);
    plaza.position.set(0, groundHeightAt(0, 4) - 0.02, 4);
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // Helipad Alpha
    const heliTex = createHelipadTexture(maxAniso);
    const heliMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: heliTex,
      roughness: 0.84,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const heli = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 8.1, 0.28, 24), heliMat);
    heli.position.set(18, groundHeightAt(18, 12), 12);
    heli.receiveShadow = true;
    this.scene.add(heli);

    // Perimeter beacon guide bollards around plaza
    const bollardGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.95, 8);
    const bollardMat = new THREE.MeshStandardMaterial({ color: 0x252c34, roughness: 0.5, metalness: 0.5 });
    const tipGeo = new THREE.SphereGeometry(0.09, 6, 6);
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xeab05c });
    const corners: [number, number][] = [
      [-10.4, -4.4], [10.4, -4.4], [-10.4, 12.4], [10.4, 12.4],
    ];
    const py = groundHeightAt(0, 4);
    for (const [bx, bz] of corners) {
      const post = new THREE.Mesh(bollardGeo, bollardMat);
      post.position.set(bx, py + 0.48, bz);
      const tip = new THREE.Mesh(tipGeo, tipMat);
      tip.position.set(bx, py + 1.0, bz);
      this.scene.add(post, tip);
    }
  }

  private buildGridOverlay(): THREE.Group {
    const group = new THREE.Group();
    const positions: number[] = [];
    const step = CELL_WORLD_SPAN * 4; // draw crisp major lines every 4 cells (16m) for visual clarity
    const half = WORLD_HALF_EXTENT;
    const minCoord = -half;
    const maxCoord = half;

    const sampleY = (x: number, z: number) => Math.max(WATER_LEVEL + 0.2, groundHeightAt(x, z) + 0.25);

    for (let x = minCoord; x <= maxCoord; x += step) {
      for (let z = minCoord; z < maxCoord; z += step * 0.5) {
        const z2 = Math.min(maxCoord, z + step * 0.5);
        if (Math.hypot(x, z) > PLAYABLE_RADIUS + 18 && Math.hypot(x, z2) > PLAYABLE_RADIUS + 18) continue;
        positions.push(x, sampleY(x, z), z, x, sampleY(x, z2), z2);
      }
    }
    for (let z = minCoord; z <= maxCoord; z += step) {
      for (let x = minCoord; x < maxCoord; x += step * 0.5) {
        const x2 = Math.min(maxCoord, x + step * 0.5);
        if (Math.hypot(x, z) > PLAYABLE_RADIUS + 18 && Math.hypot(x2, z) > PLAYABLE_RADIUS + 18) continue;
        positions.push(x, sampleY(x, z), z, x2, sampleY(x2, z), z);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xd99b43,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    group.add(new THREE.LineSegments(geo, mat));
    return group;
  }

  private buildInstancedEnvironment(): void {
    const rng = seededRng(10707);

    // Conifer Pine Trees (multi-layer instanced: trunk + lower crown + upper crown)
    const treePositions: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number }> = [];
    for (let attempt = 0; attempt < 550 && treePositions.length < 130; attempt++) {
      const ang = rng() * Math.PI * 2;
      const r = 24 + Math.sqrt(rng()) * 90;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const y = groundHeightAt(x, z);
      if (y < 0.8 || y > 13.5) continue;
      // Keep clear of spawn sightline toward Radar Command Tower
      if (Math.abs(x) < 9.5 && z > -26 && z < 30) continue;
      // Keep clear of helipad & FOB plaza
      if (Math.hypot(x - 18, z - 12) < 12) continue;
      if (Math.hypot(x - 0, z - 4) < 17) continue;
      // Keep clear of beacons
      let tooClose = false;
      for (const b of BEACONS) {
        if (Math.hypot(x - b.x, z - b.z) < 6.5) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      treePositions.push({
        x,
        y,
        z,
        s: 0.78 + rng() * 0.48,
        rot: rng() * Math.PI * 2,
        tint: rng(),
      });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.2, 6);
    trunkGeo.translate(0, 1.1, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x453528, roughness: 0.94, metalness: 0.02 });

    const tier1Geo = new THREE.ConeGeometry(2.1, 3.8, 7);
    tier1Geo.translate(0, 3.3, 0);
    const tier2Geo = new THREE.ConeGeometry(1.45, 3.2, 7);
    tier2Geo.translate(0, 5.1, 0);
    const needleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.04 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const tier1 = new THREE.InstancedMesh(tier1Geo, needleMat, treePositions.length);
    const tier2 = new THREE.InstancedMesh(tier2Geo, needleMat, treePositions.length);
    trunks.castShadow = !this.isSoftwareGl;
    tier1.castShadow = !this.isSoftwareGl;
    tier2.castShadow = !this.isSoftwareGl;
    trunks.receiveShadow = true;
    tier1.receiveShadow = true;

    treePositions.forEach((t, i) => {
      _euler.set(0, t.rot, 0);
      _quat.setFromEuler(_euler);
      _scale.set(t.s, t.s, t.s);
      _vec3.set(t.x, t.y - 0.12, t.z);
      _mat4.compose(_vec3, _quat, _scale);
      trunks.setMatrixAt(i, _mat4);
      tier1.setMatrixAt(i, _mat4);
      tier2.setMatrixAt(i, _mat4);

      _color.setHex(t.tint > 0.66 ? 0x243b2c : t.tint > 0.33 ? 0x1e3326 : 0x294430);
      tier1.setColorAt(i, _color);
      _color.setHex(t.tint > 0.5 ? 0x2d4a36 : 0x243d2c);
      tier2.setColorAt(i, _color);
    });
    trunks.instanceMatrix.needsUpdate = true;
    tier1.instanceMatrix.needsUpdate = true;
    tier2.instanceMatrix.needsUpdate = true;
    if (tier1.instanceColor) tier1.instanceColor.needsUpdate = true;
    if (tier2.instanceColor) tier2.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    tier1.computeBoundingSphere();
    tier2.computeBoundingSphere();
    this.scene.add(trunks, tier1, tier2);

    // Basalt Boulders (instanced faceted rocks)
    const rockCount = 68;
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.05 });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    rocks.castShadow = !this.isSoftwareGl;
    rocks.receiveShadow = true;

    let placed = 0;
    for (let attempt = 0; attempt < 300 && placed < rockCount; attempt++) {
      const ang = rng() * Math.PI * 2;
      const r = 18 + rng() * 96;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (Math.hypot(x - 18, z - 12) < 11 || Math.hypot(x, z - 4) < 16) continue;
      if (Math.abs(x) < 7 && z > -24 && z < 26) continue;
      const y = groundHeightAt(x, z);
      const sx = 1.0 + rng() * 2.4;
      const sy = 0.65 + rng() * 1.4;
      const sz = 1.0 + rng() * 2.2;
      _euler.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
      _quat.setFromEuler(_euler);
      _scale.set(sx, sy, sz);
      _vec3.set(x, y + sy * 0.25, z);
      _mat4.compose(_vec3, _quat, _scale);
      rocks.setMatrixAt(placed, _mat4);
      const shade = 0.09 + rng() * 0.08;
      _color.setRGB(shade * 1.03, shade, shade * 0.96);
      rocks.setColorAt(placed, _color);
      placed++;
    }
    rocks.count = placed;
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    this.scene.add(rocks);
  }

  private buildDrones(palette: MaterialPalette): void {
    const specs: Array<{
      id: string;
      policy: DroneRuntime['policy'];
      cx: number;
      cz: number;
      radius: number;
      alt: number;
      speed: number;
      color: number;
      phase: number;
    }> = [
      { id: 'DRN-01', policy: 'orbiter', cx: 0, cz: -20, radius: 19, alt: 16, speed: 0.36, color: 0xeab05c, phase: 0 },
      { id: 'DRN-02', policy: 'sentinel', cx: -24, cz: -26, radius: 22, alt: 12, speed: 0.28, color: 0x6894b0, phase: 1.8 },
      { id: 'DRN-03', policy: 'guard', cx: 34, cz: -24, radius: 14, alt: 11, speed: 0.45, color: 0xd98d3d, phase: 3.1 },
      { id: 'DRN-04', policy: 'sentinel', cx: 12, cz: 26, radius: 24, alt: 13, speed: 0.24, color: 0x6894b0, phase: 4.5 },
    ];

    for (const s of specs) {
      const built = buildPatrolDrone(palette, s.color);
      const x = s.cx + Math.cos(s.phase) * s.radius;
      const z = s.cz + Math.sin(s.phase) * s.radius;
      const y = groundHeightAt(x, z) + s.alt;
      built.group.position.set(x, y, z);
      this.scene.add(built.group);
      this.drones.push({
        id: s.id,
        policy: s.policy,
        group: built.group,
        rotors: built.rotors,
        eyeMat: built.eyeMat,
        x,
        y,
        z,
        heading: 0,
        phase: s.phase,
        orbitCenterX: s.cx,
        orbitCenterZ: s.cz,
        orbitRadius: s.radius,
        baseAlt: s.alt,
        speed: s.speed,
        alerted: false,
      });
    }
  }

  private buildWaypointMarker(): THREE.Group {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.6, 0.1, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0x4fa87e, transparent: true, opacity: 0.8 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.25;
    g.add(ring);

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.35, 38, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x4fa87e, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    );
    beam.position.y = 19;
    g.add(beam);
    return g;
  }

  private syncBeaconVisuals(): void {
    for (const node of this.beaconNodes) {
      const active = this.activatedBeacons.has(node.def.id);
      const color = active ? 0x4fa87e : 0xeab05c;
      const emissive = active ? 0x3a8c67 : 0xd99b43;
      const rMat = node.ringMesh.material as THREE.MeshStandardMaterial;
      const cMat = node.coreMesh.material as THREE.MeshStandardMaterial;
      const bMat = node.beamMesh.material as THREE.MeshBasicMaterial;
      rMat.color.setHex(color);
      rMat.emissive.setHex(emissive);
      cMat.color.setHex(color);
      cMat.emissive.setHex(emissive);
      bMat.color.setHex(color);
      bMat.opacity = active ? 0.28 : 0.14;
    }
  }

  private syncWaypointMarker(): void {
    if (!this.activeWaypoint) {
      this.waypointMarker.visible = false;
      return;
    }
    const { x, z } = this.activeWaypoint;
    this.waypointMarker.position.set(x, groundHeightAt(x, z), z);
    this.waypointMarker.visible = true;
  }

  private spawnParticles(x: number, y: number, z: number, count: number, speed = 5.5): void {
    for (let i = 0; i < count; i++) {
      const slot = this.particlePool[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_COUNT;
      const ang = Math.random() * Math.PI * 2;
      const up = 1.5 + Math.random() * 4.5;
      const spd = speed * (0.4 + Math.random() * 0.8);
      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.45 + Math.random() * 0.45;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = Math.cos(ang) * spd;
      slot.vy = up;
      slot.vz = Math.sin(ang) * spd;
      slot.size = 0.7 + Math.random() * 0.9;
    }
  }

  // --- Public API called by React shell ---

  public setGameState(state: GameState): void {
    this.gameState = state;
    if (state !== 'playing') {
      this.clearInputs();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }
    this.emitHud();
  }

  public updateSettings(next: GameSettings): void {
    this.settings = next;
    this.audio.setMuted(next.audio.muted);
    this.audio.setVolume(next.audio.volume);
    this.gridOverlayGroup.visible = next.graphics.showGridOverlay;
    this.camera.fov = next.graphics.fov;
    this.camera.updateProjectionMatrix();
    this.applyQualitySettings();
    if (next.cameraMode !== this.cameraMode) {
      this.setCameraMode(next.cameraMode);
    }
  }

  private applyQualitySettings(): void {
    const q = this.settings.graphics.quality;
    let scale = 1.0;
    if (this.isSoftwareGl || q === 'low') {
      scale = 0.85;
      this.renderer.setPixelRatio(1);
    } else if (q === 'balanced') {
      scale = 1.0;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    } else {
      scale = 1.0;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    }
    this.renderScale = scale;
  }

  public setCameraMode(mode: CameraMode): void {
    if (this.cameraMode === mode) return;
    this.cameraMode = mode;
    this.audio.playCameraToggle();
    this.operator.group.visible = mode === 'third' && !this.inVehicle;
    this.callbacks.onCameraModeChanged(mode);
    this.emitHud();
  }

  public toggleCameraMode(): void {
    this.setCameraMode(this.cameraMode === 'third' ? 'first' : 'third');
  }

  public triggerSonarPulse(): void {
    if (this.scanCooldown > 0) return;
    this.scanCooldown = 3.0;
    this.sonarTimer = 1.35;
    this.scansCompleted++;
    this.trauma = Math.min(1, this.trauma + 0.28);
    this.audio.playSonarPulse();
    this.sonarRing.position.set(this.playerX, this.playerY + 0.35, this.playerZ);
    this.sonarRing.visible = true;
    this.spawnParticles(this.playerX, this.playerY + 1.0, this.playerZ, 18, 4.5);

    const cell = worldToCell(this.playerX, this.playerZ);
    const nearbyBeacons = BEACONS.filter((b) => Math.hypot(b.x - this.playerX, b.z - this.playerZ) < 55).length;
    this.pulseFeedback = `Sector ${cell.id} scanned · ${nearbyBeacons} signal node${nearbyBeacons === 1 ? '' : 's'} within 55m`;
    this.pulseFeedbackTimer = 3.2;
    this.emitHud();
  }

  public triggerInteract(): void {
    const prompt = this.computeInteractPrompt();
    if (!prompt) return;

    if (prompt.kind === 'beacon') {
      if (!this.activatedBeacons.has(prompt.id)) {
        this.activatedBeacons.add(prompt.id);
        this.hitstopTimer = 0.05;
        this.trauma = Math.min(1, this.trauma + 0.42);
        this.audio.playBeaconActivated();
        this.syncBeaconVisuals();
        const b = BEACONS.find((n) => n.id === prompt.id);
        if (b) {
          this.spawnParticles(b.x, groundHeightAt(b.x, b.z) + 3.0, b.z, 26, 7.5);
        }
        this.pulseFeedback = `${prompt.label} online (${this.activatedBeacons.size}/${BEACONS.length})`;
        this.pulseFeedbackTimer = 3.6;
        this.callbacks.onBeaconActivated(prompt.id, Array.from(this.activatedBeacons));
        this.emitHud();
      }
    } else if (prompt.kind === 'vehicle') {
      this.inVehicle = !this.inVehicle;
      this.audio.playVehicleToggle(this.inVehicle);
      if (this.inVehicle) {
        this.playerX = this.vehicleX;
        this.playerZ = this.vehicleZ;
        this.playerHeading = this.vehicleHeading;
        this.cameraYaw = this.vehicleHeading;
        this.operator.group.visible = false;
      } else {
        // Disembark to driver's left side
        const exitX = this.vehicleX - Math.cos(this.vehicleHeading) * 2.4;
        const exitZ = this.vehicleZ + Math.sin(this.vehicleHeading) * 2.4;
        const resolved = resolveCollisions(exitX, exitZ, 0.5);
        this.playerX = resolved.x;
        this.playerZ = resolved.z;
        this.playerY = groundHeightAt(this.playerX, this.playerZ);
        this.operator.group.visible = this.cameraMode === 'third';
        this.vehicleSpeed = 0;
      }
      this.emitHud();
    }
  }

  public teleportToWorld(x: number, z: number, label?: string): void {
    const resolved = resolveCollisions(x, z, 0.6);
    this.inVehicle = false;
    this.playerX = resolved.x;
    this.playerZ = resolved.z;
    this.playerY = groundHeightAt(resolved.x, resolved.z);
    this.playerVy = 0;
    this.operator.group.visible = this.cameraMode === 'third';
    const cell = worldToCell(this.playerX, this.playerZ);
    if (!this.discoveredCells.has(cell.id)) {
      this.discoveredCells.add(cell.id);
      this.callbacks.onCellDiscovered(cell.id, Array.from(this.discoveredCells));
    }
    this.pulseFeedback = label ? `Relocated to ${label} (${cell.id})` : `Relocated to sector ${cell.id}`;
    this.pulseFeedbackTimer = 3.0;
    this.spawnParticles(this.playerX, this.playerY + 0.8, this.playerZ, 16, 4.0);
    this.audio.playCameraToggle();
    this.updateCamera(0, true);
    this.emitHud();
  }

  public setWaypoint(wp: Waypoint | null): void {
    this.activeWaypoint = wp;
    this.syncWaypointMarker();
    if (wp) {
      this.pulseFeedback = `Waypoint set: ${wp.label}`;
      this.pulseFeedbackTimer = 2.6;
      this.audio.playClick();
    }
    this.emitHud();
  }

  public getSavedGameState(): SavedGameState {
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      playerPos: {
        x: Number(this.playerX.toFixed(2)),
        y: Number(this.playerY.toFixed(2)),
        z: Number(this.playerZ.toFixed(2)),
      },
      headingRad: Number(this.playerHeading.toFixed(4)),
      cameraMode: this.cameraMode,
      activatedBeacons: Array.from(this.activatedBeacons),
      discoveredCells: Array.from(this.discoveredCells),
      activeWaypoint: this.activeWaypoint,
      playTimeSec: Math.round(this.playTimeSec),
      scansCompleted: this.scansCompleted,
    };
  }

  public restoreSave(save: SavedGameState): void {
    this.inVehicle = false;
    this.playerX = save.playerPos.x;
    this.playerZ = save.playerPos.z;
    this.playerY = groundHeightAt(this.playerX, this.playerZ);
    this.playerHeading = save.headingRad;
    this.cameraYaw = save.headingRad;
    this.cameraMode = save.cameraMode;
    this.activatedBeacons = new Set(save.activatedBeacons);
    this.discoveredCells = new Set(save.discoveredCells);
    this.activeWaypoint = save.activeWaypoint;
    this.playTimeSec = save.playTimeSec || 0;
    this.scansCompleted = save.scansCompleted || 0;
    this.operator.group.visible = this.cameraMode === 'third';
    this.syncBeaconVisuals();
    this.syncWaypointMarker();
    this.emitHud();
  }

  public resetWorld(): void {
    this.inVehicle = false;
    this.playerX = SPAWN_POINT.x;
    this.playerZ = SPAWN_POINT.z;
    this.playerY = groundHeightAt(SPAWN_POINT.x, SPAWN_POINT.z);
    this.playerHeading = SPAWN_HEADING_RAD;
    this.cameraYaw = SPAWN_HEADING_RAD;
    this.cameraPitch = 0.08;
    this.vehicleX = 5.4;
    this.vehicleZ = 4.6;
    this.vehicleHeading = -0.26;
    this.vehicleSpeed = 0;
    this.vehicle.group.position.set(this.vehicleX, groundHeightAt(this.vehicleX, this.vehicleZ), this.vehicleZ);
    this.vehicle.group.rotation.y = this.vehicleHeading;
    this.activatedBeacons.clear();
    this.discoveredCells.clear();
    this.discoveredCells.add(worldToCell(this.playerX, this.playerZ).id);
    this.activeWaypoint = null;
    this.playTimeSec = 0;
    this.scansCompleted = 0;
    this.operator.group.visible = this.cameraMode === 'third';
    this.syncBeaconVisuals();
    this.syncWaypointMarker();
    this.emitHud();
  }

  // --- Input handlers ---

  private clearInputs(): void {
    this.keys.clear();
    this.draggingLook = false;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const code = e.code;

    if (this.gameState === 'playing') {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (code === 'KeyV') {
          this.toggleCameraMode();
          return;
        }
        if (code === 'KeyE') {
          this.triggerInteract();
          return;
        }
        if (code === 'KeyF') {
          this.triggerSonarPulse();
          return;
        }
        if (code === 'KeyM') {
          this.callbacks.onToggleMap();
          return;
        }
        if (code === 'Space' && !this.inVehicle) {
          this.jumpBufferTimer = 0.12;
        }
        if (code === 'Escape' || code === 'KeyP') {
          this.callbacks.onPauseRequest();
          return;
        }
      }
      this.keys.add(code);
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.gameState !== 'playing') return;
    if (e.button === 0 || e.button === 2) {
      this.draggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.gameState !== 'playing') return;
    if (!this.draggingLook && document.pointerLockElement !== this.renderer.domElement) return;
    const dx = document.pointerLockElement === this.renderer.domElement ? e.movementX : e.clientX - this.lastPointerX;
    const dy = document.pointerLockElement === this.renderer.domElement ? e.movementY : e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    const sens = 0.0042 * this.settings.graphics.sensitivity;
    const inv = this.settings.graphics.invertY ? -1 : 1;
    this.cameraYaw -= dx * sens;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + dy * sens * inv, -0.58, 1.05);
  }

  private handleWheel(e: WheelEvent): void {
    if (this.gameState !== 'playing' || this.cameraMode !== 'third') return;
    this.thirdPersonDist = THREE.MathUtils.clamp(this.thirdPersonDist + e.deltaY * 0.006, 4.2, 13.5);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  // --- Core Simulation Loop ---

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick(): void {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    // FPS tracking
    this.fpsSamples++;
    this.fpsAccum += rawDt;
    if (this.fpsAccum >= 0.8) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsAccum);
      this.fpsSamples = 0;
      this.fpsAccum = 0;
    }

    // Real-time visual ambience (always ticks gently)
    this.radarDish.rotation.y += dt * 0.65;
    this.waterMesh.position.y = WATER_LEVEL + Math.sin(now * 0.0012) * 0.09;

    if (this.sonarTimer > 0) {
      this.sonarTimer = Math.max(0, this.sonarTimer - dt);
      const progress = 1 - this.sonarTimer / 1.35;
      const radius = 1.5 + progress * 56;
      this.sonarRing.scale.set(radius, radius, 1);
      (this.sonarRing.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.55;
      if (this.sonarTimer === 0) this.sonarRing.visible = false;
    }

    if (this.pulseFeedbackTimer > 0) {
      this.pulseFeedbackTimer = Math.max(0, this.pulseFeedbackTimer - dt);
      if (this.pulseFeedbackTimer === 0) this.pulseFeedback = null;
    }

    if (this.scanCooldown > 0) {
      this.scanCooldown = Math.max(0, this.scanCooldown - dt);
    }

    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 1.4);
    }

    this.updateParticles(dt);

    // Beacon halo rotation
    for (let i = 0; i < this.beaconNodes.length; i++) {
      const node = this.beaconNodes[i];
      node.ringMesh.rotation.z += dt * (this.activatedBeacons.has(node.def.id) ? 1.8 : 0.7);
      node.coreMesh.rotation.y += dt * 1.2;
      node.coreMesh.position.y = 5.1 + Math.sin(now * 0.0025 + i) * 0.14;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    } else if (this.gameState === 'title') {
      this.titleElapsed += dt;
      this.updateDrones(dt, now);
      this.updateTitleCamera();
    } else if (this.gameState === 'playing') {
      this.playTimeSec += dt;
      this.updatePlayer(dt);
      this.updateDrones(dt, now);
      this.updateCamera(dt, false);
    } else {
      // paused — keep ambient light/water subtle, hold camera steady
      this.updateCamera(dt, false);
    }

    this.renderer.render(this.scene, this.camera);

    // Throttled HUD emission (~8Hz)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.12) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  }

  private updateTitleCamera(): void {
    // Live atmospheric camera flyover showcasing Radar Command Tower, FOB Plaza, Recon Vehicle, and peninsula
    const t = this.titleElapsed * 0.14;
    const rad = 32;
    const camX = Math.sin(t) * rad + 8;
    const camZ = Math.cos(t) * 24 + 14;
    const camY = Math.max(groundHeightAt(camX, camZ) + 7.5, 13.5 + Math.sin(t * 1.3) * 2.2);
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(0, 5.5, -10);
  }

  private updatePlayer(dt: number): void {
    const moveFwd =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const moveSide =
      (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const turnArrow =
      (this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has('ArrowRight') ? 1 : 0);
    if (turnArrow !== 0) {
      this.cameraYaw += turnArrow * 1.85 * dt;
    }

    if (this.inVehicle) {
      const accel = moveFwd * 21.0;
      this.vehicleSpeed += accel * dt;
      this.vehicleSpeed *= Math.exp(-2.4 * dt);
      this.vehicleSpeed = THREE.MathUtils.clamp(this.vehicleSpeed, -9.5, 22.0);

      const steerInput = -moveSide + turnArrow;
      if (Math.abs(this.vehicleSpeed) > 0.3) {
        const dirSign = this.vehicleSpeed >= 0 ? 1 : -1;
        this.vehicleHeading += steerInput * 1.75 * dirSign * Math.min(1, Math.abs(this.vehicleSpeed) / 7) * dt;
      }

      const nx = this.vehicleX - Math.sin(this.vehicleHeading) * this.vehicleSpeed * dt;
      const nz = this.vehicleZ - Math.cos(this.vehicleHeading) * this.vehicleSpeed * dt;
      const resolved = resolveCollisions(nx, nz, 2.0);
      this.vehicleX = resolved.x;
      this.vehicleZ = resolved.z;
      const vy = groundHeightAt(this.vehicleX, this.vehicleZ);

      this.vehicle.group.position.set(this.vehicleX, vy, this.vehicleZ);
      this.vehicle.group.rotation.y = this.vehicleHeading;

      // Subtle pitch & roll conforming to ground slope
      const hFront = groundHeightAt(
        this.vehicleX - Math.sin(this.vehicleHeading) * 1.6,
        this.vehicleZ - Math.cos(this.vehicleHeading) * 1.6,
      );
      const hBack = groundHeightAt(
        this.vehicleX + Math.sin(this.vehicleHeading) * 1.6,
        this.vehicleZ + Math.cos(this.vehicleHeading) * 1.6,
      );
      this.vehicle.group.rotation.x = Math.atan2(hFront - hBack, 3.2) * 0.7;

      this.vehicleWheelSpin -= (this.vehicleSpeed * dt) / 0.56;
      for (const w of this.vehicle.wheels) {
        w.rotation.x = this.vehicleWheelSpin;
      }

      this.playerX = this.vehicleX;
      this.playerZ = this.vehicleZ;
      this.playerY = vy;
      this.playerHeading = this.vehicleHeading;
      this.playerSpeed = Math.abs(this.vehicleSpeed);
      this.cameraYaw = THREE.MathUtils.damp(this.cameraYaw, this.vehicleHeading, 3.4, dt);
      this.stamina = Math.min(100, this.stamina + 22 * dt);
    } else {
      // On-foot tactical operator kinematics
      const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && this.stamina > 8 && (moveFwd !== 0 || moveSide !== 0);
      const maxSpeed = sprinting ? 12.6 : 7.0;

      if (sprinting) {
        this.stamina = Math.max(0, this.stamina - 18 * dt);
      } else {
        this.stamina = Math.min(100, this.stamina + 20 * dt);
      }

      const fwdX = -Math.sin(this.cameraYaw);
      const fwdZ = -Math.cos(this.cameraYaw);
      const rightX = Math.cos(this.cameraYaw);
      const rightZ = -Math.sin(this.cameraYaw);

      let vx = fwdX * moveFwd + rightX * moveSide;
      let vz = fwdZ * moveFwd + rightZ * moveSide;
      const len = Math.hypot(vx, vz);
      if (len > 0.001) {
        vx = (vx / len) * maxSpeed;
        vz = (vz / len) * maxSpeed;
        const targetHeading = Math.atan2(-vx, -vz);
        // Shortest angular interpolation
        let diff = targetHeading - this.playerHeading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.playerHeading += diff * (1 - Math.exp(-12 * dt));
      }

      if (this.cameraMode === 'first') {
        this.playerHeading = this.cameraYaw;
      }

      const resolved = resolveCollisions(this.playerX + vx * dt, this.playerZ + vz * dt, 0.55);
      this.playerX = resolved.x;
      this.playerZ = resolved.z;
      this.playerSpeed = len > 0.001 ? maxSpeed : 0;

      // Ground height, coyote time & buffered jump
      const floorY = groundHeightAt(this.playerX, this.playerZ);
      if (this.playerGrounded) {
        this.coyoteTimer = 0.1;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }
      if (this.jumpBufferTimer > 0) {
        this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
        if (this.coyoteTimer > 0) {
          this.playerVy = 8.4;
          this.playerGrounded = false;
          this.coyoteTimer = 0;
          this.jumpBufferTimer = 0;
          this.audio.playJump();
        }
      }

      this.playerVy -= 21.5 * dt;
      this.playerY += this.playerVy * dt;
      if (this.playerY <= floorY) {
        this.playerY = floorY;
        this.playerVy = 0;
        this.playerGrounded = true;
      }

      // Sync operator model & distance-coupled walk gait
      this.operator.group.position.set(this.playerX, this.playerY, this.playerZ);
      this.operator.group.rotation.y = this.playerHeading;

      if (this.playerSpeed > 0.5 && this.playerGrounded) {
        this.stepAccum += this.playerSpeed * dt;
        const swing = Math.sin(this.stepAccum * 1.45) * (sprinting ? 0.72 : 0.48);
        this.operator.leftLeg.rotation.x = swing;
        this.operator.rightLeg.rotation.x = -swing;
        this.operator.leftArm.rotation.x = -swing * 0.7;
        this.operator.rightArm.rotation.x = swing * 0.7;
        this.operator.torso.position.y = 1.05 + Math.abs(Math.sin(this.stepAccum * 1.45)) * 0.05;
        if (Math.floor(this.stepAccum / 2.2) !== Math.floor((this.stepAccum - this.playerSpeed * dt) / 2.2)) {
          this.audio.playFootstep(sprinting);
        }
      } else {
        this.operator.leftLeg.rotation.x *= Math.exp(-10 * dt);
        this.operator.rightLeg.rotation.x *= Math.exp(-10 * dt);
        this.operator.leftArm.rotation.x *= Math.exp(-10 * dt);
        this.operator.rightArm.rotation.x *= Math.exp(-10 * dt);
        this.operator.torso.position.y = THREE.MathUtils.damp(this.operator.torso.position.y, 1.05, 10, dt);
      }
    }

    // Track newly visited 65x65 spatial cells
    const cell = worldToCell(this.playerX, this.playerZ);
    if (!this.discoveredCells.has(cell.id)) {
      this.discoveredCells.add(cell.id);
      this.callbacks.onCellDiscovered(cell.id, Array.from(this.discoveredCells));
    }
  }

  private updateDrones(dt: number, nowMs: number): void {
    for (const d of this.drones) {
      d.phase += d.speed * dt;
      let tx = d.orbitCenterX;
      let tz = d.orbitCenterZ;

      if (d.policy === 'orbiter') {
        tx = d.orbitCenterX + Math.cos(d.phase) * d.orbitRadius;
        tz = d.orbitCenterZ + Math.sin(d.phase) * d.orbitRadius;
      } else if (d.policy === 'sentinel') {
        // Figure-8 patrol pattern
        tx = d.orbitCenterX + Math.sin(d.phase) * d.orbitRadius;
        tz = d.orbitCenterZ + Math.sin(d.phase * 2) * (d.orbitRadius * 0.5);
      } else {
        // Guard drone hovers in triangular watch arc
        tx = d.orbitCenterX + Math.cos(d.phase * 0.8) * d.orbitRadius;
        tz = d.orbitCenterZ + Math.sin(d.phase * 1.4) * (d.orbitRadius * 0.7);
      }

      const prevX = d.x;
      const prevZ = d.z;
      d.x = THREE.MathUtils.damp(d.x, tx, 2.5, dt);
      d.z = THREE.MathUtils.damp(d.z, tz, 2.5, dt);
      const targetY = groundHeightAt(d.x, d.z) + d.baseAlt + Math.sin(nowMs * 0.002 + d.phase) * 0.7;
      d.y = THREE.MathUtils.damp(d.y, targetY, 3.0, dt);

      const dx = d.x - prevX;
      const dz = d.z - prevZ;
      if (Math.hypot(dx, dz) > 0.002) {
        d.heading = Math.atan2(-dx, -dz);
      }

      const distToPlayer = Math.hypot(this.playerX - d.x, this.playerZ - d.z);
      d.alerted = this.gameState === 'playing' && distToPlayer < 20;
      d.eyeMat.emissive.setHex(d.alerted ? 0xd9534f : d.policy === 'orbiter' ? 0xeab05c : 0x6894b0);

      d.group.position.set(d.x, d.y, d.z);
      d.group.rotation.y = d.heading;
      d.group.rotation.x = -0.08;
      for (let i = 0; i < d.rotors.length; i++) {
        d.rotors[i].rotation.y += dt * (22 + i * 2);
      }
    }
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particlesMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.size * (1 - p.life / p.maxLife);
      _vec3.set(p.x, p.y, p.z);
      _scale.set(s, s, s);
      _quat.identity();
      _mat4.compose(_vec3, _quat, _scale);
      this.particlesMesh.setMatrixAt(i, _mat4);
    }
    if (dirty) {
      this.particlesMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateCamera(dt: number, snap: boolean): void {
    const k = snap ? 999 : 11.0;

    if (this.cameraMode === 'first') {
      const eyeY = this.inVehicle ? this.playerY + 2.05 : this.playerY + 1.65;
      _camDesired.set(this.playerX, eyeY, this.playerZ);
      if (snap) {
        this.camera.position.copy(_camDesired);
      } else {
        this.camera.position.lerp(_camDesired, 1 - Math.exp(-k * dt));
      }
      _vec3.set(
        this.camera.position.x - Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * 20,
        this.camera.position.y - Math.sin(this.cameraPitch) * 20,
        this.camera.position.z - Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * 20,
      );
      this.camera.lookAt(_vec3);
    } else {
      const dist = this.inVehicle ? this.thirdPersonDist + 2.4 : this.thirdPersonDist;
      const pitch = THREE.MathUtils.clamp(this.cameraPitch, -0.25, 0.95);
      const offsetX = Math.sin(this.cameraYaw) * Math.cos(pitch) * dist;
      const offsetZ = Math.cos(this.cameraYaw) * Math.cos(pitch) * dist;
      const offsetY = Math.sin(pitch) * dist + (this.inVehicle ? 2.6 : 2.1);

      _camDesired.set(this.playerX + offsetX, this.playerY + offsetY, this.playerZ + offsetZ);
      const floorAtCam = groundHeightAt(_camDesired.x, _camDesired.z) + 1.1;
      if (_camDesired.y < floorAtCam) _camDesired.y = floorAtCam;

      _camTarget.set(this.playerX, this.playerY + (this.inVehicle ? 1.85 : 1.55), this.playerZ);

      if (snap) {
        this.camera.position.copy(_camDesired);
      } else {
        this.camera.position.lerp(_camDesired, 1 - Math.exp(-k * dt));
      }
      this.camera.lookAt(_camTarget);
    }

    // Decaying camera shake on pulse/beacon activation
    if (this.trauma > 0.001) {
      const mag = this.trauma * this.trauma * 0.24;
      this.camera.position.x += (Math.random() - 0.5) * mag;
      this.camera.position.y += (Math.random() - 0.5) * mag;
      _vec3b.set(0, 0, (Math.random() - 0.5) * mag * 0.08);
      this.camera.rotation.z += _vec3b.z;
    }
  }

  private computeInteractPrompt(): InteractPrompt | null {
    // Check beacon proximity first
    for (const b of BEACONS) {
      const dist = Math.hypot(this.playerX - b.x, this.playerZ - b.z);
      if (dist < 4.9) {
        if (this.activatedBeacons.has(b.id)) {
          return null;
        }
        return {
          kind: 'beacon',
          id: b.id,
          label: `Activate ${b.name}`,
          sublabel: b.code,
          key: 'E',
        };
      }
    }

    // Vehicle enter/exit
    if (this.inVehicle) {
      return {
        kind: 'vehicle',
        id: 'recon-01',
        label: 'Exit Recon Vehicle',
        sublabel: 'On-foot operator',
        key: 'E',
      };
    }

    const vDist = Math.hypot(this.playerX - this.vehicleX, this.playerZ - this.vehicleZ);
    if (vDist < 5.6) {
      return {
        kind: 'vehicle',
        id: 'recon-01',
        label: 'Enter Recon Vehicle',
        sublabel: '4x4 Tactical Rover',
        key: 'E',
      };
    }
    return null;
  }

  private emitHud(): void {
    const cell = worldToCell(this.playerX, this.playerZ);
    const headingDeg = (((-this.cameraYaw * 180) / Math.PI) % 360 + 360) % 360;
    const nearbyAlertCount = this.drones.filter((d) => d.alerted).length;

    const droneSnaps: DroneSnapshot[] = this.drones.map((d) => ({
      id: d.id,
      policy: d.policy,
      x: Number(d.x.toFixed(1)),
      y: Number(d.y.toFixed(1)),
      z: Number(d.z.toFixed(1)),
      heading: d.heading,
      alerted: d.alerted,
    }));

    this.callbacks.onHudUpdate({
      player: {
        x: Number(this.playerX.toFixed(1)),
        y: Number(this.playerY.toFixed(1)),
        z: Number(this.playerZ.toFixed(1)),
        headingDeg: Math.round(headingDeg),
        speedMps: Number(this.playerSpeed.toFixed(1)),
        stamina: Math.round(this.stamina),
        health: Math.round(this.health),
        inVehicle: this.inVehicle,
        grounded: this.playerGrounded,
        currentCol: cell.col,
        currentRow: cell.row,
        currentCellId: cell.id,
        elevationM: Math.round(groundHeightAt(this.playerX, this.playerZ) * 12 + 120),
      },
      cameraMode: this.cameraMode,
      beaconsActivated: Array.from(this.activatedBeacons),
      totalBeacons: BEACONS.length,
      discoveredCellCount: this.discoveredCells.size,
      interactPrompt: this.computeInteractPrompt(),
      activeWaypoint: this.activeWaypoint,
      scanCooldownRatio: this.scanCooldown / 3.0,
      nearbyAlertCount,
      drones: droneSnaps,
      vehiclePos: {
        x: Number(this.vehicleX.toFixed(1)),
        z: Number(this.vehicleZ.toFixed(1)),
        headingDeg: Math.round((((-this.vehicleHeading * 180) / Math.PI) % 360 + 360) % 360),
      },
      fps: this.currentFps,
      renderScale: this.renderScale,
      isSoftwareGl: this.isSoftwareGl,
      playTimeSec: Math.round(this.playTimeSec),
      pulseFeedback: this.pulseFeedback,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibility);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    dom.removeEventListener('wheel', this.boundWheel);
    dom.removeEventListener('webglcontextlost', this.boundContextLost);
    dom.removeEventListener('webglcontextrestored', this.boundContextRestored);

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) {
        (obj as THREE.Mesh).geometry.dispose();
      }
      const mat = (obj as THREE.Mesh).material;
      if (mat) {
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    });
    this.audio.dispose();
    this.renderer.dispose();
  }
}
