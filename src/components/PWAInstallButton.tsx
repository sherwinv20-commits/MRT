import React, { useState } from 'react';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'deck' | 'header';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'deck' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonClass =
    variant === 'header'
      ? 'flex h-10 items-center gap-1.5 border border-[#38bdf8]/60 bg-[#11161f]/95 px-3 font-display text-xs font-bold uppercase tracking-wider text-[#38bdf8] transition-colors hover:bg-[#1e293b] whitespace-nowrap shrink-0 cursor-pointer'
      : 'flex h-12 items-center justify-center gap-2 border border-[#38bdf8]/60 bg-[#161e2b] px-4 font-display text-sm font-bold uppercase tracking-[0.06em] text-[#38bdf8] transition-colors hover:bg-[#1e293b] hover:border-[#38bdf8] cursor-pointer whitespace-nowrap shrink-0';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title={isIOS ? 'Install on iPhone / iPad' : 'Download and install app'}
        className={buttonClass}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>{variant === 'header' ? 'Install' : 'Install App'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 px-safe pt-safe pb-safe"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm border border-[rgba(234,240,248,0.16)] border-t-2 border-t-[#ffb703] bg-[#11161f] p-5 shadow-[0_24px_48px_rgba(0,0,0,0.85)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[rgba(234,240,248,0.12)] pb-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#ffb703]">
                  iPhone / iPad Download
                </p>
                <h3
                  id="ios-install-title"
                  className="font-display text-lg font-bold uppercase tracking-wide text-white leading-tight mt-0.5"
                >
                  Install MRT Rush Hour
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="flex h-8 w-8 items-center justify-center border border-[rgba(234,240,248,0.14)] bg-[#161e2b] text-[#eaf0f8]/75 hover:text-white hover:bg-[#1e293b] cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-3 text-xs text-[#eaf0f8]/85">
              <div className="flex items-start gap-3 border border-[rgba(234,240,248,0.12)] bg-[#161e2b] p-3">
                <div className="flex h-8 w-8 items-center justify-center border border-[#38bdf8]/40 bg-[#0284c7]/20 text-[#38bdf8] shrink-0">
                  <Share className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-display text-sm font-bold uppercase tracking-wide text-white">
                    1. Tap Share
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#eaf0f8]/70">
                    Open the Safari toolbar menu and tap the Share icon.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 border border-[rgba(234,240,248,0.12)] bg-[#161e2b] p-3">
                <div className="flex h-8 w-8 items-center justify-center border border-[#ffb703]/40 bg-[#ffb703]/15 text-[#ffb703] shrink-0">
                  <PlusSquare className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-display text-sm font-bold uppercase tracking-wide text-white">
                    2. Add to Home Screen
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#eaf0f8]/70">
                    Scroll down, tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                  </p>
                </div>
              </div>
            </div>

            <p className="mt-3 text-[10px] leading-snug text-[#34d399]">
              Plays full-screen and offline — including the intro video, music, and high scores.
            </p>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 flex h-11 w-full items-center justify-center bg-[#ffb703] font-display text-sm font-bold uppercase tracking-wider text-[#090c10] hover:brightness-110 cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
