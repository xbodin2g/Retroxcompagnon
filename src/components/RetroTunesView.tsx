import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CornerLeftUp,
  Cpu,
  Disc3,
  ExternalLink,
  Folder,
  FolderOpen,
  Headphones,
  ListMusic,
  Music,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  Shuffle,
} from 'lucide-react';
import {apiUrl} from '../lib/apiClient';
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

interface ZopharSystemItem {
  slug: string;
  name: string;
  category: 'consoles' | 'computers' | 'formats';
}

type RetroMode = 'library' | 'browse' | 'zophar' | 'vgmrips' | 'search';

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

const VGMRIPS_SHORTCUTS: Array<{label: string; path: string}> = [
  {label: 'Tous systèmes', path: '/VGM Rips'},
  {label: 'Arcade', path: '/VGM Rips/Arcade'},
  {label: 'Sharp X68000', path: '/VGM Rips/Sharp X68000'},
  {label: 'Sega Mega Drive', path: '/VGM Rips/Sega Genesis'},
  {label: 'SNK Neo Geo', path: '/VGM Rips/SNK Neo Geo'},
  {label: 'NEC PC-98', path: '/VGM Rips/NEC PC-98'},
  {label: 'Nintendo NES', path: '/VGM Rips/Nintendo NES'},
  {label: 'PC Engine', path: '/VGM Rips/NEC PC Engine'},
  {label: 'MSX', path: '/VGM Rips/MSX'},
];

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '--:--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function getProviderBadge(provider?: ChiptuneAlbum['provider']): {
  label: string;
  className: string;
} {
  switch (provider) {
    case 'zophar.net':
      return {
        label: 'Zophar MP3',
        className: 'border-[#FBBF24]/40 bg-[#FBBF24]/15 text-[#FBBF24]',
      };
    case 'vgmrips':
      return {
        label: 'VGMRips',
        className: 'border-[#34D399]/40 bg-[#34D399]/15 text-[#34D399]',
      };
    case 'chiptune.app':
      return {
        label: 'chiptune.app',
        className: 'border-[#5EA2F8]/40 bg-[#5EA2F8]/15 text-[#5EA2F8]',
      };
    default:
      return {
        label: 'Archive.org',
        className: 'border-[#A78BFA]/40 bg-[#A78BFA]/15 text-[#A78BFA]',
      };
  }
}

async function fetchJsonSafe<T>(url: string): Promise<{ok: boolean; status: number; data: T | null}> {
  const res = await fetch(apiUrl(url));
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    return {ok: false, status: res.status, data: null};
  }
  const data = (await res.json()) as T;
  return {ok: res.ok, status: res.status, data};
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
  const [mode, setMode] = useState<RetroMode>('library');
  const [gameFilter, setGameFilter] = useState('');
  const [selectedGame, setSelectedGame] = useState<GameRecord | null>(null);

  // Unified search / selected album state
  const [searchQuery, setSearchQuery] = useState('');
  const [albums, setAlbums] = useState<ChiptuneAlbum[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [selectedAlbum, setSelectedAlbum] = useState<ChiptuneAlbum | null>(null);
  const [tracks, setTracks] = useState<ChiptuneTrack[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);
  const [tracksError, setTracksError] = useState<string | null>(null);

  // Direct https://chiptune.app/browse & VGMRips Explorer state
  const [browsePath, setBrowsePath] = useState<string>('/');
  const [browseFilter, setBrowseFilter] = useState('');
  const [browseNodes, setBrowseNodes] = useState<ChiptuneBrowseNode[]>([]);
  const [browsing, setBrowsing] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);

  // Zophar's Domain (default: Sharp X68000)
  const [zopharSystems, setZopharSystems] = useState<ZopharSystemItem[]>([]);
  const [zopharSlug, setZopharSlug] = useState<string>('x68000');
  const [zopharPage, setZopharPage] = useState<number>(1);
  const [zopharHasNext, setZopharHasNext] = useState<boolean>(false);
  const [zopharFilter, setZopharFilter] = useState<string>('');
  const [zopharLoading, setZopharLoading] = useState<boolean>(false);
  const [zopharError, setZopharError] = useState<string | null>(null);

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
      const {ok, data} = await fetchJsonSafe<{tracks?: ChiptuneTrack[]; error?: string}>(
        `/api/chiptunes/tracks/${encodeURIComponent(album.identifier)}`
      );
      if (!data) {
        setTracksError(
          'Le lecteur audio nécessite le serveur local Node/Batocera (indisponible sur hébergement statique).'
        );
        return;
      }
      if (!ok) {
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
    async (
      query: string,
      systemHint: string,
      autoLoadFirst = false,
      systemNameHint = ''
    ) => {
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
        if (systemNameHint.trim()) params.set('systemName', systemNameHint.trim());

        const {ok, data} = await fetchJsonSafe<{albums?: ChiptuneAlbum[]; error?: string}>(
          `/api/chiptunes/search?${params.toString()}`
        );
        if (!data) {
          setSearchError(
            'La recherche multi-archives requiert le serveur Node (non disponible sur GitHub Pages seul).'
          );
          return;
        }
        if (!ok) {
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
      const {ok, data} = await fetchJsonSafe<{
        currentPath?: string;
        items?: ChiptuneBrowseNode[];
        error?: string;
      }>(`/api/chiptunes/browse?path=${encodeURIComponent(targetPath || '/')}`);
      if (!data) {
        setBrowseError(
          'La navigation directe VGMRips / chiptune.app requiert le serveur proxy Node.'
        );
        return;
      }
      if (!ok) {
        setBrowseError(data.error || 'Navigation chiptune.app impossible.');
        return;
      }
      setBrowsePath(data.currentPath || targetPath || '/');
      setBrowseNodes(data.items || []);
    } catch {
      setBrowseError('chiptune.app / VGMRips injoignable.');
    } finally {
      setBrowsing(false);
    }
  }, []);

  const loadZopharSystem = useCallback(
    async (slug: string, page = 1) => {
      setZopharLoading(true);
      setZopharError(null);
      setZopharSlug(slug);
      setZopharPage(page);
      setSelectedAlbum(null);
      setTracks([]);
      setTracksError(null);

      try {
        const tasks: Promise<void>[] = [];
        if (zopharSystems.length === 0) {
          tasks.push(
            fetchJsonSafe<{systems?: ZopharSystemItem[]}>('/api/chiptunes/zophar/systems')
              .then((r) => {
                if (r.ok && r.data?.systems) {
                  setZopharSystems(r.data.systems);
                }
              })
              .catch(() => undefined)
          );
        }

        const sysRes = await fetchJsonSafe<{
          albums?: ChiptuneAlbum[];
          hasNextPage?: boolean;
          error?: string;
        }>(`/api/chiptunes/zophar/system?slug=${encodeURIComponent(slug)}&page=${page}`);

        await Promise.all(tasks);

        if (!sysRes.data) {
          setZopharError(
            "Le catalogue Zophar's Domain requiert le serveur proxy Node."
          );
          return;
        }
        if (!sysRes.ok) {
          setZopharError(sysRes.data.error || "Zophar's Domain indisponible.");
          return;
        }
        setAlbums(sysRes.data.albums || []);
        setZopharHasNext(Boolean(sysRes.data.hasNextPage));
      } catch {
        setZopharError("Impossible de joindre Zophar's Domain.");
      } finally {
        setZopharLoading(false);
      }
    },
    [zopharSystems.length]
  );

  useEffect(() => {
    if (mode === 'library' && games.length > 0 && !selectedGame) {
      const first = games[0];
      setSelectedGame(first);
      void searchSoundtracks(first.name, first.system, true, first.systemName);
    } else if (mode === 'browse') {
      void loadChiptuneBrowse('/');
    } else if (mode === 'vgmrips') {
      void loadChiptuneBrowse('/VGM Rips');
    } else if (mode === 'zophar') {
      void loadZopharSystem(zopharSlug || 'x68000', 1);
    } else if (mode === 'search' && albums.length === 0 && !searching) {
      void searchSoundtracks(searchQuery, '', false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const handleSelectGame = (game: GameRecord) => {
    setSelectedGame(game);
    void searchSoundtracks(game.name, game.system, true, game.systemName);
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
    if (mode === 'vgmrips' && browsePath === '/VGM Rips') return null;
    const parts = browsePath.split('/').filter(Boolean);
    if (parts.length <= 1) return '/';
    return `/${parts.slice(0, -1).join('/')}`;
  }, [browsePath, mode]);

  const filteredZopharAlbums = useMemo(() => {
    const q = zopharFilter.trim().toLowerCase();
    if (!q) return albums;
    return albums.filter(
      (a) =>
        a.title.toLowerCase().includes(q) || (a.creator || '').toLowerCase().includes(q)
    );
  }, [albums, zopharFilter]);

  const isExplorerMode = mode === 'browse' || mode === 'vgmrips';
  const shortcuts = mode === 'vgmrips' ? VGMRIPS_SHORTCUTS : CHIPTUNE_SHORTCUTS;

  return (
    <div className="space-y-3 pb-8">
      {/* Compact Header & Colorful 5-Source Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#34D399]/25 bg-[#0E1628] p-2">
        <div className="flex flex-wrap gap-1.5 flex-1">
          <button
            type="button"
            onClick={() => setMode('library')}
            className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap ${
              mode === 'library'
                ? 'border-[#34D399] bg-[#34D399]/15 text-[#34D399]'
                : 'border-transparent text-[#94A3C4] hover:text-[#EEF2FA]'
            }`}
          >
            <Headphones className="h-3.5 w-3.5 shrink-0" />
            <span>Ludothèque</span>
          </button>

          <button
            type="button"
            onClick={() => setMode('zophar')}
            className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap ${
              mode === 'zophar'
                ? 'border-[#FBBF24] bg-[#FBBF24]/15 text-[#FBBF24]'
                : 'border-transparent text-[#94A3C4] hover:text-[#EEF2FA]'
            }`}
          >
            <Cpu className="h-3.5 w-3.5 shrink-0" />
            <span>Zophar (X68000…)</span>
          </button>

          <button
            type="button"
            onClick={() => setMode('vgmrips')}
            className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap ${
              mode === 'vgmrips'
                ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                : 'border-transparent text-[#94A3C4] hover:text-[#EEF2FA]'
            }`}
          >
            <Radio className="h-3.5 w-3.5 shrink-0" />
            <span>VGMRips</span>
          </button>

          <button
            type="button"
            onClick={() => setMode('browse')}
            className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap ${
              mode === 'browse'
                ? 'border-[#5EA2F8] bg-[#5EA2F8]/15 text-[#5EA2F8]'
                : 'border-transparent text-[#94A3C4] hover:text-[#EEF2FA]'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0" />
            <span>chiptune.app</span>
          </button>

          <button
            type="button"
            onClick={() => setMode('search')}
            className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap ${
              mode === 'search'
                ? 'border-[#A78BFA] bg-[#A78BFA]/15 text-[#A78BFA]'
                : 'border-transparent text-[#94A3C4] hover:text-[#EEF2FA]'
            }`}
          >
            <Disc3 className="h-3.5 w-3.5 shrink-0" />
            <span>Recherche</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleShuffle}
          className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-medium shrink-0 ${
            shuffleMode
              ? 'border-[#34D399] bg-[#34D399]/15 text-[#34D399]'
              : 'border-[#94A3C4]/15 bg-[#070B14] text-[#94A3C4]'
          }`}
        >
          <Shuffle className="h-3.5 w-3.5" />
          <span>Aléatoire</span>
        </button>
      </div>

      {/* Mode 1: Direct Explorer (chiptune.app/browse OR VGMRips Systems) */}
      {isExplorerMode && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[#38BDF8]/20 bg-[#0E1628] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono-tabular text-[#38BDF8] truncate">
                  {mode === 'vgmrips' ? 'VGMRips · ' : 'chiptune.app'}
                  {browsePath}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {mode === 'vgmrips' && (
                  <a
                    href="https://vgmrips.net/packs/systems"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-[#34D399] hover:underline"
                  >
                    <span>vgmrips.net</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <a
                  href={`https://chiptune.app/browse${browsePath === '/' ? '' : browsePath}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[#94A3C4] hover:text-[#5EA2F8]"
                >
                  <span>Source</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {shortcuts.map((sc) => {
                const active = browsePath === sc.path;
                return (
                  <button
                    key={sc.path}
                    type="button"
                    onClick={() => loadChiptuneBrowse(sc.path)}
                    className={`min-h-[32px] shrink-0 rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap ${
                      active
                        ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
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
                placeholder={
                  mode === 'vgmrips'
                    ? 'Filtrer un système ou pack VGMRips…'
                    : 'Filtrer ce dossier chiptune.app…'
                }
                className="min-h-[36px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] pl-8 pr-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/55 focus:border-[#38BDF8] focus:outline-none"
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
                    className="inline-flex items-center gap-1 rounded-md border border-[#94A3C4]/20 bg-[#070B14] px-2 py-1 text-[11px] text-[#38BDF8]"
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
                  className="min-h-[30px] inline-flex items-center gap-1 rounded-lg bg-[#34D399] px-2.5 text-[11px] font-semibold text-[#060B16]"
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span>Tout lire</span>
                </button>
              )}
            </div>

            {browsing ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#94A3C4]">
                <RefreshCw className="h-4 w-4 animate-spin text-[#38BDF8]" />
                <span>
                  {mode === 'vgmrips'
                    ? 'Chargement du catalogue VGMRips…'
                    : 'Chargement de chiptune.app…'}
                </span>
              </div>
            ) : browseError ? (
              <div className="p-4 text-xs text-[#FB7185]">{browseError}</div>
            ) : (
              <div className="divide-y divide-[#94A3C4]/10 max-h-[460px] overflow-y-auto">
                {browseDirectories.slice(0, 180).map((dir) => (
                  <button
                    key={dir.path}
                    type="button"
                    onClick={() => loadChiptuneBrowse(dir.path)}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-[#EEF2FA] hover:bg-[#15213B]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Folder className="h-4 w-4 shrink-0 text-[#38BDF8]" />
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
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#070B14] text-[#34D399]">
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
                              isCurrent ? 'text-[#34D399]' : 'text-[#EEF2FA]'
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
                        {track.format || 'VGM'}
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

      {/* Mode 2, 3, 4: Library Matching, Zophar's Domain (X68000+), or Global Multi-Source Search */}
      {!isExplorerMode && (
        <>
          {mode === 'library' && (
            <div className="rounded-xl border border-[#34D399]/20 bg-[#0E1628] p-3 space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#94A3C4]" />
                  <input
                    type="search"
                    value={gameFilter}
                    onChange={(e) => setGameFilter(e.target.value)}
                    placeholder="Filtrer un jeu de votre collection…"
                    className="min-h-[38px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] pl-8 pr-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/55 focus:border-[#34D399] focus:outline-none"
                  />
                </div>
                <span className="font-mono-tabular text-[11px] text-[#34D399] shrink-0">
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
                          ? 'border-[#34D399] bg-[#34D399]/15 text-[#EEF2FA]'
                          : 'border-[#94A3C4]/15 bg-[#070B14] text-[#94A3C4] hover:text-[#EEF2FA]'
                      }`}
                    >
                      <div className="text-xs font-medium max-w-[160px] truncate">{g.name}</div>
                      <div className="text-[10px] text-[#34D399] truncate">{g.systemName}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {mode === 'zophar' && (
            <div className="rounded-xl border border-[#FBBF24]/25 bg-[#0E1628] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <select
                    value={zopharSlug}
                    onChange={(e) => void loadZopharSystem(e.target.value, 1)}
                    aria-label="Système Zophar"
                    className="min-h-[36px] rounded-lg border border-[#FBBF24]/35 bg-[#070B14] px-2.5 text-xs font-medium text-[#EEF2FA] focus:border-[#FBBF24] focus:outline-none"
                  >
                    {zopharSystems.length === 0 ? (
                      <>
                        <option value="x68000">Sharp X68000</option>
                        <option value="nintendo-snes-spc">Super Nintendo (SPC)</option>
                        <option value="sega-mega-drive-genesis">Sega Mega Drive</option>
                        <option value="arcade">Arcade</option>
                        <option value="nec-pc98">NEC PC-98</option>
                      </>
                    ) : (
                      zopharSystems.map((sys) => (
                        <option key={sys.slug} value={sys.slug}>
                          {sys.name}
                        </option>
                      ))
                    )}
                  </select>

                  <a
                    href={`https://www.zophar.net/music/${encodeURIComponent(zopharSlug)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-[#FBBF24] hover:underline shrink-0"
                  >
                    <span>zophar.net</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={zopharPage <= 1 || zopharLoading}
                    onClick={() => void loadZopharSystem(zopharSlug, zopharPage - 1)}
                    className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-[#94A3C4]/20 bg-[#070B14] px-2 text-[11px] text-[#EEF2FA] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Préc.</span>
                  </button>
                  <span className="font-mono-tabular text-[11px] text-[#FBBF24] px-1">
                    P.{zopharPage}
                  </span>
                  <button
                    type="button"
                    disabled={!zopharHasNext || zopharLoading}
                    onClick={() => void loadZopharSystem(zopharSlug, zopharPage + 1)}
                    className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-[#94A3C4]/20 bg-[#070B14] px-2 text-[11px] text-[#EEF2FA] disabled:opacity-40"
                  >
                    <span>Suiv.</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#94A3C4]" />
                <input
                  type="search"
                  value={zopharFilter}
                  onChange={(e) => setZopharFilter(e.target.value)}
                  placeholder="Filtrer cette page Zophar…"
                  className="min-h-[36px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] pl-8 pr-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/55 focus:border-[#FBBF24] focus:outline-none"
                />
              </div>
            </div>
          )}

          {mode === 'search' && (
            <div className="rounded-xl border border-[#A78BFA]/25 bg-[#0E1628] p-3">
              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#94A3C4]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Titre, système ou compositeur (chiptune.app + VGMRips + Zophar + OST)…"
                    className="min-h-[40px] w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] pl-8 pr-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/55 focus:border-[#A78BFA] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="min-h-[40px] rounded-lg bg-[#A78BFA] px-3.5 text-xs font-semibold text-[#060B16] hover:bg-[#B8A2FC] disabled:opacity-50 shrink-0"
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
                    : mode === 'zophar'
                      ? `Zophar · ${zopharSlug.toUpperCase()}`
                      : 'Résultats multi-archives'}
                </span>
                <span className="font-mono-tabular text-[11px] text-[#34D399] shrink-0">
                  {(mode === 'zophar' ? filteredZopharAlbums : albums).length} trouvé(s)
                </span>
              </div>

              {searching || zopharLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#94A3C4]">
                  <RefreshCw className="h-4 w-4 animate-spin text-[#34D399]" />
                  <span>
                    {mode === 'zophar'
                      ? "Chargement de Zophar's Domain…"
                      : 'Recherche sur Zophar, VGMRips, chiptune.app & OST…'}
                  </span>
                </div>
              ) : (mode === 'zophar' ? zopharError : searchError) ? (
                <div className="p-3 text-xs text-[#FB7185]">
                  {mode === 'zophar' ? zopharError : searchError}
                </div>
              ) : (mode === 'zophar' ? filteredZopharAlbums : albums).length === 0 ? (
                <div className="p-4 text-center text-xs text-[#94A3C4] space-y-2">
                  <p>Aucun résultat exact trouvé.</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMode('vgmrips')}
                      className="min-h-[34px] rounded-lg border border-[#38BDF8]/45 px-3 text-xs text-[#38BDF8]"
                    >
                      Explorer VGMRips
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('zophar')}
                      className="min-h-[34px] rounded-lg border border-[#FBBF24]/45 px-3 text-xs text-[#FBBF24]"
                    >
                      Explorer Zophar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-[#94A3C4]/10 max-h-[380px] overflow-y-auto">
                  {(mode === 'zophar' ? filteredZopharAlbums : albums).map((album) => {
                    const isSelected = selectedAlbum?.identifier === album.identifier;
                    const badge = getProviderBadge(album.provider);
                    return (
                      <button
                        key={album.identifier}
                        type="button"
                        onClick={() => loadAlbumTracks(album)}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors ${
                          isSelected ? 'bg-[#15213B]' : 'hover:bg-[#15213B]/50'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-xs font-medium line-clamp-1 flex-1 ${
                                isSelected ? 'text-[#34D399]' : 'text-[#EEF2FA]'
                              }`}
                            >
                              {album.isPriorityMachine ? '★ ' : ''}
                              {album.title}
                            </span>
                            <span
                              className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-medium ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#94A3C4] truncate">
                            {album.machine ? `${album.machine} · ` : ''}
                            {album.creator || badge.label}
                          </div>
                        </div>
                        <Music
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isSelected ? 'text-[#34D399]' : 'text-[#94A3C4]/60'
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
                    <ListMusic className="h-3.5 w-3.5 text-[#34D399] shrink-0" />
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
                      className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-[#34D399] px-2.5 text-[11px] font-semibold text-[#060B16]"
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
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#94A3C4]/15 text-[#94A3C4] hover:text-[#34D399]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {!selectedAlbum ? (
                <div className="py-10 text-center text-xs text-[#94A3C4]">
                  Touchez un album pour charger ses pistes audio.
                </div>
              ) : loadingTracks ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#94A3C4]">
                  <RefreshCw className="h-4 w-4 animate-spin text-[#34D399]" />
                  <span>Chargement des pistes audio…</span>
                </div>
              ) : tracksError ? (
                <div className="p-4 text-xs text-[#FB7185]">{tracksError}</div>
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
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#070B14] text-[#34D399]">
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
                                isCurrent ? 'text-[#34D399]' : 'text-[#EEF2FA]'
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
