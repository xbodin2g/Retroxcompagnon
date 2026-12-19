import React, {useMemo, useRef, useState} from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  GitCompareArrows,
  Layers,
  Pause,
  Search,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {useSpeechReader} from '../hooks/useSpeechReader';
import {apiUrl} from '../lib/apiClient';
import {exportExhibitionPdf} from '../lib/pdfExport';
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
  onDeleteExhibition?: (id: string) => Promise<void>;
}

export const HistoryMuseumView: React.FC<HistoryMuseumViewProps> = ({
  games,
  exhibitions,
  onSelectGame,
  onComparePair,
  onExhibitionsUpdated,
  onDeleteExhibition,
}) => {
  const [mode, setMode] = useState<'exhibitions' | 'timeline' | 'axes'>('exhibitions');
  const [selectedAxis, setSelectedAxis] = useState<HistoricalAxis | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'title' | 'games'>('newest');
  const [expandedExhibitionId, setExpandedExhibitionId] = useState<string | null>(
    exhibitions[0]?.id || null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedYear, setExpandedYear] = useState<string | null>(null);
  const [curating, setCurating] = useState(false);
  const [curateError, setCurateError] = useState<string | null>(null);
  const [showGeneratorForm, setShowGeneratorForm] = useState(false);
  const [storyTopic, setStoryTopic] = useState('');
  const [storyAxis, setStoryAxis] = useState<HistoricalAxis | 'all'>('all');
  const curateAbortRef = useRef<AbortController | null>(null);
  const speech = useSpeechReader();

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
    const q = searchQuery.trim().toLowerCase();
    const list = exhibitions.filter((e) => {
      if (selectedAxis !== 'all' && e.axis !== selectedAxis) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        (e.subtitle || '').toLowerCase().includes(q) ||
        (e.topic || '').toLowerCase().includes(q) ||
        e.curatorialNote.toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    if (sortBy === 'newest') {
      sorted.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    } else if (sortBy === 'oldest') {
      sorted.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    } else if (sortBy === 'title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'fr'));
    } else if (sortBy === 'games') {
      sorted.sort((a, b) => b.gameIds.length - a.gameIds.length);
    }
    return sorted;
  }, [exhibitions, selectedAxis, searchQuery, sortBy]);

  const cancelGeneration = () => {
    curateAbortRef.current?.abort();
    curateAbortRef.current = null;
    setCurating(false);
  };

  const handleGenerateExhibitions = async () => {
    setCurating(true);
    setCurateError(null);
    const controller = new AbortController();
    curateAbortRef.current = controller;

    try {
      const q = storyTopic.trim().toLowerCase();
      const keywords = q.split(/\s+/).filter((w) => w.length >= 3);
      const scored = games.map((g) => {
        let score = Math.random() * 0.5;
        if (keywords.length > 0) {
          const hay = `${g.name} ${g.systemName} ${g.genre || ''} ${g.developer || ''} ${g.releaseYear || ''}`.toLowerCase();
          for (const kw of keywords) {
            if (hay.includes(kw)) score += 3;
          }
        }
        return {g, score};
      });
      scored.sort((a, b) => b.score - a.score);
      const compactSample = scored.slice(0, 50).map(({g}) => ({
        id: g.id,
        name: g.name,
        systemName: g.systemName,
        releaseYear: g.releaseYear,
        developer: g.developer,
        genre: g.genre,
      }));

      const res = await fetch(apiUrl('/api/history/curate'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        signal: controller.signal,
        body: JSON.stringify({
          games: compactSample,
          topic: storyTopic.trim() || undefined,
          focusAxis: storyAxis === 'all' ? undefined : HISTORICAL_AXIS_LABELS[storyAxis],
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        setCurateError(
          res.status === 524
            ? 'Délai dépassé (HTTP 524). Précisez un sujet plus ciblé et réessayez.'
            : `Réponse inattendue du serveur (HTTP ${res.status}). Vérifiez le relais Node.`
        );
        return;
      }
      const data = (await res.json()) as {
        exhibitions?: CuratedExhibition[];
        error?: string;
      };
      if (!res.ok || !data.exhibitions || data.exhibitions.length === 0) {
        setCurateError(data.error || 'Impossible de concevoir de nouvelles expositions.');
        return;
      }
      const stamp = Date.now();
      const createdAt = new Date(stamp).toISOString();
      const normalized = data.exhibitions.map((ex, idx) => ({
        ...ex,
        id: ex.id || `expo-${stamp}-${idx}`,
        topic: ex.topic || storyTopic.trim() || undefined,
        createdAt: ex.createdAt || createdAt,
      }));
      // Non-destructive archive: prepend new exhibitions while keeping every existing one
      const merged = [...normalized, ...exhibitions];
      await onExhibitionsUpdated(merged);
      setExpandedExhibitionId(normalized[0]?.id || null);
      setShowGeneratorForm(false);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setCurateError('Connexion requise pour actualiser les expositions.');
      }
    } finally {
      curateAbortRef.current = null;
      setCurating(false);
    }
  };

  return (
    <div className="space-y-3 pb-6">
      {/* Compact Header */}
      <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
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
            onClick={() => setShowGeneratorForm((v) => !v)}
            disabled={games.length < 2}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[#5EA2F8] px-3 text-xs font-semibold text-[#060B16] hover:bg-[#77B2FA] disabled:opacity-50 shrink-0"
          >
            <Sparkles className={`h-3.5 w-3.5 ${curating ? 'animate-spin' : ''}`} />
            <span>{curating ? 'Analyse…' : showGeneratorForm ? 'Fermer' : 'Générer'}</span>
          </button>
        </div>

        {(showGeneratorForm || curating) && (
          <div className="rounded-xl border border-[#5EA2F8]/30 bg-[#070B14]/75 p-3 space-y-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#EEF2FA]">
                Sujet ou orientation souhaitée (optionnel)
              </label>
              <input
                type="text"
                value={storyTopic}
                onChange={(e) => setStoryTopic(e.target.value)}
                disabled={curating}
                placeholder="Ex. La guerre des consoles 16 bits, les shoot'em up japonais, 1991…"
                className="min-h-[38px] w-full rounded-lg border border-[#94A3C4]/20 bg-[#0E1628] px-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/55 focus:border-[#5EA2F8] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-medium text-[#94A3C4]">Axe prioritaire</span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={curating}
                  onClick={() => setStoryAxis('all')}
                  className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-medium ${
                    storyAxis === 'all'
                      ? 'bg-[#5EA2F8] text-[#060B16]'
                      : 'border border-[#94A3C4]/15 bg-[#0E1628] text-[#94A3C4] hover:text-[#EEF2FA]'
                  }`}
                >
                  Libre
                </button>
                {(Object.keys(HISTORICAL_AXIS_LABELS) as HistoricalAxis[]).map((axis) => (
                  <button
                    key={axis}
                    type="button"
                    disabled={curating}
                    onClick={() => setStoryAxis(axis)}
                    className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-medium ${
                      storyAxis === axis
                        ? 'bg-[#5EA2F8] text-[#060B16]'
                        : 'border border-[#94A3C4]/15 bg-[#0E1628] text-[#94A3C4] hover:text-[#EEF2FA]'
                    }`}
                  >
                    {HISTORICAL_AXIS_LABELS[axis]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {curating ? (
                <button
                  type="button"
                  onClick={cancelGeneration}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-[#E07A5F]/45 bg-[#E07A5F]/12 px-3 text-xs font-medium text-[#EEF2FA]"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Annuler</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleGenerateExhibitions}
                  disabled={games.length < 2}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[#5EA2F8] px-3.5 text-xs font-semibold text-[#060B16] hover:bg-[#77B2FA] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Créer 4 expositions</span>
                </button>
              )}
            </div>
          </div>
        )}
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
          {/* Archive Search, Sort & Filter Bar */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3C4]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher une histoire, un sujet…"
                className="min-h-[38px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#0E1628] pl-8 pr-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/55 focus:border-[#5EA2F8] focus:outline-none"
              />
            </div>
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'newest' | 'oldest' | 'title' | 'games')
              }
              className="min-h-[38px] rounded-lg border border-[#94A3C4]/15 bg-[#0E1628] px-3 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
            >
              <option value="newest">Plus récentes</option>
              <option value="oldest">Plus anciennes</option>
              <option value="title">Titre A–Z</option>
              <option value="games">Nombre de jeux</option>
            </select>
          </div>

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
              Aucune exposition pour ce filtre.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredExhibitions.map((ex, index) => {
                const isOpen = expandedExhibitionId === ex.id;
                const linkedGames = ex.gameIds
                  .map((id) => games.find((g) => g.id === id))
                  .filter((g): g is GameRecord => Boolean(g));
                const dateLabel = ex.createdAt
                  ? new Date(ex.createdAt).toLocaleDateString('fr-FR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: '2-digit',
                    })
                  : '';
                return (
                  <article
                    key={ex.id}
                    className="overflow-hidden rounded-xl border border-[#94A3C4]/15 bg-[#0E1628]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        setExpandedExhibitionId(isOpen ? null : ex.id);
                      }}
                      className="flex w-full items-center justify-between gap-3 p-3.5 text-left hover:bg-[#15213B]/50"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#5EA2F8]">
                          <span className="font-mono-tabular">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span>·</span>
                          <span className="truncate">{HISTORICAL_AXIS_LABELS[ex.axis]}</span>
                          <span>·</span>
                          <span className="font-mono-tabular">{linkedGames.length} jeux</span>
                          {ex.topic && (
                            <>
                              <span>·</span>
                              <span className="text-[#34D399] truncate max-w-[160px]">
                                {ex.topic}
                              </span>
                            </>
                          )}
                          {dateLabel && (
                            <>
                              <span>·</span>
                              <span className="font-mono-tabular text-[#94A3C4]">{dateLabel}</span>
                            </>
                          )}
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

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {speech.supported && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    speech.toggleSpeak(
                                      ex.id,
                                      `${ex.title}. ${ex.subtitle || ''}. ${ex.curatorialNote}`
                                    )
                                  }
                                  className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-[#34D399]/35 bg-[#34D399]/10 px-2.5 text-xs font-medium text-[#34D399]"
                                >
                                  {speech.activeId === ex.id && !speech.paused ? (
                                    <Pause className="h-3.5 w-3.5" />
                                  ) : (
                                    <Volume2 className="h-3.5 w-3.5" />
                                  )}
                                  <span>
                                    {speech.activeId === ex.id
                                      ? speech.paused
                                        ? 'Reprendre'
                                        : 'Pause'
                                      : 'Lire'}
                                  </span>
                                </button>
                                {speech.activeId === ex.id && (
                                  <button
                                    type="button"
                                    onClick={speech.stop}
                                    className="min-h-[34px] rounded-lg border border-[#94A3C4]/20 px-2 text-xs text-[#94A3C4]"
                                    title="Arrêter"
                                  >
                                    <Square className="h-3 w-3" />
                                  </button>
                                )}
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => exportExhibitionPdf(ex, linkedGames)}
                              className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-[#5EA2F8]/35 bg-[#5EA2F8]/10 px-2.5 text-xs font-medium text-[#5EA2F8]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>PDF</span>
                            </button>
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
                                className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-[#94A3C4]/25 bg-[#0E1628] px-2.5 text-xs font-medium text-[#EEF2FA]"
                              >
                                <GitCompareArrows className="h-3.5 w-3.5 text-[#5EA2F8]" />
                                <span>Comparer</span>
                              </button>
                            )}
                          </div>

                          {onDeleteExhibition &&
                            (confirmDeleteId === ex.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    speech.stop();
                                    await onDeleteExhibition(ex.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="min-h-[34px] rounded-lg bg-[#E07A5F] px-2.5 text-xs font-semibold text-[#060B16]"
                                >
                                  Confirmer
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[34px] rounded-lg border border-[#94A3C4]/20 px-2 text-xs text-[#94A3C4]"
                                >
                                  Non
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(ex.id)}
                                className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-[#E07A5F]/35 bg-[#E07A5F]/10 px-2.5 text-xs font-medium text-[#E07A5F]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Supprimer</span>
                              </button>
                            ))}
                        </div>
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
