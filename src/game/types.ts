export type DifficultyId = 'easy' | 'normal' | 'hard';

export type TimeOfDay = 'morning' | 'sunset' | 'night';

export type GamePhase = 'title' | 'arriving' | 'playing' | 'closing' | 'departing' | 'results';

export type CellOffset = readonly [number, number]; // [col, row]

export type CommuterKind =
  | 'office'
  | 'lola'
  | 'nurse'
  | 'taho'
  | 'student'
  | 'couple'
  | 'courier'
  | 'worker'
  | 'barkada'
  | 'umbrella'
  | 'balikbayan'
  | 'family'
  | 'fiesta';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  stationName: string;
  nextStation: string;
  cols: number;
  rows: number;
  timerSeconds: number;
  /** Fixed grab-pole obstacle cells [col, row] inside the train car */
  poles: ReadonlyArray<CellOffset>;
  /** Priority seating cells [col, row] near the doors (2x bonus for priority commuters) */
  priorityCells: ReadonlyArray<CellOffset>;
  /** Door row spans on the platform-facing wall (+X side or -Z/+Z side — here platform is at +Z, doors span cols/rows) */
  doorRows: readonly number[];
  /** Weighted pool of commuter kinds */
  spawnPool: ReadonlyArray<CommuterKind>;
  /** Target passenger count for S/A/B rank */
  rankThresholds: { S: number; A: number; B: number };
  squeezeBonusSeconds: number;
  squeezeCooldownSeconds: number;
  priorityTimeBonus: number;
}

export interface CommuterArchetype {
  kind: CommuterKind;
  name: string;
  /** Base tile offsets in local [col, row] space */
  cells: ReadonlyArray<CellOffset>;
  /** Actual number of commuters counted in passenger score */
  paxCount: number;
  basePoints: number;
  /** Primary voxel color (hex number) */
  shirtColor: number;
  accentColor: number;
  cssColor: string;
  cssAccent: string;
  /** True for Lola / Priority commuters who earn bonuses on yellow priority tiles */
  isPriority?: boolean;
  /** Extra points automatically awarded whenever successfully boarded */
  bonusPointsOnBoard?: number;
  /** Extra timer seconds automatically awarded whenever successfully boarded */
  bonusTimeOnBoard?: number;
  /** Extra points when tucked adjacent to another commuter/wall */
  neighborBonus?: number;
  /** Short plain-language trait badge text on the boarding dock card */
  traitLabel?: string;
  /** Multiplier for how fast waiting stress rises (default 1.0) */
  stressRate?: number;
  /** Per-cell visual style so multi-tile groups look rich and varied */
  cellRoles: ReadonlyArray<'person' | 'backpack' | 'box' | 'umbrella' | 'personAlt' | 'luggage' | 'taho'>;
}

export interface CommuterInstance {
  uid: number;
  kind: CommuterKind;
  rotation: 0 | 1 | 2 | 3; // multiples of 90 deg
  /** Variant color seed for visual variety */
  colorVariant: number;
  /** Waiting stress level from 0 (calm) to 100 (walks out late) */
  stress: number;
}

export interface PlacedCommuter {
  instance: CommuterInstance;
  anchorCol: number;
  anchorRow: number;
  cells: CellOffset[];
  onPriority: boolean;
  tightSides: number;
  pointsAwarded: number;
}

export interface FloatingCallout {
  id: number;
  text: string;
  subtext?: string;
  color: string;
  x: number;
  y: number;
  variant?: 'default' | 'bobo' | 'bonus';
}

export interface DepartureSummary {
  difficulty: DifficultyId;
  stationName: string;
  paxBoarded: number;
  groupsBoarded: number;
  cellsFilled: number;
  totalUsableCells: number;
  fillPercent: number;
  score: number;
  bestScore: number;
  isNewBest: boolean;
  priorityMatches: number;
  fullRows: number;
  tightFits: number;
  boboCount: number;
  lateCount: number;
  timeRemaining: number;
  rank: 'S' | 'A' | 'B' | 'C';
  rankLabel: string;
  closedEarly: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  difficulty: DifficultyId;
  timeOfDay: TimeOfDay;
  stationName: string;
  nextStation: string;
  timer: number;
  maxTimer: number;
  pax: number;
  score: number;
  bestScores: Record<DifficultyId, number>;
  cellsFilled: number;
  usableCells: number;
  queue: CommuterInstance[];
  selectedQueueIndex: number;
  rotation: 0 | 1 | 2 | 3;
  canUndo: boolean;
  squeezeCharges: number;
  squeezeCooldown: number;
  squeezeMaxCooldown: number;
  priorityMatches: number;
  fullRows: number;
  boboCount: number;
  lateCount: number;
  muted: boolean;
  cameraMode: 'tactical' | 'cinematic';
  hoverStatus: 'none' | 'valid' | 'priority' | 'invalid';
  summary: DepartureSummary | null;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Off-Peak',
    stationName: 'Santolan Station',
    nextStation: 'Katipunan',
    cols: 4,
    rows: 8,
    timerSeconds: 60,
    poles: [
      [1, 3],
    ],
    priorityCells: [
      [3, 0],
      [3, 1],
      [3, 6],
      [3, 7],
    ],
    doorRows: [1, 2, 5, 6],
    spawnPool: [
      'office',
      'lola',
      'nurse',
      'taho',
      'student',
      'couple',
      'worker',
      'courier',
      'office',
      'nurse',
      'lola',
    ],
    rankThresholds: { S: 28, A: 22, B: 16 },
    squeezeBonusSeconds: 5,
    squeezeCooldownSeconds: 12,
    priorityTimeBonus: 4,
  },
  normal: {
    id: 'normal',
    label: 'Rush Hour',
    stationName: 'Cubao Station',
    nextStation: 'Ortigas',
    cols: 4,
    rows: 9,
    timerSeconds: 52,
    poles: [
      [1, 2],
      [2, 6],
    ],
    priorityCells: [
      [3, 0],
      [3, 1],
      [3, 7],
      [3, 8],
    ],
    doorRows: [1, 2, 6, 7],
    spawnPool: [
      'office',
      'lola',
      'nurse',
      'taho',
      'student',
      'couple',
      'courier',
      'worker',
      'barkada',
      'umbrella',
      'lola',
      'balikbayan',
      'fiesta',
    ],
    rankThresholds: { S: 33, A: 26, B: 19 },
    squeezeBonusSeconds: 4,
    squeezeCooldownSeconds: 14,
    priorityTimeBonus: 3,
  },
  hard: {
    id: 'hard',
    label: 'EDSA Chaos',
    stationName: 'Ayala Station',
    nextStation: 'Buendia',
    cols: 4,
    rows: 10,
    timerSeconds: 45,
    poles: [
      [1, 2],
      [2, 5],
      [1, 8],
    ],
    priorityCells: [
      [3, 0],
      [3, 4],
      [3, 5],
      [3, 9],
    ],
    doorRows: [1, 2, 4, 5, 7, 8],
    spawnPool: [
      'office',
      'lola',
      'nurse',
      'taho',
      'student',
      'couple',
      'courier',
      'worker',
      'barkada',
      'barkada',
      'umbrella',
      'balikbayan',
      'balikbayan',
      'family',
      'fiesta',
      'lola',
    ],
    rankThresholds: { S: 38, A: 30, B: 22 },
    squeezeBonusSeconds: 3,
    squeezeCooldownSeconds: 15,
    priorityTimeBonus: 3,
  },
};

export const COMMUTER_ARCHETYPES: Record<CommuterKind, CommuterArchetype> = {
  office: {
    kind: 'office',
    name: 'Office Pro',
    cells: [[0, 0]],
    paxCount: 1,
    basePoints: 100,
    shirtColor: 0x3b82f6,
    accentColor: 0x1e3a8a,
    cssColor: '#3b82f6',
    cssAccent: '#93c5fd',
    stressRate: 1.35,
    cellRoles: ['person'],
  },
  lola: {
    kind: 'lola',
    name: 'Lola w/ Bayong',
    cells: [[0, 0]],
    paxCount: 1,
    basePoints: 150,
    shirtColor: 0xf59e0b,
    accentColor: 0xbe123c,
    cssColor: '#f59e0b',
    cssAccent: '#fde68a',
    isPriority: true,
    traitLabel: 'Priority 2x',
    stressRate: 0.72,
    cellRoles: ['person'],
  },
  nurse: {
    kind: 'nurse',
    name: 'Nurse',
    cells: [[0, 0]],
    paxCount: 1,
    basePoints: 140,
    shirtColor: 0x0ea5e9,
    accentColor: 0xf8fafc,
    cssColor: '#0ea5e9',
    cssAccent: '#e0f2fe',
    bonusTimeOnBoard: 3,
    traitLabel: '+3s Time',
    stressRate: 1.25,
    cellRoles: ['person'],
  },
  taho: {
    kind: 'taho',
    name: 'Taho Vendor',
    cells: [
      [0, 0],
      [0, 1],
    ],
    paxCount: 2,
    basePoints: 230,
    bonusPointsOnBoard: 150,
    shirtColor: 0xe11d48,
    accentColor: 0xfef3c7,
    cssColor: '#e11d48',
    cssAccent: '#fecdd3',
    traitLabel: '+150 Pts',
    stressRate: 1.15,
    cellRoles: ['person', 'taho'],
  },
  student: {
    kind: 'student',
    name: 'Student + Bag',
    cells: [
      [0, 0],
      [0, 1],
    ],
    paxCount: 2,
    basePoints: 220,
    shirtColor: 0x10b981,
    accentColor: 0xf8fafc,
    cssColor: '#10b981',
    cssAccent: '#a7f3d0',
    traitLabel: 'Long Bag',
    stressRate: 1.1,
    cellRoles: ['person', 'backpack'],
  },
  couple: {
    kind: 'couple',
    name: 'Couple',
    cells: [
      [0, 0],
      [1, 0],
    ],
    paxCount: 2,
    basePoints: 240,
    neighborBonus: 100,
    shirtColor: 0xec4899,
    accentColor: 0x38bdf8,
    cssColor: '#ec4899',
    cssAccent: '#fbcfe8',
    traitLabel: 'Cozy +100',
    stressRate: 0.95,
    cellRoles: ['person', 'personAlt'],
  },
  courier: {
    kind: 'courier',
    name: 'Padala Rider',
    cells: [
      [0, 0],
      [1, 0],
    ],
    paxCount: 2,
    basePoints: 230,
    bonusTimeOnBoard: 2,
    shirtColor: 0xf97316,
    accentColor: 0xb45309,
    cssColor: '#f97316',
    cssAccent: '#fed7aa',
    traitLabel: '+2s Time',
    stressRate: 1.3,
    cellRoles: ['person', 'box'],
  },
  worker: {
    kind: 'worker',
    name: 'Hard-Hat Crew',
    cells: [
      [0, 0],
      [0, 1],
    ],
    paxCount: 2,
    basePoints: 220,
    shirtColor: 0xeab308,
    accentColor: 0x475569,
    cssColor: '#eab308',
    cssAccent: '#fef08a',
    traitLabel: 'Toolbox',
    stressRate: 1.0,
    cellRoles: ['person', 'luggage'],
  },
  barkada: {
    kind: 'barkada',
    name: 'Barkada Trio',
    cells: [
      [0, 0],
      [1, 0],
      [0, 1],
    ],
    paxCount: 3,
    basePoints: 360,
    neighborBonus: 120,
    shirtColor: 0x8b5cf6,
    accentColor: 0x22d3ee,
    cssColor: '#8b5cf6',
    cssAccent: '#ddd6fe',
    traitLabel: 'L-Shape',
    stressRate: 0.92,
    cellRoles: ['person', 'personAlt', 'person'],
  },
  umbrella: {
    kind: 'umbrella',
    name: 'Long Umbrella',
    cells: [
      [0, 0],
      [0, 1],
      [0, 2],
    ],
    paxCount: 3,
    basePoints: 350,
    shirtColor: 0x06b6d4,
    accentColor: 0x0f766e,
    cssColor: '#06b6d4',
    cssAccent: '#a5f3fc',
    traitLabel: '3-Long',
    stressRate: 1.05,
    cellRoles: ['person', 'umbrella', 'personAlt'],
  },
  balikbayan: {
    kind: 'balikbayan',
    name: 'Balikbayan Box',
    cells: [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
    paxCount: 3,
    basePoints: 390,
    bonusPointsOnBoard: 200,
    shirtColor: 0xd97706,
    accentColor: 0x78350f,
    cssColor: '#d97706',
    cssAccent: '#fcd34d',
    traitLabel: '+200 Pts',
    stressRate: 0.9,
    cellRoles: ['person', 'box', 'luggage'],
  },
  family: {
    kind: 'family',
    name: 'Family Group',
    cells: [
      [0, 0],
      [1, 0],
      [2, 0],
      [1, 1],
    ],
    paxCount: 4,
    basePoints: 520,
    shirtColor: 0xef4444,
    accentColor: 0xfde047,
    cssColor: '#ef4444',
    cssAccent: '#fecaca',
    traitLabel: 'T-Shape',
    stressRate: 0.85,
    cellRoles: ['person', 'personAlt', 'person', 'backpack'],
  },
  fiesta: {
    kind: 'fiesta',
    name: 'Fiesta Squad',
    cells: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
    paxCount: 4,
    basePoints: 600,
    bonusPointsOnBoard: 250,
    bonusTimeOnBoard: 4,
    shirtColor: 0xf43f5e,
    accentColor: 0xfacc15,
    cssColor: '#f43f5e',
    cssAccent: '#fde047',
    traitLabel: '2x2 +4s',
    stressRate: 0.88,
    cellRoles: ['person', 'personAlt', 'taho', 'box'],
  },
};

/** Rotate base offsets clockwise by multiples of 90° and normalize to non-negative coords. */
export function getRotatedCells(cells: ReadonlyArray<CellOffset>, rotation: 0 | 1 | 2 | 3): CellOffset[] {
  const transformed = cells.map(([c, r]): [number, number] => {
    switch (rotation) {
      case 1:
        return [-r, c];
      case 2:
        return [-c, -r];
      case 3:
        return [r, -c];
      default:
        return [c, r];
    }
  });
  let minC = Infinity;
  let minR = Infinity;
  for (const [c, r] of transformed) {
    if (c < minC) minC = c;
    if (r < minR) minR = r;
  }
  return transformed.map(([c, r]) => [c - minC, r - minR] as const);
}

export function getShapeBounds(cells: ReadonlyArray<CellOffset>): { width: number; height: number } {
  let maxC = 0;
  let maxR = 0;
  for (const [c, r] of cells) {
    if (c > maxC) maxC = c;
    if (r > maxR) maxR = r;
  }
  return { width: maxC + 1, height: maxR + 1 };
}

export function loadBestScores(): Record<DifficultyId, number> {
  try {
    const raw = localStorage.getItem('mrt_rush_hour_best_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<DifficultyId, number>>;
      return {
        easy: Number(parsed.easy) || 0,
        normal: Number(parsed.normal) || 0,
        hard: Number(parsed.hard) || 0,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { easy: 0, normal: 0, hard: 0 };
}

export function saveBestScores(scores: Record<DifficultyId, number>): void {
  try {
    localStorage.setItem('mrt_rush_hour_best_v1', JSON.stringify(scores));
  } catch {
    // ignore storage errors
  }
}

export function computeRank(
  pax: number,
  thresholds: DifficultyConfig['rankThresholds'],
  fillPercent = 0,
  isHighScore = false
): {
  rank: 'S' | 'A' | 'B' | 'C';
  label: string;
} {
  let rank: 'S' | 'A' | 'B' | 'C';
  if (pax >= thresholds.S) rank = 'S';
  else if (pax >= thresholds.A) rank = 'A';
  else if (pax >= thresholds.B) rank = 'B';
  else rank = 'C';

  if (fillPercent < 30) {
    return { rank: 'C', label: 'KUPAD MO PRE! 😡' };
  }
  if (isHighScore || rank === 'S' || rank === 'A' || fillPercent >= 75) {
    return { rank: rank === 'C' ? 'B' : rank, label: 'GALING MO PA-KISS NGA 😍' };
  }
  return { rank, label: 'KAYA KA INIIWAN E 😅' };
}
