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
      const existing = map.get(g.system);
      if (existing) existing.count += 1;
      else map.set(g.system, {code: g.system, name: g.systemName, count: 1});
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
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
    primary?: boolean;
  }> = [
    {
      id: 'library',
      title: 'Vidéothèque',
      stat: `${games.length} jeux · ${systemList.length} syst.`,
      icon: <Film className="h-4 w-4 text-[#5EA2F8]" />,
      primary: true,
    },
    {
      id: 'retrotunes',
      title: 'RetroTunes',
      stat: 'Chiptunes & OST en ligne',
      icon: <Headphones className="h-4 w-4 text-[#5EA2F8]" />,
    },
    {
      id: 'museum',
      title: 'Histoire',
      stat: `${exhibitionCount} expos · ${Object.keys(dossiers).length} dossiers`,
      icon: <Landmark className="h-4 w-4 text-[#5EA2F8]" />,
    },
    {
      id: 'comparator',
      title: 'Parallèles',
      stat: '8 axes d’analyse',
      icon: <GitCompareArrows className="h-4 w-4 text-[#5EA2F8]" />,
    },
    {
      id: 'anecdotes',
      title: 'Anecdotes',
      stat: `${anecdoteCount} récits`,
      icon: <BookOpenText className="h-4 w-4 text-[#5EA2F8]" />,
    },
    {
      id: 'quiz',
      title: 'Quiz',
      stat:
        quizStats.totalAnswered > 0
          ? `${quizStats.totalCorrect}/${quizStats.totalAnswered} justes`
          : 'Défi collection',
      icon: <HelpCircle className="h-4 w-4 text-[#5EA2F8]" />,
    },
  ];

  return (
    <div className="space-y-4 pb-6">
      {/* Compact status strip */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] px-3.5 py-2.5 text-xs">
        <span className="font-medium text-[#EEF2FA] truncate">
          {connectionConfig.syncMode === 'demo' ? 'Collection démo' : 'Archive Batocera'}
        </span>
        <span className="font-mono-tabular text-[#5EA2F8] shrink-0">
          {games.length} jeux · {systemList.length} systèmes
        </span>
      </div>

      {/* Dense 2-Column Mobile Menu Grid (2x3) */}
      <section aria-label="Menu principal" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {menuCards.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => onNavigate(card.id)}
            className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition-colors min-h-[86px] ${
              card.primary
                ? 'border-[#5EA2F8]/45 bg-[#0E1628] hover:border-[#5EA2F8]'
                : 'border-[#94A3C4]/15 bg-[#0E1628] hover:border-[#5EA2F8]/50'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#15213B]">
                {card.icon}
              </div>
              <ChevronRight className="h-4 w-4 text-[#94A3C4] group-hover:text-[#5EA2F8]" />
            </div>
            <div className="mt-2.5">
              <div className="font-editorial text-base font-medium text-[#EEF2FA] group-hover:text-[#5EA2F8] truncate">
                {card.title}
              </div>
              <div className="font-mono-tabular text-[11px] text-[#94A3C4] truncate">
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
                  ? 'bg-[#15213B] text-[#5EA2F8]'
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
                  ? 'bg-[#15213B] text-[#5EA2F8]'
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
                  ? 'bg-[#15213B] text-[#5EA2F8]'
                  : 'text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              Systèmes ({systemList.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="text-xs font-medium text-[#5EA2F8] hover:underline shrink-0"
          >
            Tout voir →
          </button>
        </div>

        {shelfTab === 'systems' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {systemList.slice(0, 12).map((sys) => (
              <button
                key={sys.code}
                type="button"
                onClick={() => onNavigate('library')}
                className="flex items-center justify-between rounded-lg border border-[#94A3C4]/12 bg-[#070B14] px-3 py-2 text-left text-xs hover:border-[#5EA2F8]/50"
              >
                <span className="truncate font-medium text-[#EEF2FA]">{sys.name}</span>
                <span className="font-mono-tabular text-[11px] text-[#5EA2F8] ml-2 shrink-0">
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
                className="group overflow-hidden rounded-lg border border-[#94A3C4]/12 bg-[#070B14] text-left hover:border-[#5EA2F8]/50"
              >
                <GameArtwork game={game} aspect="landscape" showBadges={false} />
                <div className="p-2">
                  <div className="text-xs font-medium text-[#EEF2FA] line-clamp-1 group-hover:text-[#5EA2F8]">
                    {game.name}
                  </div>
                  <div className="text-[10px] text-[#94A3C4] truncate">
                    {game.systemName}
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
