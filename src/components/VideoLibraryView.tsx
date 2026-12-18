import React, {useEffect, useMemo, useState} from 'react';
import {
  BookOpen,
  Film,
  Grid2x2,
  Grid3x3,
  Heart,
  Layers,
  LayoutGrid,
  List,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  classifySystem,
  SYSTEM_GENERATIONS,
  type SystemGenerationId,
} from '../lib/catalogCleanup';
import type {GameRecord} from '../types';
import {GameArtwork} from './GameArtwork';

interface VideoLibraryViewProps {
  games: GameRecord[];
  onSelectGame: (game: GameRecord) => void;
}

type SortKey = 'name' | 'year-asc' | 'year-desc' | 'rating' | 'system';
type ViewMode = 'large' | 'grid' | 'wall' | 'list';

const BATCH_SIZE = 60;
const ALPHABET_KEYS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

function getStartingLetterKey(title: string): string {
  const clean = (title || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const first = clean.charAt(0);
  if (first >= 'A' && first <= 'Z') return first;
  return '#';
}

const GENERATION_CHIP_COLORS: Record<SystemGenerationId, string> = {
  all: 'border-[#5EA2F8] bg-[#5EA2F8] text-[#060B16]',
  gen1_2: 'border-[#F59E0B] bg-[#F59E0B]/20 text-[#FBBF24]',
  gen3: 'border-[#EF4444] bg-[#EF4444]/20 text-[#FB7185]',
  gen4: 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-[#C4B5FD]',
  gen5: 'border-[#3B82F6] bg-[#3B82F6]/20 text-[#93C5FD]',
  gen6: 'border-[#06B6D4] bg-[#06B6D4]/20 text-[#67E8F9]',
  gen7_plus: 'border-[#EC4899] bg-[#EC4899]/20 text-[#F9A8D4]',
  handheld: 'border-[#A78BFA] bg-[#A78BFA]/20 text-[#DDD6FE]',
  arcade: 'border-[#F97316] bg-[#F97316]/20 text-[#FDBA74]',
  pc_micro: 'border-[#10B981] bg-[#10B981]/20 text-[#6EE7B7]',
};

export const VideoLibraryView: React.FC<VideoLibraryViewProps> = ({
  games,
  onSelectGame,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGeneration, setSelectedGeneration] = useState<SystemGenerationId>('all');
  const [selectedSystem, setSelectedSystem] = useState<string>('all');
  const [selectedLetter, setSelectedLetter] = useState<string>('all');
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

  // Enrich each game once with canonical grouped system + generation + starting letter
  const enrichedGames = useMemo(() => {
    return games.map((g) => {
      const sysInfo = classifySystem(g.system, g.systemName);
      return {
        game: g,
        groupId: sysInfo.groupId,
        groupName: sysInfo.groupName,
        generation: sysInfo.generation,
        letter: getStartingLetterKey(g.name),
      };
    });
  }, [games]);

  // All canonical grouped systems sorted ALPHABETICALLY
  const allGroupedSystems = useMemo(() => {
    const map = new Map<
      string,
      {code: string; name: string; generation: SystemGenerationId; count: number}
    >();
    for (const item of enrichedGames) {
      const existing = map.get(item.groupId);
      if (existing) existing.count += 1;
      else {
        map.set(item.groupId, {
          code: item.groupId,
          name: item.groupName,
          generation: item.generation,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }, [enrichedGames]);

  // Available console generations in current library (ordered chronologically/thematically)
  const availableGenerations = useMemo(() => {
    const counts = new Map<SystemGenerationId, number>();
    for (const item of enrichedGames) {
      counts.set(item.generation, (counts.get(item.generation) || 0) + 1);
    }
    return SYSTEM_GENERATIONS.filter((gen) => (counts.get(gen.id) || 0) > 0).map((gen) => ({
      ...gen,
      count: counts.get(gen.id) || 0,
    }));
  }, [enrichedGames]);

  // Systems visible in horizontal bar (filtered by selectedGeneration, still alphabetical)
  const visibleSystems = useMemo(() => {
    if (selectedGeneration === 'all') return allGroupedSystems;
    return allGroupedSystems.filter((s) => s.generation === selectedGeneration);
  }, [allGroupedSystems, selectedGeneration]);

  // Reset selectedSystem if user switches to a generation that does not contain it
  useEffect(() => {
    if (
      selectedSystem !== 'all' &&
      !visibleSystems.some((s) => s.code === selectedSystem)
    ) {
      setSelectedSystem('all');
    }
  }, [selectedSystem, visibleSystems]);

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

  // Base filtered games BEFORE starting-letter filter (so alphabet bar highlights active letters)
  const baseFilteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedGames.filter((item) => {
      const g = item.game;
      if (selectedGeneration !== 'all' && item.generation !== selectedGeneration) return false;
      if (selectedSystem !== 'all' && item.groupId !== selectedSystem) return false;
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
        item.groupName.toLowerCase().includes(q) ||
        g.systemName.toLowerCase().includes(q) ||
        (g.developer || '').toLowerCase().includes(q) ||
        (g.genre || '').toLowerCase().includes(q) ||
        String(g.releaseYear || '').includes(q)
      );
    });
  }, [
    enrichedGames,
    searchQuery,
    selectedGeneration,
    selectedSystem,
    selectedYearFilter,
    selectedGenre,
    selectedDeveloper,
    onlyFavorites,
    onlyWithVideo,
    onlyWithManual,
  ]);

  const letterCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of baseFilteredItems) {
      counts[item.letter] = (counts[item.letter] || 0) + 1;
    }
    return counts;
  }, [baseFilteredItems]);

  const filteredGames = useMemo(() => {
    const list =
      selectedLetter === 'all'
        ? baseFilteredItems
        : baseFilteredItems.filter((item) => item.letter === selectedLetter);

    return [...list]
      .sort((a, b) => {
        if (sortBy === 'year-asc') {
          return (a.game.releaseYear ?? 9999) - (b.game.releaseYear ?? 9999);
        }
        if (sortBy === 'year-desc') {
          return (b.game.releaseYear ?? 0) - (a.game.releaseYear ?? 0);
        }
        if (sortBy === 'rating') {
          return (b.game.rating ?? 0) - (a.game.rating ?? 0);
        }
        if (sortBy === 'system') {
          const cmp = a.groupName.localeCompare(b.groupName, 'fr');
          return cmp !== 0 ? cmp : a.game.name.localeCompare(b.game.name, 'fr');
        }
        return a.game.name.localeCompare(b.game.name, 'fr');
      })
      .map((item) => ({
        ...item.game,
        displaySystemName: item.groupName,
      }));
  }, [baseFilteredItems, selectedLetter, sortBy]);

  useEffect(() => {
    setVisibleLimit(BATCH_SIZE);
  }, [
    searchQuery,
    selectedGeneration,
    selectedSystem,
    selectedLetter,
    selectedYearFilter,
    selectedGenre,
    selectedDeveloper,
    onlyFavorites,
    onlyWithVideo,
    onlyWithManual,
    sortBy,
  ]);

  const activeAdvancedFilterCount =
    (selectedGeneration !== 'all' ? 1 : 0) +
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
    setSelectedGeneration('all');
    setSelectedSystem('all');
    setSelectedLetter('all');
    setSelectedYearFilter('all');
    setSelectedGenre('all');
    setSelectedDeveloper('all');
    setOnlyFavorites(false);
    setOnlyWithVideo(false);
    setOnlyWithManual(false);
  };

  return (
    <div className="space-y-3 pb-6">
      {/* Compact Vidéothèque Header with Generation, Alphabetical Systems, and A-Z Jump */}
      <section className="rounded-xl border border-[#5EA2F8]/25 bg-[#0E1628] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-editorial text-xl font-medium text-[#EEF2FA] truncate">
              Vidéothèque
            </h1>
            <p className="font-mono-tabular text-[11px] text-[#5EA2F8]">
              {filteredGames.length}/{games.length} jeux · {allGroupedSystems.length} syst. (A→Z)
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
                  ? 'bg-[#5EA2F8]/20 text-[#5EA2F8]'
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
                  ? 'bg-[#5EA2F8]/20 text-[#5EA2F8]'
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
                  ? 'bg-[#5EA2F8]/20 text-[#5EA2F8]'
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
                  ? 'bg-[#5EA2F8]/20 text-[#5EA2F8]'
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
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5EA2F8]" />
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
                ? 'border-[#A78BFA] bg-[#A78BFA]/20 text-[#DDD6FE]'
                : 'border-[#5EA2F8]/35 bg-[#15213B] text-[#EEF2FA] hover:border-[#5EA2F8]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#A78BFA]" />
            <span>
              Filtres{activeAdvancedFilterCount > 0 ? ` (${activeAdvancedFilterCount})` : ''}
            </span>
          </button>
        </div>

        {/* Console Generation Filter Strip */}
        {availableGenerations.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#94A3C4] shrink-0 pr-0.5">
              <Layers className="h-3 w-3 text-[#FBBF24]" />
            </span>
            <button
              type="button"
              onClick={() => setSelectedGeneration('all')}
              className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                selectedGeneration === 'all'
                  ? GENERATION_CHIP_COLORS.all
                  : 'border-[#94A3C4]/15 bg-[#070B14] text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              Toutes gén.
            </button>
            {availableGenerations.map((gen) => {
              const active = selectedGeneration === gen.id;
              return (
                <button
                  key={gen.id}
                  type="button"
                  onClick={() => setSelectedGeneration(active ? 'all' : gen.id)}
                  className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? GENERATION_CHIP_COLORS[gen.id]
                      : 'border-[#94A3C4]/15 bg-[#070B14] text-[#94A3C4] hover:text-[#EEF2FA]'
                  }`}
                >
                  {gen.shortLabel} ({gen.count})
                </button>
              );
            })}
          </div>
        )}

        {/* Horizontal System Tabs (Alphabetically Sorted + Grouped: Arcade, PC, merged consoles) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedSystem('all')}
            className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              selectedSystem === 'all'
                ? 'bg-[#34D399] text-[#051B14]'
                : 'border border-[#94A3C4]/15 bg-[#070B14] text-[#94A3C4] hover:text-[#EEF2FA]'
            }`}
          >
            Tous syst. ({visibleSystems.reduce((sum, s) => sum + s.count, 0)})
          </button>
          {visibleSystems.map((sys) => {
            const active = selectedSystem === sys.code;
            return (
              <button
                key={sys.code}
                type="button"
                onClick={() => setSelectedSystem(active ? 'all' : sys.code)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#5EA2F8] text-[#060B16] font-semibold'
                    : 'border border-[#94A3C4]/12 bg-[#070B14] text-[#94A3C4] hover:border-[#5EA2F8]/40 hover:text-[#EEF2FA]'
                }`}
              >
                {sys.name} ({sys.count})
              </button>
            );
          })}
        </div>

        {/* Quick Alphabetical Jump Rail (Tout · # · A-Z) */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-0.5 border-t border-[#94A3C4]/10">
          <button
            type="button"
            onClick={() => setSelectedLetter('all')}
            className={`min-h-[28px] rounded-md px-2 text-[11px] font-semibold shrink-0 transition-colors ${
              selectedLetter === 'all'
                ? 'bg-[#FBBF24] text-[#1A1202]'
                : 'bg-[#070B14] text-[#94A3C4] hover:text-[#EEF2FA]'
            }`}
          >
            A–Z
          </button>
          {ALPHABET_KEYS.map((letter) => {
            const count = letterCounts[letter] || 0;
            const active = selectedLetter === letter;
            return (
              <button
                key={letter}
                type="button"
                disabled={count === 0 && !active}
                onClick={() => setSelectedLetter(active ? 'all' : letter)}
                title={count > 0 ? `${letter} (${count} jeux)` : `${letter} (0)`}
                className={`min-h-[28px] min-w-[26px] rounded-md px-1 font-mono-tabular text-[11px] font-semibold shrink-0 transition-colors ${
                  active
                    ? 'bg-[#5EA2F8] text-[#060B16]'
                    : count > 0
                      ? 'bg-[#070B14] text-[#EEF2FA] hover:bg-[#15213B] hover:text-[#5EA2F8]'
                      : 'bg-[#070B14]/50 text-[#94A3C4]/25 cursor-default'
                }`}
              >
                {letter}
              </button>
            );
          })}
        </div>
      </section>

      {/* Filter Drawer (Slide-Up on mobile, Modal on desktop) */}
      {filterDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#04070E]/80 backdrop-blur-sm">
          <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[#5EA2F8]/25 bg-[#0E1628] p-4 space-y-3.5">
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
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-[#94A3C4] mb-1">Génération</label>
                  <select
                    value={selectedGeneration}
                    onChange={(e) => setSelectedGeneration(e.target.value as SystemGenerationId)}
                    className="min-h-[40px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-2.5 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
                  >
                    <option value="all">Toutes générations</option>
                    {availableGenerations.map((gen) => (
                      <option key={gen.id} value={gen.id}>
                        {gen.label} ({gen.count})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[#94A3C4] mb-1">Système (A→Z)</label>
                  <select
                    value={selectedSystem}
                    onChange={(e) => setSelectedSystem(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-2.5 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
                  >
                    <option value="all">Tous ({visibleSystems.length})</option>
                    {visibleSystems.map((sys) => (
                      <option key={sys.code} value={sys.code}>
                        {sys.name} ({sys.count})
                      </option>
                    ))}
                  </select>
                </div>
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
                  <option value="system">Par système (A → Z)</option>
                  <option value="rating">Mieux notés</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setOnlyFavorites((v) => !v)}
                  className={`min-h-[40px] flex items-center justify-center gap-1 rounded-lg border text-xs ${
                    onlyFavorites
                      ? 'border-[#FB7185] bg-[#FB7185]/20 text-[#FDA4AF]'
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
                      ? 'border-[#34D399] bg-[#34D399]/20 text-[#6EE7B7]'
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
                      ? 'border-[#FBBF24] bg-[#FBBF24]/20 text-[#FDE68A]'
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
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-[#94A3C4]/15 px-3 text-xs text-[#94A3C4] hover:text-[#EEF2FA]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Réinitialiser</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterDrawerOpen(false)}
                className="min-h-[42px] flex-1 rounded-xl bg-gradient-to-r from-[#5EA2F8] to-[#34D399] text-xs font-semibold text-[#060B16]"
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
                  className="group flex flex-col overflow-hidden rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] text-left hover:border-[#5EA2F8]/60"
                >
                  <GameArtwork game={game} aspect="landscape" className="w-full" />
                  <div className="p-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#34D399]">
                      <span className="truncate">{game.displaySystemName}</span>
                      {game.releaseYear && (
                        <span className="font-mono-tabular text-[#FBBF24] shrink-0">
                          {game.releaseYear}
                        </span>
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
                  className="group flex flex-col overflow-hidden rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] text-left hover:border-[#5EA2F8]/60"
                >
                  <GameArtwork game={game} aspect="portrait" className="w-full" />
                  <div className="p-2.5">
                    <h3 className="font-editorial text-sm font-medium leading-snug text-[#EEF2FA] line-clamp-2 group-hover:text-[#5EA2F8]">
                      {game.name}
                    </h3>
                    <div className="mt-1 flex items-center gap-1 text-[11px] text-[#94A3C4] truncate">
                      <span className="truncate text-[#34D399]">{game.displaySystemName}</span>
                      {game.releaseYear && (
                        <span className="font-mono-tabular text-[#FBBF24] shrink-0">
                          · {game.releaseYear}
                        </span>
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
                    <div className="text-[9px] text-[#34D399] truncate">
                      {game.displaySystemName}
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
                        <Heart className="h-3 w-3 shrink-0 fill-[#FB7185] text-[#FB7185]" />
                      )}
                    </div>
                    <div className="text-[11px] text-[#94A3C4] truncate">
                      <span className="text-[#34D399]">{game.displaySystemName}</span>
                      {game.releaseYear ? (
                        <span className="text-[#FBBF24]"> · {game.releaseYear}</span>
                      ) : (
                        ''
                      )}
                      {game.developer ? ` · ${game.developer}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] text-[#94A3C4]">
                    {game.video && <Film className="h-3.5 w-3.5 text-[#34D399]" />}
                    {game.manual && <BookOpen className="h-3.5 w-3.5 text-[#FBBF24]" />}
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
                className="min-h-[42px] rounded-xl border border-[#5EA2F8]/55 bg-[#15213B] px-5 text-xs font-semibold text-[#5EA2F8] hover:bg-[#5EA2F8] hover:text-[#060B16] transition-colors"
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
