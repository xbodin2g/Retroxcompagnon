import React, {useEffect, useMemo, useState} from 'react';
import {
  BookOpen,
  Film,
  Grid2x2,
  Grid3x3,
  Heart,
  LayoutGrid,
  List,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {GameRecord} from '../types';
import {GameArtwork} from './GameArtwork';

interface VideoLibraryViewProps {
  games: GameRecord[];
  onSelectGame: (game: GameRecord) => void;
}

type SortKey = 'year-asc' | 'year-desc' | 'rating' | 'name' | 'system';
type ViewMode = 'large' | 'grid' | 'wall' | 'list';

const BATCH_SIZE = 60;

export const VideoLibraryView: React.FC<VideoLibraryViewProps> = ({
  games,
  onSelectGame,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSystem, setSelectedSystem] = useState<string>('all');
  const [selectedYearFilter, setSelectedYearFilter] = useState<string>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [selectedDeveloper, setSelectedDeveloper] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [onlyWithVideo, setOnlyWithVideo] = useState(false);
  const [onlyWithManual, setOnlyWithManual] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('name');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState<number>(BATCH_SIZE);

  const systems = useMemo(() => {
    const map = new Map<string, {code: string; name: string; count: number}>();
    for (const g of games) {
      const existing = map.get(g.system);
      if (existing) existing.count += 1;
      else map.set(g.system, {code: g.system, name: g.systemName, count: 1});
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [games]);

  const {decades, years} = useMemo(() => {
    const yearCounts = new Map<number, number>();
    const decadeCounts = new Map<number, number>();
    for (const g of games) {
      if (typeof g.releaseYear === 'number') {
        yearCounts.set(g.releaseYear, (yearCounts.get(g.releaseYear) || 0) + 1);
        const dec = Math.floor(g.releaseYear / 10) * 10;
        decadeCounts.set(dec, (decadeCounts.get(dec) || 0) + 1);
      }
    }
    return {
      decades: Array.from(decadeCounts.entries()).sort(([a], [b]) => a - b),
      years: Array.from(yearCounts.entries()).sort(([a], [b]) => a - b),
    };
  }, [games]);

  const genres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of games) {
      const clean = (g.genre || '').trim();
      if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 60);
  }, [games]);

  const developers = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of games) {
      const clean = (g.developer || '').trim();
      if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 80);
  }, [games]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = games.filter((g) => {
      if (selectedSystem !== 'all' && g.system !== selectedSystem) return false;
      if (selectedYearFilter !== 'all') {
        if (selectedYearFilter.startsWith('dec:')) {
          const dec = Number(selectedYearFilter.slice(4));
          if (!g.releaseYear || Math.floor(g.releaseYear / 10) * 10 !== dec) return false;
        } else if (String(g.releaseYear || '') !== selectedYearFilter) {
          return false;
        }
      }
      if (selectedGenre !== 'all' && (g.genre || '').trim() !== selectedGenre) return false;
      if (selectedDeveloper !== 'all' && (g.developer || '').trim() !== selectedDeveloper) {
        return false;
      }
      if (onlyFavorites && !g.favorite) return false;
      if (onlyWithVideo && !g.video) return false;
      if (onlyWithManual && !g.manual) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.systemName.toLowerCase().includes(q) ||
        (g.developer || '').toLowerCase().includes(q) ||
        (g.genre || '').toLowerCase().includes(q) ||
        String(g.releaseYear || '').includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'year-asc') return (a.releaseYear ?? 9999) - (b.releaseYear ?? 9999);
      if (sortBy === 'year-desc') return (b.releaseYear ?? 0) - (a.releaseYear ?? 0);
      if (sortBy === 'rating') return (b.rating ?? 0) - (a.rating ?? 0);
      if (sortBy === 'system') {
        const cmp = a.systemName.localeCompare(b.systemName, 'fr');
        return cmp !== 0 ? cmp : a.name.localeCompare(b.name, 'fr');
      }
      return a.name.localeCompare(b.name, 'fr');
    });
  }, [
    games,
    searchQuery,
    selectedSystem,
    selectedYearFilter,
    selectedGenre,
    selectedDeveloper,
    onlyFavorites,
    onlyWithVideo,
    onlyWithManual,
    sortBy,
  ]);

  useEffect(() => {
    setVisibleLimit(BATCH_SIZE);
  }, [
    searchQuery,
    selectedSystem,
    selectedYearFilter,
    selectedGenre,
    selectedDeveloper,
    onlyFavorites,
    onlyWithVideo,
    onlyWithManual,
    sortBy,
  ]);

  const activeAdvancedFilterCount =
    (selectedYearFilter !== 'all' ? 1 : 0) +
    (selectedGenre !== 'all' ? 1 : 0) +
    (selectedDeveloper !== 'all' ? 1 : 0) +
    (onlyFavorites ? 1 : 0) +
    (onlyWithVideo ? 1 : 0) +
    (onlyWithManual ? 1 : 0);

  const visibleGames = useMemo(
    () => filteredGames.slice(0, visibleLimit),
    [filteredGames, visibleLimit]
  );

  const resetAllFilters = () => {
    setSearchQuery('');
    setSelectedSystem('all');
    setSelectedYearFilter('all');
    setSelectedGenre('all');
    setSelectedDeveloper('all');
    setOnlyFavorites(false);
    setOnlyWithVideo(false);
    setOnlyWithManual(false);
  };

  return (
    <div className="space-y-3 pb-6">
      {/* Compact Vidéothèque Header */}
      <section className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-editorial text-xl font-medium text-[#EEF2FA] truncate">
              Vidéothèque
            </h1>
            <p className="font-mono-tabular text-[11px] text-[#94A3C4]">
              {filteredGames.length}/{games.length} jeux · {systems.length} syst.
            </p>
          </div>

          {/* 4 Compact Display Mode Icons */}
          <div
            role="group"
            aria-label="Mode d’affichage"
            className="inline-flex items-center gap-0.5 rounded-lg border border-[#94A3C4]/15 bg-[#070B14] p-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={() => setViewMode('large')}
              title="Grandes jaquettes"
              className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md px-2 text-xs ${
                viewMode === 'large'
                  ? 'bg-[#15213B] text-[#5EA2F8]'
                  : 'text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              <Grid2x2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              title="Jaquettes et titres"
              className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md px-2 text-xs ${
                viewMode === 'grid'
                  ? 'bg-[#15213B] text-[#5EA2F8]'
                  : 'text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('wall')}
              title="Mur de vignettes"
              className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md px-2 text-xs ${
                viewMode === 'wall'
                  ? 'bg-[#15213B] text-[#5EA2F8]'
                  : 'text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              <Grid3x3 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              title="Liste détaillée"
              className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md px-2 text-xs ${
                viewMode === 'list'
                  ? 'bg-[#15213B] text-[#5EA2F8]'
                  : 'text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search + Filter Drawer Toggle */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3C4]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Titre, studio, année…"
              className="min-h-[40px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] pl-8 pr-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/55 focus:border-[#5EA2F8] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setFilterDrawerOpen(true)}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-medium shrink-0 ${
              activeAdvancedFilterCount > 0
                ? 'border-[#5EA2F8] bg-[#5EA2F8]/15 text-[#5EA2F8]'
                : 'border-[#94A3C4]/15 bg-[#070B14] text-[#EEF2FA]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>
              Filtres{activeAdvancedFilterCount > 0 ? ` (${activeAdvancedFilterCount})` : ''}
            </span>
          </button>
        </div>

        {/* Horizontal System Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedSystem('all')}
            className={`min-h-[34px] rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 ${
              selectedSystem === 'all'
                ? 'bg-[#5EA2F8] text-[#060B16]'
                : 'bg-[#070B14] text-[#94A3C4] hover:text-[#EEF2FA]'
            }`}
          >
            Tous ({games.length})
          </button>
          {systems.map((sys) => (
            <button
              key={sys.code}
              type="button"
              onClick={() => setSelectedSystem(sys.code)}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 ${
                selectedSystem === sys.code
                  ? 'bg-[#5EA2F8] text-[#060B16]'
                  : 'bg-[#070B14] text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              {sys.name} ({sys.count})
            </button>
          ))}
        </div>
      </section>

      {/* Filter Drawer (Slide-Up on mobile, Modal on desktop) */}
      {filterDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#04070E]/80 backdrop-blur-sm">
          <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[#94A3C4]/15 bg-[#0E1628] p-4 space-y-3.5">
            <div className="flex items-center justify-between border-b border-[#94A3C4]/15 pb-2.5">
              <h2 className="font-editorial text-lg font-medium text-[#EEF2FA]">
                Filtres & Tri
              </h2>
              <button
                type="button"
                onClick={() => setFilterDrawerOpen(false)}
                aria-label="Fermer les filtres"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3C4] hover:bg-[#15213B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block text-[11px] text-[#94A3C4] mb-1">Système</label>
                <select
                  value={selectedSystem}
                  onChange={(e) => setSelectedSystem(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
                >
                  <option value="all">Tous les systèmes ({games.length})</option>
                  {systems.map((sys) => (
                    <option key={sys.code} value={sys.code}>
                      {sys.name} ({sys.count})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#94A3C4] mb-1">
                  Année / Décennie
                </label>
                <select
                  value={selectedYearFilter}
                  onChange={(e) => setSelectedYearFilter(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
                >
                  <option value="all">Toutes années</option>
                  {decades.length > 0 && (
                    <optgroup label="Décennies">
                      {decades.map(([dec, count]) => (
                        <option key={`dec-${dec}`} value={`dec:${dec}`}>
                          Années {dec} ({count})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {years.length > 0 && (
                    <optgroup label="Années exactes">
                      {years.map(([y, count]) => (
                        <option key={`y-${y}`} value={String(y)}>
                          {y} ({count})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-[#94A3C4] mb-1">Genre</label>
                  <select
                    value={selectedGenre}
                    onChange={(e) => setSelectedGenre(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-2.5 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
                  >
                    <option value="all">Tous genres</option>
                    {genres.map(([genre, count]) => (
                      <option key={genre} value={genre}>
                        {genre} ({count})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[#94A3C4] mb-1">Studio</label>
                  <select
                    value={selectedDeveloper}
                    onChange={(e) => setSelectedDeveloper(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-2.5 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
                  >
                    <option value="all">Tous studios</option>
                    {developers.map(([dev, count]) => (
                      <option key={dev} value={dev}>
                        {dev} ({count})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-[#94A3C4] mb-1">Tri</label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="min-h-[40px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
                >
                  <option value="name">Alphabétique (A → Z)</option>
                  <option value="year-asc">Chronologique (ancien → récent)</option>
                  <option value="year-desc">Chronologique (récent → ancien)</option>
                  <option value="system">Par système</option>
                  <option value="rating">Mieux notés</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setOnlyFavorites((v) => !v)}
                  className={`min-h-[40px] flex items-center justify-center gap-1 rounded-lg border text-xs ${
                    onlyFavorites
                      ? 'border-[#E07A5F] bg-[#E07A5F]/15 text-[#EEF2FA]'
                      : 'border-[#94A3C4]/15 bg-[#070B14] text-[#94A3C4]'
                  }`}
                >
                  <Heart className="h-3.5 w-3.5" />
                  <span>Favoris</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyWithVideo((v) => !v)}
                  className={`min-h-[40px] flex items-center justify-center gap-1 rounded-lg border text-xs ${
                    onlyWithVideo
                      ? 'border-[#5EA2F8] bg-[#5EA2F8]/15 text-[#5EA2F8]'
                      : 'border-[#94A3C4]/15 bg-[#070B14] text-[#94A3C4]'
                  }`}
                >
                  <Film className="h-3.5 w-3.5" />
                  <span>Vidéo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyWithManual((v) => !v)}
                  className={`min-h-[40px] flex items-center justify-center gap-1 rounded-lg border text-xs ${
                    onlyWithManual
                      ? 'border-[#5EA2F8] bg-[#5EA2F8]/15 text-[#5EA2F8]'
                      : 'border-[#94A3C4]/15 bg-[#070B14] text-[#94A3C4]'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Manuel</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-[#94A3C4]/15 pt-3">
              <button
                type="button"
                onClick={resetAllFilters}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-[#94A3C4]/15 px-3 text-xs text-[#94A3C4]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Réinitialiser</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterDrawerOpen(false)}
                className="min-h-[42px] flex-1 rounded-xl bg-[#5EA2F8] text-xs font-semibold text-[#060B16]"
              >
                Voir {filteredGames.length} jeu(x)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Results Display Modes */}
      {filteredGames.length === 0 ? (
        <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-8 text-center">
          <p className="font-editorial text-lg text-[#EEF2FA]">Aucun titre trouvé</p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="mt-4 min-h-[40px] rounded-xl border border-[#5EA2F8]/45 px-4 text-xs font-medium text-[#5EA2F8]"
          >
            Réinitialiser les filtres
          </button>
        </div>
      ) : (
        <>
          {viewMode === 'large' && (
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {visibleGames.map((game) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => onSelectGame(game)}
                  className="group flex flex-col overflow-hidden rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] text-left hover:border-[#5EA2F8]/50"
                >
                  <GameArtwork game={game} aspect="landscape" className="w-full" />
                  <div className="p-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#5EA2F8]">
                      <span className="truncate">{game.systemName}</span>
                      {game.releaseYear && (
                        <span className="font-mono-tabular shrink-0">{game.releaseYear}</span>
                      )}
                    </div>
                    <h3 className="font-editorial text-base font-medium text-[#EEF2FA] group-hover:text-[#5EA2F8] line-clamp-1">
                      {game.name}
                    </h3>
                    <p className="text-xs text-[#94A3C4] line-clamp-2">{game.desc}</p>
                  </div>
                </button>
              ))}
            </section>
          )}

          {viewMode === 'grid' && (
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
              {visibleGames.map((game) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => onSelectGame(game)}
                  className="group flex flex-col overflow-hidden rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] text-left hover:border-[#5EA2F8]/50"
                >
                  <GameArtwork game={game} aspect="portrait" className="w-full" />
                  <div className="p-2.5">
                    <h3 className="font-editorial text-sm font-medium leading-snug text-[#EEF2FA] line-clamp-2 group-hover:text-[#5EA2F8]">
                      {game.name}
                    </h3>
                    <div className="mt-1 flex items-center gap-1 text-[11px] text-[#94A3C4] truncate">
                      <span className="truncate">{game.systemName}</span>
                      {game.releaseYear && (
                        <span className="font-mono-tabular shrink-0">· {game.releaseYear}</span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </section>
          )}

          {viewMode === 'wall' && (
            <section className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
              {visibleGames.map((game) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => onSelectGame(game)}
                  className="group relative overflow-hidden rounded-lg border border-[#94A3C4]/15 bg-[#0E1628] text-left hover:border-[#5EA2F8]/60"
                >
                  <GameArtwork game={game} aspect="portrait" showBadges={false} />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#070B14] via-[#070B14]/85 to-transparent p-1.5 pt-5">
                    <div className="text-[11px] font-medium text-[#EEF2FA] line-clamp-1">
                      {game.name}
                    </div>
                    <div className="text-[9px] text-[#94A3C4] truncate">
                      {game.systemName}
                    </div>
                  </div>
                </button>
              ))}
            </section>
          )}

          {viewMode === 'list' && (
            <section className="divide-y divide-[#94A3C4]/12 overflow-hidden rounded-xl border border-[#94A3C4]/15 bg-[#0E1628]">
              {visibleGames.map((game) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => onSelectGame(game)}
                  className="group flex w-full items-center gap-3 p-2.5 text-left hover:bg-[#15213B]"
                >
                  <div className="w-12 shrink-0 overflow-hidden rounded-md">
                    <GameArtwork game={game} aspect="square" showBadges={false} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-editorial text-sm font-medium text-[#EEF2FA] truncate group-hover:text-[#5EA2F8]">
                        {game.name}
                      </h3>
                      {game.favorite && (
                        <Heart className="h-3 w-3 shrink-0 fill-[#E07A5F] text-[#E07A5F]" />
                      )}
                    </div>
                    <div className="text-[11px] text-[#94A3C4] truncate">
                      <span className="text-[#5EA2F8]">{game.systemName}</span>
                      {game.releaseYear ? ` · ${game.releaseYear}` : ''}
                      {game.developer ? ` · ${game.developer}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] text-[#94A3C4]">
                    {game.video && <Film className="h-3.5 w-3.5 text-[#5EA2F8]" />}
                    {game.manual && <BookOpen className="h-3.5 w-3.5 text-[#5EA2F8]" />}
                  </div>
                </button>
              ))}
            </section>
          )}

          {visibleLimit < filteredGames.length && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + BATCH_SIZE)}
                className="min-h-[42px] rounded-xl border border-[#5EA2F8]/45 bg-[#0E1628] px-5 text-xs font-semibold text-[#5EA2F8] hover:bg-[#15213B]"
              >
                Afficher {Math.min(BATCH_SIZE, filteredGames.length - visibleLimit)} de plus (reste{' '}
                {filteredGames.length - visibleLimit})
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
