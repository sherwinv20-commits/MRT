import { COMMUTER_ARCHETYPES, CommuterKind, getRotatedCells, getShapeBounds } from '../game/types';

interface ShapePreviewProps {
  kind: CommuterKind;
  rotation?: 0 | 1 | 2 | 3;
  size?: number;
}

/** Minimal crisp SVG preview matching the commuter's exact voxel tile footprint. */
export function ShapePreview({ kind, rotation = 0, size = 36 }: ShapePreviewProps) {
  const arch = COMMUTER_ARCHETYPES[kind];
  const cells = getRotatedCells(arch.cells, rotation);
  const { width, height } = getShapeBounds(cells);

  const cellSize = Math.min(12, Math.floor((size - 4) / Math.max(width, height, 2)));
  const gap = 2;
  // In world coordinates: row = horizontal (X), col = vertical (Z)
  const svgW = height * cellSize + (height - 1) * gap + 4;
  const svgH = width * cellSize + (width - 1) * gap + 4;

  return (
    <svg
      width={svgW}
      height={svgH}
      viewBox={`0 0 ${svgW} ${svgH}`}
      aria-hidden="true"
      className="shrink-0"
    >
      {cells.map(([col, row], i) => {
        const x = 2 + row * (cellSize + gap);
        const y = 2 + col * (cellSize + gap);
        const role = arch.cellRoles[i] ?? 'person';
        const fill =
          role === 'person' || role === 'personAlt'
            ? role === 'personAlt'
              ? arch.cssAccent
              : arch.cssColor
            : role === 'taho'
              ? '#e2e8f0'
              : '#d97706';
        return (
          <g key={`${col}-${row}`}>
            <rect
              x={x}
              y={y}
              width={cellSize}
              height={cellSize}
              rx={2}
              fill={fill}
              stroke="rgba(15,23,42,0.55)"
              strokeWidth={1}
            />
            <rect
              x={x + 1.5}
              y={y + 1.5}
              width={Math.max(2, cellSize - 3)}
              height={2}
              rx={1}
              fill="rgba(255,255,255,0.38)"
            />
          </g>
        );
      })}
    </svg>
  );
}
