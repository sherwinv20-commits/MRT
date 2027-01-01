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
  FastForward,
  Moon,
  Play,
  RotateCw,
  Sun,
  Sunrise,
  Undo2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { LayoutGuideOverlay } from './components/LayoutGuideOverlay';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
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
  lateCount: 0,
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
  const introVideoRef = useRef<HTMLVideoElement | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showIntro, setShowIntro] = useState(true);
  const [introFading, setIntroFading] = useState(false);

  const dismissIntro = () => {
    if (introFading) return;
    setIntroFading(true);
    window.setTimeout(() => {
      setShowIntro(false);
      setIntroFading(false);
    }, 320);
  };

  const replayIntro = () => {
    engineRef.current?.audio.stopEndClips();
    engineRef.current?.audio.restartBgMusic();
    setIntroFading(false);
    setShowIntro(true);
  };

  useEffect(() => {
    if (!showIntro) return;
    const video = introVideoRef.current;
    if (!video) return;

    video.currentTime = 0;
    video.muted = true;
    engineRef.current?.audio.startBgMusic();

    video.play().catch(() => {
      // Allow user to click Skip if autoplay is blocked
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        dismissIntro();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showIntro]);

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
    engine.audio.startBgMusic();

    const unlockAudio = () => {
      if (!engine.audio.isMuted() && !engine.audio.isBgPlaying()) {
        engine.audio.startBgMusic();
      }
    };
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);

    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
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
    <div className="relative w-full h-full overflow-hidden bg-[#090c10] text-[#eaf0f8]">
      {/* Isolated Full-Viewport WebGL Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Visible Cyan Margin, 12-Column Grid & Meter Measurement Guide Overlay */}
      {!showIntro && <LayoutGuideOverlay phase={hud.phase} />}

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
              className="absolute flex flex-col items-center border-2 border-[#ffb703] bg-red-600 px-3.5 py-1.5 text-center shadow-[0_6px_18px_rgba(0,0,0,0.75)] chamfer-card"
            >
              <span className="font-display text-2xl font-bold tracking-wider uppercase text-yellow-100 leading-none">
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
        <header className="pointer-events-none fixed top-0 left-0 right-0 z-30 flex items-start justify-between gap-2 sm:gap-4 px-safe pt-safe pb-2">
          {/* Top-Left Compact Transit Readout */}
          <div className="pointer-events-auto chamfer-card flex flex-wrap items-center gap-5 border border-[rgba(234,240,248,0.14)] border-t-2 border-t-[#ffb703] bg-[#11161f]/95 px-4 py-2.5 shadow-[0_12px_28px_rgba(0,0,0,0.65)]">
            <div className="flex flex-col">
              <span className="font-display text-base font-bold uppercase tracking-wider leading-tight text-[#ffb703] whitespace-nowrap">
                {hud.stationName}
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-[#eaf0f8]/65 whitespace-nowrap">
                {DIFFICULTIES[hud.difficulty].label} · Next {hud.nextStation}
              </span>
            </div>

            <div className="h-7 w-px bg-[rgba(234,240,248,0.14)] hidden sm:block" />

            <div className="flex items-center gap-5">
              <div className="flex flex-col">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-[#eaf0f8]/55">Timer</span>
                <span
                  className={`font-display text-lg font-bold tabular-nums leading-tight ${
                    isUrgent ? 'text-red-400' : 'text-[#eaf0f8]'
                  }`}
                >
                  {formatTimer(hud.timer)}
                </span>
              </div>

              <div className="flex flex-col">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-[#eaf0f8]/55">Pax</span>
                <span className="font-display text-lg font-bold tabular-nums leading-tight text-[#34d399]">
                  {hud.pax}
                </span>
              </div>

              <div className="flex flex-col">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-[#eaf0f8]/55">Fill</span>
                <span className="font-display text-lg font-bold tabular-nums leading-tight text-[#38bdf8]">
                  {fillPct}%
                </span>
              </div>

              <div className="flex flex-col hidden sm:flex">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-[#eaf0f8]/55">Score</span>
                <span className="font-display text-lg font-bold tabular-nums leading-tight text-[#ffb703]">
                  {hud.score.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Top-Right Compact Utility Actions (Time of Day + Camera + Audio) */}
          <div className="pointer-events-auto flex items-center gap-2">
            <div className="hidden md:flex items-center gap-0.5 border border-[rgba(234,240,248,0.14)] bg-[#11161f]/95 p-1">
              {TIME_ORDER.map(({ id, label }) => {
                const active = hud.timeOfDay === id;
                const Icon = id === 'morning' ? Sun : id === 'sunset' ? Sunrise : Moon;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => engineRef.current?.setTimeOfDay(id)}
                    title={`Switch lighting to ${label}`}
                    className={`flex h-8 items-center gap-1.5 px-2.5 text-[11px] font-display font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#38bdf8] text-[#04121e]'
                        : 'text-[#eaf0f8]/75 hover:text-white hover:bg-[#1e293b]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => engineRef.current?.toggleCameraMode()}
              title="Switch camera angle (C)"
              className="flex h-10 items-center gap-1.5 border border-[rgba(234,240,248,0.14)] bg-[#11161f]/95 px-3 font-display text-xs font-bold uppercase tracking-wider text-[#eaf0f8] transition-colors hover:bg-[#1e293b] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5 text-[#38bdf8]" />
              <span className="hidden sm:inline">
                {hud.cameraMode === 'tactical' ? 'Overview' : 'Angle'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              title={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-10 w-10 items-center justify-center border border-[rgba(234,240,248,0.14)] bg-[#11161f]/95 text-[#eaf0f8] transition-colors hover:bg-[#1e293b] shrink-0 cursor-pointer"
            >
              {hud.muted ? <VolumeX className="h-4 w-4 text-[#eaf0f8]/60" /> : <Volume2 className="h-4 w-4 text-[#ffb703]" />}
            </button>
          </div>
        </header>
      )}

      {/* Subtle Phase Banner during arriving / closing / departing */}
      {(hud.phase === 'arriving' || hud.phase === 'closing' || hud.phase === 'departing') && (
        <div className="pointer-events-none fixed inset-x-0 top-24 z-30 flex justify-center">
          <div className="border border-[rgba(234,240,248,0.16)] border-t-2 border-t-[#ffb703] bg-[#11161f]/95 px-6 py-2 font-display text-base sm:text-lg font-bold uppercase tracking-widest text-[#ffb703] shadow-[0_12px_28px_rgba(0,0,0,0.7)]">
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
          className={`fixed bottom-safe left-1/2 z-30 w-[min(980px,calc(100vw-env(safe-area-inset-left)-env(safe-area-inset-right)-1rem))] -translate-x-1/2 transition-transform duration-200 ${
            dockCollapsed ? 'translate-y-[calc(100%-34px)]' : 'translate-y-0'
          }`}
        >
          {/* Dock Collapse Tab */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setDockCollapsed((v) => !v)}
              className="flex items-center gap-1 border border-b-0 border-[rgba(234,240,248,0.14)] bg-[#11161f]/95 px-3.5 py-1 font-display text-[11px] font-bold uppercase tracking-widest text-[#eaf0f8]/75 hover:text-[#ffb703] cursor-pointer"
            >
              {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              <span>{dockCollapsed ? 'Show boarding dock' : 'Hide dock'}</span>
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:gap-3 border border-[rgba(234,240,248,0.14)] border-t-2 border-t-[#ffb703] bg-[#11161f]/95 p-2 sm:p-3 shadow-[0_20px_40px_rgba(0,0,0,0.75)] lg:flex-row lg:items-center lg:justify-between">
            {/* Queue Selector Cards (Keys 1–4) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 flex-1 min-w-0">
              {hud.queue.map((inst, idx) => {
                const arch = COMMUTER_ARCHETYPES[inst.kind];
                const active = idx === hud.selectedQueueIndex;
                const stress = Math.max(0, Math.min(100, Math.round(inst.stress)));
                const stressLabel =
                  stress >= 85 ? 'Panic!' : stress >= 65 ? 'Late!' : stress >= 45 ? 'Hurry' : 'Calm';
                const stressBarClass =
                  stress >= 85
                    ? 'bg-red-500'
                    : stress >= 65
                      ? 'bg-orange-500'
                      : stress >= 45
                        ? 'bg-[#ffb703]'
                        : 'bg-[#34d399]';
                const stressTextClass =
                  stress >= 85
                    ? 'text-red-400 font-bold'
                    : stress >= 65
                      ? 'text-orange-400 font-semibold'
                      : stress >= 45
                        ? 'text-[#ffb703] font-semibold'
                        : 'text-[#34d399]';
                const cardBorderClass = active
                  ? 'border-[#ffb703] bg-[#ffb703]/15 text-white'
                  : stress >= 75
                    ? 'border-red-500/75 bg-red-950/35 text-[#eaf0f8] hover:border-red-400'
                    : 'border-[rgba(234,240,248,0.12)] bg-[#161e2b] text-[#eaf0f8] hover:border-[rgba(234,240,248,0.3)] hover:bg-[#1e293b]';

                return (
                  <button
                    key={inst.uid}
                    type="button"
                    onClick={() => engineRef.current?.selectQueue(idx)}
                    className={`relative flex flex-col gap-1.5 border px-2.5 py-2 text-left transition-colors cursor-pointer min-w-0 ${cardBorderClass}`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ShapePreview
                        kind={inst.kind}
                        rotation={active ? hud.rotation : 0}
                        size={32}
                      />
                      <div className="flex flex-col min-w-0 flex-1">
                        <span className="font-display text-xs font-bold uppercase tracking-wide truncate">{arch.name}</span>
                        <span className="text-[10px] text-[#eaf0f8]/60 whitespace-nowrap truncate">
                          {idx + 1} · {arch.paxCount} pax{arch.traitLabel ? ` · ${arch.traitLabel}` : ''}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div className="h-1.5 flex-1 bg-[#090c10] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-150 ${stressBarClass}`}
                          style={{ width: `${Math.max(4, stress)}%` }}
                        />
                      </div>
                      <span
                        className={`text-[9px] font-mono tabular-nums whitespace-nowrap leading-none ${stressTextClass}`}
                      >
                        {stressLabel} {stress}%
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
                className="flex h-11 items-center gap-1.5 border border-[rgba(234,240,248,0.14)] bg-[#161e2b] px-3 font-display text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#1e293b] hover:border-[rgba(234,240,248,0.3)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCw className="h-3.5 w-3.5 text-[#38bdf8]" />
                <span>Rotate</span>
                <span className="text-[10px] text-[#eaf0f8]/50 font-mono">R</span>
              </button>

              <button
                type="button"
                disabled={!hud.canUndo}
                onClick={() => engineRef.current?.undoLast()}
                className="flex h-11 items-center gap-1.5 border border-[rgba(234,240,248,0.14)] bg-[#161e2b] px-3 font-display text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#1e293b] hover:border-[rgba(234,240,248,0.3)] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Undo2 className="h-3.5 w-3.5 text-[#eaf0f8]/75" />
                <span>Undo</span>
                <span className="text-[10px] text-[#eaf0f8]/50 font-mono">Z</span>
              </button>

              <button
                type="button"
                disabled={!squeezeReady}
                onClick={() => engineRef.current?.triggerSqueeze()}
                className="flex h-11 items-center gap-1.5 border border-[#ffb703]/60 bg-[#ffb703]/15 px-3 font-display text-xs font-bold uppercase tracking-wider text-[#ffb703] transition-colors hover:bg-[#ffb703]/25 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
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
                className="flex h-11 items-center gap-1.5 bg-[#34d399] px-4 font-display text-xs font-bold uppercase tracking-wider text-[#090c10] transition-colors hover:brightness-110 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <DoorClosed className="h-4 w-4" />
                <span>Close Doors</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Title Screen Overlay over Live Animated MRT Station — Variation 8 */}
      {hud.phase === 'title' && !showIntro && (
        <>
          {/* Top-Edge HUD Header: Best Record (left) · Blue Station Sign (center) · Interior & Objective (right) */}
          <div className="fixed top-0 left-0 right-0 z-40 px-safe pt-safe pointer-events-none">
            <div
              data-guide="header"
              className="mx-auto max-w-[1440px] grid grid-cols-1 gap-3 border-b border-[rgba(234,240,248,0.12)] pb-4 md:grid-cols-[1fr_auto_1fr] md:items-center"
            >
              {/* Top-Left BEST Record Chamfered Card */}
              <div className="flex justify-center md:justify-start">
                <div className="pointer-events-auto chamfer-card inline-flex items-baseline gap-2.5 border border-[rgba(234,240,248,0.14)] bg-[#11161f]/95 px-4 py-2 shadow-xl">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#eaf0f8]/65 whitespace-nowrap">
                    Best Record
                  </span>
                  <span className="font-display text-2xl sm:text-[1.75rem] font-bold tabular-nums leading-none text-[#ffb703] tracking-tight whitespace-nowrap">
                    {hud.bestScores[hud.difficulty].toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Top-Center MRT Blue Station Sign */}
              <div className="flex justify-center">
                <div className="pointer-events-auto min-w-[240px] sm:min-w-[320px] border-2 border-[#38bdf8] bg-gradient-to-b from-[#0284c7] to-[#0369a1] px-8 py-2 text-center shadow-[0_0_24px_rgba(2,132,199,0.4)]">
                  <span className="font-display text-xl sm:text-[1.4rem] font-bold uppercase tracking-[0.12em] text-white whitespace-nowrap leading-none">
                    {DIFFICULTIES[hud.difficulty].stationName}
                  </span>
                </div>
              </div>

              {/* Top-Right Interior & Objective Chamfered Chips */}
              <div className="flex items-center justify-center gap-3 md:justify-end">
                <div className="pointer-events-auto chamfer-card inline-flex items-baseline gap-2 border border-[rgba(234,240,248,0.14)] border-l-[3px] border-l-[#c084fc] bg-[#11161f]/95 px-4 py-2 shadow-xl">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#eaf0f8]/65 whitespace-nowrap">
                    Interior
                  </span>
                  <span className="text-sm font-bold text-white whitespace-nowrap leading-none">
                    {DIFFICULTIES[hud.difficulty].poles.length} poles
                  </span>
                </div>
                <div className="pointer-events-auto chamfer-card inline-flex items-baseline gap-2 border border-[rgba(234,240,248,0.14)] border-l-[3px] border-l-[#34d399] bg-[#11161f]/95 px-4 py-2 shadow-xl">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#eaf0f8]/65 whitespace-nowrap">
                    Objective
                  </span>
                  <span className="text-sm font-bold text-[#34d399] whitespace-nowrap leading-none">
                    Target {DIFFICULTIES[hud.difficulty].rankThresholds.S} pax
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Enlarged Floating Logo + Hazard Accent Overlapping Sharp Control Deck */}
          <div className="fixed inset-0 z-40 flex flex-col items-center justify-end pb-safe px-safe pointer-events-none">
            <h1 className="relative z-20 -mb-6 sm:-mb-8 flex flex-col items-center w-full pointer-events-none">
              <div className="brand-stripes w-32 h-1.5 mb-2 shadow-md" aria-hidden="true" />
              <img
                data-guide="logo"
                src="/assets/aistudio/mrt_logo_transparent.png"
                alt="MRT Rush Hour"
                className="w-[88vw] max-w-[600px] sm:max-w-[680px] aspect-[1517/914] max-h-[43vh] object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.9)] select-none"
                draggable={false}
              />
            </h1>

            <div
              data-guide="deck"
              className="relative z-10 pointer-events-auto w-full max-w-[580px] border border-[rgba(234,240,248,0.12)] border-t-2 border-t-[#ffb703] bg-[#11161f]/95 px-5 sm:px-7 pt-7 sm:pt-8 pb-5 shadow-[0_20px_40px_rgba(0,0,0,0.75)] flex flex-col"
            >
              {/* Difficulty Mode Selector */}
              <div className="panel-section-title text-[11px] font-bold uppercase tracking-[0.15em] text-[#eaf0f8]/65 mb-2">
                Commuter Congestion Mode
              </div>
              <div className="grid grid-cols-3 gap-2 mb-4">
                {DIFF_ORDER.map((id) => {
                  const cfg = DIFFICULTIES[id];
                  const active = hud.difficulty === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => engineRef.current?.setDifficultyPreview(id)}
                      className={`flex flex-col items-center justify-center gap-1 border px-2 py-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'border-[#ffb703] bg-[#ffb703] text-[#090c10]'
                          : 'border-[rgba(234,240,248,0.12)] bg-[#161e2b] text-[#eaf0f8] hover:bg-[#1e293b] hover:border-[rgba(234,240,248,0.3)]'
                      }`}
                    >
                      <span
                        className={`font-display text-sm font-bold tracking-wide leading-tight whitespace-nowrap ${
                          active ? 'text-[#090c10]' : 'text-white'
                        }`}
                      >
                        {cfg.label}
                      </span>
                      <span
                        className={`text-[11px] font-mono tabular-nums leading-none ${
                          active ? 'text-[#090c10] font-bold' : 'text-[#eaf0f8]/65 font-semibold'
                        }`}
                      >
                        {cfg.timerSeconds}s · {cfg.cols}×{cfg.rows}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Station Lighting Selector */}
              <div className="panel-section-title text-[11px] font-bold uppercase tracking-[0.15em] text-[#eaf0f8]/65 mb-2">
                Station lighting
              </div>
              <div className="grid grid-cols-3 gap-2 mb-4">
                {TIME_ORDER.map(({ id, label }) => {
                  const active = hud.timeOfDay === id;
                  const Icon = id === 'morning' ? Sun : id === 'sunset' ? Sunrise : Moon;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => engineRef.current?.setTimeOfDay(id)}
                      className={`flex items-center justify-center gap-2 border py-2.5 transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-[#38bdf8] bg-[#38bdf8] text-[#04121e] font-bold'
                          : 'border-[rgba(234,240,248,0.12)] bg-[#161e2b] text-[#eaf0f8] hover:bg-[#1e293b] hover:border-[rgba(234,240,248,0.3)]'
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#04121e]' : 'text-[#eaf0f8]/65'}`} />
                      <span
                        className={`font-display text-sm font-bold tracking-wide ${
                          active ? 'text-[#04121e]' : 'text-white'
                        }`}
                      >
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Primary Action Row */}
              <div className="flex w-full flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => engineRef.current?.startGame(hud.difficulty)}
                  className="flex h-12 flex-1 min-w-[160px] items-center justify-center bg-[#ffb703] px-5 font-display text-base sm:text-lg font-bold uppercase tracking-[0.06em] text-[#090c10] shadow-[0_4px_18px_rgba(255,183,3,0.28)] transition-[filter] hover:brightness-110 cursor-pointer whitespace-nowrap"
                >
                  Start Boarding
                </button>
                <PWAInstallButton variant="deck" />
                <button
                  type="button"
                  onClick={replayIntro}
                  title="Replay intro video"
                  className="flex h-12 items-center gap-2 border border-[rgba(234,240,248,0.14)] bg-[#161e2b] px-4 sm:px-5 font-display text-sm font-bold uppercase tracking-[0.08em] text-white transition-colors hover:bg-[#1e293b] hover:border-[rgba(234,240,248,0.3)] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="h-4 w-4 shrink-0" />
                  <span>Intro</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Departure Results Summary */}
      {hud.phase === 'results' && hud.summary && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 px-safe pt-safe pb-safe pointer-events-none">
          <div className="pointer-events-auto w-full max-w-sm flex flex-col justify-between border border-[rgba(234,240,248,0.14)] border-t-2 border-t-[#ffb703] bg-[#11161f]/95 px-5 py-4 shadow-[0_20px_40px_rgba(0,0,0,0.8)] text-center">
            <div className="flex flex-col items-center justify-center gap-1">
              <div className="flex items-center justify-center gap-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#ffb703]">
                  {hud.summary.stationName} · Train Departed
                </p>
                <span className="inline-flex h-5 w-5 items-center justify-center border border-[#ffb703]/60 bg-[#ffb703]/15 font-display text-[11px] font-bold text-[#ffb703]">
                  {hud.summary.rank}
                </span>
              </div>
              <h2 className="font-display text-xl font-bold uppercase tracking-wide text-white leading-tight text-center">
                {hud.summary.rankLabel}
              </h2>
            </div>

            <div className="mt-3 grid grid-cols-4 gap-1.5">
              <div className="flex flex-col items-center justify-center border border-[rgba(234,240,248,0.12)] bg-[#161e2b] px-1.5 py-2 text-center">
                <span className="text-[9px] uppercase tracking-wider text-[#eaf0f8]/60 whitespace-nowrap">Pax</span>
                <div className="mt-0.5 font-display text-sm font-bold tabular-nums text-[#34d399] leading-tight">
                  {hud.summary.paxBoarded}
                </div>
              </div>
              <div className="flex flex-col items-center justify-center border border-[rgba(234,240,248,0.12)] bg-[#161e2b] px-1.5 py-2 text-center">
                <span className="text-[9px] uppercase tracking-wider text-[#eaf0f8]/60 whitespace-nowrap">Filled</span>
                <div className="mt-0.5 font-display text-sm font-bold tabular-nums text-[#38bdf8] leading-tight">
                  {hud.summary.fillPercent}%
                </div>
              </div>
              <div className="flex flex-col items-center justify-center border border-[rgba(234,240,248,0.12)] bg-[#161e2b] px-1.5 py-2 text-center">
                <span className="text-[9px] uppercase tracking-wider text-[#eaf0f8]/60 whitespace-nowrap">Score</span>
                <div className="mt-0.5 font-display text-sm font-bold tabular-nums text-[#ffb703] leading-tight">
                  {hud.summary.score.toLocaleString()}
                </div>
              </div>
              <div className="flex flex-col items-center justify-center border border-[rgba(234,240,248,0.12)] bg-[#161e2b] px-1.5 py-2 text-center">
                <span className="text-[9px] uppercase tracking-wider text-[#eaf0f8]/60 whitespace-nowrap">
                  {hud.summary.isNewBest ? 'New Best' : 'Best'}
                </span>
                <div className="mt-0.5 font-display text-sm font-bold tabular-nums text-white leading-tight">
                  {hud.summary.bestScore.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 text-[10px] text-[#eaf0f8]/70 text-center">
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
              {hud.summary.lateCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-orange-400 font-semibold">{hud.summary.lateCount} late</span>
                </>
              )}
              {hud.summary.closedEarly && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{hud.summary.timeRemaining}s left</span>
                </>
              )}
            </div>

            <div className="mt-3 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => engineRef.current?.startGame(hud.difficulty)}
                className="flex h-9 flex-1 items-center justify-center bg-[#ffb703] px-4 font-display text-xs font-bold uppercase tracking-wider text-[#090c10] shadow-[0_4px_14px_rgba(255,183,3,0.22)] transition-[filter] hover:brightness-110 cursor-pointer whitespace-nowrap"
              >
                Next Train
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="flex h-9 items-center justify-center border border-[rgba(234,240,248,0.14)] bg-[#161e2b] px-4 font-display text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#1e293b] cursor-pointer whitespace-nowrap"
              >
                Stations
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Animated Game Intro Video Overlay */}
      {showIntro && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center bg-[#090c10] transition-opacity duration-300 ${
            introFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <video
            ref={introVideoRef}
            src="/assets/aistudio/Make_retro_game_animation_intro_91a15355_923d5032.mp4"
            className="h-full w-full object-cover"
            muted
            playsInline
            autoPlay
            onEnded={dismissIntro}
            onClick={() => {
              engineRef.current?.audio.startBgMusic();
            }}
          />

          <div className="fixed bottom-safe right-safe z-50 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                engineRef.current?.toggleMute();
              }}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-10 items-center gap-1.5 border border-[rgba(234,240,248,0.2)] bg-[#11161f]/90 px-3.5 font-display text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#1e293b] cursor-pointer"
            >
              {hud.muted ? <VolumeX className="h-4 w-4 text-[#eaf0f8]/60" /> : <Volume2 className="h-4 w-4 text-[#ffb703]" />}
              <span>{hud.muted ? 'Unmute' : 'Sound'}</span>
            </button>
            <button
              type="button"
              onClick={dismissIntro}
              className="flex h-10 items-center gap-1.5 bg-[#ffb703] px-4 font-display text-xs font-bold uppercase tracking-wider text-[#090c10] shadow-[0_4px_16px_rgba(255,183,3,0.28)] transition-[filter] hover:brightness-110 cursor-pointer"
            >
              <span>Skip Intro</span>
              <FastForward className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
