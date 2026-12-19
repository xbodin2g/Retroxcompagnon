import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Film,
  FolderOpen,
  Headphones,
  HelpCircle,
  Home,
  Landmark,
  Pause,
  Play,
  RefreshCw,
  Settings,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import {AnecdotesView} from './components/AnecdotesView';
import {BatoceraConnectSheet} from './components/BatoceraConnectSheet';
import {ComparatorView} from './components/ComparatorView';
import {GameDetailView} from './components/GameDetailView';
import {HistoryMuseumView} from './components/HistoryMuseumView';
import {HomeHubView} from './components/HomeHubView';
import {OfflineIndicator} from './components/OfflineIndicator';
import {QuizView} from './components/QuizView';
import {RetroTunesView} from './components/RetroTunesView';
import {VideoLibraryView} from './components/VideoLibraryView';
import {
  DEMO_DOSSIERS,
  DEMO_EXHIBITIONS,
  DEMO_GAMES,
  DEMO_QUIZ,
} from './data/demoCollection';
import {
  requestGlobalDirectoryPermission,
  setGlobalBatoceraDirectoryHandle,
  setGlobalBatoceraServerUrl,
  useDirectoryPermissionState,
} from './hooks/useResolvedMediaUrl';
import {apiUrl} from './lib/apiClient';
import {cleanAndDeduplicateGames} from './lib/catalogCleanup';
import {isPrivateLanUrl, type DirectoryPickerHandle} from './lib/localDirectoryParser';
import {
  DEFAULT_CONNECTION_CONFIG,
  DEFAULT_QUIZ_STATS,
  deleteComparisonFromDb,
  deleteDossierFromDb,
  loadAllComparisonsFromDb,
  loadAllDossiersFromDb,
  loadCachedAnecdotes,
  loadComparisonFromDb,
  loadDirectoryHandle,
  loadDossierArchiveFromDb,
  loadExhibitionsFromDb,
  loadGamesFromDb,
  loadMetaValue,
  saveAllComparisonsToDb,
  saveAllDossiersToDb,
  saveCachedAnecdotes,
  saveComparisonToDb,
  saveDossierArchiveToDb,
  saveDossierToDb,
  saveExhibitionsToDb,
  saveGamesToDb,
  saveMetaValue,
  upsertGameInDb,
} from './lib/offlineDb';
import type {
  AnecdoteEntry,
  ArchiveSnapshot,
  BatoceraConnectionConfig,
  ChiptuneTrack,
  CuratedExhibition,
  GameRecord,
  HistoricalComparison,
  HistoricalDossier,
  QuizQuestion,
  QuizStats,
} from './types';

type ActiveSection =
  | 'home'
  | 'library'
  | 'retrotunes'
  | 'museum'
  | 'comparator'
  | 'anecdotes'
  | 'quiz';

function formatPlayerTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

async function fetchServerLibraryState(): Promise<{
  games: GameRecord[];
  connectionConfig: BatoceraConnectionConfig;
  quizStats?: QuizStats;
} | null> {
  try {
    const res = await fetch(apiUrl('/api/library/state'));
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) return null;
    const data = (await res.json()) as {
      state?: {
        games?: GameRecord[];
        connectionConfig?: BatoceraConnectionConfig;
        quizStats?: QuizStats;
      } | null;
    };
    if (data.state && Array.isArray(data.state.games) && data.state.connectionConfig) {
      return {
        games: data.state.games,
        connectionConfig: data.state.connectionConfig,
        quizStats: data.state.quizStats,
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchBundledArchiveJson(): Promise<ArchiveSnapshot | null> {
  try {
    const res = await fetch('./data/archive.json', {cache: 'no-cache'});
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) return null;
    const data = (await res.json()) as ArchiveSnapshot;
    if (data && Array.isArray(data.games) && data.games.length > 0) {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeConfigForGitHub(
  config: BatoceraConnectionConfig
): Omit<BatoceraConnectionConfig, 'ftpPass'> {
  let safeUrl = config.serverUrl || '';
  if (safeUrl) {
    try {
      const u = new URL(safeUrl);
      if (u.password) u.password = '';
      if (u.username && /^(ftpes|ftps|ftp):$/i.test(u.protocol)) {
        u.username = '';
      }
      safeUrl = u.toString().replace(/\/+$/, '');
    } catch {
      safeUrl = safeUrl.replace(/\/\/[^/@\s]+:[^/@\s]+@/, '//');
    }
  }
  return {
    serverUrl: safeUrl,
    ftpUser: undefined,
    lastSyncedAt: config.lastSyncedAt,
    connectedSystems: config.connectedSystems || [],
    syncMode: config.syncMode,
  };
}

async function pushServerLibraryState(
  games: GameRecord[],
  connectionConfig: BatoceraConnectionConfig,
  quizStats: QuizStats
): Promise<void> {
  try {
    await fetch(apiUrl('/api/library/state'), {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({games, connectionConfig, quizStats}),
    });
  } catch {
    // offline — IndexedDB holds local copy
  }
}

export default function App() {
  const [section, setSection] = useState<ActiveSection>('home');
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [games, setGames] = useState<GameRecord[]>(DEMO_GAMES);
  const [dossiers, setDossiers] = useState<Record<string, HistoricalDossier>>(DEMO_DOSSIERS);
  const [dossierArchive, setDossierArchive] = useState<HistoricalDossier[]>(
    Object.values(DEMO_DOSSIERS)
  );
  const [exhibitions, setExhibitions] = useState<CuratedExhibition[]>(DEMO_EXHIBITIONS);
  const [cachedAnecdotes, setCachedAnecdotes] = useState<AnecdoteEntry[]>([]);
  const [comparisons, setComparisons] = useState<HistoricalComparison[]>([]);
  const [comparisonCount, setComparisonCount] = useState(0);
  const [connectionConfig, setConnectionConfig] = useState<BatoceraConnectionConfig>(
    DEFAULT_CONNECTION_CONFIG
  );
  const [quizStats, setQuizStats] = useState<QuizStats>(DEFAULT_QUIZ_STATS);
  const [connectSheetOpen, setConnectSheetOpen] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [compareSeed, setCompareSeed] = useState<{
    gameA: GameRecord;
    gameB?: GameRecord;
    focusAxis?: string;
  } | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const savedScrollYRef = useRef(0);

  const dirPermission = useDirectoryPermissionState();

  // Global RetroTunes Audio State
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playlist, setPlaylist] = useState<ChiptuneTrack[]>([]);
  const [trackIndex, setTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioBuffering, setAudioBuffering] = useState(false);
  const [shuffleMode, setShuffleMode] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);

  const activeTrack = playlist[trackIndex] ?? null;

  useEffect(() => {
    setGlobalBatoceraServerUrl(connectionConfig.serverUrl || '');
  }, [connectionConfig.serverUrl]);

  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      const [
        storedGames,
        storedDossiers,
        storedDossierArchive,
        storedComparisons,
        storedExhibitions,
        storedAnecdotes,
        storedConfig,
        storedStats,
        storedDirHandle,
        lastJsonExportedAt,
        serverState,
        bundledJson,
      ] = await Promise.all([
        loadGamesFromDb(),
        loadAllDossiersFromDb(),
        loadDossierArchiveFromDb(),
        loadAllComparisonsFromDb(),
        loadExhibitionsFromDb(),
        loadCachedAnecdotes(),
        loadMetaValue<BatoceraConnectionConfig>('connection_config', DEFAULT_CONNECTION_CONFIG),
        loadMetaValue<QuizStats>('quiz_stats', DEFAULT_QUIZ_STATS),
        loadDirectoryHandle<DirectoryPickerHandle>(),
        loadMetaValue<string>('last_json_exported_at', ''),
        fetchServerLibraryState(),
        fetchBundledArchiveJson(),
      ]);

      if (cancelled) return;

      if (storedDirHandle) {
        await setGlobalBatoceraDirectoryHandle(storedDirHandle);
      }

      const idbHasRealSync =
        storedGames.length > 0 &&
        (storedConfig.syncMode !== 'demo' || storedGames.some((g) => g.source !== 'demo'));
      const serverHasRealSync = Boolean(
        serverState &&
          serverState.games.length > 0 &&
          (serverState.connectionConfig.syncMode !== 'demo' ||
            serverState.games.some((g) => g.source !== 'demo'))
      );

      const dossierKey = (d: HistoricalDossier) =>
        d.dossierId || `${d.gameId}::${d.generatedAt || ''}`;
      const mergeDossierLists = (...lists: HistoricalDossier[][]) => {
        const seen = new Set<string>();
        const out: HistoricalDossier[] = [];
        for (const list of lists) {
          for (const item of list) {
            if (!item || !item.gameId) continue;
            const k = dossierKey(item);
            if (seen.has(k)) continue;
            seen.add(k);
            out.push(item);
          }
        }
        return out.sort((a, b) => (b.generatedAt || '').localeCompare(a.generatedAt || ''));
      };
      const mergeExhibitionsList = (base: CuratedExhibition[], extra: CuratedExhibition[]) => {
        const seen = new Set<string>();
        const out: CuratedExhibition[] = [];
        for (const ex of [...extra, ...base]) {
          if (!ex || !ex.title) continue;
          const k = `${ex.id}::${ex.title.toLowerCase()}`;
          if (seen.has(k)) continue;
          seen.add(k);
          out.push(ex);
        }
        return out;
      };
      const mergeAnecdotesList = (base: AnecdoteEntry[], extra: AnecdoteEntry[]) => {
        const seen = new Set<string>();
        const out: AnecdoteEntry[] = [];
        for (const a of [...extra, ...base]) {
          if (!a || !a.title) continue;
          const k = `${a.gameId}::${a.title.toLowerCase()}`;
          if (seen.has(k)) continue;
          seen.add(k);
          out.push(a);
        }
        return out;
      };
      const pairKeyOf = (c: HistoricalComparison) => [c.gameAId, c.gameBId].sort().join('__');
      const mergeComparisonsList = (base: HistoricalComparison[], extra: HistoricalComparison[]) => {
        const map = new Map<string, HistoricalComparison>();
        for (const c of [...base, ...extra]) {
          if (!c || !c.gameAId || !c.gameBId) continue;
          map.set(pairKeyOf(c), c);
        }
        return Array.from(map.values()).sort((a, b) =>
          (b.createdAt || '').localeCompare(a.createdAt || '')
        );
      };

      let chosenGames = storedGames;
      let chosenDossiers: Record<string, HistoricalDossier> = {...DEMO_DOSSIERS, ...storedDossiers};
      let chosenDossierArchive = mergeDossierLists(
        storedDossierArchive,
        Object.values(storedDossiers),
        Object.values(DEMO_DOSSIERS)
      );
      let chosenExhibitions = storedExhibitions.length > 0 ? storedExhibitions : DEMO_EXHIBITIONS;
      let chosenAnecdotes = storedAnecdotes;
      let chosenComparisons = storedComparisons;
      let chosenConfig = storedConfig;
      let chosenStats = storedStats;
      let chosenComparisonCount = storedComparisons.length;

      const bundledIsNewer = Boolean(
        bundledJson &&
          bundledJson.games.length > 0 &&
          (!idbHasRealSync ||
            (bundledJson.exportedAt &&
              (!lastJsonExportedAt || bundledJson.exportedAt > lastJsonExportedAt)))
      );

      if (bundledIsNewer && bundledJson && !serverHasRealSync) {
        chosenGames = cleanAndDeduplicateGames(bundledJson.games);
        chosenDossiers = {...DEMO_DOSSIERS, ...(bundledJson.dossiers || {}), ...storedDossiers};
        chosenDossierArchive = mergeDossierLists(
          storedDossierArchive,
          Array.isArray(bundledJson.dossierArchive) ? bundledJson.dossierArchive : [],
          Object.values(bundledJson.dossiers || {}),
          Object.values(storedDossiers),
          Object.values(DEMO_DOSSIERS)
        );
        if (Array.isArray(bundledJson.exhibitions) && bundledJson.exhibitions.length > 0) {
          chosenExhibitions = mergeExhibitionsList(chosenExhibitions, bundledJson.exhibitions);
        }
        if (Array.isArray(bundledJson.anecdotes) && bundledJson.anecdotes.length > 0) {
          chosenAnecdotes = mergeAnecdotesList(chosenAnecdotes, bundledJson.anecdotes);
        }
        if (bundledJson.quizStats) {
          chosenStats = bundledJson.quizStats;
        }
        chosenConfig = {
          serverUrl: bundledJson.connectionConfig?.serverUrl || storedConfig.serverUrl || '',
          ftpUser: storedConfig.ftpUser,
          ftpPass: storedConfig.ftpPass,
          lastSyncedAt:
            bundledJson.connectionConfig?.lastSyncedAt || bundledJson.exportedAt || undefined,
          connectedSystems: bundledJson.connectionConfig?.connectedSystems || [],
          syncMode: bundledJson.connectionConfig?.syncMode || 'xml',
        };
        const bundledComparisons = Array.isArray(bundledJson.comparisons)
          ? bundledJson.comparisons
          : [];
        chosenComparisons = mergeComparisonsList(storedComparisons, bundledComparisons);
        chosenComparisonCount = chosenComparisons.length;

        await Promise.all([
          saveGamesToDb(chosenGames),
          saveAllDossiersToDb(chosenDossiers),
          saveDossierArchiveToDb(chosenDossierArchive),
          saveAllComparisonsToDb(chosenComparisons),
          saveExhibitionsToDb(chosenExhibitions),
          saveCachedAnecdotes(chosenAnecdotes),
          saveMetaValue('connection_config', chosenConfig),
          saveMetaValue('quiz_stats', chosenStats),
          bundledJson.exportedAt
            ? saveMetaValue('last_json_exported_at', bundledJson.exportedAt)
            : Promise.resolve(),
        ]);
      } else if (!idbHasRealSync && serverHasRealSync && serverState) {
        chosenGames = cleanAndDeduplicateGames(serverState.games);
        chosenConfig = serverState.connectionConfig;
        if (serverState.quizStats) chosenStats = serverState.quizStats;
        void saveGamesToDb(chosenGames);
        void saveMetaValue('connection_config', chosenConfig);
      } else if (idbHasRealSync && !serverHasRealSync) {
        chosenGames = cleanAndDeduplicateGames(storedGames);
        if (chosenGames.length !== storedGames.length) {
          void saveGamesToDb(chosenGames);
        }
        void pushServerLibraryState(chosenGames, storedConfig, storedStats);
      } else if (chosenGames.length === 0) {
        chosenGames = DEMO_GAMES;
        await saveGamesToDb(DEMO_GAMES);
        for (const d of Object.values(DEMO_DOSSIERS)) {
          await saveDossierToDb(d);
        }
        await saveDossierArchiveToDb(chosenDossierArchive);
        await saveExhibitionsToDb(DEMO_EXHIBITIONS);
      } else {
        const cleaned = cleanAndDeduplicateGames(chosenGames);
        if (cleaned.length !== chosenGames.length) {
          chosenGames = cleaned;
          void saveGamesToDb(chosenGames);
          if (idbHasRealSync) {
            void pushServerLibraryState(chosenGames, chosenConfig, chosenStats);
          }
        }
      }

      setGames(chosenGames);
      setDossiers(chosenDossiers);
      setDossierArchive(chosenDossierArchive);
      setExhibitions(chosenExhibitions);
      setCachedAnecdotes(chosenAnecdotes);
      setComparisons(chosenComparisons);
      setComparisonCount(chosenComparisonCount);
      setConnectionConfig(chosenConfig);
      setGlobalBatoceraServerUrl(chosenConfig.serverUrl || '');
      setQuizStats(chosenStats);
      setHydrated(true);
    }
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep audio element synced when tracks auto-advance
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!activeTrack) {
      audio.pause();
      audio.removeAttribute('src');
      setAudioBuffering(false);
      return;
    }
    const targetUrl = apiUrl(activeTrack.streamUrl);
    if (!audio.src || (audio.src !== targetUrl && !audio.src.endsWith(activeTrack.streamUrl))) {
      setAudioError(null);
      setAudioBuffering(true);
      audio.src = targetUrl;
      audio.load();
    }
    if (isPlaying) {
      void audio.play().catch(() => {
        setIsPlaying(false);
        setAudioBuffering(false);
        setAudioError('Appuyez sur Lecture pour démarrer le son.');
      });
    } else {
      audio.pause();
    }
  }, [activeTrack, isPlaying]);

  const startTrackInGesture = (track: ChiptuneTrack) => {
    const audio = audioRef.current;
    if (!audio) return;
    setAudioError(null);
    setAudioBuffering(true);
    audio.src = apiUrl(track.streamUrl);
    audio.load();
    void audio.play().catch(() => {
      // useEffect / user tap retry handles recovery cleanly
    });
  };

  const handlePlayTrackList = useCallback((tracks: ChiptuneTrack[], startIndex: number) => {
    if (tracks.length === 0) return;
    const safeIdx = Math.max(0, Math.min(startIndex, tracks.length - 1));
    setPlaylist(tracks);
    setTrackIndex(safeIdx);
    setAudioCurrentTime(0);
    setAudioDuration(0);
    setIsPlaying(true);
    startTrackInGesture(tracks[safeIdx]);
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (!activeTrack) return;
    const next = !isPlaying;
    setIsPlaying(next);
    const audio = audioRef.current;
    if (audio) {
      if (next) {
        if (!audio.src) {
          audio.src = apiUrl(activeTrack.streamUrl);
          audio.load();
        }
        void audio.play().catch(() => {
          setIsPlaying(false);
          setAudioError('Impossible de démarrer le flux audio.');
        });
      } else {
        audio.pause();
      }
    }
  }, [activeTrack, isPlaying]);

  const handleNextTrack = useCallback(() => {
    if (playlist.length === 0) return;
    setAudioCurrentTime(0);
    let nextIdx: number;
    if (shuffleMode && playlist.length > 1) {
      nextIdx = Math.floor(Math.random() * playlist.length);
      if (nextIdx === trackIndex) nextIdx = (trackIndex + 1) % playlist.length;
    } else {
      nextIdx = (trackIndex + 1) % playlist.length;
    }
    setTrackIndex(nextIdx);
    setIsPlaying(true);
    startTrackInGesture(playlist[nextIdx]);
  }, [playlist, shuffleMode, trackIndex]);

  const handlePrevTrack = useCallback(() => {
    if (playlist.length === 0) return;
    if (audioCurrentTime > 3 && audioRef.current) {
      audioRef.current.currentTime = 0;
      setAudioCurrentTime(0);
      return;
    }
    const prevIdx = (trackIndex - 1 + playlist.length) % playlist.length;
    setTrackIndex(prevIdx);
    setIsPlaying(true);
    startTrackInGesture(playlist[prevIdx]);
  }, [playlist, trackIndex, audioCurrentTime]);

  const handleClosePlayer = useCallback(() => {
    setIsPlaying(false);
    setAudioBuffering(false);
    setPlaylist([]);
    setTrackIndex(0);
    setAudioCurrentTime(0);
    setAudioDuration(0);
    setAudioError(null);
  }, []);

  const totalAnecdoteCount = useMemo(() => {
    const dossierAnecdotes = Object.values(dossiers).reduce(
      (sum, d) => sum + d.anecdotes.length,
      0
    );
    return dossierAnecdotes + cachedAnecdotes.length;
  }, [dossiers, cachedAnecdotes]);

  const selectedGame = selectedGameId ? games.find((g) => g.id === selectedGameId) : undefined;

  const handleSelectGame = (game: GameRecord) => {
    if (!selectedGameId) {
      savedScrollYRef.current = window.scrollY;
    }
    setSelectedGameId(game.id);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const handleBackFromGame = () => {
    setSelectedGameId(null);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.scrollTo({
          top: savedScrollYRef.current,
          behavior: 'instant' as ScrollBehavior,
        });
      });
    });
  };

  const handleNavigate = (next: ActiveSection) => {
    savedScrollYRef.current = 0;
    setSelectedGameId(null);
    setSection(next);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const handleGamesSynced = async (
    incoming: GameRecord[],
    nextConfig: BatoceraConnectionConfig,
    mergeWithExisting: boolean
  ) => {
    let finalGames = incoming;
    if (mergeWithExisting) {
      const byId = new Map<string, GameRecord>();
      for (const g of games) byId.set(g.id, g);
      for (const g of incoming) byId.set(g.id, g);
      finalGames = Array.from(byId.values());
    }
    finalGames = cleanAndDeduplicateGames(finalGames);
    setGames(finalGames);
    setConnectionConfig(nextConfig);
    setGlobalBatoceraServerUrl(nextConfig.serverUrl || '');
    setSelectedGameId(null);
    setSyncNotice(
      `${finalGames.length} fiches XML nettoyées et sauvegardées (${nextConfig.connectedSystems.length || 1} système(s)).`
    );
    await Promise.all([
      saveGamesToDb(finalGames),
      saveMetaValue('connection_config', nextConfig),
      pushServerLibraryState(finalGames, nextConfig, quizStats),
    ]);
  };

  const handleUpdateServerUrlOnly = async (
    nextServerUrl: string,
    ftpUser?: string,
    ftpPass?: string
  ) => {
    const clean = nextServerUrl.trim().replace(/\/+$/, '');
    const updated: BatoceraConnectionConfig = {
      ...connectionConfig,
      serverUrl: clean,
      ftpUser: ftpUser !== undefined ? ftpUser.trim() : connectionConfig.ftpUser,
      ftpPass: ftpPass !== undefined ? ftpPass : connectionConfig.ftpPass,
    };
    setConnectionConfig(updated);
    setGlobalBatoceraServerUrl(clean);
    await Promise.all([
      saveMetaValue('connection_config', updated),
      fetch(apiUrl('/api/library/config'), {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          serverUrl: clean,
          ftpUser: updated.ftpUser,
          ftpPass: updated.ftpPass,
        }),
      }).catch(() => undefined),
    ]);
  };

  const handleRestoreDemo = async () => {
    setGames(DEMO_GAMES);
    setDossiers(DEMO_DOSSIERS);
    setExhibitions(DEMO_EXHIBITIONS);
    setCachedAnecdotes([]);
    setConnectionConfig(DEFAULT_CONNECTION_CONFIG);
    setGlobalBatoceraServerUrl('');
    setSelectedGameId(null);
    await Promise.all([
      saveGamesToDb(DEMO_GAMES),
      saveExhibitionsToDb(DEMO_EXHIBITIONS),
      saveCachedAnecdotes([]),
      saveMetaValue('connection_config', DEFAULT_CONNECTION_CONFIG),
      pushServerLibraryState(DEMO_GAMES, DEFAULT_CONNECTION_CONFIG, quizStats),
    ]);
  };

  const handleUpdateGame = async (updated: GameRecord) => {
    const nextGames = games.map((g) => (g.id === updated.id ? updated : g));
    setGames(nextGames);
    await upsertGameInDb(updated);
    void pushServerLibraryState(nextGames, connectionConfig, quizStats);
  };

  const handleDossierLoaded = async (dossier: HistoricalDossier) => {
    const stamped: HistoricalDossier = {
      ...dossier,
      dossierId: dossier.dossierId || `dossier-${dossier.gameId}-${Date.now()}`,
      generatedAt: dossier.generatedAt || new Date().toISOString(),
    };
    setDossiers((prev) => ({...prev, [stamped.gameId]: stamped}));
    const nextArchive = [
      stamped,
      ...dossierArchive.filter((d) => (d.dossierId || `${d.gameId}::${d.generatedAt}`) !== stamped.dossierId),
    ];
    setDossierArchive(nextArchive);
    await Promise.all([saveDossierToDb(stamped), saveDossierArchiveToDb(nextArchive)]);
  };

  const handleDeleteDossier = async (target: HistoricalDossier) => {
    const targetKey = target.dossierId || `${target.gameId}::${target.generatedAt}`;
    const nextArchive = dossierArchive.filter(
      (d) => (d.dossierId || `${d.gameId}::${d.generatedAt}`) !== targetKey
    );
    setDossierArchive(nextArchive);

    const remainingForGame = nextArchive.filter((d) => d.gameId === target.gameId);
    const nextDossiers = {...dossiers};
    if (remainingForGame.length > 0) {
      nextDossiers[target.gameId] = remainingForGame[0];
      await saveDossierToDb(remainingForGame[0]);
    } else {
      delete nextDossiers[target.gameId];
      await deleteDossierFromDb(target.gameId);
    }
    setDossiers(nextDossiers);
    await saveDossierArchiveToDb(nextArchive);
  };

  const handleExhibitionsUpdated = async (next: CuratedExhibition[]) => {
    setExhibitions(next);
    await saveExhibitionsToDb(next);
  };

  const handleDeleteExhibition = async (id: string) => {
    const next = exhibitions.filter((e) => e.id !== id);
    setExhibitions(next);
    await saveExhibitionsToDb(next);
  };

  const handleAnecdotesAdded = async (next: AnecdoteEntry[]) => {
    setCachedAnecdotes(next);
    await saveCachedAnecdotes(next);
  };

  const handleDeleteAnecdote = async (id: string) => {
    const next = cachedAnecdotes.filter((a) => a.id !== id);
    setCachedAnecdotes(next);
    await saveCachedAnecdotes(next);
  };

  const handleCompareWith = (gameA: GameRecord, gameB?: GameRecord, focusAxis?: string) => {
    setCompareSeed({gameA, gameB, focusAxis});
    setSelectedGameId(null);
    setSection('comparator');
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const getCachedComparison = useCallback((aId: string, bId: string) => {
    return loadComparisonFromDb(aId, bId);
  }, []);

  const handleSaveComparison = useCallback(async (comparison: HistoricalComparison) => {
    const stamped: HistoricalComparison = {
      ...comparison,
      createdAt: comparison.createdAt || new Date().toISOString(),
    };
    await saveComparisonToDb(stamped);
    const all = await loadAllComparisonsFromDb();
    all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    setComparisons(all);
    setComparisonCount(all.length);
  }, []);

  const handleDeleteComparison = useCallback(async (gameAId: string, gameBId: string) => {
    await deleteComparisonFromDb(gameAId, gameBId);
    const all = await loadAllComparisonsFromDb();
    all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    setComparisons(all);
    setComparisonCount(all.length);
  }, []);

  const handleBuildArchiveSnapshot = useCallback(async (): Promise<ArchiveSnapshot> => {
    const allComparisons = await loadAllComparisonsFromDb();
    return {
      format: 'batocera-archive-json',
      version: 1,
      exportedAt: new Date().toISOString(),
      games: cleanAndDeduplicateGames(games),
      dossiers,
      dossierArchive,
      comparisons: allComparisons,
      exhibitions,
      anecdotes: cachedAnecdotes,
      quizStats,
      connectionConfig: sanitizeConfigForGitHub(connectionConfig),
    };
  }, [games, dossiers, dossierArchive, exhibitions, cachedAnecdotes, quizStats, connectionConfig]);

  const handleImportArchiveSnapshot = useCallback(
    async (snapshot: ArchiveSnapshot) => {
      const cleanedGames = cleanAndDeduplicateGames(snapshot.games || []);
      // Non-destructive merge of all generated history items
      const nextDossiers = {...DEMO_DOSSIERS, ...dossiers, ...(snapshot.dossiers || {})};
      const seenDossiers = new Set<string>();
      const nextDossierArchive: HistoricalDossier[] = [];
      for (const d of [
        ...(Array.isArray(snapshot.dossierArchive) ? snapshot.dossierArchive : []),
        ...Object.values(snapshot.dossiers || {}),
        ...dossierArchive,
        ...Object.values(dossiers),
      ]) {
        if (!d || !d.gameId) continue;
        const k = d.dossierId || `${d.gameId}::${d.generatedAt || ''}`;
        if (seenDossiers.has(k)) continue;
        seenDossiers.add(k);
        nextDossierArchive.push(d);
      }
      nextDossierArchive.sort((a, b) => (b.generatedAt || '').localeCompare(a.generatedAt || ''));

      const existingComparisons = await loadAllComparisonsFromDb();
      const compMap = new Map<string, HistoricalComparison>();
      for (const c of [
        ...existingComparisons,
        ...(Array.isArray(snapshot.comparisons) ? snapshot.comparisons : []),
      ]) {
        if (!c || !c.gameAId || !c.gameBId) continue;
        compMap.set([c.gameAId, c.gameBId].sort().join('__'), c);
      }
      const nextComparisons = Array.from(compMap.values()).sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );

      const seenEx = new Set<string>();
      const nextExhibitions: CuratedExhibition[] = [];
      for (const ex of [
        ...(Array.isArray(snapshot.exhibitions) ? snapshot.exhibitions : []),
        ...exhibitions,
      ]) {
        if (!ex || !ex.title) continue;
        const k = `${ex.id}::${ex.title.toLowerCase()}`;
        if (seenEx.has(k)) continue;
        seenEx.add(k);
        nextExhibitions.push(ex);
      }

      const seenAn = new Set<string>();
      const nextAnecdotes: AnecdoteEntry[] = [];
      for (const a of [
        ...(Array.isArray(snapshot.anecdotes) ? snapshot.anecdotes : []),
        ...cachedAnecdotes,
      ]) {
        if (!a || !a.title) continue;
        const k = `${a.gameId}::${a.title.toLowerCase()}`;
        if (seenAn.has(k)) continue;
        seenAn.add(k);
        nextAnecdotes.push(a);
      }

      const nextStats = snapshot.quizStats || quizStats;
      const nextConfig: BatoceraConnectionConfig = {
        serverUrl: snapshot.connectionConfig?.serverUrl || connectionConfig.serverUrl || '',
        ftpUser: connectionConfig.ftpUser,
        ftpPass: connectionConfig.ftpPass,
        lastSyncedAt:
          snapshot.connectionConfig?.lastSyncedAt ||
          snapshot.exportedAt ||
          new Date().toISOString(),
        connectedSystems:
          snapshot.connectionConfig?.connectedSystems ||
          Array.from(new Set(cleanedGames.map((g) => g.system))),
        syncMode: snapshot.connectionConfig?.syncMode || 'xml',
      };

      setGames(cleanedGames);
      setDossiers(nextDossiers);
      setDossierArchive(nextDossierArchive);
      setExhibitions(nextExhibitions);
      setCachedAnecdotes(nextAnecdotes);
      setComparisons(nextComparisons);
      setComparisonCount(nextComparisons.length);
      setQuizStats(nextStats);
      setConnectionConfig(nextConfig);
      setGlobalBatoceraServerUrl(nextConfig.serverUrl || '');
      setSelectedGameId(null);

      await Promise.all([
        saveGamesToDb(cleanedGames),
        saveAllDossiersToDb(nextDossiers),
        saveDossierArchiveToDb(nextDossierArchive),
        saveAllComparisonsToDb(nextComparisons),
        saveExhibitionsToDb(nextExhibitions),
        saveCachedAnecdotes(nextAnecdotes),
        saveMetaValue('connection_config', nextConfig),
        saveMetaValue('quiz_stats', nextStats),
        snapshot.exportedAt
          ? saveMetaValue('last_json_exported_at', snapshot.exportedAt)
          : Promise.resolve(),
        pushServerLibraryState(cleanedGames, nextConfig, nextStats),
      ]);
    },
    [dossiers, dossierArchive, exhibitions, cachedAnecdotes, quizStats, connectionConfig]
  );

  const handleRecordQuizAnswer = async (question: QuizQuestion, isCorrect: boolean) => {
    const nextStreak = isCorrect ? quizStats.currentStreak + 1 : 0;
    const nextMastered =
      isCorrect && !quizStats.masteredGameIds.includes(question.gameId)
        ? [...quizStats.masteredGameIds, question.gameId]
        : quizStats.masteredGameIds;

    const nextStats: QuizStats = {
      totalAnswered: quizStats.totalAnswered + 1,
      totalCorrect: quizStats.totalCorrect + (isCorrect ? 1 : 0),
      currentStreak: nextStreak,
      bestStreak: Math.max(quizStats.bestStreak, nextStreak),
      masteredGameIds: nextMastered,
    };
    setQuizStats(nextStats);
    await saveMetaValue('quiz_stats', nextStats);
  };

  const navItems: Array<{id: ActiveSection; label: string; color: string}> = [
    {id: 'home', label: 'Accueil', color: 'text-[#5EA2F8] border-[#5EA2F8]'},
    {id: 'library', label: 'Vidéothèque', color: 'text-[#38BDF8] border-[#38BDF8]'},
    {id: 'retrotunes', label: 'RetroTunes', color: 'text-[#34D399] border-[#34D399]'},
    {id: 'museum', label: 'Histoire', color: 'text-[#FBBF24] border-[#FBBF24]'},
    {id: 'comparator', label: 'Parallèles', color: 'text-[#A78BFA] border-[#A78BFA]'},
    {id: 'anecdotes', label: 'Anecdotes', color: 'text-[#FB7185] border-[#FB7185]'},
    {id: 'quiz', label: 'Quiz', color: 'text-[#22D3EE] border-[#22D3EE]'},
  ];

  const showDirPromptBanner =
    hydrated &&
    dirPermission === 'prompt' &&
    (!connectionConfig.serverUrl || isPrivateLanUrl(connectionConfig.serverUrl));

  return (
    <div
      className={`min-h-screen bg-[#070B14] text-[#EEF2FA] ${
        activeTrack ? 'pb-36 md:pb-24' : 'pb-16 md:pb-6'
      }`}
    >
      {/* Hidden Global Audio Streamer */}
      <audio
        ref={audioRef}
        preload="auto"
        onWaiting={() => setAudioBuffering(true)}
        onCanPlay={() => setAudioBuffering(false)}
        onPlaying={() => setAudioBuffering(false)}
        onTimeUpdate={() => {
          if (audioRef.current) setAudioCurrentTime(audioRef.current.currentTime);
        }}
        onLoadedMetadata={() => {
          if (audioRef.current) setAudioDuration(audioRef.current.duration);
        }}
        onEnded={handleNextTrack}
        onError={() => {
          setAudioBuffering(false);
          setIsPlaying(false);
          setAudioError('Piste indisponible.');
        }}
      />

      {/* Compact Midnight Blue 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-12 border-b border-[#5EA2F8]/20 bg-[#070B14]/94 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-3 sm:px-5">
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="font-editorial text-base sm:text-lg font-medium tracking-tight text-[#EEF2FA] whitespace-nowrap shrink-0 hover:text-[#5EA2F8] transition-colors"
          >
            Batocera Archive
          </button>

          <nav className="hidden md:flex items-center gap-4 lg:gap-5 text-xs font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                  section === item.id && !selectedGame
                    ? `${item.color} border-b-2`
                    : 'text-[#94A3C4] hover:text-[#EEF2FA]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setConnectSheetOpen(true)}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-[#94A3C4]/20 bg-[#0E1628] px-3 text-xs font-medium text-[#EEF2FA] transition-colors hover:border-[#5EA2F8]/60 whitespace-nowrap shrink-0"
            >
              <Settings className="h-3.5 w-3.5 text-[#5EA2F8]" />
              <span>Paramètres</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl px-3 sm:px-5 pt-3 sm:pt-4">
        {showDirPromptBanner && (
          <button
            type="button"
            onClick={() => void requestGlobalDirectoryPermission()}
            className="mb-3 flex w-full items-center justify-between gap-3 rounded-xl border border-[#5EA2F8]/55 bg-[#15213B] px-3.5 py-2.5 text-left text-xs text-[#EEF2FA] hover:border-[#5EA2F8]"
          >
            <span className="flex items-center gap-2 min-w-0">
              <FolderOpen className="h-4 w-4 text-[#5EA2F8] shrink-0" />
              <span className="truncate">
                Dossier Batocera mémorisé · Touchez pour réafficher vos jaquettes & vidéos
              </span>
            </span>
            <span className="font-semibold text-[#5EA2F8] shrink-0">Activer</span>
          </button>
        )}

        {syncNotice && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-[#5EA2F8]/40 bg-[#0E1628] px-3.5 py-2 text-xs text-[#EEF2FA]">
            <span>{syncNotice}</span>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              className="text-[#5EA2F8] hover:underline shrink-0"
            >
              OK
            </button>
          </div>
        )}

        {!hydrated ? (
          <div className="py-16 text-center text-xs text-[#94A3C4]">
            Ouverture de l’archive locale…
          </div>
        ) : (
          <>
            {selectedGame && (
              <GameDetailView
                game={selectedGame}
                allGames={games}
                cachedDossier={dossiers[selectedGame.id]}
                archivedDossiers={dossierArchive.filter((d) => d.gameId === selectedGame.id)}
                connectionConfig={connectionConfig}
                activeTrack={activeTrack}
                isPlayingAudio={isPlaying}
                onPlayTrackList={handlePlayTrackList}
                onToggleAudioPlay={handleTogglePlay}
                onOpenSettings={() => setConnectSheetOpen(true)}
                onBack={handleBackFromGame}
                onSelectGame={handleSelectGame}
                onUpdateGame={handleUpdateGame}
                onDossierLoaded={handleDossierLoaded}
                onDeleteDossier={handleDeleteDossier}
                onCompareWith={handleCompareWith}
              />
            )}

            <div className={selectedGame ? 'hidden' : 'block'}>
              {section === 'home' ? (
                <HomeHubView
                  games={games}
                  dossiers={dossiers}
                  exhibitionCount={exhibitions.length}
                  anecdoteCount={totalAnecdoteCount}
                  quizStats={quizStats}
                  connectionConfig={connectionConfig}
                  onNavigate={handleNavigate}
                  onSelectGame={handleSelectGame}
                />
              ) : section === 'library' ? (
                <VideoLibraryView games={games} onSelectGame={handleSelectGame} />
              ) : section === 'retrotunes' ? (
                <RetroTunesView
                  games={games}
                  activeTrack={activeTrack}
                  isPlaying={isPlaying}
                  audioBuffering={audioBuffering}
                  shuffleMode={shuffleMode}
                  onToggleShuffle={() => setShuffleMode((s) => !s)}
                  onPlayTrackList={handlePlayTrackList}
                  onTogglePlay={handleTogglePlay}
                />
              ) : section === 'museum' ? (
                <HistoryMuseumView
                  games={games}
                  exhibitions={exhibitions}
                  onSelectGame={handleSelectGame}
                  onComparePair={(a, b, axis) => handleCompareWith(a, b, axis)}
                  onExhibitionsUpdated={handleExhibitionsUpdated}
                  onDeleteExhibition={handleDeleteExhibition}
                />
              ) : section === 'comparator' ? (
                <ComparatorView
                  games={games}
                  initialPair={compareSeed}
                  archivedComparisons={comparisons}
                  getCachedComparison={getCachedComparison}
                  onSaveComparison={handleSaveComparison}
                  onDeleteComparison={handleDeleteComparison}
                  onSelectGame={handleSelectGame}
                />
              ) : section === 'anecdotes' ? (
                <AnecdotesView
                  games={games}
                  dossiers={dossiers}
                  cachedAnecdotes={cachedAnecdotes}
                  onAnecdotesAdded={handleAnecdotesAdded}
                  onDeleteAnecdote={handleDeleteAnecdote}
                  onSelectGame={handleSelectGame}
                />
              ) : (
                <QuizView
                  games={games}
                  starterQuestions={DEMO_QUIZ}
                  stats={quizStats}
                  onRecordAnswer={handleRecordQuizAnswer}
                  onSelectGame={handleSelectGame}
                />
              )}
            </div>
          </>
        )}
      </main>

      {/* Persistent Compact RetroTunes Mini-Player */}
      {activeTrack && (
        <div className="fixed bottom-[53px] md:bottom-4 left-0 right-0 md:left-auto md:right-5 md:w-[370px] z-35 border-t md:border border-[#5EA2F8]/35 bg-[#0E1628]/96 backdrop-blur-md md:rounded-xl px-3 py-2 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleNavigate('retrotunes')}
              className="min-w-0 flex-1 text-left"
            >
              <div className="text-xs font-semibold text-[#EEF2FA] truncate">
                {activeTrack.title}
              </div>
              <div className="text-[10px] text-[#5EA2F8] truncate">
                {audioError ||
                  (audioBuffering
                    ? `Synthèse chiptune… (${activeTrack.albumTitle})`
                    : activeTrack.albumTitle)}
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handlePrevTrack}
                aria-label="Piste précédente"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3C4] hover:text-[#EEF2FA]"
              >
                <SkipBack className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={isPlaying ? 'Pause' : 'Lecture'}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#5EA2F8] text-[#060B16]"
              >
                {audioBuffering ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
              </button>
              <button
                type="button"
                onClick={handleNextTrack}
                aria-label="Piste suivante"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3C4] hover:text-[#EEF2FA]"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleClosePlayer}
                aria-label="Fermer le lecteur"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3C4] hover:text-[#EEF2FA]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-1 flex items-center gap-2">
            <span className="font-mono-tabular text-[10px] text-[#94A3C4] w-7">
              {formatPlayerTime(audioCurrentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={audioDuration || activeTrack.durationSeconds || 100}
              value={Math.min(
                audioCurrentTime,
                audioDuration || activeTrack.durationSeconds || 100
              )}
              onChange={(e) => {
                const nextSec = Number(e.target.value);
                setAudioCurrentTime(nextSec);
                if (audioRef.current) audioRef.current.currentTime = nextSec;
              }}
              aria-label="Position de lecture"
              className="h-1 flex-1 accent-[#5EA2F8] cursor-pointer"
            />
            <span className="font-mono-tabular text-[10px] text-[#94A3C4] w-7 text-right">
              {formatPlayerTime(audioDuration || activeTrack.durationSeconds || 0)}
            </span>
          </div>
        </div>
      )}

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Navigation principale mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[#94A3C4]/15 bg-[#070B14]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-13 items-center">
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              section === 'home' && !selectedGame ? 'text-[#5EA2F8]' : 'text-[#94A3C4]'
            }`}
          >
            <Home className="h-4 w-4" />
            <span>Accueil</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('library')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              section === 'library' && !selectedGame ? 'text-[#38BDF8]' : 'text-[#94A3C4]'
            }`}
          >
            <Film className="h-4 w-4" />
            <span>Vidéothèque</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('retrotunes')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              section === 'retrotunes' && !selectedGame ? 'text-[#34D399]' : 'text-[#94A3C4]'
            }`}
          >
            <Headphones className="h-4 w-4" />
            <span>RetroTunes</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('museum')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              section === 'museum' && !selectedGame ? 'text-[#FBBF24]' : 'text-[#94A3C4]'
            }`}
          >
            <Landmark className="h-4 w-4" />
            <span>Histoire</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('quiz')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              section === 'quiz' && !selectedGame ? 'text-[#22D3EE]' : 'text-[#94A3C4]'
            }`}
          >
            <HelpCircle className="h-4 w-4" />
            <span>Quiz</span>
          </button>
        </div>
      </nav>

      <OfflineIndicator />

      <BatoceraConnectSheet
        isOpen={connectSheetOpen}
        onClose={() => setConnectSheetOpen(false)}
        config={connectionConfig}
        currentGameCount={games.length}
        dossierCount={dossierArchive.length || Object.keys(dossiers).length}
        comparisonCount={comparisonCount}
        anecdoteCount={totalAnecdoteCount}
        sampleMediaUrl={(() => {
          const candidate =
            games.find((g) => g.source !== 'demo' && Boolean(g.image || g.video || g.thumbnail)) ||
            games.find((g) => Boolean(g.image || g.video || g.thumbnail));
          return candidate ? candidate.image || candidate.video || candidate.thumbnail : undefined;
        })()}
        onGamesSynced={handleGamesSynced}
        onUpdateServerUrlOnly={handleUpdateServerUrlOnly}
        onBuildArchiveSnapshot={handleBuildArchiveSnapshot}
        onImportArchiveSnapshot={handleImportArchiveSnapshot}
        onRestoreDemo={handleRestoreDemo}
        onSyncCompleted={() => handleNavigate('library')}
      />
    </div>
  );
}
