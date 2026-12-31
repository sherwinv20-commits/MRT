import * as THREE from 'three';
import {
  COMMUTER_ARCHETYPES,
  CommuterInstance,
  DifficultyConfig,
  getRotatedCells,
} from './types';
import { VoxelTexturePack } from './voxelTextures';

export const CELL_SIZE = 1.0;
export const TRAIN_FLOOR_Y = 0.0;
export const PLATFORM_Y = 0.0;

export function gridToLocalX(row: number, rows: number): number {
  return (row - (rows - 1) / 2) * CELL_SIZE;
}

export function gridToLocalZ(col: number, cols: number): number {
  return (col - (cols - 1) / 2) * CELL_SIZE;
}

const SKIN_TONES = [0xf2c29b, 0xd8a074, 0xc08558];
const PANTS_COLORS = [0x1e293b, 0x334155, 0x1e3a5f, 0x3f3f46, 0x44403c];
const HAIR_COLORS = [0x1c1917, 0x292524, 0x0f172a, 0x451a03];
const ALT_SHIRTS = [0x2563eb, 0x059669, 0xe11d48, 0x7c3aed, 0x0891b2, 0xd97706, 0xf43f5e];

export interface TrainRig {
  group: THREE.Group;
  doorLeaves: Array<{ mesh: THREE.Mesh; openX: number; closedX: number }>;
  beaconLights: THREE.Mesh[];
  interiorTiles: THREE.Mesh[];
  floorHitPlane: THREE.Mesh;
  polePositions: Array<{ col: number; row: number }>;
  prioritySet: Set<string>;
}

/** Shared disposable box helper to build crisp voxel figures grounded at y=0. */
function makeBox(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  return m;
}

/**
 * Builds a single Minecraft-proportioned Pinoy voxel character grounded at y=0.
 */
function buildVoxelPerson(
  textures: VoxelTexturePack,
  shirtHex: number,
  accentHex: number,
  variant: number,
  options: {
    isLola?: boolean;
    isWorker?: boolean;
    isStudent?: boolean;
    isCourier?: boolean;
    isNurse?: boolean;
    isGuard?: boolean;
    hasBriefcase?: boolean;
    hasBayong?: boolean;
    hasCoffee?: boolean;
    ghostMode?: boolean;
  } = {}
): THREE.Group {
  const person = new THREE.Group();
  const matProps = options.ghostMode
    ? { transparent: true, opacity: 0.62, depthWrite: false, roughness: 0.7 }
    : { roughness: 0.78, metalness: 0.04 };

  const skinColor = options.isLola ? 0xe3b289 : SKIN_TONES[variant % SKIN_TONES.length];
  const pantsColor = options.isLola ? 0x6d28d9 : options.isStudent ? 0x1e3a8a : PANTS_COLORS[variant % PANTS_COLORS.length];
  const hairColor = options.isLola ? 0xd1d5db : HAIR_COLORS[variant % HAIR_COLORS.length];

  const faceTex = options.isLola
    ? textures.faceLola
    : variant % 3 === 0
      ? textures.faceLight
      : variant % 3 === 1
        ? textures.faceTan
        : textures.faceDeep;

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, ...matProps });
  const faceMat = options.ghostMode
    ? new THREE.MeshStandardMaterial({ color: skinColor, ...matProps })
    : new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.76 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, ...matProps });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, ...matProps });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.55, metalness: 0.1, ...(options.ghostMode ? { transparent: true, opacity: 0.62, depthWrite: false } : {}) });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, ...matProps });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, ...(options.ghostMode ? { transparent: true, opacity: 0.62, depthWrite: false } : {}) });

  const cast = !options.ghostMode;

  // Shoes (y: 0 -> 0.10)
  person.add(makeBox(0.2, 0.1, 0.24, shoeMat, -0.11, 0.05, 0.02, cast, true));
  person.add(makeBox(0.2, 0.1, 0.24, shoeMat, 0.11, 0.05, 0.02, cast, true));

  // Legs (y: 0.10 -> 0.52)
  person.add(makeBox(0.19, 0.42, 0.2, pantsMat, -0.11, 0.31, 0, cast, true));
  person.add(makeBox(0.19, 0.42, 0.2, pantsMat, 0.11, 0.31, 0, cast, true));

  // Torso (y: 0.52 -> 0.98)
  person.add(makeBox(0.42, 0.46, 0.24, shirtMat, 0, 0.75, 0, cast, true));

  // Vest / Tie / ID lanyard accent on front
  if (options.isWorker) {
    person.add(makeBox(0.44, 0.1, 0.26, new THREE.MeshStandardMaterial({ color: 0xd9f99d, roughness: 0.4, ...(options.ghostMode ? { transparent: true, opacity: 0.6, depthWrite: false } : {}) }), 0, 0.76, 0, false, false));
  } else if (options.isStudent) {
    person.add(makeBox(0.12, 0.2, 0.04, accentMat, 0, 0.85, 0.13, false, false));
  } else {
    person.add(makeBox(0.08, 0.26, 0.03, accentMat, 0, 0.8, 0.13, false, false));
  }

  // Arms
  person.add(makeBox(0.15, 0.42, 0.18, options.isStudent ? shirtMat : shirtMat, -0.29, 0.74, 0, cast, true));
  person.add(makeBox(0.15, 0.42, 0.18, shirtMat, 0.29, 0.74, 0, cast, true));
  // Hands
  person.add(makeBox(0.13, 0.1, 0.14, skinMat, -0.29, 0.5, 0, false, false));
  person.add(makeBox(0.13, 0.1, 0.14, skinMat, 0.29, 0.5, 0, false, false));

  // Head (y: 0.98 -> 1.40) — multi-material so front (+Z) shows pixel face
  const headGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
  const headMaterials = [skinMat, skinMat, hairMat, skinMat, faceMat, hairMat];
  const head = new THREE.Mesh(headGeo, headMaterials);
  head.position.set(0, 1.19, 0);
  head.castShadow = cast;
  head.receiveShadow = true;
  person.add(head);

  // Hair cap / bun / hard hat
  if (options.isLola) {
    // Silver bun + glasses rim + priority gold pin glow
    person.add(makeBox(0.22, 0.2, 0.16, hairMat, 0, 1.24, -0.26, cast, true));
    // Woven bayong basket held on right side
    if (options.hasBayong) {
      const bayMat = options.ghostMode
        ? accentMat
        : new THREE.MeshStandardMaterial({ map: textures.bayongWeave, roughness: 0.88 });
      person.add(makeBox(0.24, 0.26, 0.28, bayMat, 0.34, 0.34, 0.08, cast, true));
      // Gold halo marker tile at base so players instantly spot Priority Lola!
      if (!options.ghostMode) {
        const marker = new THREE.Mesh(
          new THREE.BoxGeometry(0.84, 0.04, 0.84),
          new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.55 })
        );
        marker.position.set(0, 0.025, 0);
        person.add(marker);
      }
    }
  } else if (options.isWorker) {
    const hatMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.32, metalness: 0.15, ...(options.ghostMode ? { transparent: true, opacity: 0.62, depthWrite: false } : {}) });
    person.add(makeBox(0.48, 0.14, 0.48, hatMat, 0, 1.42, 0, cast, true));
    person.add(makeBox(0.44, 0.05, 0.58, hatMat, 0, 1.37, 0.04, cast, true));
  } else if (options.isNurse) {
    const capMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, ...(options.ghostMode ? { transparent: true, opacity: 0.62, depthWrite: false } : {}) });
    person.add(makeBox(0.44, 0.12, 0.32, capMat, 0, 1.43, -0.02, cast, true));
    // Crisp red cross pixel mark on front of nurse cap
    person.add(makeBox(0.14, 0.05, 0.04, new THREE.MeshStandardMaterial({ color: 0xef4444 }), 0, 1.43, 0.15, false, false));
    person.add(makeBox(0.05, 0.11, 0.04, new THREE.MeshStandardMaterial({ color: 0xef4444 }), 0, 1.43, 0.15, false, false));
  } else if (options.isGuard) {
    const guardCap = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.4 });
    person.add(makeBox(0.48, 0.14, 0.48, guardCap, 0, 1.42, 0, cast, true));
    person.add(makeBox(0.42, 0.06, 0.24, new THREE.MeshStandardMaterial({ color: 0x0f172a }), 0, 1.37, 0.26, false, false));
    // Handheld metal detector wand
    person.add(makeBox(0.08, 0.42, 0.08, new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.3 }), 0.34, 0.65, 0.22, cast, true));
    person.add(makeBox(0.12, 0.1, 0.16, new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.5 }), 0.34, 0.86, 0.26, false, false));
  } else {
    person.add(makeBox(0.46, 0.1, 0.46, hairMat, 0, 1.41, 0, cast, true));
  }

  if (options.isCourier) {
    const capMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5 });
    person.add(makeBox(0.46, 0.1, 0.5, capMat, 0, 1.4, 0.05, cast, true));
  }

  if (options.hasBriefcase) {
    const caseMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.5, metalness: 0.2, ...(options.ghostMode ? { transparent: true, opacity: 0.62, depthWrite: false } : {}) });
    person.add(makeBox(0.12, 0.24, 0.3, caseMat, -0.34, 0.36, 0.04, cast, true));
  }

  if (options.hasCoffee) {
    person.add(makeBox(0.1, 0.14, 0.1, new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }), 0.3, 0.56, 0.12, false, false));
  }

  // Rotate slightly? No, default faces +Z (toward camera/door), caller rotates whole group as desired
  return person;
}

function buildAccessoryBlock(
  textures: VoxelTexturePack,
  role: 'backpack' | 'box' | 'umbrella' | 'luggage' | 'taho',
  accentHex: number,
  ghostMode = false
): THREE.Group {
  const g = new THREE.Group();
  const cast = !ghostMode;
  const matProps = ghostMode ? { transparent: true, opacity: 0.62, depthWrite: false } : {};

  if (role === 'taho') {
    // Classic Pinoy stainless-steel twin taho buckets on a wooden shoulder yoke!
    const steelBucket = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.78, ...matProps });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5, ...matProps });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85, ...matProps });
    g.add(makeBox(0.38, 0.56, 0.38, steelBucket, -0.22, 0.28, 0, cast, true));
    g.add(makeBox(0.38, 0.56, 0.38, steelBucket, 0.22, 0.28, 0, cast, true));
    g.add(makeBox(0.4, 0.08, 0.4, lidMat, -0.22, 0.58, 0, false, false));
    g.add(makeBox(0.4, 0.08, 0.4, lidMat, 0.22, 0.58, 0, false, false));
    g.add(makeBox(0.86, 0.09, 0.14, woodMat, 0, 0.66, 0, cast, true));
  } else if (role === 'backpack') {
    const bagMat = new THREE.MeshStandardMaterial({ color: accentHex === 0xf8fafc ? 0x0f766e : accentHex, roughness: 0.8, ...matProps });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.5, ...matProps });
    g.add(makeBox(0.62, 0.62, 0.52, bagMat, 0, 0.34, 0, cast, true));
    g.add(makeBox(0.46, 0.26, 0.14, trimMat, 0, 0.24, 0.28, cast, true));
    g.add(makeBox(0.28, 0.14, 0.14, trimMat, 0, 0.68, 0, false, false));
  } else if (role === 'box') {
    const boxMat = ghostMode
      ? new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85, ...matProps })
      : new THREE.MeshStandardMaterial({ map: textures.cardboardBox, roughness: 0.9 });
    g.add(makeBox(0.78, 0.72, 0.78, boxMat, 0, 0.36, 0, cast, true));
    g.add(makeBox(0.6, 0.28, 0.58, boxMat, 0, 0.86, 0, cast, true));
  } else if (role === 'luggage') {
    const caseMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.45, metalness: 0.2, ...matProps });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8, ...matProps });
    g.add(makeBox(0.58, 0.76, 0.44, caseMat, 0, 0.42, 0, cast, true));
    g.add(makeBox(0.18, 0.3, 0.08, wheelMat, 0, 0.92, -0.06, false, false));
    g.add(makeBox(0.12, 0.08, 0.12, wheelMat, -0.2, 0.04, 0.14, false, false));
    g.add(makeBox(0.12, 0.08, 0.12, wheelMat, 0.2, 0.04, 0.14, false, false));
  } else {
    // Umbrella / long duffel bag lying horizontally inside tile
    const umbMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.55, ...matProps });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.5, ...matProps });
    g.add(makeBox(0.68, 0.42, 0.46, umbMat, 0, 0.21, 0, cast, true));
    g.add(makeBox(0.72, 0.12, 0.48, stripeMat, 0, 0.32, 0, false, false));
    // Standing folded umbrella sticking up
    g.add(makeBox(0.14, 0.95, 0.14, stripeMat, 0, 0.5, 0, cast, true));
  }

  return g;
}

/**
 * Builds a complete multi-tile voxel commuter group aligned so its rotated local
 * cells sit cleanly at `(c * CELL_SIZE, 0, r * CELL_SIZE)` where:
 *   local X = row * CELL_SIZE
 *   local Z = col * CELL_SIZE
 */
export function buildCommuterGroupMesh(
  textures: VoxelTexturePack,
  instance: CommuterInstance,
  ghostMode = false
): THREE.Group {
  const arch = COMMUTER_ARCHETYPES[instance.kind];
  const rotated = getRotatedCells(arch.cells, instance.rotation);
  const root = new THREE.Group();

  // Subtle base pad on real placed commuters for crisp voxel grid readability
  const baseColor = arch.isPriority ? 0xfacc15 : arch.shirtColor;

  rotated.forEach(([col, row], i) => {
    const role = arch.cellRoles[i] ?? 'person';
    const x = row * CELL_SIZE;
    const z = col * CELL_SIZE;

    let part: THREE.Group;
    if (role === 'person' || role === 'personAlt') {
      const shirt =
        role === 'personAlt'
          ? arch.accentColor
          : instance.kind === 'office'
            ? ALT_SHIRTS[instance.colorVariant % ALT_SHIRTS.length]
            : arch.shirtColor;
      part = buildVoxelPerson(textures, shirt, arch.accentColor, instance.colorVariant + i, {
        isLola: instance.kind === 'lola',
        isWorker: instance.kind === 'worker',
        isStudent: instance.kind === 'student',
        isCourier: instance.kind === 'courier',
        isNurse: instance.kind === 'nurse',
        hasBriefcase: instance.kind === 'office',
        hasBayong: instance.kind === 'lola',
        hasCoffee: instance.kind === 'office' && instance.colorVariant % 2 === 0,
        ghostMode,
      });
    } else {
      part = buildAccessoryBlock(textures, role, arch.accentColor, ghostMode);
    }

    part.position.set(x, 0, z);
    // Face toward platform/camera lightly varied for personality
    if (!ghostMode && (role === 'person' || role === 'personAlt')) {
      part.rotation.y = (i % 2 === 0 ? 0.1 : -0.1) + ((instance.colorVariant % 3) - 1) * 0.08;
    }
    root.add(part);

    if (!ghostMode) {
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(0.88, 0.045, 0.88),
        new THREE.MeshStandardMaterial({
          color: baseColor,
          roughness: 0.85,
          transparent: true,
          opacity: arch.isPriority ? 0.45 : 0.22,
        })
      );
      pad.position.set(x, 0.022, z);
      pad.receiveShadow = true;
      root.add(pad);
    }
  });

  return root;
}

/**
 * Builds the iconic Manila MRT-3 elevated train car with an open cutaway roof
 * so players can see clearly inside the voxel tile grid.
 */
export function buildMrtTrain(textures: VoxelTexturePack, config: DifficultyConfig): TrainRig {
  const { cols, rows, poles, priorityCells, doorRows } = config;
  const trainLen = rows * CELL_SIZE + 2.4;
  const trainWid = cols * CELL_SIZE + 0.56;
  const halfLen = trainLen / 2;
  const halfWid = trainWid / 2;

  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    map: textures.trainSteel,
    roughness: 0.34,
    metalness: 0.62,
  });
  const blueMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.36,
    metalness: 0.28,
  });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.35,
    metalness: 0.18,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.5,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    map: textures.windowGlass,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.84,
  });

  // Underbody chassis skirt
  group.add(makeBox(trainLen, 0.52, trainWid + 0.08, darkMetal, 0, -0.28, 0, true, true));

  // Two bogie wheel trucks resting on rails (y = -0.95)
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.72 });
  for (const bx of [-halfLen + 2.1, halfLen - 2.1]) {
    group.add(makeBox(2.2, 0.24, trainWid - 0.5, darkMetal, bx, -0.62, 0, true, true));
    for (const wx of [bx - 0.65, bx + 0.65]) {
      for (const wz of [-halfWid + 0.7, halfWid - 0.7]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.2, 12), wheelMat);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(wx, -0.68, wz);
        wheel.castShadow = true;
        group.add(wheel);
      }
    }
  }

  // Interior tile grid (cols x rows) flush at y = 0.0
  const prioritySet = new Set(priorityCells.map(([c, r]) => `${c},${r}`));
  const doorRowSet = new Set(doorRows);
  const poleSet = new Set(poles.map(([c, r]) => `${c},${r}`));
  const interiorTiles: THREE.Mesh[] = [];

  const floorGeo = new THREE.BoxGeometry(CELL_SIZE - 0.04, 0.12, CELL_SIZE - 0.04);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const key = `${c},${r}`;
      const isPriority = prioritySet.has(key);
      const isDoor = c === cols - 1 && doorRowSet.has(r);
      const tex = isPriority
        ? textures.trainFloorPriority
        : isDoor
          ? textures.trainFloorDoor
          : textures.trainFloor;
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: isPriority ? 0.65 : 0.78,
        metalness: 0.04,
      });
      const tile = new THREE.Mesh(floorGeo, mat);
      tile.position.set(gridToLocalX(r, rows), -0.06, gridToLocalZ(c, cols));
      tile.receiveShadow = true;
      tile.userData = { col: c, row: r, isPriority };
      group.add(tile);
      interiorTiles.push(tile);
    }
  }

  // Thin dark floor bed beneath tile seams
  group.add(makeBox(rows * CELL_SIZE + 0.16, 0.08, cols * CELL_SIZE + 0.16, darkMetal, 0, -0.09, 0, false, true));

  // Grab-poles (yellow vertical handrails anchored to specific obstacle cells)
  const polePositions: Array<{ col: number; row: number }> = [];
  for (const [col, row] of poles) {
    polePositions.push({ col, row });
    const px = gridToLocalX(row, rows);
    const pz = gridToLocalZ(col, cols);
    // Floor warning base
    const base = makeBox(0.56, 0.07, 0.56, darkMetal, px, 0.035, pz, true, true);
    group.add(base);
    const ring = makeBox(0.64, 0.04, 0.64, yellowMat, px, 0.02, pz, false, true);
    group.add(ring);
    // Vertical yellow MRT handrail pole
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 2.05, 8), yellowMat);
    pole.position.set(px, 1.05, pz);
    pole.castShadow = true;
    group.add(pole);
    // Small top collar
    group.add(makeBox(0.24, 0.12, 0.24, darkMetal, px, 2.06, pz, false, false));
  }

  // Back wall (-Z side, full height with windows & MRT-3 stripes)
  const backZ = -halfWid + 0.1;
  group.add(makeBox(trainLen, 0.85, 0.22, steelMat, 0, 0.42, backZ, true, true));
  // Blue/Yellow exterior accent stripes visible on back lip
  group.add(makeBox(trainLen + 0.02, 0.18, 0.26, blueMat, 0, 0.72, backZ - 0.02, false, false));
  group.add(makeBox(trainLen + 0.02, 0.12, 0.26, yellowMat, 0, 0.54, backZ - 0.02, false, false));
  // Overhead window band & rail pillars along back wall
  const numBays = Math.max(3, Math.floor(rows / 2));
  const baySpan = (rows * CELL_SIZE) / numBays;
  for (let i = 0; i <= numBays; i++) {
    const px = -((rows * CELL_SIZE) / 2) + i * baySpan;
    group.add(makeBox(0.24, 1.32, 0.22, steelMat, px, 1.48, backZ, true, true));
  }
  group.add(makeBox(rows * CELL_SIZE, 0.92, 0.08, glassMat, 0, 1.36, backZ, false, false));
  // Back top header beam & overhead route strip
  group.add(makeBox(trainLen, 0.34, 0.34, steelMat, 0, 2.06, backZ + 0.04, true, true));
  const destSign = textures.makeDestinationSign('NORTH AVE ▸ TAFT');
  const stripMat = new THREE.MeshStandardMaterial({ map: destSign, roughness: 0.4 });
  group.add(makeBox(3.4, 0.24, 0.06, stripMat, 0, 2.04, backZ + 0.22, false, false));
  // Subtle interior bench backrest rail along back wall
  group.add(makeBox(rows * CELL_SIZE - 0.2, 0.08, 0.14, blueMat, 0, 0.9, backZ + 0.14, false, false));

  // Front & Rear Cabs (-X tail cab, +X lead nose cab)
  for (const dir of [-1, 1]) {
    const cabX = dir * (rows * CELL_SIZE / 2 + 0.62);
    // Cab base hull
    group.add(makeBox(1.2, 2.24, trainWid, steelMat, cabX, 1.12, 0, true, true));
    // Classic MRT-3 blue/yellow nose bands
    group.add(makeBox(1.24, 0.34, trainWid + 0.04, blueMat, cabX + dir * 0.02, 0.72, 0, false, false));
    group.add(makeBox(1.24, 0.2, trainWid + 0.04, yellowMat, cabX + dir * 0.02, 0.46, 0, false, false));
    // Stepped cab roof cap with AC unit
    group.add(makeBox(1.28, 0.26, trainWid + 0.06, steelMat, cabX, 2.34, 0, true, true));
    group.add(makeBox(0.75, 0.22, 1.8, darkMetal, cabX - dir * 0.06, 2.58, 0, true, true));
    // Windshield on outer end
    const noseX = cabX + dir * 0.62;
    group.add(makeBox(0.08, 0.78, trainWid - 0.9, darkMetal, noseX, 1.48, 0, false, false));
    group.add(makeBox(0.1, 0.62, trainWid - 1.06, glassMat, noseX + dir * 0.01, 1.48, 0, false, false));
    // Headlights (warm cream at +X front, red taillights at -X rear)
    const lampColor = dir === 1 ? 0xfef08a : 0xef4444;
    const lampMat = new THREE.MeshStandardMaterial({
      color: lampColor,
      emissive: lampColor,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    group.add(makeBox(0.1, 0.18, 0.42, lampMat, noseX + dir * 0.02, 0.32, -1.1, false, false));
    group.add(makeBox(0.1, 0.18, 0.42, lampMat, noseX + dir * 0.02, 0.32, 1.1, false, false));
    // Destination LED header above windshield
    const headTex = textures.makeDestinationSign(dir === 1 ? 'AYALA' : 'MRT-3');
    group.add(makeBox(0.08, 0.22, 1.4, new THREE.MeshStandardMaterial({ map: headTex, roughness: 0.3 }), noseX + dir * 0.02, 2.02, 0, false, false));
    // Bumper bar
    group.add(makeBox(0.24, 0.26, trainWid - 0.2, darkMetal, noseX + dir * 0.08, -0.22, 0, true, true));
  }

  // Front Platform-Facing Wall (+Z side): Cutaway low mullions + Animated Sliding Doors!
  const frontZ = halfWid - 0.1;
  const doorLeaves: TrainRig['doorLeaves'] = [];
  const beaconLights: THREE.Mesh[] = [];

  for (let r = 0; r < rows; r++) {
    const rx = gridToLocalX(r, rows);
    const isDoor = doorRowSet.has(r);
    if (!isDoor) {
      // Low cutaway side sill so interior stays 100% readable!
      group.add(makeBox(CELL_SIZE, 0.42, 0.18, steelMat, rx, 0.21, frontZ, true, true));
      group.add(makeBox(CELL_SIZE + 0.01, 0.14, 0.2, blueMat, rx, 0.42, frontZ, false, false));
      group.add(makeBox(CELL_SIZE + 0.01, 0.09, 0.2, yellowMat, rx, 0.24, frontZ, false, false));
    } else {
      // Door threshold sill
      group.add(makeBox(CELL_SIZE, 0.05, 0.22, yellowMat, rx, 0.025, frontZ, false, true));
      // Sliding door leaf (retracted outward when open, slides shut to rx when closing)
      const isPairLeft = !doorRowSet.has(r - 1) || (r > 0 && (r % 2 === 1 && doorRowSet.has(r + 1)));
      const slideDir = isPairLeft ? -1 : 1;
      // Classic Iconic BLUE MRT-3 Sliding Door Leaf!
      const doorMat = new THREE.MeshStandardMaterial({
        color: 0x1d4ed8,
        roughness: 0.28,
        metalness: 0.42,
      });
      const doorTrimMat = new THREE.MeshStandardMaterial({
        color: 0x1e3a8a,
        roughness: 0.35,
        metalness: 0.5,
      });
      const leaf = makeBox(CELL_SIZE - 0.04, 1.46, 0.11, doorMat, rx + slideDir * 0.92, 0.75, frontZ, true, true);
      // Darker blue outer border + bold yellow MRT safety stripe + sky glass window
      leaf.add(makeBox(CELL_SIZE - 0.02, 0.14, 0.13, doorTrimMat, 0, -0.66, 0, false, false));
      leaf.add(makeBox(CELL_SIZE - 0.02, 0.16, 0.13, yellowMat, 0, -0.34, 0, false, false));
      leaf.add(makeBox(CELL_SIZE - 0.02, 0.1, 0.13, doorTrimMat, 0, 0.68, 0, false, false));
      leaf.add(makeBox(0.58, 0.56, 0.13, glassMat, 0, 0.22, 0, false, false));
      // Vertical rubber door seal strip on inner meeting edge
      leaf.add(makeBox(0.08, 1.46, 0.13, darkMetal, -slideDir * 0.44, 0, 0, false, false));
      group.add(leaf);
      doorLeaves.push({
        mesh: leaf,
        openX: rx + slideDir * 0.94,
        closedX: rx,
      });

      // Door warning beacon light sitting low on the corner edge
      if (isPairLeft) {
        const beaconMat = new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x10b981,
          emissiveIntensity: 0.9,
          roughness: 0.2,
        });
        const beacon = makeBox(0.18, 0.18, 0.18, beaconMat, rx + 0.5, 0.56, frontZ + 0.06, false, false);
        group.add(beacon);
        beaconLights.push(beacon);
      }
    }
  }

  // Invisible hit plane across the interior floor for snappy raycasting
  const floorHitPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(rows * CELL_SIZE, cols * CELL_SIZE),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  floorHitPlane.rotation.x = -Math.PI / 2;
  floorHitPlane.position.set(0, 0.02, 0);
  floorHitPlane.name = 'train-floor-hit';
  group.add(floorHitPlane);

  // Subtle pole warning decals on the interior grid
  for (const [c, r] of poles) {
    if (poleSet.has(`${c},${r}`)) {
      // already built pole
    }
  }

  return {
    group,
    doorLeaves,
    beaconLights,
    interiorTiles,
    floorHitPlane,
    polePositions,
    prioritySet,
  };
}

/**
 * Builds a colorful Philippine voxel vehicle (jeepney, bus, or sedan) for EDSA highway below!
 */
export function buildEdsaVehicle(type: 'jeepney' | 'bus' | 'taxi' | 'car', seed: number): THREE.Group {
  const g = new THREE.Group();
  const jeepColors = [0xdc2626, 0xfacc15, 0x2563eb, 0x16a34a, 0xec4899, 0xf97316];
  const primary =
    type === 'taxi'
      ? 0xf8fafc
      : type === 'bus'
        ? seed % 2 === 0
          ? 0xfacc15
          : 0x0284c7
        : jeepColors[seed % jeepColors.length];

  const bodyMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.45, metalness: 0.25 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2 });

  if (type === 'jeepney') {
    // Iconic boxy Philippine Jeepney silhouette!
    g.add(makeBox(4.2, 1.0, 1.75, bodyMat, 0, 0.85, 0, false, false));
    g.add(makeBox(1.2, 0.55, 1.55, new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.75 }), 1.55, 0.65, 0, false, false));
    g.add(makeBox(3.1, 0.62, 1.65, glassMat, -0.45, 1.38, 0, false, false));
    g.add(makeBox(3.4, 0.16, 1.85, trimMat, -0.35, 1.76, 0, false, false));
    // Roof rack + sign board
    g.add(makeBox(0.3, 0.22, 1.0, new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.3 }), 1.15, 1.88, 0, false, false));
    // Wheels
    for (const wx of [-1.25, 1.25]) {
      for (const wz of [-0.9, 0.9]) {
        g.add(makeBox(0.6, 0.6, 0.25, wheelMat, wx, 0.3, wz, false, false));
      }
    }
  } else if (type === 'bus') {
    g.add(makeBox(7.2, 2.2, 2.1, bodyMat, 0, 1.5, 0, false, false));
    g.add(makeBox(7.24, 0.65, 2.14, glassMat, 0, 1.85, 0, false, false));
    g.add(makeBox(7.24, 0.25, 2.14, darkMat, 0, 0.9, 0, false, false));
    for (const wx of [-2.2, 2.2]) {
      for (const wz of [-1.05, 1.05]) {
        g.add(makeBox(0.75, 0.75, 0.28, wheelMat, wx, 0.38, wz, false, false));
      }
    }
  } else {
    g.add(makeBox(3.2, 0.65, 1.55, bodyMat, 0, 0.65, 0, false, false));
    g.add(makeBox(1.8, 0.52, 1.4, glassMat, -0.1, 1.2, 0, false, false));
    if (type === 'taxi') {
      g.add(makeBox(0.45, 0.18, 0.32, trimMat, -0.1, 1.54, 0, false, false));
    }
    for (const wx of [-1.0, 1.0]) {
      for (const wz of [-0.8, 0.8]) {
        g.add(makeBox(0.52, 0.52, 0.22, wheelMat, wx, 0.26, wz, false, false));
      }
    }
  }

  // Headlights & Taillights
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const frontX = type === 'bus' ? 3.62 : type === 'jeepney' ? 2.18 : 1.62;
  g.add(makeBox(0.08, 0.2, 0.3, headMat, frontX, 0.62, -0.55, false, false));
  g.add(makeBox(0.08, 0.2, 0.3, headMat, frontX, 0.62, 0.55, false, false));
  g.add(makeBox(0.08, 0.2, 0.3, tailMat, -frontX, 0.62, -0.55, false, false));
  g.add(makeBox(0.08, 0.2, 0.3, tailMat, -frontX, 0.62, 0.55, false, false));

  return g;
}

/**
 * Builds a blocky Minecraft-style Philippine tropical palm / street tree.
 */
export function buildVoxelPalmTree(height = 5.5): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });
  const leafLight = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.8 });

  const segs = Math.max(4, Math.floor(height));
  for (let i = 0; i < segs; i++) {
    const lean = Math.sin(i * 0.45) * 0.14;
    g.add(makeBox(0.62, 1.0, 0.62, trunkMat, lean, i + 0.5, 0, true, true));
  }
  const topY = segs + 0.1;
  g.add(makeBox(1.8, 0.55, 1.8, leafMat, 0.1, topY, 0, true, true));
  g.add(makeBox(3.4, 0.4, 0.9, leafLight, 0.1, topY + 0.25, 0, true, true));
  g.add(makeBox(0.9, 0.4, 3.4, leafLight, 0.1, topY + 0.25, 0, true, true));
  return g;
}

/**
 * Builds an authentic Philippine MRT-3 Security Checkpoint:
 * Walk-through metal detector arch, X-ray baggage scanner with glowing CRT monitor,
 * yellow bag inspection table, and Kuya Guard holding a wand.
 */
export function buildSecurityCheckpoint(textures: VoxelTexturePack): {
  group: THREE.Group;
  indicatorMats: THREE.MeshStandardMaterial[];
} {
  const g = new THREE.Group();
  const indicatorMats: THREE.MeshStandardMaterial[] = [];

  const frameMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.5 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.38, metalness: 0.3 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.3 });

  // Walk-through metal detector arch
  g.add(makeBox(0.26, 2.25, 0.68, frameMat, -0.68, 1.125, 0, true, true));
  g.add(makeBox(0.26, 2.25, 0.68, frameMat, 0.68, 1.125, 0, true, true));
  g.add(makeBox(1.66, 0.32, 0.72, blueMat, 0, 2.34, 0, true, true));

  const ledMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 1.0,
    roughness: 0.2,
  });
  indicatorMats.push(ledMat);
  g.add(makeBox(0.9, 0.12, 0.76, ledMat, 0, 2.34, 0, false, false));

  // X-ray baggage scanner beside the arch
  g.add(makeBox(1.45, 1.18, 1.08, frameMat, 1.9, 0.59, 0, true, true));
  g.add(makeBox(1.52, 0.72, 0.68, darkMat, 1.9, 0.68, 0, false, false)); // tunnel opening
  g.add(makeBox(0.45, 0.48, 1.02, darkMat, 1.05, 0.42, 0, false, false)); // left conveyor belt
  g.add(makeBox(0.45, 0.48, 1.02, darkMat, 2.75, 0.42, 0, false, false)); // right conveyor belt
  g.add(makeBox(1.48, 0.1, 1.12, blueMat, 1.9, 1.22, 0, false, false));
  // Glowing blue CRT security monitor on top
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });
  indicatorMats.push(screenMat);
  g.add(makeBox(0.54, 0.42, 0.34, darkMat, 1.9, 1.48, 0.1, true, false));
  g.add(makeBox(0.44, 0.32, 0.05, screenMat, 1.9, 1.48, 0.28, false, false));

  // Yellow bag-check inspection table on opposite side
  g.add(makeBox(0.95, 0.85, 0.7, blueMat, -1.55, 0.425, 0, true, true));
  g.add(makeBox(1.02, 0.1, 0.76, yellowMat, -1.55, 0.88, 0, false, false));
  // Wooden "bag check" inspection stick resting on table
  g.add(makeBox(0.45, 0.06, 0.06, new THREE.MeshStandardMaterial({ color: 0xb45309 }), -1.55, 0.96, 0.06, false, false));

  // Standing Kuya Security Guard in light-blue Philippine MRT guard uniform!
  const guard = buildVoxelPerson(textures, 0x60a5fa, 0x1e3a8a, 1, {
    isGuard: true,
  });
  guard.position.set(-0.98, 0, 0.85);
  guard.rotation.y = 0.25;
  g.add(guard);

  return { group: g, indicatorMats };
}

/**
 * Builds an authentic bank of stainless-steel MRT-3 Beep Card Tripod Turnstiles.
 */
export function buildTurnstileBank(): {
  group: THREE.Group;
  ledMats: THREE.MeshStandardMaterial[];
} {
  const g = new THREE.Group();
  const ledMats: THREE.MeshStandardMaterial[] = [];

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.28,
    metalness: 0.75,
  });
  const blueMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.35,
    metalness: 0.35,
  });
  const barMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.25,
    metalness: 0.85,
  });

  // 4 stainless housing cabinets creating 3 tap-in lanes
  for (let i = 0; i < 4; i++) {
    const cx = -2.1 + i * 1.4;
    g.add(makeBox(0.32, 1.02, 1.35, steelMat, cx, 0.51, 0, true, true));
    // Classic MRT blue Beep card tap pad on top front
    g.add(makeBox(0.34, 0.08, 0.42, blueMat, cx, 1.04, 0.42, false, false));

    const isExit = i === 3;
    const ledColor = isExit ? 0xef4444 : 0x22c55e;
    const ledMat = new THREE.MeshStandardMaterial({
      color: ledColor,
      emissive: ledColor,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    ledMats.push(ledMat);
    g.add(makeBox(0.2, 0.2, 0.08, ledMat, cx, 0.68, 0.68, false, false));

    // Tripod turnstile bars reaching across lane
    if (i < 3) {
      g.add(makeBox(0.85, 0.07, 0.07, barMat, cx + 0.56, 0.76, 0.05, true, false));
      const angled = makeBox(0.75, 0.06, 0.06, barMat, cx + 0.46, 0.52, -0.22, false, false);
      angled.rotation.z = -0.58;
      g.add(angled);
    }
  }

  return { group: g, ledMats };
}

/**
 * Builds station lamp posts and overhead fluorescent tube strips that illuminate
 * the platform dynamically across Morning, Sunset, and Night.
 */
export function buildStationLampFixtures(): {
  group: THREE.Group;
  bulbMats: THREE.MeshStandardMaterial[];
  pointLights: THREE.PointLight[];
} {
  const group = new THREE.Group();
  const bulbMats: THREE.MeshStandardMaterial[] = [];
  const pointLights: THREE.PointLight[] = [];

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.65 });
  const positions = [-9.8, -3.5, 3.5, 9.8];

  for (const x of positions) {
    // Tall slender lamp post on back platform rail edge
    group.add(makeBox(0.2, 4.4, 0.2, poleMat, x, 2.2, -3.3, true, true));
    // Overhanging arm toward track
    group.add(makeBox(0.22, 0.16, 1.8, poleMat, x, 4.35, -2.55, false, false));
    // Fluorescent LED fixture housing
    group.add(makeBox(1.5, 0.14, 0.48, poleMat, x, 4.28, -1.75, false, false));
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfef3c7,
      emissiveIntensity: 0.3,
      roughness: 0.2,
    });
    bulbMats.push(bulbMat);
    group.add(makeBox(1.36, 0.08, 0.32, bulbMat, x, 4.2, -1.75, false, false));

    // Real station pool light (tuned dynamically per time of day!)
    const pl = new THREE.PointLight(0xffe9b5, 0.0, 18, 1.5);
    pl.position.set(x, 3.9, -0.4);
    group.add(pl);
    pointLights.push(pl);
  }

  return { group, bulbMats, pointLights };
}

