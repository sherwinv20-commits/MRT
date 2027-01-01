import React, { useEffect, useState } from 'react';

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

interface GuideMeasurements {
  header: RectBox | null;
  logo: RectBox | null;
  deck: RectBox | null;
  vw: number;
  vh: number;
}

function toBox(el: Element | null): RectBox | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return {
    top: r.top,
    left: r.left,
    width: r.width,
    height: r.height,
    right: r.right,
    bottom: r.bottom,
  };
}

function DimBadge({
  label,
  style,
  className = '',
}: {
  label: string;
  style?: React.CSSProperties;
  className?: string;
}) {
  return (
    <span
      style={style}
      className={`inline-flex items-center justify-center rounded-[2px] border border-[#22d3ee]/90 bg-[#07111a]/92 px-1.5 py-[2px] font-mono text-[10px] font-bold leading-none text-[#22d3ee] tabular-nums shadow-[0_2px_6px_rgba(0,0,0,0.65)] whitespace-nowrap ${className}`}
    >
      {label}
    </span>
  );
}

interface LayoutGuideOverlayProps {
  phase: string;
}

/**
 * Non-interactive cyan UI/UX measurement and 12-column alignment guide overlay.
 * Sits visibly above the 3D WebGL canvas and behind interactive HUD panels so
 * text and buttons are never obscured.
 */
export const LayoutGuideOverlay: React.FC<LayoutGuideOverlayProps> = ({ phase }) => {
  const [boxes, setBoxes] = useState<GuideMeasurements>({
    header: null,
    logo: null,
    deck: null,
    vw: typeof window !== 'undefined' ? window.innerWidth : 1280,
    vh: typeof window !== 'undefined' ? window.innerHeight : 720,
  });

  useEffect(() => {
    const measure = () => {
      setBoxes({
        header: toBox(document.querySelector('[data-guide="header"]')),
        logo: toBox(document.querySelector('[data-guide="logo"]')),
        deck: toBox(document.querySelector('[data-guide="deck"]')),
        vw: window.innerWidth,
        vh: window.innerHeight,
      });
    };

    measure();
    const raf = window.requestAnimationFrame(measure);
    const t = window.setTimeout(measure, 180);

    const observer = new ResizeObserver(measure);
    observer.observe(document.documentElement);
    window.addEventListener('resize', measure);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [phase]);

  const margin = Math.max(14, Math.min(24, Math.round(boxes.vw * 0.018)));
  const cols = 12;
  const rows = 6;
  const { logo, deck, header, vw, vh } = boxes;

  const pxToM = (px: number) => `${Math.max(1, Math.round(px / 22))}m`;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[25] overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Full-viewport subtle dashed horizontal guides extending into margin */}
      {Array.from({ length: rows - 1 }).map((_, idx) => {
        const pct = ((idx + 1) / rows) * 100;
        return (
          <div
            key={`h-grid-${idx}`}
            style={{ top: `${pct}%` }}
            className="absolute inset-x-0 border-t border-dashed border-[#22d3ee]/32"
          />
        );
      })}

      {/* Outer Margin Boundary (solid high-contrast bright cyan) */}
      <div
        style={{
          top: margin,
          right: margin,
          bottom: margin,
          left: margin,
        }}
        className="absolute border-[1.5px] border-[#22d3ee] shadow-[0_0_10px_rgba(34,211,238,0.22),inset_0_0_8px_rgba(34,211,238,0.12)]"
      >
        {/* Crisp outer corner ticks */}
        <span className="absolute -top-[1.5px] -left-[1.5px] h-3.5 w-3.5 border-t-2 border-l-2 border-[#67e8f9]" />
        <span className="absolute -top-[1.5px] -right-[1.5px] h-3.5 w-3.5 border-t-2 border-r-2 border-[#67e8f9]" />
        <span className="absolute -bottom-[1.5px] -left-[1.5px] h-3.5 w-3.5 border-b-2 border-l-2 border-[#67e8f9]" />
        <span className="absolute -bottom-[1.5px] -right-[1.5px] h-3.5 w-3.5 border-b-2 border-r-2 border-[#67e8f9]" />

        {/* 12-Column Vertical Layout Grid (evenly spaced dashed cyan) */}
        <div className="grid h-full w-full grid-cols-12">
          {Array.from({ length: cols }).map((_, idx) => (
            <div
              key={`v-col-${idx}`}
              className={`h-full ${
                idx < cols - 1 ? 'border-r border-dashed border-[#22d3ee]/34' : ''
              }`}
            />
          ))}
        </div>

        {/* Exact Horizontal Center Axis Highlight */}
        <div className="absolute inset-y-0 left-1/2 -translate-x-px w-[1.5px] bg-[#22d3ee]/50" />

        {/* Top 3-section equal span dimension lines (12m | 12m | 12m) */}
        <div className="hidden sm:grid absolute -top-2.5 inset-x-0 grid-cols-3 pointer-events-none">
          {[0, 1, 2].map((seg) => (
            <div key={`span-${seg}`} className="relative flex items-center justify-center">
              <div className="h-px w-full bg-[#22d3ee]/85 relative">
                <span className="absolute left-0 -top-1 h-2 w-px bg-[#22d3ee]" />
                <span className="absolute right-0 -top-1 h-2 w-px bg-[#22d3ee]" />
              </div>
              <DimBadge label="12m" className="absolute -top-2" />
            </div>
          ))}
        </div>

        {/* Top-left safe margin height indicator (6m) */}
        <div className="hidden sm:flex absolute left-1 top-0 h-[116px] flex-col items-center justify-center">
          <div className="h-full w-px bg-[#22d3ee]/70 relative">
            <span className="absolute -left-1 top-0 w-2 h-px bg-[#22d3ee]" />
            <span className="absolute -left-1 bottom-0 w-2 h-px bg-[#22d3ee]" />
          </div>
          <DimBadge label="6m" className="absolute -left-1.5 top-1/2 -translate-y-1/2" />
        </div>

        {/* Bottom safe margin label (8m) */}
        <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 flex items-center">
          <DimBadge label="8m" />
        </div>
      </div>

      {/* Header Inner Margin Guide */}
      {header && (
        <div
          style={{
            top: header.top - 4,
            left: header.left - 4,
            width: header.width + 8,
            height: header.height + 8,
          }}
          className="absolute border border-dashed border-[#22d3ee]/55"
        >
          {header.height > 20 && (
            <DimBadge
              label="8m"
              className="hidden md:inline-flex absolute -bottom-7 left-[34%]"
            />
          )}
        </div>
      )}

      {/* Logo Inner Margin Guide & Center Tick */}
      {logo && (
        <div
          style={{
            top: logo.top - 4,
            left: logo.left - 4,
            width: logo.width + 8,
            height: logo.height + 8,
          }}
          className="absolute border border-dashed border-[#22d3ee]/70"
        >
          {/* Left height dimension callout (14m) */}
          <div
            className="hidden sm:flex absolute -left-8 inset-y-2 flex-col items-center justify-center"
            aria-hidden="true"
          >
            <div className="h-full w-px bg-[#22d3ee]/85 relative">
              <span className="absolute -left-1 top-0 w-2 h-px bg-[#22d3ee]" />
              <span className="absolute -left-1 bottom-0 w-2 h-px bg-[#22d3ee]" />
            </div>
            <DimBadge label={pxToM(logo.height)} className="absolute top-1/2 -translate-y-1/2" />
          </div>

          {/* Gutter callout between logo outer edge and center deck (4m) */}
          {deck && deck.left > logo.left + 12 && (
            <div
              style={{
                width: Math.max(24, deck.left - logo.left),
              }}
              className="hidden sm:flex absolute bottom-2 left-0 items-center justify-center"
            >
              <div className="h-px w-full bg-[#22d3ee]/80" />
              <DimBadge label="4m" className="absolute" />
            </div>
          )}
        </div>
      )}

      {/* Control Deck Inner Margin Guide & Row Dimension Callouts */}
      {deck && (
        <div
          style={{
            top: deck.top - 4,
            left: deck.left - 4,
            width: deck.width + 8,
            height: deck.height + 8,
          }}
          className="absolute border-[1.5px] border-[#22d3ee]/85"
        >
          {/* Internal horizontal row guide dividers matching mode / lighting / action rows */}
          <div className="absolute inset-x-0 top-[36%] border-t border-dashed border-[#22d3ee]/45" />
          <div className="absolute inset-x-0 top-[68%] border-t border-dashed border-[#22d3ee]/45" />

          {/* Left side vertical row labels: 8m / 6m / 6m */}
          <div className="hidden sm:flex absolute -left-8 top-0 h-[36%] items-center justify-center">
            <div className="h-full w-px bg-[#22d3ee]/80 relative">
              <span className="absolute -left-1 top-0 w-2 h-px bg-[#22d3ee]" />
              <span className="absolute -left-1 bottom-0 w-2 h-px bg-[#22d3ee]" />
            </div>
            <DimBadge label="8m" className="absolute top-1/2 -translate-y-1/2" />
          </div>
          <div className="hidden sm:flex absolute -left-8 top-[36%] h-[32%] items-center justify-center">
            <div className="h-full w-px bg-[#22d3ee]/80 relative">
              <span className="absolute -left-1 bottom-0 w-2 h-px bg-[#22d3ee]" />
            </div>
            <DimBadge label="6m" className="absolute top-1/2 -translate-y-1/2" />
          </div>
          <div className="hidden sm:flex absolute -left-8 top-[68%] h-[32%] items-center justify-center">
            <div className="h-full w-px bg-[#22d3ee]/80 relative">
              <span className="absolute -left-1 bottom-0 w-2 h-px bg-[#22d3ee]" />
            </div>
            <DimBadge label="6m" className="absolute top-1/2 -translate-y-1/2" />
          </div>

          {/* Width dimension line underneath the deck if room above bottom edge */}
          {vh - deck.bottom > 34 && (
            <DimBadge
              label={`${pxToM(deck.width)}`}
              className="hidden md:inline-flex absolute -bottom-6 right-0"
            />
          )}
        </div>
      )}

      {/* Subtle corner spec note when viewport is wide enough */}
      {vw >= 900 && (
        <div className="absolute right-[26px] top-[6px] font-mono text-[9px] font-bold tracking-widest uppercase text-[#22d3ee]/85">
          12-COL GRID · {vw}×{vh}px
        </div>
      )}
    </div>
  );
};
