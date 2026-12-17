import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ChevronRight,
  CornerLeftUp,
  Disc3,
  ExternalLink,
  Folder,
  FolderOpen,
  Headphones,
  ListMusic,
  Music,
  Pause,
  Play,
  RefreshCw,
  Search,
  Shuffle,
} from 'lucide-react';
import type {ChiptuneAlbum, ChiptuneBrowseNode, ChiptuneTrack, GameRecord} from '../types';

interface RetroTunesViewProps {
  games: GameRecord[];
  activeTrack: ChiptuneTrack | null;
  isPlaying: boolean;
  audioBuffering?: boolean;
  shuffleMode: boolean;
  onToggleShuffle: () => void;
  onPlayTrackList: (tracks: ChiptuneTrack[], startIndex: number) => void;
  onTogglePlay: () => void;
}

const CHIPTUNE_SHORTCUTS: Array<{label: string; path: string}> = [
  {label: 'Accueil', path: '/'},
  {label: 'SNES', path: '/Nintendo SNES'},
  {label: 'Mega Drive', path: '/Sega Genesis'},
  {label: 'Arcade VGM', path: '/VGM Rips/Arcade'},
  {label: 'VGM Rips', path: '/VGM Rips'},
  {label: 'NES', path: '/Nintendo (NSFE)'},
  {label: 'Game Boy', path: '/Nintendo Game Boy'},
  {label: 'Game Mods', path: '/Game Mods'},
  {label: 'ModArchive', path: '/modarchive.org'},
];

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '--:--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const RetroTunesView: React.FC<RetroTunesViewProps> = ({
  games,
  activeTrack,
  isPlaying,
  audioBuffering = false,
  shuffleMode,
  onToggleShuffle,
  onPlayTrackList,
  onTogglePlay,
}) => {
  const [mode, setMode] = useState<'library' | 'browse' | 'search'>('library');
  const [gameFilter, setGameFilter] = useState('');
  const [selectedGame, setSelectedGame] = useState<GameRecord | null>(null);

  // Global search state (chiptune.app + OST archive)
  const [searchQuery, setSearchQuery] = useState('');
  const [albums, setAlbums] = useState<ChiptuneAlbum[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [selectedAlbum, setSelectedAlbum] = useState<ChiptuneAlbum | null>(null);
  const [tracks, setTracks] = useState<ChiptuneTrack[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);
  const [tracksError, setTracksError] = useState<string | null>(null);

  // Direct https://chiptune.app/browse state
  const [browsePath, setBrowsePath] = useState<string>('/');
  const [browseFilter, setBrowseFilter] = useState('');
  const [browseNodes, setBrowseNodes] = useState<ChiptuneBrowseNode[]>([]);
  const [browsing, setBrowsing] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);

  const filteredGames = useMemo(() => {
    const q = gameFilter.trim().toLowerCase();
    const list = q
      ? games.filter(
          (g) =>
            g.name.toLowerCase().includes(q) ||
            g.systemName.toLowerCase().includes(q) ||
            (g.developer || '').toLowerCase().includes(q)
        )
      : games;
    return list.slice(0, 40);
  }, [games, gameFilter]);

  const loadAlbumTracks = useCallback(async (album: ChiptuneAlbum) => {
    setSelectedAlbum(album);
    setTracks([]);
    setTracksError(null);
    setLoadingTracks(true);
    try {
      const res = await fetch(`/api/chiptunes/tracks/${encodeURIComponent(album.identifier)}`);
      const data = (await res.json()) as {tracks?: ChiptuneTrack[]; error?: string};
      if (!res.ok) {
        setTracksError(data.error || 'Pistes audio indisponibles pour cet album.');
        return;
      }
      const list = data.tracks || [];
      setTracks(list);
      if (list.length === 0) {
        setTracksError('Aucune piste lisible dans cette archive.');
      }
    } catch {
      setTracksError('Connexion requise pour lire cette bande-son.');
    } finally {
      setLoadingTracks(false);
    }
  }, []);

  const searchSoundtracks = useCallback(
    async (query: string, systemHint: string, autoLoadFirst = false) => {
      setSearching(true);
      setSearchError(null);
      setAlbums([]);
      setSelectedAlbum(null);
      setTracks([]);
      setTracksError(null);

      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set('q', query.trim());
        if (systemHint.trim()) params.set('system', systemHint.trim());

        const res = await fetch(`/api/chiptunes/search?${params.toString()}`);
        const data = (await res.json()) as {albums?: ChiptuneAlbum[]; error?: string};
        if (!res.ok) {
          setSearchError(data.error || 'Catalogue chiptunes momentanément indisponible.');
          return;
        }
        const found = data.albums || [];
        setAlbums(found);
        if (autoLoadFirst && found.length > 0) {
          void loadAlbumTracks(found[0]);
        }
      } catch {
        setSearchError('Impossible de joindre les archives musicales en ligne.');
      } finally {
        setSearching(false);
      }
    },
    [loadAlbumTracks]
  );

  const loadChiptuneBrowse = useCallback(async (targetPath: string) => {
    setBrowsing(true);
    setBrowseError(null);
    setBrowseFilter('');
    try {
      const res = await fetch(
        `/api/chiptunes/browse?path=${encodeURIComponent(targetPath || '/')}`
      );
      const data = (await res.json()) as {
        currentPath?: string;
        items?: ChiptuneBrowseNode[];
        error?: string;
      };
      if (!res.ok) {
        setBrowseError(data.error || 'Navigation chiptune.app impossible.');
        return;
      }
      setBrowsePath(data.currentPath || targetPath || '/');
      setBrowseNodes(data.items || []);
    } catch {
      setBrowseError('chiptune.app injoignable.');
    } finally {
      setBrowsing(false);
    }
  }, []);

  useEffect(() => {
    if (mode === 'library' && games.length > 0 && !selectedGame) {
      const first = games[0];
      setSelectedGame(first);
      void searchSoundtracks(first.name, '', true);
    } else if (mode === 'browse' && browseNodes.length === 0 && !browsing) {
      void loadChiptuneBrowse('/');
    } else if (mode === 'search' && albums.length === 0 && !searching) {
      void searchSoundtracks(searchQuery, '', false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const handleSelectGame = (game: GameRecord) => {
    setSelectedGame(game);
    void searchSoundtracks(game.name, '', true);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void searchSoundtracks(searchQuery, '', false);
  };

  const browseDirectories = useMemo(() => {
    const q = browseFilter.trim().toLowerCase();
    return browseNodes.filter(
      (n) => n.type === 'directory' && (!q || n.name.toLowerCase().includes(q))
    );
  }, [browseNodes, browseFilter]);

  const browseTracks: ChiptuneTrack[] = useMemo(() => {
    const q = browseFilter.trim().toLowerCase();
    const parts = browsePath.split('/').filter(Boolean);
    const albumTitle = parts[parts.length - 1] || 'chiptune.app';
    const rootCollection = parts[0] || 'chiptune.app';
    return browseNodes
      .filter(
        (n) =>
          n.type === 'file' &&
          Boolean(n.streamUrl) &&
          (!q || n.name.toLowerCase().includes(q))
      )
      .map((n, idx) => ({
        id: `chiptune:${n.path}`,
        albumIdentifier: `chiptune:${browsePath.replace(/^\/+/, '')}`,
        albumTitle,
        title: n.name,
        artist: rootCollection,
        format: n.format,
        trackNumber: idx + 1,
        durationSeconds: 180,
        streamUrl: n.streamUrl!,
      }));
  }, [browseNodes, browseFilter, browsePath]);

  const parentBrowsePath = useMemo(() => {
    if (!browsePath || browsePath === '/') return null;
    const parts = browsePath.split('/').filter(Boolean);
    if (parts.length <= 1) return '/';
    return `/${parts.slice(0, -1).join('/')}`;
  }, [browsePath]);

  return (
    <div className="space-y-3 pb-8">
      {/* Compact Header & 3-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-2">
        <div className="grid grid-cols-3 gap-1 flex-1 min-w-[260px]">
          <button
            type="button"
            onClick={() => setMode('library')}
            className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium whitespace-nowrap ${
              mode === 'library'
                ? 'bg-[#15213B] text-[#5EA2F8]'
                : 'text-[#94A3C4] hover:text-[#EEF2FA]'
            }`}
          >
            <Headphones className="h-3.5 w-3.5 shrink-0" />
            <span>Ludothèque</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('browse')}
            className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium whitespace-nowrap ${
              mode === 'browse'
                ? 'bg-[#15213B] text-[#5EA2F8]'
                : 'text-[#94A3C4] hover:text-[#EEF2FA]'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0" />
            <span>chiptune.app</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('search')}
            className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium whitespace-nowrap ${
              mode === 'search'
                ? 'bg-[#15213B] text-[#5EA2F8]'
                : 'text-[#94A3C4] hover:text-[#EEF2FA]'
            }`}
          >
            <Disc3 className="h-3.5 w-3.5 shrink-0" />
            <span>Recherche</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleShuffle}
          className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-medium shrink-0 ${
            shuffleMode
              ? 'border-[#5EA2F8] bg-[#5EA2F8]/15 text-[#5EA2F8]'
              : 'border-[#94A3C4]/15 bg-[#070B14] text-[#94A3C4]'
          }`}
        >
          <Shuffle className="h-3.5 w-3.5" />
          <span>Aléatoire</span>
        </button>
      </div>

      {/* Mode 1: Direct chiptune.app/browse Explorer */}
      {mode === 'browse' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono-tabular text-[#5EA2F8] truncate">
                  chiptune.app{browsePath}
                </span>
              </div>
              <a
                href={`https://chiptune.app/browse${browsePath === '/' ? '' : browsePath}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-[#94A3C4] hover:text-[#5EA2F8] shrink-0"
              >
                <span>Source</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {CHIPTUNE_SHORTCUTS.map((sc) => {
                const active = browsePath === sc.path;
                return (
                  <button
                    key={sc.path}
                    type="button"
                    onClick={() => loadChiptuneBrowse(sc.path)}
                    className={`min-h-[32px] shrink-0 rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap ${
                      active
                        ? 'border-[#5EA2F8] bg-[#5EA2F8]/15 text-[#5EA2F8]'
                        : 'border-[#94A3C4]/15 bg-[#070B14] text-[#94A3C4] hover:text-[#EEF2FA]'
                    }`}
                  >
                    {sc.label}
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#94A3C4]" />
              <input
                type="search"
                value={browseFilter}
                onChange={(e) => setBrowseFilter(e.target.value)}
                placeholder="Filtrer ce dossier chiptune.app…"
                className="min-h-[36px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] pl-8 pr-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/55 focus:border-[#5EA2F8] focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#94A3C4]/12 px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                {parentBrowsePath !== null && (
                  <button
                    type="button"
                    onClick={() => loadChiptuneBrowse(parentBrowsePath)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#94A3C4]/20 bg-[#070B14] px-2 py-1 text-[11px] text-[#5EA2F8]"
                  >
                    <CornerLeftUp className="h-3 w-3" />
                    <span>Retour</span>
                  </button>
                )}
                <span className="font-medium text-[#EEF2FA]">
                  {browseDirectories.length} dossiers · {browseTracks.length} pistes
                </span>
              </div>

              {browseTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => onPlayTrackList(browseTracks, 0)}
                  className="min-h-[30px] inline-flex items-center gap-1 rounded-lg bg-[#5EA2F8] px-2.5 text-[11px] font-semibold text-[#060B16]"
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span>Tout lire</span>
                </button>
              )}
            </div>

            {browsing ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#94A3C4]">
                <RefreshCw className="h-4 w-4 animate-spin text-[#5EA2F8]" />
                <span>Chargement de chiptune.app…</span>
              </div>
            ) : browseError ? (
              <div className="p-4 text-xs text-[#E07A5F]">{browseError}</div>
            ) : (
              <div className="divide-y divide-[#94A3C4]/10 max-h-[460px] overflow-y-auto">
                {browseDirectories.slice(0, 150).map((dir) => (
                  <button
                    key={dir.path}
                    type="button"
                    onClick={() => loadChiptuneBrowse(dir.path)}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-[#EEF2FA] hover:bg-[#15213B]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Folder className="h-4 w-4 shrink-0 text-[#5EA2F8]" />
                      <span className="truncate font-medium">{dir.name}</span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0 text-[11px] text-[#94A3C4]">
                      {typeof dir.count === 'number' && (
                        <span className="font-mono-tabular">{dir.count}</span>
                      )}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                ))}

                {browseTracks.map((track, idx) => {
                  const isCurrent = activeTrack?.id === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => {
                        if (isCurrent) onTogglePlay();
                        else onPlayTrackList(browseTracks, idx);
                      }}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 px-3 py-2 text-left ${
                        isCurrent ? 'bg-[#15213B]' : 'hover:bg-[#15213B]/45'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#070B14] text-[#5EA2F8]">
                          {isCurrent && audioBuffering ? (
                            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                          ) : isCurrent && isPlaying ? (
                            <Pause className="h-3.5 w-3.5 fill-current" />
                          ) : (
                            <Play className="h-3.5 w-3.5 fill-current" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-xs font-medium truncate ${
                              isCurrent ? 'text-[#5EA2F8]' : 'text-[#EEF2FA]'
                            }`}
                          >
                            {track.title}
                          </div>
                          <div className="text-[10px] text-[#94A3C4] truncate">
                            {track.artist}
                            {track.format ? ` · ${track.format}` : ''}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-tabular text-[11px] text-[#94A3C4] shrink-0">
                        {track.format || 'AUDIO'}
                      </span>
                    </button>
                  );
                })}

                {browseDirectories.length === 0 && browseTracks.length === 0 && (
                  <div className="py-8 text-center text-xs text-[#94A3C4]">
                    Aucun dossier ou fichier chiptune compatible ici.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mode 2 & 3: Library Matching OR Global Search */}
      {mode !== 'browse' && (
        <>
          {mode === 'library' ? (
            <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3 space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#94A3C4]" />
                  <input
                    type="search"
                    value={gameFilter}
                    onChange={(e) => setGameFilter(e.target.value)}
                    placeholder="Filtrer un jeu de votre collection…"
                    className="min-h-[38px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] pl-8 pr-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/55 focus:border-[#5EA2F8] focus:outline-none"
                  />
                </div>
                <span className="font-mono-tabular text-[11px] text-[#94A3C4] shrink-0">
                  {games.length} jeux
                </span>
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {filteredGames.map((g) => {
                  const active = selectedGame?.id === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleSelectGame(g)}
                      className={`min-h-[36px] shrink-0 rounded-lg border px-2.5 py-1 text-left transition-colors ${
                        active
                          ? 'border-[#5EA2F8] bg-[#5EA2F8]/15 text-[#EEF2FA]'
                          : 'border-[#94A3C4]/15 bg-[#070B14] text-[#94A3C4] hover:text-[#EEF2FA]'
                      }`}
                    >
                      <div className="text-xs font-medium max-w-[160px] truncate">{g.name}</div>
                      <div className="text-[10px] text-[#5EA2F8] truncate">{g.systemName}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3">
              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#94A3C4]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Titre de jeu, série ou compositeur (chiptune.app + OST)…"
                    className="min-h-[40px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] pl-8 pr-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/55 focus:border-[#5EA2F8] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="min-h-[40px] rounded-lg bg-[#5EA2F8] px-3.5 text-xs font-semibold text-[#060B16] hover:bg-[#77B2FA] disabled:opacity-50 shrink-0"
                >
                  Chercher
                </button>
              </form>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div className="lg:col-span-5 rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#94A3C4]/12 px-3 py-2 text-xs">
                <span className="font-medium text-[#EEF2FA] truncate">
                  {mode === 'library' && selectedGame
                    ? `Pour « ${selectedGame.name} »`
                    : 'Résultats chiptune.app & OST'}
                </span>
                <span className="font-mono-tabular text-[11px] text-[#5EA2F8] shrink-0">
                  {albums.length} trouvé(s)
                </span>
              </div>

              {searching ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#94A3C4]">
                  <RefreshCw className="h-4 w-4 animate-spin text-[#5EA2F8]" />
                  <span>Recherche sur chiptune.app & archives…</span>
                </div>
              ) : searchError ? (
                <div className="p-3 text-xs text-[#E07A5F]">{searchError}</div>
              ) : albums.length === 0 ? (
                <div className="p-4 text-center text-xs text-[#94A3C4] space-y-2">
                  <p>Aucun résultat exact trouvé.</p>
                  <button
                    type="button"
                    onClick={() => setMode('browse')}
                    className="min-h-[36px] rounded-lg border border-[#5EA2F8]/45 px-3 text-xs text-[#5EA2F8]"
                  >
                    Parcourir chiptune.app/browse
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#94A3C4]/10 max-h-[340px] overflow-y-auto">
                  {albums.map((album) => {
                    const isSelected = selectedAlbum?.identifier === album.identifier;
                    return (
                      <button
                        key={album.identifier}
                        type="button"
                        onClick={() => loadAlbumTracks(album)}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors ${
                          isSelected ? 'bg-[#15213B]' : 'hover:bg-[#15213B]/50'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-xs font-medium line-clamp-1 ${
                              isSelected ? 'text-[#5EA2F8]' : 'text-[#EEF2FA]'
                            }`}
                          >
                            {album.title}
                          </div>
                          <div className="text-[11px] text-[#94A3C4] truncate">
                            {album.creator || album.provider || 'Archive'}
                          </div>
                        </div>
                        <Music
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isSelected ? 'text-[#5EA2F8]' : 'text-[#94A3C4]/60'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-[#94A3C4]/12 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#EEF2FA] truncate">
                    <ListMusic className="h-3.5 w-3.5 text-[#5EA2F8] shrink-0" />
                    <span className="truncate">
                      {selectedAlbum ? selectedAlbum.title : 'Sélectionnez un album'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {tracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onPlayTrackList(tracks, 0)}
                      className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-[#5EA2F8] px-2.5 text-[11px] font-semibold text-[#060B16]"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>Tout lire ({tracks.length})</span>
                    </button>
                  )}
                  {selectedAlbum && (
                    <a
                      href={selectedAlbum.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Voir la source"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#94A3C4]/15 text-[#94A3C4] hover:text-[#5EA2F8]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {!selectedAlbum ? (
                <div className="py-10 text-center text-xs text-[#94A3C4]">
                  Touchez un album pour charger ses pistes chiptunes.
                </div>
              ) : loadingTracks ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#94A3C4]">
                  <RefreshCw className="h-4 w-4 animate-spin text-[#5EA2F8]" />
                  <span>Chargement des pistes audio…</span>
                </div>
              ) : tracksError ? (
                <div className="p-4 text-xs text-[#E07A5F]">{tracksError}</div>
              ) : (
                <div className="divide-y divide-[#94A3C4]/10 max-h-[420px] overflow-y-auto">
                  {tracks.map((track, idx) => {
                    const isCurrent = activeTrack?.id === track.id;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => {
                          if (isCurrent) {
                            onTogglePlay();
                          } else {
                            onPlayTrackList(tracks, idx);
                          }
                        }}
                        className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors ${
                          isCurrent ? 'bg-[#15213B]' : 'hover:bg-[#15213B]/45'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#070B14] text-[#5EA2F8]">
                            {isCurrent && audioBuffering ? (
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            ) : isCurrent && isPlaying ? (
                              <Pause className="h-3.5 w-3.5 fill-current" />
                            ) : (
                              <Play className="h-3.5 w-3.5 fill-current" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-xs font-medium truncate ${
                                isCurrent ? 'text-[#5EA2F8]' : 'text-[#EEF2FA]'
                              }`}
                            >
                              {track.title}
                            </div>
                            <div className="text-[10px] text-[#94A3C4] truncate">
                              #{track.trackNumber}
                              {track.artist ? ` · ${track.artist}` : ''}
                              {track.format ? ` · ${track.format}` : ''}
                            </div>
                          </div>
                        </div>

                        <span className="font-mono-tabular text-[11px] text-[#94A3C4] shrink-0">
                          {formatDuration(track.durationSeconds)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
