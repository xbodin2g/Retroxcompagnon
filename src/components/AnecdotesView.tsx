import React, {useMemo, useState} from 'react';
import {ArrowUpRight, BookOpenText, Search, Sparkles} from 'lucide-react';
import {apiUrl} from '../lib/apiClient';
import type {AnecdoteEntry, GameRecord, HistoricalDossier} from '../types';

interface AnecdotesViewProps {
  games: GameRecord[];
  dossiers: Record<string, HistoricalDossier>;
  cachedAnecdotes: AnecdoteEntry[];
  onAnecdotesAdded: (next: AnecdoteEntry[]) => Promise<void>;
  onSelectGame: (game: GameRecord) => void;
}

export const AnecdotesView: React.FC<AnecdotesViewProps> = ({
  games,
  dossiers,
  cachedAnecdotes,
  onAnecdotesAdded,
  onSelectGame,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [generating, setGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const allAnecdotes = useMemo(() => {
    const gameById = new Map(games.map((g) => [g.id, g]));
    const items: AnecdoteEntry[] = [];
    const seen = new Set<string>();

    for (const entry of cachedAnecdotes) {
      const key = `${entry.gameId}:${entry.title}`.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        const ref = gameById.get(entry.gameId);
        items.push({
          ...entry,
          systemName: entry.systemName || ref?.systemName,
          releaseYear: entry.releaseYear || ref?.releaseYear,
        });
      }
    }

    for (const dossier of Object.values(dossiers)) {
      const ref = gameById.get(dossier.gameId);
      dossier.anecdotes.forEach((anec, idx) => {
        const key = `${dossier.gameId}:${anec.title}`.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          items.push({
            id: `dossier-${dossier.gameId}-${idx}`,
            gameId: dossier.gameId,
            gameName: dossier.gameName,
            systemName: ref?.systemName,
            releaseYear: ref?.releaseYear,
            title: anec.title,
            detail: anec.detail,
            category: anec.category,
          });
        }
      });
    }

    return items;
  }, [cachedAnecdotes, dossiers, games]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of allAnecdotes) {
      if (item.category) set.add(item.category);
    }
    return ['all', ...Array.from(set)];
  }, [allAnecdotes]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allAnecdotes.filter((a) => {
      if (selectedCategory !== 'all' && a.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.detail.toLowerCase().includes(q) ||
        a.gameName.toLowerCase().includes(q)
      );
    });
  }, [allAnecdotes, searchQuery, selectedCategory]);

  const handleGenerateMore = async () => {
    if (games.length === 0) return;
    setGenerating(true);
    setErrorMessage(null);
    try {
      const shuffled = [...games].sort(() => Math.random() - 0.5).slice(0, 35);
      const res = await fetch(apiUrl('/api/history/anecdotes'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({games: shuffled, category: selectedCategory}),
      });
      const data = (await res.json()) as {anecdotes?: AnecdoteEntry[]; error?: string};
      if (!res.ok || !data.anecdotes || data.anecdotes.length === 0) {
        setErrorMessage(data.error || 'Impossible de générer de nouvelles anecdotes.');
        return;
      }
      await onAnecdotesAdded([...data.anecdotes, ...cachedAnecdotes]);
    } catch {
      setErrorMessage('Connexion requise pour tirer de nouvelles anecdotes.');
    } finally {
      setGenerating(false);
    }
  };

  const gameById = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);

  return (
    <div className="space-y-3 pb-6">
      {/* Compact Header */}
      <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="font-editorial text-xl font-medium text-[#EEF2FA]">Anecdotes</h1>
            <p className="font-mono-tabular text-[11px] text-[#94A3C4]">
              {filtered.length} récit(s) archivés
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateMore}
            disabled={generating || games.length === 0}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[#5EA2F8] px-3 text-xs font-semibold text-[#060B16] hover:bg-[#77B2FA] disabled:opacity-50 shrink-0"
          >
            <Sparkles className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />
            <span>{generating ? 'Recherche…' : 'Tirer 8 anecdotes'}</span>
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3C4]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrer par jeu ou mot-clé…"
            className="min-h-[38px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] pl-8 pr-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/55 focus:border-[#5EA2F8] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-[#5EA2F8] text-[#060B16]'
                  : 'bg-[#070B14] text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              {cat === 'all' ? `Toutes (${allAnecdotes.length})` : cat}
            </button>
          ))}
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-xl border border-[#E07A5F]/40 bg-[#E07A5F]/10 p-3 text-xs text-[#EEF2FA]">
          {errorMessage}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-8 text-center space-y-2">
          <BookOpenText className="mx-auto h-6 w-6 text-[#5EA2F8]" />
          <p className="text-sm text-[#EEF2FA]">Aucune anecdote pour ce filtre</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {filtered.map((anec) => {
            const linkedGame = gameById.get(anec.gameId);
            return (
              <article
                key={anec.id}
                className="flex flex-col justify-between rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3.5 space-y-2"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#5EA2F8] truncate">
                    <span>{anec.category}</span>
                    <span className="text-[#94A3C4]">·</span>
                    <span className="text-[#94A3C4] truncate">
                      {anec.gameName}
                      {anec.releaseYear ? ` (${anec.releaseYear})` : ''}
                    </span>
                  </div>
                  <h2 className="font-editorial text-base font-medium text-[#EEF2FA]">
                    {anec.title}
                  </h2>
                  <p className="text-xs leading-relaxed text-[#EEF2FA]/85">{anec.detail}</p>
                </div>

                {linkedGame && (
                  <button
                    type="button"
                    onClick={() => onSelectGame(linkedGame)}
                    className="inline-flex items-center gap-1 self-end text-[11px] font-medium text-[#5EA2F8] hover:underline pt-1"
                  >
                    <span>Fiche {linkedGame.name}</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
