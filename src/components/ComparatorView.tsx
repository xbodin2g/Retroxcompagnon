import React, {useEffect, useMemo, useState} from 'react';
import {
  Download,
  GitCompareArrows,
  Pause,
  Search,
  Shuffle,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import {useSpeechReader} from '../hooks/useSpeechReader';
import {apiUrl} from '../lib/apiClient';
import {exportComparisonPdf} from '../lib/pdfExport';
import type {GameRecord, HistoricalComparison} from '../types';
import {GameArtwork} from './GameArtwork';

interface ComparatorViewProps {
  games: GameRecord[];
  initialPair?: {gameA: GameRecord; gameB?: GameRecord; focusAxis?: string} | null;
  archivedComparisons?: HistoricalComparison[];
  getCachedComparison: (aId: string, bId: string) => Promise<HistoricalComparison | undefined>;
  onSaveComparison: (comparison: HistoricalComparison) => Promise<void>;
  onDeleteComparison?: (aId: string, bId: string) => Promise<void>;
  onSelectGame: (game: GameRecord) => void;
}

const FOCUS_ANGLES = [
  'Analyse historique complète',
  'Évolution des graphismes & matériel',
  'Évolution du game design',
  'Même créateur ou même studio',
  'Sorties contemporaines (même époque)',
  'Portage arcade vers console',
  'Succès commercial vs échec et pourquoi',
  'Adaptations cinéma, séries & culture pop',
];

export const ComparatorView: React.FC<ComparatorViewProps> = ({
  games,
  initialPair,
  archivedComparisons = [],
  getCachedComparison,
  onSaveComparison,
  onDeleteComparison,
  onSelectGame,
}) => {
  const [gameAId, setGameAId] = useState<string>(
    initialPair?.gameA.id || games[0]?.id || ''
  );
  const [gameBId, setGameBId] = useState<string>(
    initialPair?.gameB?.id || games[1]?.id || games[0]?.id || ''
  );
  const [focusAxis, setFocusAxis] = useState<string>(
    initialPair?.focusAxis || FOCUS_ANGLES[0]
  );
  const [resultTab, setResultTab] = useState<'synthese' | 'tech' | 'context'>('synthese');
  const [comparison, setComparison] = useState<HistoricalComparison | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveSort, setArchiveSort] = useState<'newest' | 'oldest' | 'title'>('newest');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const speech = useSpeechReader();

  useEffect(() => {
    if (initialPair?.gameA) {
      setGameAId(initialPair.gameA.id);
      if (initialPair.gameB) {
        setGameBId(initialPair.gameB.id);
      } else {
        const alt = games.find((g) => g.id !== initialPair.gameA.id);
        if (alt) setGameBId(alt.id);
      }
      if (initialPair.focusAxis) setFocusAxis(initialPair.focusAxis);
    }
  }, [initialPair, games]);

  const gameA = games.find((g) => g.id === gameAId);
  const gameB = games.find((g) => g.id === gameBId);

  const gameById = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);

  const filteredArchive = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    const list = archivedComparisons.filter((c) => {
      if (!q) return true;
      const a = gameById.get(c.gameAId);
      const b = gameById.get(c.gameBId);
      return (
        c.headline.toLowerCase().includes(q) ||
        c.synthesis.toLowerCase().includes(q) ||
        (c.focusAxis || '').toLowerCase().includes(q) ||
        (a?.name || '').toLowerCase().includes(q) ||
        (b?.name || '').toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    if (archiveSort === 'newest') {
      sorted.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    } else if (archiveSort === 'oldest') {
      sorted.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    } else {
      sorted.sort((a, b) => a.headline.localeCompare(b.headline, 'fr'));
    }
    return sorted;
  }, [archivedComparisons, archiveSearch, archiveSort, gameById]);

  useEffect(() => {
    if (!gameA || !gameB || gameA.id === gameB.id) {
      setComparison(null);
      return;
    }
    let cancelled = false;
    void getCachedComparison(gameA.id, gameB.id).then((cached) => {
      if (!cancelled) setComparison(cached || null);
    });
    return () => {
      cancelled = true;
    };
  }, [gameA?.id, gameB?.id, getCachedComparison]);

  const handleRunComparison = async () => {
    if (!gameA || !gameB || gameA.id === gameB.id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(apiUrl('/api/history/compare'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          gameA: {
            id: gameA.id,
            name: gameA.name,
            systemName: gameA.systemName,
            releaseYear: gameA.releaseYear,
            developer: gameA.developer,
            publisher: gameA.publisher,
            genre: gameA.genre,
            desc: gameA.desc,
          },
          gameB: {
            id: gameB.id,
            name: gameB.name,
            systemName: gameB.systemName,
            releaseYear: gameB.releaseYear,
            developer: gameB.developer,
            publisher: gameB.publisher,
            genre: gameB.genre,
            desc: gameB.desc,
          },
          focusAxis: focusAxis === FOCUS_ANGLES[0] ? undefined : focusAxis,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        setError(`Réponse inattendue du serveur (HTTP ${res.status}). Vérifiez le relais Node.`);
        return;
      }
      const data = (await res.json()) as {comparison?: HistoricalComparison; error?: string};
      if (!res.ok || !data.comparison) {
        setError(data.error || 'Impossible de comparer ces deux titres.');
        return;
      }
      setComparison(data.comparison);
      await onSaveComparison(data.comparison);
    } catch {
      setError('Connexion requise pour analyser cette paire.');
    } finally {
      setLoading(false);
    }
  };

  const handleRandomPair = () => {
    if (games.length < 2) return;
    const idxA = Math.floor(Math.random() * games.length);
    let idxB = Math.floor(Math.random() * games.length);
    while (idxB === idxA) idxB = Math.floor(Math.random() * games.length);
    setGameAId(games[idxA].id);
    setGameBId(games[idxB].id);
  };

  return (
    <div className="space-y-3 pb-6">
      <div className="flex items-center justify-between rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3">
        <div>
          <h1 className="font-editorial text-xl font-medium text-[#EEF2FA]">
            Parallèles historiques
          </h1>
          <p className="text-[11px] text-[#94A3C4]">Mise en regard de 2 œuvres</p>
        </div>
        <button
          type="button"
          onClick={handleRandomPair}
          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA]"
        >
          <Shuffle className="h-3.5 w-3.5 text-[#5EA2F8]" />
          <span>Aléatoire</span>
        </button>
      </div>

      {/* Compact Dual Selector */}
      <section className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            {id: 'a', value: gameAId, onChange: setGameAId, game: gameA},
            {id: 'b', value: gameBId, onChange: setGameBId, game: gameB},
          ].map((slot) => (
            <div key={slot.id} className="space-y-1.5">
              <select
                value={slot.value}
                onChange={(e) => slot.onChange(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-2.5 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.systemName})
                  </option>
                ))}
              </select>
              {slot.game && (
                <button
                  type="button"
                  onClick={() => onSelectGame(slot.game!)}
                  className="flex w-full items-center gap-2.5 rounded-lg border border-[#94A3C4]/10 bg-[#070B14] p-2 text-left"
                >
                  <div className="w-10 shrink-0 overflow-hidden rounded">
                    <GameArtwork game={slot.game} aspect="square" showBadges={false} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#EEF2FA] truncate">
                      {slot.game.name}
                    </div>
                    <div className="text-[10px] text-[#94A3C4] truncate">
                      {slot.game.systemName} · {slot.game.releaseYear ?? '—'}
                    </div>
                  </div>
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={focusAxis}
            onChange={(e) => setFocusAxis(e.target.value)}
            className="min-h-[40px] flex-1 rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
          >
            {FOCUS_ANGLES.map((angle) => (
              <option key={angle} value={angle}>
                {angle}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleRunComparison}
            disabled={loading || !gameA || !gameB || gameA.id === gameB.id}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#5EA2F8] px-4 text-xs font-semibold text-[#060B16] hover:bg-[#77B2FA] disabled:opacity-50 shrink-0"
          >
            <GitCompareArrows className="h-3.5 w-3.5" />
            <span>{loading ? 'Analyse…' : 'Comparer'}</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-[#E07A5F]/40 bg-[#E07A5F]/10 p-3 text-xs text-[#EEF2FA]">
          {error}
        </div>
      )}

      {loading && (
        <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-6 text-center space-y-2">
          <Sparkles className="mx-auto h-5 w-5 text-[#5EA2F8] animate-pulse" />
          <p className="text-xs text-[#EEF2FA]">Analyse historique en cours…</p>
        </div>
      )}

      {!loading && comparison && (
        <article className="rounded-xl border border-[#5EA2F8]/35 bg-[#0E1628] p-3.5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-[#5EA2F8] truncate">
                {comparison.sharedAxes.join(' · ')}
              </div>
              <h2 className="mt-0.5 font-editorial text-lg font-medium text-[#EEF2FA]">
                {comparison.headline}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {speech.supported && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const key = `${comparison.gameAId}__${comparison.gameBId}`;
                      const text = [
                        comparison.headline,
                        comparison.synthesis,
                        comparison.surprisingLink,
                        comparison.graphicsComparison,
                        comparison.gameDesignComparison,
                        comparison.commercialComparison,
                        comparison.creatorsAndContext,
                      ].join('. ');
                      speech.toggleSpeak(key, text);
                    }}
                    className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-[#34D399]/35 bg-[#34D399]/10 px-2.5 text-[11px] font-medium text-[#34D399]"
                  >
                    {speech.activeId === `${comparison.gameAId}__${comparison.gameBId}` &&
                    !speech.paused ? (
                      <Pause className="h-3.5 w-3.5" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {speech.activeId === `${comparison.gameAId}__${comparison.gameBId}`
                        ? speech.paused
                          ? 'Reprendre'
                          : 'Pause'
                        : 'Lire'}
                    </span>
                  </button>
                  {speech.activeId === `${comparison.gameAId}__${comparison.gameBId}` && (
                    <button
                      type="button"
                      onClick={speech.stop}
                      className="min-h-[32px] rounded-lg border border-[#94A3C4]/20 px-2 text-[11px] text-[#94A3C4]"
                    >
                      <Square className="h-3 w-3" />
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => exportComparisonPdf(comparison, gameA, gameB)}
                className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-[#5EA2F8]/35 bg-[#5EA2F8]/10 px-2.5 text-[11px] font-medium text-[#5EA2F8]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>PDF</span>
              </button>
              {onDeleteComparison &&
                (confirmDeleteKey === `${comparison.gameAId}__${comparison.gameBId}` ? (
                  <button
                    type="button"
                    onClick={async () => {
                      speech.stop();
                      await onDeleteComparison(comparison.gameAId, comparison.gameBId);
                      setComparison(null);
                      setConfirmDeleteKey(null);
                    }}
                    className="min-h-[32px] rounded-lg bg-[#E07A5F] px-2.5 text-[11px] font-semibold text-[#060B16]"
                  >
                    OK ?
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDeleteKey(`${comparison.gameAId}__${comparison.gameBId}`)
                    }
                    className="min-h-[32px] inline-flex items-center rounded-lg border border-[#E07A5F]/35 bg-[#E07A5F]/10 px-2 text-[11px] text-[#E07A5F]"
                    title="Supprimer ce parallèle"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#070B14] p-1">
            {[
              {id: 'synthese', label: 'Synthèse'},
              {id: 'tech', label: 'Technique'},
              {id: 'context', label: 'Succès & Liens'},
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setResultTab(t.id as 'synthese' | 'tech' | 'context')}
                className={`min-h-[34px] rounded-md text-xs font-medium ${
                  resultTab === t.id ? 'bg-[#15213B] text-[#5EA2F8]' : 'text-[#94A3C4]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {resultTab === 'synthese' && (
            <div className="space-y-2.5 text-xs leading-relaxed text-[#EEF2FA]/90">
              <p>{comparison.synthesis}</p>
              <div className="rounded-lg border border-[#94A3C4]/12 bg-[#070B14] p-3">
                <div className="text-[11px] font-medium text-[#5EA2F8] mb-1">Lien inattendu</div>
                <p className="text-[#EEF2FA]">{comparison.surprisingLink}</p>
              </div>
            </div>
          )}

          {resultTab === 'tech' && (
            <div className="space-y-2.5 text-xs leading-relaxed">
              <div className="rounded-lg bg-[#070B14] p-3">
                <div className="font-medium text-[#5EA2F8] mb-1">Graphismes & Matériel</div>
                <p className="text-[#EEF2FA]/90">{comparison.graphicsComparison}</p>
              </div>
              <div className="rounded-lg bg-[#070B14] p-3">
                <div className="font-medium text-[#5EA2F8] mb-1">Game Design</div>
                <p className="text-[#EEF2FA]/90">{comparison.gameDesignComparison}</p>
              </div>
            </div>
          )}

          {resultTab === 'context' && (
            <div className="space-y-2.5 text-xs leading-relaxed">
              <div className="rounded-lg bg-[#070B14] p-3">
                <div className="font-medium text-[#5EA2F8] mb-1">Destin commercial</div>
                <p className="text-[#EEF2FA]/90">{comparison.commercialComparison}</p>
              </div>
              <div className="rounded-lg bg-[#070B14] p-3">
                <div className="font-medium text-[#5EA2F8] mb-1">Créateurs & Contexte</div>
                <p className="text-[#EEF2FA]/90">{comparison.creatorsAndContext}</p>
              </div>
            </div>
          )}
        </article>
      )}

      {/* Archived Comparisons Browser */}
      {archivedComparisons.length > 0 && (
        <section className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-editorial text-base font-medium text-[#EEF2FA]">
              Parallèles archivés ({filteredArchive.length})
            </h2>
            <div className="flex gap-2">
              <div className="relative flex-1 sm:w-52">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3C4]" />
                <input
                  type="search"
                  value={archiveSearch}
                  onChange={(e) => setArchiveSearch(e.target.value)}
                  placeholder="Filtrer…"
                  className="min-h-[34px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] pl-8 pr-2.5 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/55 focus:border-[#5EA2F8] focus:outline-none"
                />
              </div>
              <select
                value={archiveSort}
                onChange={(e) => setArchiveSort(e.target.value as 'newest' | 'oldest' | 'title')}
                className="min-h-[34px] rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-2.5 text-xs text-[#EEF2FA]"
              >
                <option value="newest">Plus récents</option>
                <option value="oldest">Plus anciens</option>
                <option value="title">Titre A–Z</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {filteredArchive.map((item) => {
              const a = gameById.get(item.gameAId);
              const b = gameById.get(item.gameBId);
              const key = `${item.gameAId}__${item.gameBId}`;
              return (
                <div
                  key={key}
                  className="rounded-lg border border-[#94A3C4]/12 bg-[#070B14] p-2.5 space-y-1.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setGameAId(item.gameAId);
                      setGameBId(item.gameBId);
                      setComparison(item);
                      window.scrollTo({top: 0, behavior: 'smooth'});
                    }}
                    className="w-full text-left"
                  >
                    <div className="text-[11px] text-[#5EA2F8] truncate">
                      {a?.name || item.gameAId} ↔ {b?.name || item.gameBId}
                    </div>
                    <div className="font-editorial text-sm text-[#EEF2FA] line-clamp-1">
                      {item.headline}
                    </div>
                  </button>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[10px] text-[#94A3C4] truncate">
                      {item.focusAxis || item.sharedAxes[0] || ''}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => exportComparisonPdf(item, a, b)}
                        className="text-[11px] text-[#5EA2F8] hover:underline"
                      >
                        PDF
                      </button>
                      {onDeleteComparison && (
                        <button
                          type="button"
                          onClick={() => void onDeleteComparison(item.gameAId, item.gameBId)}
                          className="text-[11px] text-[#E07A5F] hover:underline"
                        >
                          Supprimer
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
