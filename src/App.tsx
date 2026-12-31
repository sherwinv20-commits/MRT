/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  DoorClosed,
  Moon,
  RotateCw,
  Sun,
  Sunrise,
  Undo2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { ShapePreview } from './components/ShapePreview';
import { MrtGameEngine } from './game/MrtGameEngine';
import {
  COMMUTER_ARCHETYPES,
  DIFFICULTIES,
  DifficultyId,
  FloatingCallout,
  HudSnapshot,
  TimeOfDay,
  loadBestScores,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  difficulty: 'normal',
  timeOfDay: 'sunset',
  stationName: DIFFICULTIES.normal.stationName,
  nextStation: DIFFICULTIES.normal.nextStation,
  timer: DIFFICULTIES.normal.timerSeconds,
  maxTimer: DIFFICULTIES.normal.timerSeconds,
  pax: 0,
  score: 0,
  bestScores: loadBestScores(),
  cellsFilled: 0,
  usableCells: DIFFICULTIES.normal.cols * DIFFICULTIES.normal.rows - DIFFICULTIES.normal.poles.length,
  queue: [],
  selectedQueueIndex: 0,
  rotation: 0,
  canUndo: false,
  squeezeCharges: 2,
  squeezeCooldown: 0,
  squeezeMaxCooldown: DIFFICULTIES.normal.squeezeCooldownSeconds,
  priorityMatches: 0,
  fullRows: 0,
  boboCount: 0,
  muted: false,
  cameraMode: 'tactical',
  hoverStatus: 'none',
  summary: null,
};

const DIFF_ORDER: DifficultyId[] = ['easy', 'normal', 'hard'];
const TIME_ORDER: Array<{ id: TimeOfDay; label: string }> = [
  { id: 'morning', label: 'Morning' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'night', label: 'Night' },
];

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MrtGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new MrtGameEngine(
      el,
      (snapshot) => {
        setHud(snapshot);
      },
      (callout) => {
        setCallouts((prev) => [...prev.slice(-6), callout]);
        window.setTimeout(() => {
          setCallouts((prev) => prev.filter((c) => c.id !== callout.id));
        }, 1050);
      }
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const formatTimer = (sec: number) => {
    const clamped = Math.max(0, Math.ceil(sec));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const fillPct = Math.round((hud.cellsFilled / Math.max(1, hud.usableCells)) * 100);
  const isUrgent = hud.phase === 'playing' && hud.timer <= 10;
  const squeezeReady = hud.squeezeCharges > 0 && hud.squeezeCooldown <= 0.05;

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950 text-slate-50">
      {/* Isolated Full-Viewport WebGL Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Floating World-Projected Boarding & BOBO! Callouts */}
      <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
        {callouts.map((c) =>
          c.variant === 'bobo' ? (
            <div
              key={c.id}
              style={{
                left: `${c.x}px`,
                top: `${c.y}px`,
                transform: 'translate(-50%, -115%) rotate(-6deg)',
              }}
              className="absolute flex flex-col items-center rounded-xl border-2 border-amber-300 bg-red-600 px-3.5 py-1.5 text-center shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
            >
              <span className="font-display text-2xl font-bold tracking-wider text-yellow-200 leading-none">
                {c.text}
              </span>
              {c.subtext && (
                <span className="mt-0.5 text-[11px] font-semibold text-white whitespace-nowrap">
                  {c.subtext}
                </span>
              )}
            </div>
          ) : (
            <div
              key={c.id}
              style={{
                left: `${c.x}px`,
                top: `${c.y}px`,
                color: c.color,
                transform: 'translate(-50%, -100%)',
              }}
              className="absolute flex flex-col items-center text-center drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] transition-all duration-700"
            >
              <span className="font-display text-lg font-bold leading-none">{c.text}</span>
              {c.subtext && (
                <span className="text-[11px] font-semibold tracking-wide text-amber-200 mt-0.5 whitespace-nowrap">
                  {c.subtext}
                </span>
              )}
            </div>
          )
        )}
      </div>

      {/* Top Transit HUD Strip (visible during gameplay / arriving / closing / departing) */}
      {hud.phase !== 'title' && (
        <header className="pointer-events-none fixed top-0 left-0 right-0 z-30 flex items-start justify-between gap-4 p-4">
          {/* Top-Left Compact Transit Readout */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-5 rounded-xl border border-white/15 bg-slate-950/90 px-4 py-2.5 shadow-xl">
            <div className="flex flex-col">
              <span className="font-display text-base font-bold leading-tight text-amber-400 whitespace-nowrap">
                {hud.stationName}
              </span>
              <span className="text-[11px] text-slate-300 whitespace-nowrap">
                {DIFFICULTIES[hud.difficulty].label} · Next {hud.nextStation}
              </span>
            </div>

            <div className="h-7 w-px bg-white/15 hidden sm:block" />

            <div className="flex items-center gap-5">
              <div className="flex flex-col">
                <span className="text-[10px] font-medium text-slate-400">Timer</span>
                <span
                  className={`font-mono text-lg font-bold tabular-nums leading-tight ${
                    isUrgent ? 'text-red-400' : 'text-white'
                  }`}
                >
                  {formatTimer(hud.timer)}
                </span>
              </div>

              <div className="flex flex-col">
                <span className="text-[10px] font-medium text-slate-400">Passengers</span>
                <span className="font-mono text-lg font-bold tabular-nums leading-tight text-emerald-400">
                  {hud.pax}
                </span>
              </div>

              <div className="flex flex-col">
                <span className="text-[10px] font-medium text-slate-400">Car Fill</span>
                <span className="font-mono text-lg font-bold tabular-nums leading-tight text-sky-300">
                  {fillPct}%
                </span>
              </div>

              <div className="flex flex-col hidden sm:flex">
                <span className="text-[10px] font-medium text-slate-400">Score</span>
                <span className="font-mono text-lg font-bold tabular-nums leading-tight text-amber-300">
                  {hud.score.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Top-Right Compact Utility Actions (Time of Day + Camera + Audio) */}
          <div className="pointer-events-auto flex items-center gap-2">
            <div className="hidden md:flex items-center gap-0.5 rounded-lg border border-white/15 bg-slate-950/90 p-1">
              {TIME_ORDER.map(({ id, label }) => {
                const active = hud.timeOfDay === id;
                const Icon = id === 'morning' ? Sun : id === 'sunset' ? Sunrise : Moon;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => engineRef.current?.setTimeOfDay(id)}
                    title={`Switch lighting to ${label}`}
                    className={`flex h-8 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleCameraMode()}
              title="Switch camera angle (C)"
              className="flex h-10 items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/90 px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {hud.cameraMode === 'tactical' ? 'Overview' : 'Angle'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              title={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-slate-950/90 text-slate-200 transition-colors hover:bg-slate-800 shrink-0 cursor-pointer"
            >
              {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </header>
      )}

      {/* Subtle Phase Banner during arriving / closing / departing */}
      {(hud.phase === 'arriving' || hud.phase === 'closing' || hud.phase === 'departing') && (
        <div className="pointer-events-none fixed inset-x-0 top-24 z-30 flex justify-center">
          <div className="rounded-lg border border-amber-400/40 bg-slate-950/92 px-5 py-2 font-display text-lg font-bold tracking-wide text-amber-300 shadow-lg">
            {hud.phase === 'arriving'
              ? `Train arriving at ${hud.stationName}`
              : hud.phase === 'closing'
                ? 'Doors closing — stand clear'
                : `Departing for ${hud.nextStation}`}
          </div>
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      {hud.phase === 'playing' && (
        <div
          className={`fixed bottom-4 left-1/2 z-30 w-[min(960px,96vw)] -translate-x-1/2 transition-transform duration-200 ${
            dockCollapsed ? 'translate-y-[calc(100%-34px)]' : 'translate-y-0'
          }`}
        >
          {/* Dock Collapse Tab */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setDockCollapsed((v) => !v)}
              className="flex items-center gap-1 rounded-t-lg border border-b-0 border-white/15 bg-slate-950/92 px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              <span>{dockCollapsed ? 'Show boarding dock' : 'Hide dock'}</span>
            </button>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-white/15 bg-slate-950/92 p-3 shadow-2xl lg:flex-row lg:items-center lg:justify-between">
            {/* Queue Selector Cards (Keys 1–4) */}
            <div className="grid grid-cols-4 gap-2 flex-1 min-w-0">
              {hud.queue.map((inst, idx) => {
                const arch = COMMUTER_ARCHETYPES[inst.kind];
                const active = idx === hud.selectedQueueIndex;
                return (
                  <button
                    key={inst.uid}
                    type="button"
                    onClick={() => engineRef.current?.selectQueue(idx)}
                    className={`relative flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer min-w-0 ${
                      active
                        ? 'border-amber-400 bg-amber-400/15 text-white'
                        : 'border-white/10 bg-slate-900/90 text-slate-200 hover:border-white/25 hover:bg-slate-800/90'
                    }`}
                  >
                    <ShapePreview
                      kind={inst.kind}
                      rotation={active ? hud.rotation : 0}
                      size={34}
                    />
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-semibold truncate">{arch.name}</span>
                      <span className="text-[10px] text-slate-400 whitespace-nowrap truncate">
                        {idx + 1} · {arch.paxCount} pax{arch.traitLabel ? ` · ${arch.traitLabel}` : ''}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => engineRef.current?.rotateSelection()}
                className="flex h-11 items-center gap-1.5 rounded-lg border border-white/15 bg-slate-800 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>Rotate</span>
                <span className="text-[10px] text-slate-400 font-mono">R</span>
              </button>

              <button
                type="button"
                disabled={!hud.canUndo}
                onClick={() => engineRef.current?.undoLast()}
                className="flex h-11 items-center gap-1.5 rounded-lg border border-white/15 bg-slate-800 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Undo</span>
                <span className="text-[10px] text-slate-400 font-mono">Z</span>
              </button>

              <button
                type="button"
                disabled={!squeezeReady}
                onClick={() => engineRef.current?.triggerSqueeze()}
                className="flex h-11 items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 px-3 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>
                  {hud.squeezeCooldown > 0.1
                    ? `${Math.ceil(hud.squeezeCooldown)}s`
                    : `Squeeze (${hud.squeezeCharges})`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.closeDoorsNow(true)}
                className="flex h-11 items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <DoorClosed className="h-4 w-4" />
                <span>Close Doors</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Title Screen Overlay over Live Animated MRT Station */}
      {hud.phase === 'title' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-6 pointer-events-none">
          <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-white/15 bg-slate-950/90 p-7 shadow-2xl">
            <p className="text-xs font-semibold text-amber-400">
              Manila MRT-3 · Voxel Packing Game
            </p>
            <h1 className="mt-1 font-display text-4xl font-bold leading-tight text-white [text-wrap:balance]">
              MRT Rush Hour
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
              Pack as many Pinoy commuters into the open train car before the timer runs out and the doors slide shut. Match Lola on the yellow priority tiles for double points and extra seconds.
            </p>

            {/* Difficulty Segmented Selector */}
            <div className="mt-5">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                <span>Choose station difficulty</span>
                <span className="font-mono tabular-nums text-amber-300">
                  Best: {hud.bestScores[hud.difficulty].toLocaleString()}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-900 p-1 border border-white/10">
                {DIFF_ORDER.map((id) => {
                  const cfg = DIFFICULTIES[id];
                  const active = hud.difficulty === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => engineRef.current?.setDifficultyPreview(id)}
                      className={`flex flex-col items-center rounded-lg px-2 py-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-400 text-slate-950 font-bold'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      <span className="text-xs font-semibold whitespace-nowrap">{cfg.label}</span>
                      <span
                        className={`text-[10px] mt-0.5 font-mono tabular-nums ${
                          active ? 'text-slate-800' : 'text-slate-400'
                        }`}
                      >
                        {cfg.timerSeconds}s · {cfg.cols}×{cfg.rows}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-2.5 flex items-center justify-between text-xs text-slate-400">
                <span>{DIFFICULTIES[hud.difficulty].stationName}</span>
                <span aria-hidden="true">·</span>
                <span>{DIFFICULTIES[hud.difficulty].poles.length} grab-poles</span>
                <span aria-hidden="true">·</span>
                <span>Target {DIFFICULTIES[hud.difficulty].rankThresholds.S} pax</span>
              </div>
            </div>

            {/* Time of Day Selector */}
            <div className="mt-4">
              <div className="text-xs text-slate-400 mb-1.5">Station lighting</div>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-900 p-1 border border-white/10">
                {TIME_ORDER.map(({ id, label }) => {
                  const active = hud.timeOfDay === id;
                  const Icon = id === 'morning' ? Sun : id === 'sunset' ? Sunrise : Moon;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => engineRef.current?.setTimeOfDay(id)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-400 text-slate-950 font-bold'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => engineRef.current?.startGame(hud.difficulty)}
              className="mt-5 flex h-12 w-full items-center justify-center rounded-xl bg-amber-400 px-5 font-display text-base font-bold text-slate-950 transition-colors hover:bg-amber-300 cursor-pointer"
            >
              Start Boarding
            </button>

            <p className="mt-3 text-center text-[11px] text-slate-400">
              Click queue or press 1–4 · R or right-click to rotate · E to squeeze
            </p>
          </div>
        </div>
      )}

      {/* Departure Results Summary */}
      {hud.phase === 'results' && hud.summary && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 pointer-events-none">
          <div className="pointer-events-auto w-full max-w-sm flex flex-col justify-between rounded-lg border border-white/15 bg-slate-950/92 px-4 py-3.5 shadow-2xl text-center">
            <div className="flex flex-col items-center justify-center gap-0.5">
              <div className="flex items-center justify-center gap-1.5">
                <p className="text-[10px] font-semibold text-amber-400">
                  {hud.summary.stationName} · Train Departed
                </p>
                <span className="inline-flex h-5 w-5 items-center justify-center rounded border border-amber-400/50 bg-amber-400/15 font-display text-[10px] font-bold text-amber-300">
                  {hud.summary.rank}
                </span>
              </div>
              <h2 className="font-display text-lg font-bold text-white leading-tight text-center">
                {hud.summary.rankLabel}
              </h2>
            </div>

            <div className="mt-2.5 grid grid-cols-4 gap-1.5">
              <div className="flex flex-col items-center justify-center rounded-md border border-white/10 bg-slate-900 px-1.5 py-1.5 text-center">
                <span className="text-[9px] text-slate-400 whitespace-nowrap">Passengers</span>
                <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-400 leading-tight">
                  {hud.summary.paxBoarded}
                </div>
              </div>
              <div className="flex flex-col items-center justify-center rounded-md border border-white/10 bg-slate-900 px-1.5 py-1.5 text-center">
                <span className="text-[9px] text-slate-400 whitespace-nowrap">Filled</span>
                <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-sky-300 leading-tight">
                  {hud.summary.fillPercent}%
                </div>
              </div>
              <div className="flex flex-col items-center justify-center rounded-md border border-white/10 bg-slate-900 px-1.5 py-1.5 text-center">
                <span className="text-[9px] text-slate-400 whitespace-nowrap">Score</span>
                <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-amber-300 leading-tight">
                  {hud.summary.score.toLocaleString()}
                </div>
              </div>
              <div className="flex flex-col items-center justify-center rounded-md border border-white/10 bg-slate-900 px-1.5 py-1.5 text-center">
                <span className="text-[9px] text-slate-400 whitespace-nowrap">
                  {hud.summary.isNewBest ? 'New Best' : 'Best'}
                </span>
                <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white leading-tight">
                  {hud.summary.bestScore.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-[10px] text-slate-300 text-center">
              <span>{hud.summary.priorityMatches} priority</span>
              <span aria-hidden="true">·</span>
              <span>{hud.summary.fullRows} full rows</span>
              <span aria-hidden="true">·</span>
              <span>{hud.summary.tightFits} tight fits</span>
              {hud.summary.boboCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-red-400 font-semibold">{hud.summary.boboCount} BOBO!</span>
                </>
              )}
              {hud.summary.closedEarly && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{hud.summary.timeRemaining}s left</span>
                </>
              )}
            </div>

            <div className="mt-2.5 flex items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => engineRef.current?.startGame(hud.difficulty)}
                className="flex h-8 flex-1 items-center justify-center rounded-md bg-amber-400 px-3 font-display text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300 cursor-pointer whitespace-nowrap"
              >
                Next Train
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="flex h-8 items-center justify-center rounded-md border border-white/15 bg-slate-900 px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                Stations
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
