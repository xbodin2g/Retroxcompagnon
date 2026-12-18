import React, {useMemo, useState} from 'react';
import {
  BookOpenText,
  ChevronRight,
  Film,
  GitCompareArrows,
  Headphones,
  HelpCircle,
  Landmark,
} from 'lucide-react';
import {classifySystem} from '../lib/catalogCleanup';
import type {BatoceraConnectionConfig, GameRecord, HistoricalDossier, QuizStats} from '../types';
import {GameArtwork} from './GameArtwork';

type HubTargetSection = 'library' | 'retrotunes' | 'museum' | 'comparator' | 'anecdotes' | 'quiz';

interface HomeHubViewProps {
  games: GameRecord[];
  dossiers: Record<string, HistoricalDossier>;
  exhibitionCount: number;
  anecdoteCount: number;
  quizStats: QuizStats;
  connectionConfig: BatoceraConnectionConfig;
  onNavigate: (section: HubTargetSection) => void;
  onSelectGame: (game: GameRecord) => void;
}

export const HomeHubView: React.FC<HomeHubViewProps> = ({
  games,
  dossiers,
  exhibitionCount,
  anecdoteCount,
  quizStats,
  connectionConfig,
  onNavigate,
  onSelectGame,
}) => {
  const [shelfTab, setShelfTab] = useState<'spotlight' | 'favorites' | 'systems'>('spotlight');

  const systemList = useMemo(() => {
    const map = new Map<string, {code: string; name: string; count: number}>();
    for (const g of games) {
      const info = classifySystem(g.system, g.systemName);
      const existing = map.get(info.groupId);
      if (existing) existing.count += 1;
      else map.set(info.groupId, {code: info.groupId, name: info.groupName, count: 1});
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }, [games]);

  const spotlightGames = useMemo(() => {
    if (shelfTab === 'favorites') {
      const favs = games.filter((g) => g.favorite);
      return favs.slice(0, 6);
    }
    const withMedia = games.filter((g) => Boolean(g.image || g.thumbnail));
    return (withMedia.length >= 4 ? withMedia : games).slice(0, 6);
  }, [games, shelfTab]);

  const menuCards: Array<{
    id: HubTargetSection;
    title: string;
    stat: string;
    icon: React.ReactNode;
    borderClass: string;
    iconBgClass: string;
    statColorClass: string;
  }> = [
    {
      id: 'library',
      title: 'Vidéothèque',
      stat: `${games.length} jeux · ${systemList.length} syst.`,
      icon: <Film className="h-4 w-4 text-[#5EA2F8]" />,
      borderClass: 'border-[#5EA2F8]/45 hover:border-[#5EA2F8]',
      iconBgClass: 'bg-[#5EA2F8]/18',
      statColorClass: 'text-[#5EA2F8]',
    },
    {
      id: 'retrotunes',
      title: 'RetroTunes',
      stat: 'chiptune · VGMRips · Zophar',
      icon: <Headphones className="h-4 w-4 text-[#34D399]" />,
      borderClass: 'border-[#34D399]/35 hover:border-[#34D399]',
      iconBgClass: 'bg-[#34D399]/15',
      statColorClass: 'text-[#34D399]',
    },
    {
      id: 'museum',
      title: 'Histoire',
      stat: `${exhibitionCount} expos · ${Object.keys(dossiers).length} dossiers`,
      icon: <Landmark className="h-4 w-4 text-[#FBBF24]" />,
      borderClass: 'border-[#FBBF24]/35 hover:border-[#FBBF24]',
      iconBgClass: 'bg-[#FBBF24]/15',
      statColorClass: 'text-[#FBBF24]',
    },
    {
      id: 'comparator',
      title: 'Parallèles',
      stat: '8 axes d’analyse',
      icon: <GitCompareArrows className="h-4 w-4 text-[#A78BFA]" />,
      borderClass: 'border-[#A78BFA]/35 hover:border-[#A78BFA]',
      iconBgClass: 'bg-[#A78BFA]/15',
      statColorClass: 'text-[#A78BFA]',
    },
    {
      id: 'anecdotes',
      title: 'Anecdotes',
      stat: `${anecdoteCount} récits`,
      icon: <BookOpenText className="h-4 w-4 text-[#FB7185]" />,
      borderClass: 'border-[#FB7185]/35 hover:border-[#FB7185]',
      iconBgClass: 'bg-[#FB7185]/15',
      statColorClass: 'text-[#FB7185]',
    },
    {
      id: 'quiz',
      title: 'Quiz',
      stat:
        quizStats.totalAnswered > 0
          ? `${quizStats.totalCorrect}/${quizStats.totalAnswered} justes`
          : 'Défi collection',
      icon: <HelpCircle className="h-4 w-4 text-[#22D3EE]" />,
      borderClass: 'border-[#22D3EE]/35 hover:border-[#22D3EE]',
      iconBgClass: 'bg-[#22D3EE]/15',
      statColorClass: 'text-[#22D3EE]',
    },
  ];

  return (
    <div className="space-y-4 pb-6">
      {/* Compact status strip */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#5EA2F8]/25 bg-gradient-to-r from-[#0E1628] via-[#131F3A] to-[#0E1628] px-3.5 py-2.5 text-xs">
        <span className="font-medium text-[#EEF2FA] truncate">
          {connectionConfig.syncMode === 'demo' ? 'Collection démo' : 'Archive Batocera'}
        </span>
        <span className="font-mono-tabular text-[#34D399] shrink-0">
          {games.length} jeux · {systemList.length} systèmes
        </span>
      </div>

      {/* Dense 2-Column Mobile Menu Grid (2x3) with vibrant Midnight Blue section accents */}
      <section aria-label="Menu principal" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {menuCards.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => onNavigate(card.id)}
            className={`group flex flex-col justify-between rounded-xl border bg-[#0E1628] p-3.5 text-left transition-colors min-h-[86px] ${card.borderClass}`}
          >
            <div className="flex items-center justify-between">
              <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${card.iconBgClass}`}>
                {card.icon}
              </div>
              <ChevronRight className="h-4 w-4 text-[#94A3C4] group-hover:text-[#EEF2FA]" />
            </div>
            <div className="mt-2.5">
              <div className="font-editorial text-base font-medium text-[#EEF2FA] truncate">
                {card.title}
              </div>
              <div className={`font-mono-tabular text-[11px] truncate ${card.statColorClass}`}>
                {card.stat}
              </div>
            </div>
          </button>
        ))}
      </section>

      {/* Tabbed Compact Shelf */}
      <section className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3 space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-[#94A3C4]/12 pb-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShelfTab('spotlight')}
              className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                shelfTab === 'spotlight'
                  ? 'bg-[#5EA2F8]/20 text-[#5EA2F8]'
                  : 'text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              À découvrir
            </button>
            <button
              type="button"
              onClick={() => setShelfTab('favorites')}
              className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                shelfTab === 'favorites'
                  ? 'bg-[#FB7185]/20 text-[#FB7185]'
                  : 'text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              Favoris
            </button>
            <button
              type="button"
              onClick={() => setShelfTab('systems')}
              className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                shelfTab === 'systems'
                  ? 'bg-[#34D399]/20 text-[#34D399]'
                  : 'text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              Systèmes ({systemList.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="text-xs font-semibold text-[#5EA2F8] hover:underline shrink-0"
          >
            Tout voir →
          </button>
        </div>

        {shelfTab === 'systems' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {systemList.slice(0, 16).map((sys) => (
              <button
                key={sys.code}
                type="button"
                onClick={() => onNavigate('library')}
                className="flex items-center justify-between rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-3 py-2 text-left text-xs hover:border-[#34D399]/60"
              >
                <span className="truncate font-medium text-[#EEF2FA]">{sys.name}</span>
                <span className="font-mono-tabular text-[11px] text-[#34D399] ml-2 shrink-0">
                  {sys.count}
                </span>
              </button>
            ))}
          </div>
        ) : spotlightGames.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#94A3C4]">
            Aucun favori enregistré pour le moment.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {spotlightGames.map((game) => (
              <button
                key={game.id}
                type="button"
                onClick={() => onSelectGame(game)}
                className="group overflow-hidden rounded-lg border border-[#94A3C4]/12 bg-[#070B14] text-left hover:border-[#5EA2F8]/60"
              >
                <GameArtwork game={game} aspect="landscape" showBadges={false} />
                <div className="p-2">
                  <div className="text-xs font-medium text-[#EEF2FA] line-clamp-1 group-hover:text-[#5EA2F8]">
                    {game.name}
                  </div>
                  <div className="text-[10px] text-[#94A3C4] truncate">
                    {classifySystem(game.system, game.systemName).groupName}
                    {game.releaseYear ? ` · ${game.releaseYear}` : ''}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
