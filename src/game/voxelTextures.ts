import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(size = 16, width?: number, height?: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width ?? size;
  canvas.height = height ?? size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function finalizePixelTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = Math.min(anisotropy, 8);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

export interface VoxelTexturePack {
  concretePlatform: THREE.CanvasTexture;
  tactileYellow: THREE.CanvasTexture;
  trainFloor: THREE.CanvasTexture;
  trainFloorPriority: THREE.CanvasTexture;
  trainFloorDoor: THREE.CanvasTexture;
  trainSteel: THREE.CanvasTexture;
  trainLiverySide: THREE.CanvasTexture;
  ballastStone: THREE.CanvasTexture;
  asphaltRoad: THREE.CanvasTexture;
  buildingFacades: THREE.CanvasTexture[];
  windowGlass: THREE.CanvasTexture;
  canopyMetal: THREE.CanvasTexture;
  cardboardBox: THREE.CanvasTexture;
  bayongWeave: THREE.CanvasTexture;
  platformBoardingArrows: THREE.CanvasTexture;
  faceLight: THREE.CanvasTexture;
  faceTan: THREE.CanvasTexture;
  faceDeep: THREE.CanvasTexture;
  faceLola: THREE.CanvasTexture;
  makeStationSign: (stationName: string, nextStation: string) => THREE.CanvasTexture;
  makeDestinationSign: (text: string) => THREE.CanvasTexture;
  dispose: () => void;
}

function drawNoisyGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseHex: [number, number, number],
  variance: number,
  seed: number,
  borderDarken = 0
): void {
  const rand = seededRand(seed);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = Math.floor((rand() - 0.5) * variance * 2);
      const isEdge = borderDarken > 0 && (x === 0 || y === 0 || x === w - 1 || y === h - 1);
      const shift = isEdge ? -borderDarken : 0;
      const r = Math.max(0, Math.min(255, baseHex[0] + n + shift));
      const g = Math.max(0, Math.min(255, baseHex[1] + n + shift));
      const b = Math.max(0, Math.min(255, baseHex[2] + n + shift));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

function createFaceTexture(
  skin: string,
  hair: string,
  eyeColor: string,
  glasses: boolean,
  blush: boolean,
  anisotropy: number
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(8);
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, 8, 8);
  // Subtle pixel variation
  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  ctx.fillRect(0, 7, 8, 1);
  ctx.fillRect(3, 4, 2, 1); // nose shadow
  // Hairline bangs
  ctx.fillStyle = hair;
  ctx.fillRect(0, 0, 8, 2);
  ctx.fillRect(0, 2, 1, 1);
  ctx.fillRect(7, 2, 1, 1);
  // Eyes
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(1, 3, 2, 1);
  ctx.fillRect(5, 3, 2, 1);
  ctx.fillStyle = eyeColor;
  ctx.fillRect(2, 3, 1, 1);
  ctx.fillRect(5, 3, 1, 1);
  if (glasses) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(1, 2, 2, 1);
    ctx.fillRect(5, 2, 2, 1);
    ctx.fillRect(3, 3, 2, 1);
  }
  if (blush) {
    ctx.fillStyle = 'rgba(244, 114, 182, 0.45)';
    ctx.fillRect(1, 4, 1, 1);
    ctx.fillRect(6, 4, 1, 1);
  }
  // Smile
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(3, 6, 2, 1);
  return finalizePixelTexture(canvas, anisotropy);
}

function createBuildingFacade(
  baseRgb: [number, number, number],
  winLit: string,
  winDark: string,
  seed: number,
  anisotropy: number
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(32);
  drawNoisyGrid(ctx, 32, 32, baseRgb, 12, seed, 0);
  const rand = seededRand(seed + 99);
  for (let y = 2; y < 30; y += 4) {
    for (let x = 2; x < 30; x += 4) {
      const lit = rand() > 0.42;
      ctx.fillStyle = lit ? winLit : winDark;
      ctx.fillRect(x, y, 2, 2);
      if (lit && rand() > 0.6) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  // Horizontal concrete slab bands
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  for (let y = 0; y < 32; y += 8) {
    ctx.fillRect(0, y, 32, 1);
  }
  return finalizePixelTexture(canvas, anisotropy);
}

export function createVoxelTexturePack(maxAnisotropy: number): VoxelTexturePack {
  const created: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    created.push(t);
    return t;
  };

  // 1. Concrete Platform Tiles
  const plat = makeCanvas(16);
  drawNoisyGrid(plat.ctx, 16, 16, [186, 184, 178], 14, 101, 20);
  plat.ctx.fillStyle = 'rgba(110,108,100,0.35)';
  plat.ctx.fillRect(0, 7, 16, 1);
  plat.ctx.fillRect(7, 0, 1, 16);
  const concretePlatform = track(finalizePixelTexture(plat.canvas, maxAnisotropy, 18, 4));

  // 2. Yellow Tactile Warning Strip
  const tac = makeCanvas(16);
  drawNoisyGrid(tac.ctx, 16, 16, [242, 190, 34], 10, 202, 16);
  tac.ctx.fillStyle = '#b45309';
  for (let y = 2; y < 14; y += 4) {
    for (let x = 2; x < 14; x += 4) {
      tac.ctx.fillRect(x, y, 2, 2);
      tac.ctx.fillStyle = '#fde68a';
      tac.ctx.fillRect(x, y, 1, 1);
      tac.ctx.fillStyle = '#b45309';
    }
  }
  const tactileYellow = track(finalizePixelTexture(tac.canvas, maxAnisotropy, 18, 1));

  // 3. MRT-3 Interior Floor Tile (Crisp voxel check)
  const fl = makeCanvas(16);
  drawNoisyGrid(fl.ctx, 16, 16, [212, 220, 228], 10, 303, 28);
  fl.ctx.fillStyle = 'rgba(51, 65, 85, 0.22)';
  fl.ctx.fillRect(1, 1, 14, 1);
  fl.ctx.fillRect(1, 14, 14, 1);
  fl.ctx.fillStyle = 'rgba(37, 99, 235, 0.16)';
  fl.ctx.fillRect(4, 4, 8, 8);
  const trainFloor = track(finalizePixelTexture(fl.canvas, maxAnisotropy));

  // 4. Priority Seat Floor Tile (Golden amber with pixel cross/star mark)
  const pr = makeCanvas(16);
  drawNoisyGrid(pr.ctx, 16, 16, [245, 178, 42], 10, 404, 34);
  pr.ctx.fillStyle = '#7c2d12';
  pr.ctx.fillRect(6, 3, 4, 10);
  pr.ctx.fillRect(3, 6, 10, 4);
  pr.ctx.fillStyle = '#fef3c7';
  pr.ctx.fillRect(7, 4, 2, 8);
  pr.ctx.fillRect(4, 7, 8, 2);
  const trainFloorPriority = track(finalizePixelTexture(pr.canvas, maxAnisotropy));

  // 5. Doorway Floor Tile (Subtle blue/teal stripe)
  const dr = makeCanvas(16);
  drawNoisyGrid(dr.ctx, 16, 16, [186, 214, 232], 10, 505, 24);
  dr.ctx.fillStyle = '#0284c7';
  dr.ctx.fillRect(1, 12, 14, 2);
  dr.ctx.fillRect(1, 2, 14, 1);
  const trainFloorDoor = track(finalizePixelTexture(dr.canvas, maxAnisotropy));

  // 6. Stainless Steel MRT Body
  const st = makeCanvas(16);
  drawNoisyGrid(st.ctx, 16, 16, [214, 222, 230], 9, 606, 14);
  st.ctx.fillStyle = 'rgba(255,255,255,0.28)';
  st.ctx.fillRect(0, 3, 16, 1);
  st.ctx.fillRect(0, 10, 16, 1);
  st.ctx.fillStyle = 'rgba(15,23,42,0.12)';
  st.ctx.fillRect(0, 6, 16, 1);
  const trainSteel = track(finalizePixelTexture(st.canvas, maxAnisotropy, 3, 1));

  // 7. MRT-3 Classic Blue & Yellow Side Livery
  const liv = makeCanvas(32, 32, 16);
  drawNoisyGrid(liv.ctx, 32, 16, [220, 226, 232], 7, 707, 0);
  // Dark window band
  liv.ctx.fillStyle = '#1e293b';
  liv.ctx.fillRect(0, 2, 32, 5);
  liv.ctx.fillStyle = '#38bdf8';
  liv.ctx.fillRect(3, 3, 7, 3);
  liv.ctx.fillRect(14, 3, 7, 3);
  liv.ctx.fillRect(25, 3, 5, 3);
  // Classic MRT-3 Royal Blue & Golden Yellow stripes
  liv.ctx.fillStyle = '#1d4ed8';
  liv.ctx.fillRect(0, 8, 32, 3);
  liv.ctx.fillStyle = '#facc15';
  liv.ctx.fillRect(0, 11, 32, 2);
  liv.ctx.fillStyle = '#1e3a8a';
  liv.ctx.fillRect(0, 13, 32, 1);
  const trainLiverySide = track(finalizePixelTexture(liv.canvas, maxAnisotropy, 2, 1));

  // 8. Track Gravel Ballast
  const bal = makeCanvas(16);
  drawNoisyGrid(bal.ctx, 16, 16, [118, 114, 108], 26, 808, 0);
  const ballastStone = track(finalizePixelTexture(bal.canvas, maxAnisotropy, 32, 4));

  // 9. EDSA Asphalt Road
  const road = makeCanvas(32);
  drawNoisyGrid(road.ctx, 32, 32, [68, 72, 82], 12, 909, 0);
  road.ctx.fillStyle = '#facc15';
  road.ctx.fillRect(0, 15, 16, 2);
  road.ctx.fillStyle = '#e2e8f0';
  road.ctx.fillRect(0, 1, 32, 1);
  road.ctx.fillRect(0, 30, 32, 1);
  const asphaltRoad = track(finalizePixelTexture(road.canvas, maxAnisotropy, 16, 1));

  // 10. Manila Skyline Facades
  const buildingFacades = [
    track(createBuildingFacade([148, 163, 184], '#fef3c7', '#334155', 111, maxAnisotropy)),
    track(createBuildingFacade([180, 168, 154], '#fde68a', '#44403c', 222, maxAnisotropy)),
    track(createBuildingFacade([114, 138, 164], '#bae6fd', '#1e293b', 333, maxAnisotropy)),
    track(createBuildingFacade([192, 178, 162], '#ffedd5', '#475569', 444, maxAnisotropy)),
  ];

  // 11. Window Glass
  const gl = makeCanvas(16);
  gl.ctx.fillStyle = '#38bdf8';
  gl.ctx.fillRect(0, 0, 16, 16);
  gl.ctx.fillStyle = '#7dd3fc';
  gl.ctx.fillRect(2, 2, 3, 12);
  gl.ctx.fillRect(6, 2, 2, 8);
  gl.ctx.fillStyle = '#0284c7';
  gl.ctx.fillRect(0, 0, 16, 1);
  gl.ctx.fillRect(0, 15, 16, 1);
  const windowGlass = track(finalizePixelTexture(gl.canvas, maxAnisotropy));

  // 12. Corrugated Roof Canopy Metal
  const roof = makeCanvas(16);
  drawNoisyGrid(roof.ctx, 16, 16, [226, 232, 240], 10, 1212, 0);
  for (let x = 0; x < 16; x += 4) {
    roof.ctx.fillStyle = '#94a3b8';
    roof.ctx.fillRect(x, 0, 1, 16);
    roof.ctx.fillStyle = '#f8fafc';
    roof.ctx.fillRect(x + 1, 0, 1, 16);
  }
  const canopyMetal = track(finalizePixelTexture(roof.canvas, maxAnisotropy, 12, 2));

  // 13. Balikbayan Cardboard Box
  const box = makeCanvas(16);
  drawNoisyGrid(box.ctx, 16, 16, [196, 146, 86], 12, 1313, 24);
  box.ctx.fillStyle = '#fde68a'; // packing tape
  box.ctx.fillRect(0, 7, 16, 2);
  box.ctx.fillRect(7, 0, 2, 16);
  box.ctx.fillStyle = '#dc2626'; // fragile pixel mark
  box.ctx.fillRect(11, 2, 3, 3);
  const cardboardBox = track(finalizePixelTexture(box.canvas, maxAnisotropy));

  // 14. Lola's Woven Bayong
  const bay = makeCanvas(16);
  for (let y = 0; y < 16; y += 2) {
    for (let x = 0; x < 16; x += 2) {
      const alt = ((x + y) / 2) % 2 === 0;
      bay.ctx.fillStyle = alt ? '#d97706' : '#fef3c7';
      bay.ctx.fillRect(x, y, 2, 2);
    }
  }
  bay.ctx.fillStyle = '#15803d';
  bay.ctx.fillRect(0, 6, 16, 2);
  bay.ctx.fillStyle = '#dc2626';
  bay.ctx.fillRect(0, 10, 16, 2);
  const bayongWeave = track(finalizePixelTexture(bay.canvas, maxAnisotropy));

  // 15. Platform Boarding Arrows Decal (yellow exit box w/ white outward arrows + yellow side boarding arrows)
  const arr = makeCanvas(256, 256, 160);
  const actx = arr.ctx;
  actx.clearRect(0, 0, 256, 160);

  // Subtle dark border backing under the center exit zone
  actx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  actx.fillRect(68, 6, 120, 148);
  // Bright painted yellow center exit rectangle
  actx.fillStyle = '#facc15';
  actx.fillRect(72, 10, 112, 140);

  // Two bold white exit arrows pointing outward toward the platform (+Z = down on UV)
  const drawArrow = (
    cx: number,
    tipY: number,
    tailY: number,
    headW: number,
    headLen: number,
    shaftW: number,
    color: string
  ) => {
    const dir = tipY > tailY ? 1 : -1;
    actx.fillStyle = color;
    actx.beginPath();
    actx.moveTo(cx, tipY);
    actx.lineTo(cx - headW, tipY - dir * headLen);
    actx.lineTo(cx - shaftW, tipY - dir * headLen);
    actx.lineTo(cx - shaftW, tailY);
    actx.lineTo(cx + shaftW, tailY);
    actx.lineTo(cx + shaftW, tipY - dir * headLen);
    actx.lineTo(cx + headW, tipY - dir * headLen);
    actx.closePath();
    actx.fill();
  };

  drawArrow(104, 134, 28, 20, 34, 9, '#f8fafc');
  drawArrow(152, 134, 28, 20, 34, 9, '#f8fafc');

  // Flanking yellow boarding arrows pointing inward toward the train door (-Z = up on UV)
  drawArrow(36, 24, 136, 22, 36, 10, '#facc15');
  drawArrow(220, 24, 136, 22, 36, 10, '#facc15');

  // Authentic light concrete wear specks across the painted arrows
  const arrRand = seededRand(1515);
  actx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 420; i++) {
    const sx = Math.floor(arrRand() * 256);
    const sy = Math.floor(arrRand() * 160);
    const sr = 1 + Math.floor(arrRand() * 2);
    actx.fillStyle = `rgba(0,0,0,${(0.12 + arrRand() * 0.25).toFixed(2)})`;
    actx.fillRect(sx, sy, sr, sr);
  }
  actx.globalCompositeOperation = 'source-over';

  const platformBoardingArrows = new THREE.CanvasTexture(arr.canvas);
  platformBoardingArrows.colorSpace = THREE.SRGBColorSpace;
  platformBoardingArrows.anisotropy = Math.min(maxAnisotropy, 8);
  platformBoardingArrows.needsUpdate = true;
  track(platformBoardingArrows);

  const faceLight = track(createFaceTexture('#f2c29b', '#271a12', '#1e293b', false, false, maxAnisotropy));
  const faceTan = track(createFaceTexture('#d8a074', '#181210', '#111827', true, false, maxAnisotropy));
  const faceDeep = track(createFaceTexture('#c08558', '#1c1917', '#0f172a', false, true, maxAnisotropy));
  const faceLola = track(createFaceTexture('#e3b289', '#d1d5db', '#1e293b', true, true, maxAnisotropy));

  const makeStationSign = (stationName: string, nextStation: string) => {
    const { canvas, ctx } = makeCanvas(256, 256, 64);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 52, 256, 12);
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(0, 0, 256, 6);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px "Silkscreen", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stationName.replace(' Station', '').toUpperCase(), 128, 26);
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 10px "Pixelify Sans", sans-serif';
    ctx.fillText(`MRT-3  ▸  NEXT: ${nextStation.toUpperCase()}`, 128, 58);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(maxAnisotropy, 8);
    tex.needsUpdate = true;
    return track(tex);
  };

  const makeDestinationSign = (text: string) => {
    const { canvas, ctx } = makeCanvas(128, 128, 32);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 128, 32);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 13px "Silkscreen", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 17);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return track(tex);
  };

  return {
    concretePlatform,
    tactileYellow,
    trainFloor,
    trainFloorPriority,
    trainFloorDoor,
    trainSteel,
    trainLiverySide,
    ballastStone,
    asphaltRoad,
    buildingFacades,
    windowGlass,
    canopyMetal,
    cardboardBox,
    bayongWeave,
    platformBoardingArrows,
    faceLight,
    faceTan,
    faceDeep,
    faceLola,
    makeStationSign,
    makeDestinationSign,
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}
