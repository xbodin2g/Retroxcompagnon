import React, {useMemo, useState} from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Compass,
  GitCompareArrows,
  Layers,
  Sparkles,
} from 'lucide-react';
import {apiUrl} from '../lib/apiClient';
import {
  HISTORICAL_AXIS_LABELS,
  type CuratedExhibition,
  type GameRecord,
  type HistoricalAxis,
} from '../types';
import {GameArtwork} from './GameArtwork';

interface HistoryMuseumViewProps {
  games: GameRecord[];
  exhibitions: CuratedExhibition[];
  onSelectGame: (game: GameRecord) => void;
  onComparePair: (gameA: GameRecord, gameB: GameRecord, focusAxis?: string) => void;
  onExhibitionsUpdated: (next: CuratedExhibition[]) => Promise<void>;
}

export const HistoryMuseumView: React.FC<HistoryMuseumViewProps> = ({
  games,
  exhibitions,
  onSelectGame,
  onComparePair,
  onExhibitionsUpdated,
}) => {
  const [mode, setMode] = useState<'exhibitions' | 'timeline' | 'axes'>('exhibitions');
  const [selectedAxis, setSelectedAxis] = useState<HistoricalAxis | 'all'>('all');
  const [expandedExhibitionId, setExpandedExhibitionId] = useState<string | null>(
    exhibitions[0]?.id || null
  );
  const [expandedYear, setExpandedYear] = useState<string | null>(null);
  const [curating, setCurating] = useState(false);
  const [curateError, setCurateError] = useState<string | null>(null);

  const timelineGroups = useMemo(() => {
    const byYear = new Map<string, GameRecord[]>();
    for (const g of games) {
      const key = g.releaseYear ? String(g.releaseYear) : 'Date inconnue';
      const arr = byYear.get(key) || [];
      arr.push(g);
      byYear.set(key, arr);
    }
    return Array.from(byYear.entries()).sort(([a], [b]) => {
      if (a === 'Date inconnue') return 1;
      if (b === 'Date inconnue') return -1;
      return Number(a) - Number(b);
    });
  }, [games]);

  const filteredExhibitions = useMemo(() => {
    if (selectedAxis === 'all') return exhibitions;
    return exhibitions.filter((e) => e.axis === selectedAxis);
  }, [exhibitions, selectedAxis]);

  const handleGenerateExhibitions = async () => {
    setCurating(true);
    setCurateError(null);
    try {
      const res = await fetch(apiUrl('/api/history/curate'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({games}),
      });
      const data = (await res.json()) as {
        exhibitions?: CuratedExhibition[];
        error?: string;
      };
      if (!res.ok || !data.exhibitions || data.exhibitions.length === 0) {
        setCurateError(data.error || 'Impossible de concevoir de nouvelles expositions.');
        return;
      }
      await onExhibitionsUpdated(data.exhibitions);
      setExpandedExhibitionId(data.exhibitions[0]?.id || null);
    } catch {
      setCurateError('Connexion requise pour actualiser les expositions.');
    } finally {
      setCurating(false);
    }
  };

  return (
    <div className="space-y-3 pb-6">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3">
        <div>
          <h1 className="font-editorial text-xl font-medium text-[#EEF2FA]">
            Histoire du jeu vidéo
          </h1>
          <p className="font-mono-tabular text-[11px] text-[#94A3C4]">
            {exhibitions.length} expositions · {timelineGroups.length} années
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateExhibitions}
          disabled={curating || games.length < 2}
          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[#5EA2F8] px-3 text-xs font-semibold text-[#060B16] hover:bg-[#77B2FA] disabled:opacity-50 shrink-0"
        >
          <Sparkles className={`h-3.5 w-3.5 ${curating ? 'animate-spin' : ''}`} />
          <span>{curating ? 'Analyse…' : 'Générer'}</span>
        </button>
      </div>

      {curateError && (
        <div className="rounded-xl border border-[#E07A5F]/40 bg-[#E07A5F]/10 p-3 text-xs text-[#EEF2FA]">
          {curateError}
        </div>
      )}

      {/* Compact Mode Tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-1">
        <button
          type="button"
          onClick={() => setMode('exhibitions')}
          className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium ${
            mode === 'exhibitions'
              ? 'bg-[#15213B] text-[#5EA2F8]'
              : 'text-[#94A3C4] hover:text-[#EEF2FA]'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>Expositions</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('timeline')}
          className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium ${
            mode === 'timeline'
              ? 'bg-[#15213B] text-[#5EA2F8]'
              : 'text-[#94A3C4] hover:text-[#EEF2FA]'
          }`}
        >
          <Calendar className="h-3.5 w-3.5" />
          <span>Chronologie</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('axes')}
          className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium ${
            mode === 'axes'
              ? 'bg-[#15213B] text-[#5EA2F8]'
              : 'text-[#94A3C4] hover:text-[#EEF2FA]'
          }`}
        >
          <Compass className="h-3.5 w-3.5" />
          <span>Axes</span>
        </button>
      </div>

      {(mode === 'exhibitions' || mode === 'axes') && (
        <div className="space-y-2.5">
          {mode === 'axes' && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedAxis('all')}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 ${
                  selectedAxis === 'all'
                    ? 'bg-[#5EA2F8] text-[#060B16]'
                    : 'bg-[#0E1628] text-[#94A3C4]'
                }`}
              >
                Tous
              </button>
              {(Object.keys(HISTORICAL_AXIS_LABELS) as HistoricalAxis[]).map((axis) => (
                <button
                  key={axis}
                  type="button"
                  onClick={() => setSelectedAxis(axis)}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 ${
                    selectedAxis === axis
                      ? 'bg-[#5EA2F8] text-[#060B16]'
                      : 'bg-[#0E1628] text-[#94A3C4]'
                  }`}
                >
                  {HISTORICAL_AXIS_LABELS[axis]}
                </button>
              ))}
            </div>
          )}

          {filteredExhibitions.length === 0 ? (
            <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-6 text-center text-xs text-[#94A3C4]">
              Aucune exposition sur cet axe. Appuyez sur « Générer ».
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredExhibitions.map((ex, index) => {
                const isOpen = expandedExhibitionId === ex.id;
                const linkedGames = ex.gameIds
                  .map((id) => games.find((g) => g.id === id))
                  .filter((g): g is GameRecord => Boolean(g));
                return (
                  <article
                    key={ex.id}
                    className="overflow-hidden rounded-xl border border-[#94A3C4]/15 bg-[#0E1628]"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedExhibitionId(isOpen ? null : ex.id)}
                      className="flex w-full items-center justify-between gap-3 p-3.5 text-left hover:bg-[#15213B]/50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] text-[#5EA2F8]">
                          <span className="font-mono-tabular">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span>·</span>
                          <span className="truncate">{HISTORICAL_AXIS_LABELS[ex.axis]}</span>
                          <span>·</span>
                          <span className="font-mono-tabular">{linkedGames.length} jeux</span>
                        </div>
                        <h2 className="mt-0.5 font-editorial text-base font-medium text-[#EEF2FA] truncate">
                          {ex.title}
                        </h2>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 shrink-0 text-[#94A3C4]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#94A3C4]" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="border-t border-[#94A3C4]/12 p-3.5 space-y-3 bg-[#070B14]/45">
                        <p className="text-xs leading-relaxed text-[#EEF2FA]/90">
                          {ex.curatorialNote}
                        </p>

                        {linkedGames.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2">
                            {linkedGames.map((g) => (
                              <button
                                key={g.id}
                                type="button"
                                onClick={() => onSelectGame(g)}
                                className="group overflow-hidden rounded-lg border border-[#94A3C4]/12 bg-[#0E1628] text-left hover:border-[#5EA2F8]/50"
                              >
                                <GameArtwork game={g} aspect="landscape" showBadges={false} />
                                <div className="p-2">
                                  <div className="text-xs font-medium text-[#EEF2FA] line-clamp-1 group-hover:text-[#5EA2F8]">
                                    {g.name}
                                  </div>
                                  <div className="text-[10px] text-[#94A3C4] truncate">
                                    {g.systemName} · {g.releaseYear ?? '—'}
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}

                        {linkedGames.length >= 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              onComparePair(
                                linkedGames[0],
                                linkedGames[1],
                                HISTORICAL_AXIS_LABELS[ex.axis]
                              )
                            }
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#5EA2F8]/40 bg-[#5EA2F8]/10 px-3 text-xs font-medium text-[#5EA2F8]"
                          >
                            <GitCompareArrows className="h-3.5 w-3.5" />
                            <span>Comparer 2 titres</span>
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {mode === 'timeline' && (
        <section className="space-y-2">
          {timelineGroups.map(([year, yearGames]) => {
            const isOpen = expandedYear === year || timelineGroups.length <= 4;
            return (
              <div
                key={year}
                className="overflow-hidden rounded-xl border border-[#94A3C4]/15 bg-[#0E1628]"
              >
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => setExpandedYear(isOpen && expandedYear === year ? null : year)}
                    className="flex items-center gap-2.5 text-left"
                  >
                    <span className="font-mono-tabular text-base font-semibold text-[#5EA2F8]">
                      {year}
                    </span>
                    <span className="text-xs text-[#94A3C4]">
                      {yearGames.length} {yearGames.length > 1 ? 'jeux' : 'jeu'}
                    </span>
                  </button>

                  {yearGames.length >= 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        onComparePair(yearGames[0], yearGames[1], `Sorties de ${year}`)
                      }
                      className="text-xs text-[#5EA2F8] hover:underline shrink-0"
                    >
                      Comparer →
                    </button>
                  )}
                </div>

                {isOpen && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 border-t border-[#94A3C4]/12 p-2.5 bg-[#070B14]/40">
                    {yearGames.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onSelectGame(g)}
                        className="flex items-center gap-2.5 rounded-lg border border-[#94A3C4]/12 bg-[#0E1628] p-2 text-left hover:border-[#5EA2F8]/50"
                      >
                        <div className="w-11 shrink-0 overflow-hidden rounded-md">
                          <GameArtwork game={g} aspect="square" showBadges={false} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-[#EEF2FA] truncate">
                            {g.name}
                          </div>
                          <div className="text-[11px] text-[#94A3C4] truncate">
                            {g.systemName}
                            {g.developer ? ` · ${g.developer}` : ''}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
};
