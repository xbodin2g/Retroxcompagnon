import React, {useEffect, useState} from 'react';
import {Disc3, Film, Gamepad2} from 'lucide-react';
import {useResolvedMediaUrl} from '../hooks/useResolvedMediaUrl';
import type {GameRecord} from '../types';

interface GameArtworkProps {
  game: GameRecord;
  aspect?: 'portrait' | 'landscape' | 'square';
  className?: string;
  showBadges?: boolean;
}

const SYSTEM_PLATE_PALETTES: Record<string, {bg: string; ring: string; label: string}> = {
  snes: {bg: 'from-[#16223D] via-[#0E1628] to-[#070B14]', ring: '#5EA2F8', label: '16-BIT CARTRIDGE'},
  megadrive: {bg: 'from-[#1A2036] via-[#0E1526] to-[#070B14]', ring: '#E07A5F', label: 'MEGA DRIVE ROM'},
  mame: {bg: 'from-[#152440] via-[#0D1628] to-[#070B14]', ring: '#5EA2F8', label: 'ARCADE PCB'},
  neogeo: {bg: 'from-[#18223C] via-[#0E1526] to-[#070B14]', ring: '#7DD3FC', label: 'MVS / AES'},
  psx: {bg: 'from-[#17213B] via-[#0D1526] to-[#070B14]', ring: '#94A3C4', label: 'CD-ROM 32-BIT'},
  nes: {bg: 'from-[#1B2238] via-[#0E1628] to-[#070B14]', ring: '#E07A5F', label: '8-BIT CARTRIDGE'},
};

export const GameArtwork: React.FC<GameArtworkProps> = ({
  game,
  aspect = 'portrait',
  className = '',
  showBadges = true,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const rawSrc = game.image || game.thumbnail || game.marquee;
  const src = useResolvedMediaUrl(rawSrc);

  useEffect(() => {
    setImgFailed(false);
  }, [rawSrc]);

  const palette = SYSTEM_PLATE_PALETTES[game.system.toLowerCase()] || {
    bg: 'from-[#15213B] via-[#0E1628] to-[#070B14]',
    ring: '#5EA2F8',
    label: game.systemName.toUpperCase(),
  };

  const aspectClass =
    aspect === 'portrait'
      ? 'aspect-[3/4]'
      : aspect === 'landscape'
        ? 'aspect-[4/3]'
        : 'aspect-square';

  return (
    <div className={`relative overflow-hidden bg-[#0E1628] ${aspectClass} ${className}`}>
      {src && !imgFailed ? (
        <img
          src={src}
          alt={game.name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      ) : (
        <div
          className={`flex h-full w-full flex-col justify-between bg-gradient-to-br ${palette.bg} p-3 border border-[#94A3C4]/15`}
        >
          <div className="flex items-center justify-between text-[9px] font-mono-tabular tracking-wider text-[#94A3C4]">
            <span className="truncate">{palette.label}</span>
            <span>{game.releaseYear ?? 'ARCHIVE'}</span>
          </div>

          <div className="my-auto flex flex-col items-center justify-center py-1 text-center">
            <div
              className="mb-2 flex h-10 w-10 items-center justify-center rounded-full border bg-[#070B14]/75"
              style={{borderColor: `${palette.ring}44`}}
            >
              {game.system.toLowerCase() === 'psx' ? (
                <Disc3 className="h-5 w-5" style={{color: palette.ring}} />
              ) : (
                <Gamepad2 className="h-5 w-5" style={{color: palette.ring}} />
              )}
            </div>
            <p className="font-editorial text-xs sm:text-sm font-medium leading-snug text-[#EEF2FA] line-clamp-2 text-balance">
              {game.name}
            </p>
          </div>

          <div className="flex items-center justify-between border-t border-[#94A3C4]/15 pt-1.5 text-[10px] text-[#94A3C4]">
            <span className="truncate">{game.developer || game.systemName}</span>
            <span className="font-mono-tabular text-[#5EA2F8]">{game.system.toUpperCase()}</span>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070B14]/80 via-transparent to-transparent" />

      {showBadges && game.video && (
        <div className="pointer-events-none absolute top-2 right-2 flex items-center gap-1 rounded bg-[#070B14]/85 px-1.5 py-0.5 text-[9px] font-mono-tabular text-[#EEF2FA] backdrop-blur-sm">
          <Film className="h-2.5 w-2.5 text-[#5EA2F8]" />
          <span>VIDÉO</span>
        </div>
      )}
    </div>
  );
};
