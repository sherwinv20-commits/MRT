import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import {
  COMMUTER_ARCHETYPES,
  CellOffset,
  CommuterInstance,
  CommuterKind,
  DIFFICULTIES,
  DepartureSummary,
  DifficultyConfig,
  DifficultyId,
  FloatingCallout,
  GamePhase,
  HudSnapshot,
  PlacedCommuter,
  TimeOfDay,
  computeRank,
  getRotatedCells,
  getShapeBounds,
  loadBestScores,
  saveBestScores,
} from './types';
import {
  CELL_SIZE,
  PLATFORM_Y,
  PersonDanceRig,
  TrainRig,
  buildCommuterGroupMesh,
  buildEdsaVehicle,
  buildMrtTrain,
  buildSecurityCheckpoint,
  buildStationLampFixtures,
  buildTurnstileBank,
  buildVoxelPalmTree,
  gridToLocalX,
  gridToLocalZ,
} from './voxelModels';
import { VoxelTexturePack, createVoxelTexturePack } from './voxelTextures';

interface PlacedVisual {
  data: PlacedCommuter;
  group: THREE.Group;
  dropProgress: number;
  bouncePhase: number;
  squeezeImpulse: number;
}

interface QueueVisual {
  uid: number;
  group: THREE.Group;
  hitBox: THREE.Mesh;
  baseX: number;
  baseZ: number;
  baseScale: number;
  slotX: number;
  slotZ: number;
  stressBarGroup: THREE.Group;
  stressFill: THREE.Mesh;
  stressFillMat: THREE.MeshBasicMaterial;
  baseBarY: number;
  sweatTimer: number;
  danceRigs: PersonDanceRig[];
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  rotSpeed: number;
}

interface EdsaVehicle {
  group: THREE.Group;
  speed: number;
  dir: 1 | -1;
}

interface Cloud {
  mesh: THREE.Group;
  speed: number;
}

const _vec3 = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class MrtGameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onCallout: (callout: FloatingCallout) => void;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private textures: VoxelTexturePack;
  public audio: SoundEngine;

  private envGroup: THREE.Group;
  private trainAnchor: THREE.Group;
  private trainRig: TrainRig | null = null;
  private placedContainer: THREE.Group;
  private queueContainer: THREE.Group;
  private ghostContainer: THREE.Group;
  private tileHighlightContainer: THREE.Group;
  private particleContainer: THREE.Group;
  private boardingArrowGroup: THREE.Group;
  private stationSignMesh: THREE.Mesh | null = null;
  private canopyGroup: THREE.Group | null = null;

  // Dynamic Time-of-Day lighting rig
  private hemiLight: THREE.HemisphereLight | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private skyDomeMesh: THREE.Mesh | null = null;
  private sunDiscMesh: THREE.Mesh | null = null;
  private lampBulbMats: THREE.MeshStandardMaterial[] = [];
  private lampPointLights: THREE.PointLight[] = [];
  private checkpointMats: THREE.MeshStandardMaterial[] = [];
  private turnstileLedMats: THREE.MeshStandardMaterial[] = [];

  private vehicles: EdsaVehicle[] = [];
  private clouds: Cloud[] = [];
  private particles: Particle[] = [];
  private particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  private stressBorderGeo = new THREE.BoxGeometry(1.56, 0.24, 0.05);
  private stressTrackGeo = new THREE.BoxGeometry(1.44, 0.14, 0.06);
  private stressFillGeo = new THREE.BoxGeometry(1.44, 0.14, 0.075);
  private stressBorderMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  private stressTrackMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });

  // Game State
  private phase: GamePhase = 'title';
  private difficulty: DifficultyId = 'normal';
  private timeOfDay: TimeOfDay = 'sunset';
  private config: DifficultyConfig = DIFFICULTIES.normal;
  private grid: Array<Array<number>> = []; // -1 empty, -2 pole, >=0 placed index
  private placed: PlacedVisual[] = [];
  private queue: CommuterInstance[] = [];
  private queueVisuals: QueueVisual[] = [];
  private selectedQueueIndex = 0;
  private rotation: 0 | 1 | 2 | 3 = 0;
  private uidCounter = 1;
  private calloutCounter = 1;

  private timer = 52;
  private lastWarningSec = 999;
  private pax = 0;
  private score = 0;
  private priorityMatches = 0;
  private fullRowSet = new Set<number>();
  private tightFits = 0;
  private boboCount = 0;
  private lateCount = 0;
  private comboStreak = 0;
  private squeezeCharges = 2;
  private squeezeCooldown = 0;
  private bestScores: Record<DifficultyId, number> = loadBestScores();
  private summary: DepartureSummary | null = null;
  private closedEarly = false;

  // Train Animation
  private trainX = 0;
  private trainVel = 0;
  private doorProgress = 0; // 0 = open, 1 = closed
  private phaseTimer = 0;

  // Camera
  private cameraMode: 'tactical' | 'cinematic' = 'tactical';
  private camPos = new THREE.Vector3(0, 11.2, 9.6);
  private camTarget = new THREE.Vector3(0, 0.3, 1.0);
  private shakeIntensity = 0;

  // Input / Raycasting
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(99, 99);
  private hoverCell: { col: number; row: number } | null = null;
  private hoverStatus: HudSnapshot['hoverStatus'] = 'none';
  private ghostMesh: THREE.Group | null = null;
  private ghostKey = '';
  private ghostTileMeshes: THREE.Mesh[] = [];
  private lastMoveRaycast = 0;
  private hasPointer = false;

  // Loop management
  private frameId = 0;
  private lastFrameMs = 0;
  private elapsed = 0;
  private disposed = false;
  private lastHudEmitMs = 0;

  // Bound event listeners
  private handleResizeBound: () => void;
  private handlePointerMoveBound: (e: PointerEvent) => void;
  private handlePointerDownBound: (e: PointerEvent) => void;
  private handleContextMenuBound: (e: MouseEvent) => void;
  private handleKeyDownBound: (e: KeyboardEvent) => void;
  private handleContextLostBound: (e: Event) => void;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onCallout: (callout: FloatingCallout) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onCallout = onCallout;
    this.audio = new SoundEngine();

    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    this.container.appendChild(this.renderer.domElement);

    // Golden-hour Manila sky & horizon fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9bc4e2);
    this.scene.fog = new THREE.Fog(0xd8c9b8, 32, 96);

    // Studio environment reflection map for brushed stainless MRT-3 steel
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 220);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    this.textures = createVoxelTexturePack(this.renderer.capabilities.getMaxAnisotropy());

    this.envGroup = new THREE.Group();
    this.trainAnchor = new THREE.Group();
    this.placedContainer = new THREE.Group();
    this.queueContainer = new THREE.Group();
    this.ghostContainer = new THREE.Group();
    this.tileHighlightContainer = new THREE.Group();
    this.particleContainer = new THREE.Group();
    this.boardingArrowGroup = new THREE.Group();

    this.trainAnchor.add(this.placedContainer);
    this.trainAnchor.add(this.ghostContainer);
    this.trainAnchor.add(this.tileHighlightContainer);

    this.scene.add(this.envGroup);
    this.scene.add(this.boardingArrowGroup);
    this.scene.add(this.trainAnchor);
    this.scene.add(this.queueContainer);
    this.scene.add(this.particleContainer);

    this.setupLighting();
    this.buildEnvironment();
    this.rebuildTrainForConfig(this.config);
    this.refillQueue(true);
    this.rebuildQueueVisuals();
    this.emitHud(true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Attach listeners
    this.handleResizeBound = this.handleResize.bind(this);
    this.handlePointerMoveBound = this.handlePointerMove.bind(this);
    this.handlePointerDownBound = this.handlePointerDown.bind(this);
    this.handleContextMenuBound = (e: MouseEvent) => {
      if (this.phase === 'playing') {
        e.preventDefault();
        this.rotateSelection();
      }
    };
    this.handleKeyDownBound = this.handleKeyDown.bind(this);
    this.handleContextLostBound = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('resize', this.handleResizeBound);
    window.addEventListener('keydown', this.handleKeyDownBound);
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointermove', this.handlePointerMoveBound);
    canvas.addEventListener('pointerdown', this.handlePointerDownBound);
    canvas.addEventListener('contextmenu', this.handleContextMenuBound);
    canvas.addEventListener('webglcontextlost', this.handleContextLostBound);

    this.lastFrameMs = performance.now();
    this.tick();
  }

  private setupLighting(): void {
    // Cool sky / warm concrete hemisphere fill
    const hemi = new THREE.HemisphereLight(0xc2dcf2, 0x9b846b, 0.85);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    // Warm golden-hour tropical Manila sun key light
    const sun = new THREE.DirectionalLight(0xffe5b8, 2.05);
    sun.position.set(16, 26, 14);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 68;
    const d = 16;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
    this.scene.add(sun);
    this.sunLight = sun;

    // Soft cool rim light from behind skyline to separate train steel
    const rim = new THREE.DirectionalLight(0x7dd3fc, 0.55);
    rim.position.set(-14, 12, -16);
    this.scene.add(rim);
    this.rimLight = rim;
  }

  private createSkyTexture(stops: Array<[number, string]>): THREE.CanvasTexture {
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 4;
    skyCanvas.height = 256;
    const sctx = skyCanvas.getContext('2d')!;
    const grad = sctx.createLinearGradient(0, 0, 0, 256);
    for (const [offset, color] of stops) {
      grad.addColorStop(offset, color);
    }
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 4, 256);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    return skyTex;
  }

  private applyTimeOfDay(mode: TimeOfDay): void {
    this.timeOfDay = mode;

    const presets = {
      morning: {
        bg: 0x8ec5ea,
        fog: 0xdbeafe,
        exposure: 1.12,
        hemiSky: 0xdbeafe,
        hemiGround: 0x9ca3af,
        hemiInt: 1.05,
        sunColor: 0xfffbeb,
        sunInt: 2.15,
        sunPos: [18, 30, 16] as [number, number, number],
        rimColor: 0x93c5fd,
        rimInt: 0.5,
        discColor: 0xffffff,
        discPos: [26, 36, -68] as [number, number, number],
        discVisible: true,
        lampEmissive: 0.15,
        lampLightInt: 0.0,
        lampColor: 0xfef9c3,
        uiLed: 0.85,
        skyStops: [
          [0.0, '#2563eb'],
          [0.45, '#60a5fa'],
          [0.78, '#bae6fd'],
          [1.0, '#fef3c7'],
        ] as Array<[number, string]>,
      },
      sunset: {
        bg: 0x9bc4e2,
        fog: 0xd8c9b8,
        exposure: 1.08,
        hemiSky: 0xfed7aa,
        hemiGround: 0x78655a,
        hemiInt: 0.82,
        sunColor: 0xffc88a,
        sunInt: 2.0,
        sunPos: [22, 18, 12] as [number, number, number],
        rimColor: 0x7dd3fc,
        rimInt: 0.62,
        discColor: 0xfef3c7,
        discPos: [28, 22, -68] as [number, number, number],
        discVisible: true,
        lampEmissive: 1.15,
        lampLightInt: 1.6,
        lampColor: 0xffdfa0,
        uiLed: 1.3,
        skyStops: [
          [0.0, '#3b6ea5'],
          [0.4, '#8cbbe0'],
          [0.68, '#ebd0b3'],
          [1.0, '#f3a970'],
        ] as Array<[number, string]>,
      },
      night: {
        bg: 0x0f172a,
        fog: 0x172554,
        exposure: 1.0,
        hemiSky: 0x3b82f6,
        hemiGround: 0x1e293b,
        hemiInt: 0.42,
        sunColor: 0x93c5fd,
        sunInt: 0.72,
        sunPos: [-12, 26, 10] as [number, number, number],
        rimColor: 0x38bdf8,
        rimInt: 0.55,
        discColor: 0xe2e8f0, // blocky voxel moon!
        discPos: [-24, 30, -68] as [number, number, number],
        discVisible: true,
        lampEmissive: 2.4,
        lampLightInt: 4.4,
        lampColor: 0xffe49e,
        uiLed: 1.9,
        skyStops: [
          [0.0, '#020617'],
          [0.45, '#0f172a'],
          [0.8, '#1e3a8a'],
          [1.0, '#312e81'],
        ] as Array<[number, string]>,
      },
    };

    const p = presets[mode];
    this.scene.background = new THREE.Color(p.bg);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.setHex(p.fog);
    }
    this.renderer.toneMappingExposure = p.exposure;

    if (this.hemiLight) {
      this.hemiLight.color.setHex(p.hemiSky);
      this.hemiLight.groundColor.setHex(p.hemiGround);
      this.hemiLight.intensity = p.hemiInt;
    }
    if (this.sunLight) {
      this.sunLight.color.setHex(p.sunColor);
      this.sunLight.intensity = p.sunInt;
      this.sunLight.position.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]);
    }
    if (this.rimLight) {
      this.rimLight.color.setHex(p.rimColor);
      this.rimLight.intensity = p.rimInt;
    }
    if (this.skyDomeMesh) {
      const mat = this.skyDomeMesh.material as THREE.MeshBasicMaterial;
      const oldMap = mat.map;
      mat.map = this.createSkyTexture(p.skyStops);
      mat.needsUpdate = true;
      if (oldMap) oldMap.dispose();
    }
    if (this.sunDiscMesh) {
      this.sunDiscMesh.visible = p.discVisible;
      this.sunDiscMesh.position.set(p.discPos[0], p.discPos[1], p.discPos[2]);
      (this.sunDiscMesh.material as THREE.MeshBasicMaterial).color.setHex(p.discColor);
    }
    for (const bm of this.lampBulbMats) {
      bm.emissiveIntensity = p.lampEmissive;
    }
    for (const pl of this.lampPointLights) {
      pl.intensity = p.lampLightInt;
      pl.color.setHex(p.lampColor);
    }
    for (const m of this.checkpointMats) {
      m.emissiveIntensity = p.uiLed;
    }
    for (const m of this.turnstileLedMats) {
      m.emissiveIntensity = p.uiLed;
    }
  }

  private buildEnvironment(): void {
    // 1. Sky backdrop gradient dome
    const skyTex = this.createSkyTexture([
      [0.0, '#3b6ea5'],
      [0.4, '#8cbbe0'],
      [0.68, '#ebd0b3'],
      [1.0, '#f3a970'],
    ]);
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(110, 16, 12),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    this.envGroup.add(skyDome);
    this.skyDomeMesh = skyDome;

    // 2. Crisp Minecraft voxel sun / moon hanging in the distance
    const sunDisc = new THREE.Mesh(
      new THREE.BoxGeometry(7.5, 7.5, 0.6),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7, fog: false })
    );
    sunDisc.position.set(28, 22, -68);
    this.envGroup.add(sunDisc);
    this.sunDiscMesh = sunDisc;

    // 3. Elevated Concrete Viaduct Deck carrying the MRT-3 rails (y top = -1.25)
    const viaductMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(120, 1.1, 6.4), viaductMat);
    deck.position.set(0, -1.8, -0.4);
    deck.receiveShadow = true;
    this.envGroup.add(deck);

    // Gravel ballast bed
    const ballast = new THREE.Mesh(
      new THREE.BoxGeometry(120, 0.2, 4.4),
      new THREE.MeshStandardMaterial({ map: this.textures.ballastStone, roughness: 0.95 })
    );
    ballast.position.set(0, -1.16, 0);
    ballast.receiveShadow = true;
    this.envGroup.add(ballast);

    // Concrete rail ties (sleepers)
    const tieGeo = new THREE.BoxGeometry(0.28, 0.12, 3.0);
    const tieMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 });
    const tieCount = 64;
    const ties = new THREE.InstancedMesh(tieGeo, tieMat, tieCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < tieCount; i++) {
      dummy.position.set(-48 + i * 1.5, -1.06, 0);
      dummy.updateMatrix();
      ties.setMatrixAt(i, dummy.matrix);
    }
    ties.computeBoundingSphere();
    ties.receiveShadow = true;
    this.envGroup.add(ties);

    // Twin steel rails (top sits flush at y = -0.95 matching train wheel bottoms!)
    const railMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.85 });
    for (const rz of [-1.25, 1.25]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(120, 0.12, 0.14), railMat);
      rail.position.set(0, -1.01, rz);
      this.envGroup.add(rail);
    }

    // Concrete viaduct parapet guard wall behind the track (-Z)
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(120, 1.0, 0.45), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 }));
    parapet.position.set(0, -0.75, -3.35);
    parapet.receiveShadow = true;
    this.envGroup.add(parapet);

    // Tall concrete piers connecting elevated MRT viaduct down to EDSA ground (-6.5)
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 });
    for (let px = -36; px <= 36; px += 12) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.0, 4.4, 2.8), pierMat);
      pier.position.set(px, -4.4, 0.2);
      this.envGroup.add(pier);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.65, 5.2), pierMat);
      cap.position.set(px, -2.55, 0.4);
      this.envGroup.add(cap);
    }

    // 4. Platform (in front of the train at +Z, top flush at y = 0.0!)
    const platLen = 28;
    const platWidth = 4.6;
    const platZ = 2.28 + platWidth / 2 + 0.24; // leaves crisp authentic "MIND THE GAP" slit
    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(platLen, 1.4, platWidth),
      new THREE.MeshStandardMaterial({ map: this.textures.concretePlatform, roughness: 0.88 })
    );
    platform.position.set(0, -0.7, platZ);
    platform.receiveShadow = true;
    this.envGroup.add(platform);

    // Platform Yellow Tactile Warning Line along the train-facing edge
    const tactile = new THREE.Mesh(
      new THREE.BoxGeometry(platLen, 0.03, 0.48),
      new THREE.MeshStandardMaterial({ map: this.textures.tactileYellow, roughness: 0.72 })
    );
    tactile.position.set(0, 0.015, platZ - platWidth / 2 + 0.34);
    tactile.receiveShadow = true;
    this.envGroup.add(tactile);

    // Front subtle platform railing edge (+Z far edge)
    const railPostMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
    const outerPlatZ = platZ + platWidth / 2 - 0.14;
    for (let x = -13; x <= 13; x += 2.6) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.12), railPostMat);
      post.position.set(x, 0.36, outerPlatZ);
      this.envGroup.add(post);
    }
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(platLen, 0.08, 0.1), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }));
    topBar.position.set(0, 0.72, outerPlatZ);
    this.envGroup.add(topBar);

    // Blue & Yellow Station Name Board perched neatly on the far back track side (-Z) so it frames the shot cleanly!
    const signBoardGroup = new THREE.Group();
    const postGeo = new THREE.BoxGeometry(0.18, 2.8, 0.18);
    const leftPost = new THREE.Mesh(postGeo, railPostMat);
    leftPost.position.set(-2.5, 1.4, 0);
    const rightPost = new THREE.Mesh(postGeo, railPostMat);
    rightPost.position.set(2.5, 1.4, 0);
    signBoardGroup.add(leftPost, rightPost);
    const signTex = this.textures.makeStationSign(this.config.stationName, this.config.nextStation);
    this.stationSignMesh = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 1.4, 0.2),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 })
    );
    this.stationSignMesh.position.set(0, 3.05, 0);
    signBoardGroup.add(this.stationSignMesh);
    signBoardGroup.position.set(0, 0.1, -3.55);
    this.envGroup.add(signBoardGroup);

    // Steel overhead catenary arches framing the ends of the station
    this.canopyGroup = new THREE.Group();
    for (const gx of [-11.5, 11.5]) {
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 5.2, 0.28), railPostMat);
      p1.position.set(gx, 1.6, -3.2);
      const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 5.2, 0.28), railPostMat);
      p2.position.set(gx, 1.6, 3.2);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 6.7), railPostMat);
      beam.position.set(gx, 4.1, 0);
      this.canopyGroup.add(p1, p2, beam);
    }
    // Overhead wire running along track
    const wire = new THREE.Mesh(new THREE.BoxGeometry(120, 0.04, 0.04), new THREE.MeshBasicMaterial({ color: 0x1e293b }));
    wire.position.set(0, 4.05, 0);
    this.canopyGroup.add(wire);
    this.envGroup.add(this.canopyGroup);

    // Authentic MRT-3 Security Checkpoint (Left platform wing: metal detector, X-ray scanner, Kuya Guard)
    const checkpoint = buildSecurityCheckpoint(this.textures);
    checkpoint.group.position.set(-8.6, 0, 4.9);
    checkpoint.group.rotation.y = 0.22;
    this.envGroup.add(checkpoint.group);
    this.checkpointMats = checkpoint.indicatorMats;

    // Authentic MRT-3 Beep Card Turnstile Bank (Right platform wing)
    const turnstiles = buildTurnstileBank();
    turnstiles.group.position.set(8.6, 0, 4.9);
    turnstiles.group.rotation.y = -0.22;
    this.envGroup.add(turnstiles.group);
    this.turnstileLedMats = turnstiles.ledMats;

    // Dynamic Overhead Station Lamp Fixtures & Pool Lights
    const lamps = buildStationLampFixtures();
    this.envGroup.add(lamps.group);
    this.lampBulbMats = lamps.bulbMats;
    this.lampPointLights = lamps.pointLights;

    // Apply initial lighting mode cleanly
    this.applyTimeOfDay(this.timeOfDay);

    // Waiting queue marker tiles on the platform so slots 1–4 read clearly
    const slotBaseMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.85,
      transparent: true,
      opacity: 0.32,
    });
    for (let i = 0; i < 4; i++) {
      const sx = -4.2 + i * 2.8;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.025, 2.0), slotBaseMat);
      pad.position.set(sx, 0.015, 4.9);
      pad.receiveShadow = true;
      this.envGroup.add(pad);
    }

    // 5. EDSA Highway far below (-6.5) with colorful moving jeepneys & buses!
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.95 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 200), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -6.6;
    this.envGroup.add(ground);

    const roadMat = new THREE.MeshStandardMaterial({ map: this.textures.asphaltRoad, roughness: 0.9 });
    const roadNorth = new THREE.Mesh(new THREE.PlaneGeometry(180, 12), roadMat);
    roadNorth.rotation.x = -Math.PI / 2;
    roadNorth.position.set(0, -6.54, -9.5);
    this.envGroup.add(roadNorth);

    const roadSouth = new THREE.Mesh(new THREE.PlaneGeometry(180, 12), roadMat);
    roadSouth.rotation.x = -Math.PI / 2;
    roadSouth.position.set(0, -6.54, 13.5);
    this.envGroup.add(roadSouth);

    // Median grass strip + voxel palms
    const medianMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.95 });
    const median = new THREE.Mesh(new THREE.BoxGeometry(180, 0.25, 3.2), medianMat);
    median.position.set(0, -6.48, -17.2);
    this.envGroup.add(median);

    for (let px = -36; px <= 36; px += 14) {
      const palm = buildVoxelPalmTree(5 + Math.abs(px % 3));
      palm.position.set(px + (px % 5), -6.4, -17.2);
      this.envGroup.add(palm);
    }

    // Spawn live EDSA vehicles (jeepneys, buses, taxis, sedans!)
    const vehicleTypes: Array<'jeepney' | 'bus' | 'taxi' | 'car'> = [
      'jeepney',
      'car',
      'bus',
      'taxi',
      'jeepney',
      'car',
      'jeepney',
      'taxi',
    ];
    vehicleTypes.forEach((type, idx) => {
      const dir: 1 | -1 = idx % 2 === 0 ? 1 : -1;
      const laneZ = dir === 1 ? -7.4 : -11.6;
      const mesh = buildEdsaVehicle(type, idx * 7 + 3);
      mesh.position.set(-44 + idx * 12, -6.5, laneZ);
      if (dir === -1) mesh.rotation.y = Math.PI;
      this.envGroup.add(mesh);
      this.vehicles.push({
        group: mesh,
        speed: type === 'bus' ? 4.8 : 6.8 + (idx % 3) * 1.4,
        dir,
      });
    });

    // 6. Iconic Blocky Manila Skyline (Makati / Ortigas / Cubao towers in the background)
    const towerSpecs = [
      [-40, 22, 9, -30],
      [-31, 30, 8, -32],
      [-22, 18, 9, -28],
      [-14, 34, 9, -34],
      [-5, 24, 8, -30],
      [4, 38, 10, -36],
      [14, 26, 9, -29],
      [23, 32, 9, -33],
      [33, 20, 10, -29],
      [43, 28, 9, -31],
      [-27, 42, 11, -46],
      [-8, 48, 12, -50],
      [12, 44, 11, -48],
      [29, 39, 10, -45],
    ];
    towerSpecs.forEach(([x, h, w, z], idx) => {
      const facade = this.textures.buildingFacades[idx % this.textures.buildingFacades.length];
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, w),
        new THREE.MeshStandardMaterial({ map: facade, roughness: 0.72, metalness: 0.12 })
      );
      tower.position.set(x, -6.6 + h / 2, z);
      this.envGroup.add(tower);

      // Rooftop water tank / penthouse detail
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.55, 2.2, w * 0.55),
        new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 })
      );
      cap.position.set(x, -6.6 + h + 1.1, z);
      this.envGroup.add(cap);
    });

    // 7. Fluffy Minecraft Voxel Clouds drifting overhead
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xfefce8, transparent: true, opacity: 0.88, fog: false });
    for (let i = 0; i < 6; i++) {
      const cloud = new THREE.Group();
      cloud.add(new THREE.Mesh(new THREE.BoxGeometry(6 + (i % 3) * 2, 1.1, 3.2), cloudMat));
      const bump = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.4, 2.6), cloudMat);
      bump.position.set(0.6, 0.8, 0);
      cloud.add(bump);
      cloud.position.set(-45 + i * 18, 22 + (i % 3) * 3.5, -24 - (i % 2) * 14);
      this.envGroup.add(cloud);
      this.clouds.push({ mesh: cloud, speed: 0.9 + (i % 3) * 0.35 });
    }
  }

  private rebuildTrainForConfig(cfg: DifficultyConfig): void {
    if (this.trainRig) {
      this.trainAnchor.remove(this.trainRig.group);
      this.trainRig = null;
    }
    this.clearPlacedVisuals();
    this.clearGhost();

    this.config = cfg;
    this.trainRig = buildMrtTrain(this.textures, cfg);
    this.trainAnchor.add(this.trainRig.group);

    // Update station sign texture
    if (this.stationSignMesh) {
      const newTex = this.textures.makeStationSign(cfg.stationName, cfg.nextStation);
      const mat = this.stationSignMesh.material as THREE.MeshStandardMaterial;
      mat.map = newTex;
      mat.needsUpdate = true;
    }

    // Rebuild yellow-and-white platform boarding arrow decals aligned to each door pair
    this.rebuildBoardingArrows(cfg);

    // Initialize grid: -1 empty, -2 pole obstacle
    this.grid = Array.from({ length: cfg.cols }, () => Array<number>(cfg.rows).fill(-1));
    for (const [c, r] of cfg.poles) {
      if (c >= 0 && c < cfg.cols && r >= 0 && r < cfg.rows) {
        this.grid[c][r] = -2;
      }
    }
  }

  private rebuildBoardingArrows(cfg: DifficultyConfig): void {
    while (this.boardingArrowGroup.children.length > 0) {
      this.boardingArrowGroup.remove(this.boardingArrowGroup.children[0]);
    }
    const sorted = [...cfg.doorRows].sort((a, b) => a - b);
    const spans: Array<[number, number]> = [];
    for (const r of sorted) {
      if (spans.length === 0 || r > spans[spans.length - 1][1] + 1) {
        spans.push([r, r]);
      } else {
        spans[spans.length - 1][1] = r;
      }
    }

    const mat = new THREE.MeshBasicMaterial({
      map: this.textures.platformBoardingArrows,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    for (const [startR, endR] of spans) {
      const centerX = (gridToLocalX(startR, cfg.rows) + gridToLocalX(endR, cfg.rows)) / 2;
      const spanW = (endR - startR + 1) * CELL_SIZE + 0.36;
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(spanW, 1.38), mat);
      decal.rotation.x = -Math.PI / 2;
      decal.position.set(centerX, 0.024, 3.62);
      decal.renderOrder = 1;
      this.boardingArrowGroup.add(decal);
    }
  }

  private clearPlacedVisuals(): void {
    for (const pv of this.placed) {
      this.placedContainer.remove(pv.group);
    }
    this.placed = [];
  }

  private clearGhost(): void {
    if (this.ghostMesh) {
      this.ghostContainer.remove(this.ghostMesh);
      this.ghostMesh = null;
      this.ghostKey = '';
    }
    for (const tm of this.ghostTileMeshes) {
      this.tileHighlightContainer.remove(tm);
    }
    this.ghostTileMeshes = [];
    this.hoverStatus = 'none';
  }

  private makeCommuterInstance(): CommuterInstance {
    const pool = this.config.spawnPool;
    const kind = pool[Math.floor(Math.random() * pool.length)] as CommuterKind;
    return {
      uid: this.uidCounter++,
      kind,
      rotation: 0,
      colorVariant: Math.floor(Math.random() * 12),
      stress: 0,
    };
  }

  private refillQueue(reset = false): void {
    if (reset) this.queue = [];
    while (this.queue.length < 4) {
      this.queue.push(this.makeCommuterInstance());
    }
    if (this.selectedQueueIndex >= this.queue.length) {
      this.selectedQueueIndex = 0;
    }
  }

  private rebuildQueueVisuals(): void {
    while (this.queueContainer.children.length > 0) {
      this.queueContainer.remove(this.queueContainer.children[0]);
    }
    this.queueVisuals = [];

    this.queue.forEach((inst, idx) => {
      const arch = COMMUTER_ARCHETYPES[inst.kind];
      const base = getRotatedCells(arch.cells, 0);
      const bounds = getShapeBounds(base);
      const g = buildCommuterGroupMesh(this.textures, { ...inst, rotation: 0 }, false);

      // Center shape neatly on platform staging pad
      const slotX = -4.2 + idx * 2.8;
      const slotZ = 4.9;
      const scale = bounds.width > 2 || bounds.height > 2 ? 0.62 : 0.74;
      g.scale.setScalar(scale);

      const offsetX = -((bounds.height - 1) * CELL_SIZE * scale) / 2;
      const offsetZ = -((bounds.width - 1) * CELL_SIZE * scale) / 2;
      g.position.set(slotX + offsetX, PLATFORM_Y, slotZ + offsetZ);

      // Selection ring on selected commuter group
      const isSelected = idx === this.selectedQueueIndex && this.phase === 'playing';
      const ring = new THREE.Mesh(
        new THREE.BoxGeometry(2.16, 0.05, 2.06),
        new THREE.MeshBasicMaterial({
          color: isSelected ? 0xfacc15 : 0x64748b,
          transparent: true,
          opacity: isSelected ? 0.78 : 0.0,
        })
      );
      ring.position.set(slotX, 0.03, slotZ);
      ring.userData = { isSelectionRing: true };

      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.8, 2.1),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(slotX, 0.9, slotZ);
      hitBox.userData = { queueIndex: idx };

      // Floating 3D billboarded stress bar above each waiting commuter group
      const stressBarGroup = new THREE.Group();
      const baseBarY = PLATFORM_Y + 2.08;
      stressBarGroup.position.set(slotX, baseBarY, slotZ);
      stressBarGroup.visible = this.phase === 'playing' || this.phase === 'arriving';

      const borderMesh = new THREE.Mesh(this.stressBorderGeo, this.stressBorderMat);
      const trackMesh = new THREE.Mesh(this.stressTrackGeo, this.stressTrackMat);
      trackMesh.position.z = 0.008;

      const stressFillMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
      const stressFill = new THREE.Mesh(this.stressFillGeo, stressFillMat);
      stressFill.position.z = 0.018;
      const initFrac = Math.max(0.03, Math.min(1, inst.stress / 100));
      stressFill.scale.x = initFrac;
      stressFill.position.x = -(1.44 * (1 - initFrac)) / 2;

      stressBarGroup.add(borderMesh, trackMesh, stressFill);

      this.queueContainer.add(g);
      this.queueContainer.add(hitBox);
      this.queueContainer.add(ring);
      this.queueContainer.add(stressBarGroup);

      this.queueVisuals.push({
        uid: inst.uid,
        group: g,
        hitBox,
        baseX: slotX + offsetX,
        baseZ: slotZ + offsetZ,
        baseScale: scale,
        slotX,
        slotZ,
        stressBarGroup,
        stressFill,
        stressFillMat,
        baseBarY,
        sweatTimer: 0.25 + Math.random() * 0.35,
        danceRigs: (g.userData.danceRigs as PersonDanceRig[] | undefined) ?? [],
      });
    });

    // Store ring refs cleanly inside group cleanup by clearing queueContainer children next rebuild
    this.syncQueueSelectionRings();
  }

  private syncQueueSelectionRings(): void {
    // Simple deterministic rebuild of queue highlight ring opacity
    const children = this.queueContainer.children.filter((c) => c.userData?.isSelectionRing) as THREE.Mesh[];
    children.forEach((ring, idx) => {
      const mat = ring.material as THREE.MeshBasicMaterial;
      mat.opacity = idx === this.selectedQueueIndex && this.phase === 'playing' ? 0.78 : 0.0;
      mat.color.setHex(0xfacc15);
    });
  }

  private countUsableCells(): number {
    return this.config.cols * this.config.rows - this.config.poles.length;
  }

  private countFilledCells(): number {
    let count = 0;
    for (let c = 0; c < this.config.cols; c++) {
      for (let r = 0; r < this.config.rows; r++) {
        if (this.grid[c][r] >= 0) count++;
      }
    }
    return count;
  }

  private evaluatePlacement(
    inst: CommuterInstance,
    anchorCol: number,
    anchorRow: number,
    rotation: 0 | 1 | 2 | 3
  ): {
    valid: boolean;
    cells: CellOffset[];
    onPriority: boolean;
    tightSides: number;
  } {
    const arch = COMMUTER_ARCHETYPES[inst.kind];
    const rotated = getRotatedCells(arch.cells, rotation);
    const absCells: CellOffset[] = [];
    let valid = true;
    let onPriority = false;

    for (const [dc, dr] of rotated) {
      const c = anchorCol + dc;
      const r = anchorRow + dr;
      absCells.push([c, r]);
      if (c < 0 || c >= this.config.cols || r < 0 || r >= this.config.rows) {
        valid = false;
      } else {
        if (this.grid[c][r] !== -1) valid = false;
        if (arch.isPriority && this.trainRig?.prioritySet.has(`${c},${r}`)) {
          onPriority = true;
        }
      }
    }

    // Count how many perimeter edges touch a wall, pole, or already-boarded commuter
    let tightSides = 0;
    if (valid) {
      const selfSet = new Set(absCells.map(([c, r]) => `${c},${r}`));
      const dirs: Array<[number, number]> = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [c, r] of absCells) {
        for (const [dc, dr] of dirs) {
          const nc = c + dc;
          const nr = r + dr;
          if (selfSet.has(`${nc},${nr}`)) continue;
          if (
            nc < 0 ||
            nc >= this.config.cols ||
            nr < 0 ||
            nr >= this.config.rows ||
            this.grid[nc][nr] !== -1
          ) {
            tightSides++;
          }
        }
      }
    }

    return { valid, cells: absCells, onPriority, tightSides };
  }

  private updateGhostPreview(): void {
    if (this.phase !== 'playing' || !this.hoverCell || !this.trainRig) {
      this.clearGhost();
      return;
    }
    const inst = this.queue[this.selectedQueueIndex];
    if (!inst) {
      this.clearGhost();
      return;
    }

    const arch = COMMUTER_ARCHETYPES[inst.kind];
    const rotated = getRotatedCells(arch.cells, this.rotation);
    const bounds = getShapeBounds(rotated);

    // Center the shape smoothly under cursor cell
    const anchorCol = Math.max(
      0,
      Math.min(
        this.config.cols - bounds.width,
        this.hoverCell.col - Math.floor((bounds.width - 1) / 2)
      )
    );
    const anchorRow = Math.max(
      0,
      Math.min(
        this.config.rows - bounds.height,
        this.hoverCell.row - Math.floor((bounds.height - 1) / 2)
      )
    );

    const evalResult = this.evaluatePlacement(inst, anchorCol, anchorRow, this.rotation);
    const key = `${inst.uid}-${this.rotation}`;
    if (this.ghostKey !== key) {
      this.clearGhost();
      this.ghostMesh = buildCommuterGroupMesh(this.textures, { ...inst, rotation: this.rotation }, true);
      this.ghostContainer.add(this.ghostMesh);
      this.ghostKey = key;

      for (let i = 0; i < rotated.length; i++) {
        const tm = new THREE.Mesh(
          new THREE.BoxGeometry(CELL_SIZE - 0.06, 0.08, CELL_SIZE - 0.06),
          new THREE.MeshBasicMaterial({
            color: 0x10b981,
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
          })
        );
        this.tileHighlightContainer.add(tm);
        this.ghostTileMeshes.push(tm);
      }
    }

    if (this.ghostMesh) {
      const gx = gridToLocalX(anchorRow, this.config.rows);
      const gz = gridToLocalZ(anchorCol, this.config.cols);
      this.ghostMesh.position.set(gx, 0.08, gz);
    }

    const status: HudSnapshot['hoverStatus'] = !evalResult.valid
      ? 'invalid'
      : evalResult.onPriority
        ? 'priority'
        : 'valid';
    this.hoverStatus = status;

    const tileColor =
      status === 'invalid' ? 0xef4444 : status === 'priority' ? 0xfacc15 : 0x10b981;
    rotated.forEach(([dc, dr], i) => {
      const tm = this.ghostTileMeshes[i];
      if (!tm) return;
      const c = anchorCol + dc;
      const r = anchorRow + dr;
      tm.position.set(
        gridToLocalX(r, this.config.rows),
        0.045,
        gridToLocalZ(c, this.config.cols)
      );
      (tm.material as THREE.MeshBasicMaterial).color.setHex(tileColor);
    });
  }

  private spawnParticles(worldX: number, worldY: number, worldZ: number, colorHex: number, count = 12): void {
    const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4 });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(worldX, worldY, worldZ);
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 1.6 + Math.random() * 2.6;
      this.particleContainer.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd, 2.8 + Math.random() * 2.8, Math.sin(angle) * spd),
        life: 0,
        maxLife: 0.45 + Math.random() * 0.25,
        rotSpeed: 4 + Math.random() * 6,
      });
    }
  }

  private emitWorldCallout(
    worldPos: THREE.Vector3,
    text: string,
    color: string,
    subtext?: string,
    variant: FloatingCallout['variant'] = 'default'
  ): void {
    _projVec.copy(worldPos).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = ((_projVec.x + 1) / 2) * rect.width;
    const y = ((-_projVec.y + 1) / 2) * rect.height;
    this.onCallout({
      id: this.calloutCounter++,
      text,
      subtext,
      color,
      x,
      y,
      variant,
    });
  }

  private triggerBoboShout(worldPos: THREE.Vector3, subtext: string, skipSpeech = false): void {
    this.boboCount++;
    this.shakeIntensity = 0.24;
    this.audio.playBoboShout(skipSpeech);
    this.emitWorldCallout(worldPos, 'BOBO!', '#ef4444', subtext, 'bobo');
    this.emitHud(true);
  }

  private tryPlaceAtHover(): void {
    if (this.phase !== 'playing' || !this.hoverCell) return;
    const inst = this.queue[this.selectedQueueIndex];
    if (!inst) return;

    const arch = COMMUTER_ARCHETYPES[inst.kind];
    const rotated = getRotatedCells(arch.cells, this.rotation);
    const bounds = getShapeBounds(rotated);
    const anchorCol = Math.max(
      0,
      Math.min(
        this.config.cols - bounds.width,
        this.hoverCell.col - Math.floor((bounds.width - 1) / 2)
      )
    );
    const anchorRow = Math.max(
      0,
      Math.min(
        this.config.rows - bounds.height,
        this.hoverCell.row - Math.floor((bounds.height - 1) / 2)
      )
    );

    const evalResult = this.evaluatePlacement(inst, anchorCol, anchorRow, this.rotation);
    if (!evalResult.valid) {
      const wx = gridToLocalX(anchorRow, this.config.rows);
      const wz = gridToLocalZ(anchorCol, this.config.cols);
      const boboQuips = [
        'Walang space diyan!',
        'Natamaan yung poste!',
        'Siksikan na!',
        'Rotate mo muna!',
      ];
      const quip = boboQuips[this.boboCount % boboQuips.length];
      this.triggerBoboShout(new THREE.Vector3(wx, 1.5, wz), quip);
      return;
    }

    // Commit placement
    const placedIdx = this.placed.length;
    for (const [c, r] of evalResult.cells) {
      this.grid[c][r] = placedIdx;
    }

    // Scoring & bonuses (including unique passenger traits!)
    let points = arch.basePoints;
    const worldCenter = new THREE.Vector3();
    for (const [c, r] of evalResult.cells) {
      worldCenter.x += gridToLocalX(r, this.config.rows);
      worldCenter.z += gridToLocalZ(c, this.config.cols);
    }
    worldCenter.divideScalar(evalResult.cells.length);
    worldCenter.y = 1.45;

    const bonusParts: string[] = [];
    let playedSpecialSound = false;

    if (evalResult.onPriority) {
      points *= 2;
      this.priorityMatches++;
      this.timer = Math.min(this.config.timerSeconds + 15, this.timer + this.config.priorityTimeBonus);
      bonusParts.push(`Priority 2x +${this.config.priorityTimeBonus}s`);
      this.audio.playPriorityBonus();
      playedSpecialSound = true;
      this.spawnParticles(worldCenter.x, 0.9, worldCenter.z, 0xfacc15, 16);
    }

    // Trait: flat bonus points on board (Taho Vendor, Balikbayan Box, Fiesta Squad)
    if (arch.bonusPointsOnBoard) {
      points += arch.bonusPointsOnBoard;
      bonusParts.push(`+${arch.bonusPointsOnBoard} Bonus`);
    }

    // Trait: extra timer seconds on board (Nurse, Padala Rider, Fiesta Squad)
    if (arch.bonusTimeOnBoard) {
      this.timer = Math.min(this.config.timerSeconds + 18, this.timer + arch.bonusTimeOnBoard);
      bonusParts.push(`+${arch.bonusTimeOnBoard}s`);
      if (!playedSpecialSound) {
        this.audio.playTimeBonus();
        playedSpecialSound = true;
      }
      this.spawnParticles(worldCenter.x, 1.1, worldCenter.z, 0x38bdf8, 12);
    }

    // Trait: neighbor/cozy bonus (Couple, Barkada Trio) when placed next to existing commuters
    if (arch.neighborBonus && evalResult.tightSides >= 2) {
      points += arch.neighborBonus;
      bonusParts.push(`Cozy +${arch.neighborBonus}`);
    }

    if (!playedSpecialSound) {
      this.audio.playBoard(this.comboStreak);
      this.spawnParticles(worldCenter.x, 0.7, worldCenter.z, arch.shirtColor, 10);
    }

    if (evalResult.tightSides >= 3) {
      points += 80;
      this.tightFits++;
      if (bonusParts.length === 0) bonusParts.push('Tight fit +80');
    }

    // Urgency save bonus: rescue a stressed commuter before they storm off
    if (inst.stress >= 65) {
      points += 50;
      bonusParts.push('Just in time +50');
    }

    let bonusLabel = bonusParts.join(' · ');

    // Check newly completed full rows across the width of the car (all usable cols in a row filled)
    let newFullRows = 0;
    for (let r = 0; r < this.config.rows; r++) {
      if (this.fullRowSet.has(r)) continue;
      let full = true;
      for (let c = 0; c < this.config.cols; c++) {
        if (this.grid[c][r] === -1) {
          full = false;
          break;
        }
      }
      if (full) {
        this.fullRowSet.add(r);
        newFullRows++;
        points += 250;
        this.spawnParticles(gridToLocalX(r, this.config.rows), 1.0, 0, 0x10b981, 14);
      }
    }
    if (newFullRows > 0) {
      this.audio.playRowComplete();
      bonusLabel = bonusLabel ? `${bonusLabel} · Full row!` : 'Full row +250';
    }

    this.comboStreak++;
    this.pax += arch.paxCount;
    this.score += points;

    // Create 3D voxel commuter group inside the train car
    const placedInst: CommuterInstance = { ...inst, rotation: this.rotation };
    const meshGroup = buildCommuterGroupMesh(this.textures, placedInst, false);
    meshGroup.position.set(
      gridToLocalX(anchorRow, this.config.rows),
      1.6,
      gridToLocalZ(anchorCol, this.config.cols)
    );
    this.placedContainer.add(meshGroup);

    this.placed.push({
      data: {
        instance: placedInst,
        anchorCol,
        anchorRow,
        cells: evalResult.cells,
        onPriority: evalResult.onPriority,
        tightSides: evalResult.tightSides,
        pointsAwarded: points,
      },
      group: meshGroup,
      dropProgress: 0,
      bouncePhase: Math.random() * Math.PI * 2,
      squeezeImpulse: 0,
    });

    this.shakeIntensity = newFullRows > 0 || evalResult.onPriority ? 0.16 : 0.06;

    this.emitWorldCallout(
      worldCenter,
      `+${points}`,
      evalResult.onPriority ? '#facc15' : newFullRows > 0 ? '#34d399' : '#f8fafc',
      bonusLabel || undefined
    );

    // Replace used queue item with a fresh Pinoy commuter
    this.queue.splice(this.selectedQueueIndex, 1);
    this.refillQueue(false);
    this.rotation = 0;
    this.clearGhost();
    this.rebuildQueueVisuals();
    this.emitHud(true);
  }

  // ---- Public Controls ----

  public startGame(difficulty?: DifficultyId): void {
    const nextDiff = difficulty ?? this.difficulty;
    this.difficulty = nextDiff;
    const cfg = DIFFICULTIES[nextDiff];
    this.rebuildTrainForConfig(cfg);

    this.pax = 0;
    this.score = 0;
    this.priorityMatches = 0;
    this.fullRowSet.clear();
    this.tightFits = 0;
    this.boboCount = 0;
    this.lateCount = 0;
    this.comboStreak = 0;
    this.squeezeCharges = 2;
    this.squeezeCooldown = 0;
    this.timer = cfg.timerSeconds;
    this.lastWarningSec = 999;
    this.summary = null;
    this.closedEarly = false;
    this.selectedQueueIndex = 0;
    this.rotation = 0;
    this.doorProgress = 1; // starts closed, slides open on arrival!
    this.trainX = -19;
    this.trainVel = 0;
    this.phase = 'arriving';
    this.phaseTimer = 0;

    this.refillQueue(true);
    this.rebuildQueueVisuals();
    this.clearGhost();
    this.audio.stopEndClips();
    this.audio.startBgMusic();
    this.audio.playArrivalChime();
    this.emitHud(true);
  }

  public setDifficultyPreview(difficulty: DifficultyId): void {
    if (this.difficulty === difficulty && this.phase === 'title') return;
    this.difficulty = difficulty;
    this.rebuildTrainForConfig(DIFFICULTIES[difficulty]);
    this.timer = DIFFICULTIES[difficulty].timerSeconds;
    this.refillQueue(true);
    this.rebuildQueueVisuals();
    this.emitHud(true);
  }

  public selectQueue(index: number): void {
    if (index < 0 || index >= this.queue.length) return;
    this.selectedQueueIndex = index;
    this.rotation = 0;
    this.clearGhost();
    this.syncQueueSelectionRings();
    this.audio.playSelect();
    this.updateGhostPreview();
    this.emitHud(true);
  }

  public rotateSelection(): void {
    if (this.phase !== 'playing') return;
    this.rotation = ((this.rotation + 1) % 4) as 0 | 1 | 2 | 3;
    this.audio.playRotate();
    this.updateGhostPreview();
    this.emitHud(true);
  }

  public undoLast(): void {
    if (this.phase !== 'playing' || this.placed.length === 0) return;
    const last = this.placed.pop()!;
    this.placedContainer.remove(last.group);

    for (const [c, r] of last.data.cells) {
      this.grid[c][r] = -1;
    }

    // Recalculate fullRowSet cleanly
    this.fullRowSet.clear();
    for (let r = 0; r < this.config.rows; r++) {
      let full = true;
      for (let c = 0; c < this.config.cols; c++) {
        if (this.grid[c][r] === -1) {
          full = false;
          break;
        }
      }
      if (full) this.fullRowSet.add(r);
    }

    const arch = COMMUTER_ARCHETYPES[last.data.instance.kind];
    this.pax = Math.max(0, this.pax - arch.paxCount);
    this.score = Math.max(0, this.score - last.data.pointsAwarded);
    if (last.data.onPriority) {
      this.priorityMatches = Math.max(0, this.priorityMatches - 1);
    }

    // Put commuter back at the front of the queue so player can repack immediately!
    this.queue.unshift({
      uid: last.data.instance.uid,
      kind: last.data.instance.kind,
      rotation: 0,
      colorVariant: last.data.instance.colorVariant,
      stress: 0,
    });
    if (this.queue.length > 4) this.queue.pop();
    this.selectedQueueIndex = 0;
    this.rotation = last.data.instance.rotation;
    this.clearGhost();
    this.rebuildQueueVisuals();
    this.audio.playUndo();
    this.emitHud(true);
  }

  public triggerSqueeze(): void {
    if (this.phase !== 'playing') return;
    if (this.squeezeCharges <= 0 || this.squeezeCooldown > 0) {
      this.triggerBoboShout(new THREE.Vector3(0, 1.8, 0.2), 'Cooldown pa!');
      return;
    }

    this.squeezeCharges--;
    this.squeezeCooldown = this.config.squeezeCooldownSeconds;
    const bonus = this.config.squeezeBonusSeconds;
    this.timer += bonus;
    this.shakeIntensity = 0.22;
    this.audio.playSqueeze();

    for (const pv of this.placed) {
      pv.squeezeImpulse = 1.0;
    }
    this.spawnParticles(0, 1.3, 0, 0xfacc15, 22);
    this.emitWorldCallout(
      new THREE.Vector3(0, 2.0, 0.2),
      `Squeeze! +${bonus}s`,
      '#facc15',
      'Kaya pa!'
    );
    this.emitHud(true);
  }

  public closeDoorsNow(early = true): void {
    if (this.phase !== 'playing') return;
    if (early && this.pax < 6) {
      this.triggerBoboShout(new THREE.Vector3(0, 1.8, 0.5), 'Ang luwag pa ng tren!');
    }
    this.closedEarly = early;
    this.phase = 'closing';
    this.phaseTimer = 0;
    this.clearGhost();
    this.syncQueueSelectionRings();
    this.audio.playDoorsClosing();
    this.emitHud(true);
  }

  public setTimeOfDay(mode: TimeOfDay): void {
    this.applyTimeOfDay(mode);
    this.emitHud(true);
  }

  public toggleMute(): void {
    this.audio.toggleMute();
    this.emitHud(true);
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'tactical' ? 'cinematic' : 'tactical';
    this.emitHud(true);
  }

  public returnToTitle(): void {
    this.phase = 'title';
    this.trainX = 0;
    this.doorProgress = 0;
    this.summary = null;
    this.clearGhost();
    this.rebuildTrainForConfig(this.config);
    this.audio.stopEndClips();
    this.refillQueue(true);
    this.rebuildQueueVisuals();
    this.emitHud(true);
  }

  private finalizeDepartureSummary(): void {
    const usableCells = this.countUsableCells();
    const cellsFilled = this.countFilledCells();
    const fillPercent = Math.round((cellsFilled / Math.max(1, usableCells)) * 100);
    const prevBest = this.bestScores[this.difficulty] ?? 0;
    const isNewBest = this.score > prevBest && this.score > 0;
    const { rank, label } = computeRank(this.pax, this.config.rankThresholds, fillPercent, isNewBest);
    if (isNewBest) {
      this.bestScores = { ...this.bestScores, [this.difficulty]: this.score };
      saveBestScores(this.bestScores);
    }

    this.summary = {
      difficulty: this.difficulty,
      stationName: this.config.stationName,
      paxBoarded: this.pax,
      groupsBoarded: this.placed.length,
      cellsFilled,
      totalUsableCells: usableCells,
      fillPercent,
      score: this.score,
      bestScore: this.bestScores[this.difficulty],
      isNewBest,
      priorityMatches: this.priorityMatches,
      fullRows: this.fullRowSet.size,
      tightFits: this.tightFits,
      boboCount: this.boboCount,
      lateCount: this.lateCount,
      timeRemaining: Math.ceil(this.timer),
      rank,
      rankLabel: label,
      closedEarly: this.closedEarly,
    };

    if (isNewBest) {
      this.audio.playWinClip();
    } else if (rank === 'C' || fillPercent < 30) {
      this.audio.playLoseClip();
    } else if (rank === 'S' || rank === 'A') {
      this.audio.playVictoryFanfare();
    }
    this.phase = 'results';
    this.emitHud(true);
  }

  // ---- Input Handlers ----

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  }

  private updatePointerNDC(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.hasPointer = true;
  }

  private raycastFloor(): { col: number; row: number } | null {
    if (!this.trainRig || !this.hasPointer) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.trainRig.floorHitPlane, false);
    if (hits.length === 0) return null;

    const localPt = this.trainRig.group.worldToLocal(_vec3.copy(hits[0].point));
    const row = Math.round(localPt.x / CELL_SIZE + (this.config.rows - 1) / 2);
    const col = Math.round(localPt.z / CELL_SIZE + (this.config.cols - 1) / 2);
    if (col < 0 || col >= this.config.cols || row < 0 || row >= this.config.rows) {
      return null;
    }
    return { col, row };
  }

  private handlePointerMove(e: PointerEvent): void {
    this.updatePointerNDC(e);
    if (this.phase !== 'playing') return;
    const now = performance.now();
    if (now - this.lastMoveRaycast < 24) return;
    this.lastMoveRaycast = now;

    this.hoverCell = this.raycastFloor();
    this.updateGhostPreview();
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.button === 2) return; // handled by contextmenu for rotation
    this.updatePointerNDC(e);
    if (this.phase !== 'playing') return;

    // 1. Check if player clicked a commuter waiting on the platform queue
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const qHits = this.raycaster.intersectObjects(
      this.queueVisuals.map((q) => q.hitBox),
      false
    );
    if (qHits.length > 0) {
      const idx = qHits[0].object.userData.queueIndex as number;
      this.selectQueue(idx);
      return;
    }

    // 2. Otherwise check train interior floor for boarding
    this.hoverCell = this.raycastFloor();
    if (this.hoverCell) {
      this.tryPlaceAtHover();
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.phase === 'playing') {
      if (e.code === 'KeyR') {
        e.preventDefault();
        this.rotateSelection();
      } else if (e.code === 'KeyZ') {
        e.preventDefault();
        this.undoLast();
      } else if (e.code === 'KeyE') {
        e.preventDefault();
        this.triggerSqueeze();
      } else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        this.closeDoorsNow(true);
      } else if (e.code === 'Digit1') {
        this.selectQueue(0);
      } else if (e.code === 'Digit2') {
        this.selectQueue(1);
      } else if (e.code === 'Digit3') {
        this.selectQueue(2);
      } else if (e.code === 'Digit4') {
        this.selectQueue(3);
      } else if (e.code === 'KeyC') {
        this.toggleCameraMode();
      } else if (e.code === 'KeyM') {
        this.toggleMute();
      }
    } else if (this.phase === 'results' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.startGame(this.difficulty);
    }
  }

  private emitHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmitMs < 110) return;
    this.lastHudEmitMs = now;

    this.onHudUpdate({
      phase: this.phase,
      difficulty: this.difficulty,
      timeOfDay: this.timeOfDay,
      stationName: this.config.stationName,
      nextStation: this.config.nextStation,
      timer: this.timer,
      maxTimer: this.config.timerSeconds,
      pax: this.pax,
      score: this.score,
      bestScores: this.bestScores,
      cellsFilled: this.countFilledCells(),
      usableCells: this.countUsableCells(),
      queue: this.queue.slice(),
      selectedQueueIndex: this.selectedQueueIndex,
      rotation: this.rotation,
      canUndo: this.placed.length > 0,
      squeezeCharges: this.squeezeCharges,
      squeezeCooldown: this.squeezeCooldown,
      squeezeMaxCooldown: this.config.squeezeCooldownSeconds,
      priorityMatches: this.priorityMatches,
      fullRows: this.fullRowSet.size,
      boboCount: this.boboCount,
      lateCount: this.lateCount,
      muted: this.audio.isMuted(),
      cameraMode: this.cameraMode,
      hoverStatus: this.hoverStatus,
      summary: this.summary,
    });
  }

  // ---- Main Render Loop (Software-WebGL Safe!) ----

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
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
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;
    this.elapsed += dt;

    this.updateSimulation(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateSimulation(dt: number): void {
    // 1. EDSA Traffic below
    for (const v of this.vehicles) {
      v.group.position.x += v.dir * v.speed * dt;
      if (v.dir === 1 && v.group.position.x > 52) v.group.position.x = -52;
      if (v.dir === -1 && v.group.position.x < -52) v.group.position.x = 52;
    }

    // 2. Drifting voxel clouds
    for (const c of this.clouds) {
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > 54) c.mesh.position.x = -54;
    }

    // 3. Phase machine
    if (this.phase === 'arriving') {
      this.phaseTimer += dt;
      this.trainX = THREE.MathUtils.damp(this.trainX, 0, 5.2, dt);
      if (Math.abs(this.trainX) < 0.08) {
        this.trainX = 0;
        this.doorProgress = THREE.MathUtils.damp(this.doorProgress, 0, 6.5, dt);
        if (this.doorProgress < 0.04) {
          this.doorProgress = 0;
          this.phase = 'playing';
          this.syncQueueSelectionRings();
          this.emitHud(true);
        }
      }
    } else if (this.phase === 'playing') {
      this.timer = Math.max(0, this.timer - dt);
      if (this.squeezeCooldown > 0) {
        this.squeezeCooldown = Math.max(0, this.squeezeCooldown - dt);
      }

      const secLeft = Math.ceil(this.timer);
      if (secLeft <= 10 && secLeft > 0 && secLeft < this.lastWarningSec) {
        this.lastWarningSec = secLeft;
        this.audio.playDoorWarningBeep();
      }

      // Advance waiting passenger stress (faster on harder difficulties and final 15s)
      const baseRate = this.difficulty === 'hard' ? 4.9 : this.difficulty === 'easy' ? 3.1 : 4.0;
      const urgencyMult = this.timer <= 15 ? 1.55 : 1.0;
      let walkedOut = false;

      for (let i = 0; i < this.queue.length; i++) {
        const inst = this.queue[i];
        const arch = COMMUTER_ARCHETYPES[inst.kind];
        const rate = baseRate * (arch.stressRate ?? 1.0) * urgencyMult;
        inst.stress = Math.min(100, inst.stress + dt * rate);

        if (inst.stress >= 100) {
          const slotX = -4.2 + i * 2.8;
          const slotZ = 4.9;
          this.lateCount++;
          this.comboStreak = 0;
          this.score = Math.max(0, this.score - 60);
          this.timer = Math.max(0.5, this.timer - 1.5);
          this.spawnParticles(slotX, 1.1, slotZ, 0xef4444, 12);
          this.spawnParticles(slotX, 1.2, slotZ, 0x94a3b8, 6);
          this.audio.playLoseClip();
          this.triggerBoboShout(new THREE.Vector3(slotX, 2.0, slotZ), 'Na-late na! Umalis!', true);
          this.queue[i] = this.makeCommuterInstance();
          if (i === this.selectedQueueIndex) {
            this.rotation = 0;
            this.clearGhost();
          }
          walkedOut = true;
        }
      }

      if (walkedOut) {
        this.rebuildQueueVisuals();
        this.emitHud(true);
      }

      if (this.timer <= 0) {
        this.closeDoorsNow(false);
      } else {
        this.emitHud(false);
      }
    } else if (this.phase === 'closing') {
      this.phaseTimer += dt;
      this.doorProgress = Math.min(1, this.doorProgress + dt * 1.45);
      if (this.phaseTimer >= 1.15) {
        this.phase = 'departing';
        this.phaseTimer = 0;
        this.trainVel = 0.5;
        this.audio.playTrainDepart();
        this.emitHud(true);
      }
    } else if (this.phase === 'departing') {
      this.phaseTimer += dt;
      this.trainVel += 12.5 * dt;
      this.trainX += this.trainVel * dt;
      if (this.phaseTimer >= 2.15) {
        this.finalizeDepartureSummary();
      }
    } else if (this.phase === 'title') {
      this.trainX = 0;
      this.doorProgress = 0;
    }

    // Apply train X & door leaf positions
    this.trainAnchor.position.x = this.trainX;
    if (this.trainRig) {
      for (const leaf of this.trainRig.doorLeaves) {
        leaf.mesh.position.x = THREE.MathUtils.lerp(leaf.openX, leaf.closedX, this.doorProgress);
      }
      // Door warning beacon colors
      const urgent = this.phase === 'closing' || this.phase === 'departing' || (this.phase === 'playing' && this.timer <= 10);
      const flashOn = Math.floor(this.elapsed * 7) % 2 === 0;
      const bColor = urgent ? (flashOn ? 0xef4444 : 0xf59e0b) : 0x10b981;
      for (const beacon of this.trainRig.beaconLights) {
        const mat = beacon.material as THREE.MeshStandardMaterial;
        mat.color.setHex(bColor);
        mat.emissive.setHex(bColor);
      }
    }

    // 4. Placed commuter drop & subtle alive breathing / squeeze animation
    for (const pv of this.placed) {
      if (pv.dropProgress < 1) {
        pv.dropProgress = Math.min(1, pv.dropProgress + dt * 5.2);
        const t = pv.dropProgress;
        // Ease-out bounce
        const ease = 1 - Math.pow(1 - t, 3);
        pv.group.position.y = (1 - ease) * 1.5;
        const squash = Math.sin(t * Math.PI) * 0.14;
        pv.group.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
      } else {
        const breathe = Math.sin(this.elapsed * 2.8 + pv.bouncePhase) * 0.02;
        if (pv.squeezeImpulse > 0) {
          pv.squeezeImpulse = Math.max(0, pv.squeezeImpulse - dt * 2.4);
          const hop = Math.sin(pv.squeezeImpulse * Math.PI * 2) * 0.25;
          pv.group.position.y = Math.max(0, hop);
          pv.group.scale.set(1.0 + pv.squeezeImpulse * 0.1, 1 - pv.squeezeImpulse * 0.12, 1.0 + pv.squeezeImpulse * 0.1);
        } else {
          pv.group.position.y = breathe;
          pv.group.scale.set(1, 1, 1);
        }
      }
    }

    // 5. Queue idle / stressed bob, results dance party, shiver, sweat drops, and 3D billboarded stress bar
    const showBars = this.phase === 'playing' || this.phase === 'arriving';
    const isDancing = this.phase === 'results';
    const confettiPalette = [0xfacc15, 0x38bdf8, 0xf43f5e, 0x34d399, 0xa855f7];

    this.queueVisuals.forEach((qv, idx) => {
      const inst = this.queue[idx];
      const stress = inst ? inst.stress : 0;
      const isSelected = idx === this.selectedQueueIndex && this.phase === 'playing';
      const isPanicking = this.phase === 'playing' && stress >= 75;
      const isHurrying = this.phase === 'playing' && stress >= 45 && stress < 75;

      if (isDancing) {
        const beat = this.elapsed * 9.6 + idx * 0.9;
        const hop = Math.abs(Math.sin(beat)) * (idx % 2 === 0 ? 0.32 : 0.24);
        const swayX = Math.sin(beat * 0.5) * (idx === 2 ? 0.2 : 0.12);
        const tiltZ = Math.sin(beat * 0.5) * 0.14;
        const twistY = Math.sin(beat * 0.5) * (idx === 1 ? 0.42 : 0.26);
        const squash = Math.sin(beat * 2) * 0.08;

        qv.group.position.x = qv.baseX + swayX;
        qv.group.position.y = PLATFORM_Y + hop;
        qv.group.position.z = qv.baseZ;
        qv.group.rotation.set(0, twistY, tiltZ);
        qv.group.scale.set(
          qv.baseScale * (1 + squash * 0.55),
          qv.baseScale * (1 - squash),
          qv.baseScale * (1 + squash * 0.55)
        );

        qv.danceRigs.forEach((rig, pIdx) => {
          const phase = beat + pIdx * 0.7;
          const style = (idx + pIdx) % 4;
          rig.person.rotation.y = rig.baseRotY + Math.sin(phase * 0.5) * 0.35;
          rig.head.rotation.z = Math.sin(phase) * 0.22;
          rig.head.rotation.x = Math.sin(phase * 2) * 0.14;

          if (style === 0) {
            // Hands-up bounce
            rig.leftArm.rotation.x = -2.6 + Math.sin(phase * 1.5) * 0.38;
            rig.rightArm.rotation.x = -2.6 - Math.sin(phase * 1.5) * 0.38;
            rig.leftArm.rotation.z = 0.28 + Math.sin(phase) * 0.18;
            rig.rightArm.rotation.z = -0.28 - Math.sin(phase) * 0.18;
          } else if (style === 1) {
            // Disco alternating pump
            rig.leftArm.rotation.x = -1.4 - Math.sin(phase) * 1.3;
            rig.rightArm.rotation.x = -1.4 + Math.sin(phase) * 1.3;
            rig.leftArm.rotation.z = 0.35;
            rig.rightArm.rotation.z = -0.35;
          } else if (style === 2) {
            // Cheeky Budots wing wave
            rig.leftArm.rotation.x = -0.75 + Math.sin(phase * 2) * 0.45;
            rig.rightArm.rotation.x = -0.75 - Math.sin(phase * 2) * 0.45;
            rig.leftArm.rotation.z = 0.7 + Math.sin(phase * 2) * 0.42;
            rig.rightArm.rotation.z = -0.7 - Math.sin(phase * 2) * 0.42;
          } else {
            // Wide jazz-hands jump wave
            rig.leftArm.rotation.x = -2.2 + Math.cos(phase) * 0.55;
            rig.rightArm.rotation.x = -2.2 + Math.cos(phase) * 0.55;
            rig.leftArm.rotation.z = 0.55 + Math.sin(phase) * 0.35;
            rig.rightArm.rotation.z = -0.55 - Math.sin(phase) * 0.35;
          }
        });

        // Celebratory confetti bursts around the dancing NPC pads
        qv.sweatTimer -= dt;
        if (qv.sweatTimer <= 0) {
          qv.sweatTimer = 0.45 + Math.random() * 0.4;
          const color = confettiPalette[(Math.floor(this.elapsed * 3) + idx) % confettiPalette.length];
          this.spawnParticles(qv.slotX, 1.35, qv.slotZ, color, 4);
        }
      } else {
        const bobFreq = isPanicking ? 11.5 : isHurrying ? 6.8 : isSelected ? 5.2 : 2.3;
        const bobAmp = isPanicking ? 0.14 : isSelected ? 0.12 : isHurrying ? 0.075 : 0.035;
        const bob = Math.sin(this.elapsed * bobFreq + idx * 1.1) * bobAmp;
        const shiverX = isPanicking ? Math.sin(this.elapsed * 26 + idx * 1.7) * 0.065 : 0;

        qv.group.position.x = qv.baseX + shiverX;
        qv.group.position.y = PLATFORM_Y + (isSelected ? 0.18 : 0) + Math.abs(bob) * (isPanicking ? 1.1 : 0.4) + (isPanicking ? 0 : bob);
        qv.group.position.z = qv.baseZ;
        qv.group.rotation.set(0, 0, 0);
        qv.group.scale.setScalar(qv.baseScale);

        qv.danceRigs.forEach((rig) => {
          rig.person.rotation.y = rig.baseRotY;
          rig.leftArm.rotation.set(0, 0, 0);
          rig.rightArm.rotation.set(0, 0, 0);
          rig.head.rotation.set(0, 0, 0);
        });

        // Sweat-drop particles when commuter is close to walking out
        if (isPanicking) {
          qv.sweatTimer -= dt;
          if (qv.sweatTimer <= 0) {
            qv.sweatTimer = stress >= 88 ? 0.38 : 0.68;
            this.spawnParticles(qv.slotX, 1.55, qv.slotZ, 0xbae6fd, 2);
          }
        }
      }

      // Sync floating 3D stress bar
      qv.stressBarGroup.visible = showBars;
      if (showBars) {
        const barShakeX = isPanicking ? Math.sin(this.elapsed * 30 + idx) * 0.035 : 0;
        qv.stressBarGroup.position.set(
          qv.slotX + barShakeX,
          qv.baseBarY + (isSelected ? 0.16 : 0) + Math.sin(this.elapsed * 3 + idx) * 0.025,
          qv.slotZ
        );
        qv.stressBarGroup.lookAt(this.camera.position);

        const frac = Math.max(0.03, Math.min(1, stress / 100));
        qv.stressFill.scale.x = frac;
        qv.stressFill.position.x = -(1.44 * (1 - frac)) / 2;

        if (stress >= 75) {
          const pulseRed = Math.floor(this.elapsed * 8 + idx) % 2 === 0;
          qv.stressFillMat.color.setHex(pulseRed ? 0xef4444 : 0xf97316);
        } else if (stress >= 45) {
          qv.stressFillMat.color.setHex(0xf59e0b);
        } else {
          qv.stressFillMat.color.setHex(0x10b981);
        }
      }
    });

    // 6. Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particleContainer.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 10.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotSpeed * dt;
      p.mesh.rotation.y += p.rotSpeed * 0.7 * dt;
      const scale = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(scale);
    }

    // 7. Smooth camera choreography
    let desiredPos: THREE.Vector3;
    let desiredTarget: THREE.Vector3;

    if (this.phase === 'title') {
      desiredPos = new THREE.Vector3(Math.sin(this.elapsed * 0.22) * 3.8, 9.2, 11.4);
      desiredTarget = new THREE.Vector3(0, 0.2, 0.4);
    } else if (this.phase === 'departing') {
      desiredPos = new THREE.Vector3(this.trainX * 0.3 + 4.5, 7.2, 11.6);
      desiredTarget = new THREE.Vector3(this.trainX * 0.65, 0.5, 0);
    } else if (this.cameraMode === 'cinematic') {
      desiredPos = new THREE.Vector3(-4.8, 7.6, 11.8);
      desiredTarget = new THREE.Vector3(0.4, 0.2, 0.9);
    } else {
      const zoomOut = this.config.rows >= 10 ? 1.1 : this.config.rows >= 9 ? 1.03 : 0.96;
      desiredPos = new THREE.Vector3(0, 11.0 * zoomOut, 9.6 * zoomOut);
      desiredTarget = new THREE.Vector3(0, 0.1, 1.35);
    }

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredPos.x, 4.0, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredPos.y, 4.0, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredPos.z, 4.0, dt);
    this.camTarget.x = THREE.MathUtils.damp(this.camTarget.x, desiredTarget.x, 4.5, dt);
    this.camTarget.y = THREE.MathUtils.damp(this.camTarget.y, desiredTarget.y, 4.5, dt);
    this.camTarget.z = THREE.MathUtils.damp(this.camTarget.z, desiredTarget.z, 4.5, dt);

    let sx = 0;
    let sy = 0;
    if (this.shakeIntensity > 0.005) {
      sx = (Math.random() - 0.5) * this.shakeIntensity;
      sy = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 10, dt);
    }

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camTarget);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResizeBound);
    window.removeEventListener('keydown', this.handleKeyDownBound);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointermove', this.handlePointerMoveBound);
    canvas.removeEventListener('pointerdown', this.handlePointerDownBound);
    canvas.removeEventListener('contextmenu', this.handleContextMenuBound);
    canvas.removeEventListener('webglcontextlost', this.handleContextLostBound);

    this.audio.dispose();
    this.textures.dispose();
    this.particleGeo.dispose();
    this.stressBorderGeo.dispose();
    this.stressTrackGeo.dispose();
    this.stressFillGeo.dispose();
    this.stressBorderMat.dispose();
    this.stressTrackMat.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
