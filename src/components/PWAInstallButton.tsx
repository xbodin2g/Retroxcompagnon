import React, {useState} from 'react';
import {Download, Share, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{compact?: boolean}> = ({compact = false}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#5EA2F8]/40 bg-[#5EA2F8]/10 px-3 text-xs font-medium text-[#5EA2F8] transition-colors hover:bg-[#5EA2F8]/20 whitespace-nowrap shrink-0 rounded-lg"
      >
        <Download className="h-3.5 w-3.5" />
        <span>{compact ? 'Installer PWA' : 'Installer l’app'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#94A3C4]/20 bg-[#070B14] px-3 text-xs font-medium text-[#EEF2FA] transition-colors hover:border-[#5EA2F8]/50 whitespace-nowrap shrink-0 rounded-lg"
        >
          <Download className="h-3.5 w-3.5 text-[#5EA2F8]" />
          <span>Installer iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#04070E]/80 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-[#94A3C4]/15 bg-[#0E1628] p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-editorial text-lg font-medium text-[#EEF2FA]">
                  Installer sur iPhone
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fermer"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3C4] hover:text-[#EEF2FA]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#94A3C4]">
                <li className="flex items-start gap-2">
                  <span className="font-mono-tabular text-[#5EA2F8]">01.</span>
                  <span>
                    Appuyez sur{' '}
                    <strong className="inline-flex items-center gap-1 text-[#EEF2FA]">
                      Partager <Share className="inline h-3.5 w-3.5" />
                    </strong>{' '}
                    dans Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-tabular text-[#5EA2F8]">02.</span>
                  <span>
                    Choisissez <strong className="text-[#EEF2FA]">Sur l’écran d’accueil</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[42px] w-full rounded-xl bg-[#5EA2F8] px-4 text-xs font-semibold text-[#060B16]"
              >
                Compris
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
