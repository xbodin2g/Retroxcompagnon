import React, {useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CornerLeftUp,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  Folder,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Server,
  Square,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import {setGlobalBatoceraDirectoryHandle} from '../hooks/useResolvedMediaUrl';
import {apiUrl, getApiBaseUrl, setApiBaseUrl} from '../lib/apiClient';
import {
  canUseNativeDirectoryPicker,
  isPrivateLanUrl,
  parseXmlOnlyFromFileList,
  parseXmlStringToGames,
  scanDirectoryHandleForXmlOnly,
  type MediaLinkCounts,
  type ParsedXmlSystem,
  type XmlScanProgress,
} from '../lib/localDirectoryParser';
import {loadMetaValue, saveDirectoryHandle, saveMetaValue} from '../lib/offlineDb';
import type {ArchiveSnapshot, BatoceraConnectionConfig, GameRecord} from '../types';
import {PWAInstallButton} from './PWAInstallButton';

interface BatoceraConnectSheetProps {
  isOpen: boolean;
  onClose: () => void;
  config: BatoceraConnectionConfig;
  currentGameCount: number;
  dossierCount: number;
  comparisonCount: number;
  anecdoteCount: number;
  sampleMediaUrl?: string;
  onGamesSynced: (
    games: GameRecord[],
    nextConfig: BatoceraConnectionConfig,
    mergeWithExisting: boolean
  ) => Promise<void>;
  onUpdateServerUrlOnly: (
    serverUrl: string,
    ftpUser?: string,
    ftpPass?: string
  ) => Promise<void>;
  onBuildArchiveSnapshot: () => Promise<ArchiveSnapshot>;
  onImportArchiveSnapshot: (snapshot: ArchiveSnapshot) => Promise<void>;
  onRestoreDemo: () => Promise<void>;
  onSyncCompleted?: () => void;
}

interface DetectedSystem {
  name: string;
  fullname: string;
  hasInfoTxt?: boolean;
  hasGamelist?: boolean;
  gameCount: number | null;
}

interface BrowseState {
  currentUrl: string;
  parentUrl: string | null;
  folders: string[];
  hasInfoTxt: boolean;
  hasGamelist: boolean;
  systemName?: string;
}

interface SyncProgressState {
  completed: number;
  total: number;
  currentSystem: string;
  gamesAccumulated: number;
  mediaLinks: MediaLinkCounts;
}

interface FinalImportReport {
  systemsCount: number;
  gamesCount: number;
  mediaLinks: MediaLinkCounts;
  mediaFilesIgnored: number;
  hasServerUrl: boolean;
}

function countLinksInGames(games: GameRecord[]): MediaLinkCounts {
  let images = 0;
  let videos = 0;
  let manuals = 0;
  for (const g of games) {
    if (g.image || g.thumbnail || g.marquee) images += 1;
    if (g.video) videos += 1;
    if (g.manual) manuals += 1;
  }
  return {images, videos, manuals};
}

const REMOTE_URL_REGEX = /^(https?|ftpes|ftps|ftp):\/\//i;
const FTP_URL_REGEX = /^(ftpes|ftps|ftp):\/\//i;

export const BatoceraConnectSheet: React.FC<BatoceraConnectSheetProps> = ({
  isOpen,
  onClose,
  config,
  currentGameCount,
  dossierCount,
  comparisonCount,
  anecdoteCount,
  sampleMediaUrl,
  onGamesSynced,
  onUpdateServerUrlOnly,
  onBuildArchiveSnapshot,
  onImportArchiveSnapshot,
  onRestoreDemo,
  onSyncCompleted,
}) => {
  const [tab, setTab] = useState<'folder' | 'server' | 'xml' | 'json'>('folder');
  const [backendAvailable, setBackendAvailable] = useState<boolean | null>(null);
  const [relayInput, setRelayInput] = useState(getApiBaseUrl());
  const [relayTesting, setRelayTesting] = useState(false);
  const [relayFeedback, setRelayFeedback] = useState<{ok: boolean; text: string} | null>(null);
  const [jsonBusy, setJsonBusy] = useState(false);
  const [jsonUrlInput, setJsonUrlInput] = useState('./data/archive.json');
  const [mergeMode, setMergeMode] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [finalReport, setFinalReport] = useState<FinalImportReport | null>(null);

  // Tab 1: Direct Folder Picker
  const [mediaBaseUrl, setMediaBaseUrl] = useState(
    config.serverUrl && REMOTE_URL_REGEX.test(config.serverUrl) ? config.serverUrl : ''
  );
  const [xmlScanning, setXmlScanning] = useState(false);
  const [waitingBrowserList, setWaitingBrowserList] = useState(false);
  const [iframePickerBlocked, setIframePickerBlocked] = useState(false);
  const [xmlScanProgress, setXmlScanProgress] = useState<XmlScanProgress | null>(null);
  const [parsedLocalSystems, setParsedLocalSystems] = useState<ParsedXmlSystem[]>([]);
  const [selectedLocalCodes, setSelectedLocalCodes] = useState<string[]>([]);

  // Tab 2: Remote HTTP / FTPES / NAS Explorer + Per-System Sync
  const [serverUrl, setServerUrl] = useState(config.serverUrl || '');
  const [ftpUser, setFtpUser] = useState(config.ftpUser || '');
  const [ftpPass, setFtpPass] = useState(config.ftpPass || '');
  const [showFtpCreds, setShowFtpCreds] = useState(
    Boolean(config.ftpUser || (config.serverUrl && FTP_URL_REGEX.test(config.serverUrl)))
  );
  const [probingMedia, setProbingMedia] = useState(false);
  const [probeFeedback, setProbeFeedback] = useState<{ok: boolean; text: string} | null>(null);
  const [recentServers, setRecentServers] = useState<string[]>([]);
  const [browsing, setBrowsing] = useState(false);
  const [browseState, setBrowseState] = useState<BrowseState | null>(null);
  const [manualFoldersInput, setManualFoldersInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<SyncProgressState | null>(null);
  const [detectedMode, setDetectedMode] = useState<
    'es-json' | 'roms-dir' | 'single-dir' | 'xml' | undefined
  >(undefined);
  const [detectedSystems, setDetectedSystems] = useState<DetectedSystem[]>([]);
  const [selectedSystems, setSelectedSystems] = useState<string[]>([]);

  // Tab 3: Direct XML Files
  const [singleSysCode, setSingleSysCode] = useState('snes');
  const [singleSysName, setSingleSysName] = useState('Super Nintendo');

  const abortRef = useRef<AbortController | null>(null);
  const dirInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setServerUrl(config.serverUrl || '');
    setMediaBaseUrl(
      config.serverUrl && REMOTE_URL_REGEX.test(config.serverUrl) ? config.serverUrl : ''
    );
    setFtpUser(config.ftpUser || '');
    setFtpPass(config.ftpPass || '');
    setProbeFeedback(null);
    if (config.ftpUser || (config.serverUrl && FTP_URL_REGEX.test(config.serverUrl))) {
      setShowFtpCreds(true);
    }
    void loadMetaValue<string[]>('recent_servers', []).then((list) => {
      setRecentServers(list);
    });
    setRelayInput(getApiBaseUrl());
    setRelayFeedback(null);
    void fetch(apiUrl('/api/health'))
      .then((res) => {
        const ct = res.headers.get('content-type') || '';
        setBackendAvailable(res.ok && ct.includes('application/json'));
      })
      .catch(() => setBackendAvailable(false));
  }, [isOpen, config.serverUrl, config.ftpUser, config.ftpPass]);

  const handleSaveAndTestRelay = async () => {
    setRelayTesting(true);
    setRelayFeedback(null);
    const cleaned = setApiBaseUrl(relayInput);
    setRelayInput(cleaned);
    try {
      const res = await fetch(apiUrl('/api/health'));
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        setBackendAvailable(true);
        setRelayFeedback({
          ok: true,
          text: cleaned
            ? `Relais Node HTTPS connecté (${cleaned}) — images, vidéos et FTPES actifs !`
            : 'Serveur local Node connecté.',
        });
      } else {
        setBackendAvailable(false);
        setRelayFeedback({
          ok: false,
          text: 'Aucun serveur Node trouvé à cette adresse.',
        });
      }
    } catch {
      setBackendAvailable(false);
      setRelayFeedback({
        ok: false,
        text: 'Connexion impossible. Vérifiez que le tunnel HTTPS (Cloudflare Tunnel / Tailscale Funnel / Caddy) pointe vers le port 3000 de la VM.',
      });
    } finally {
      setRelayTesting(false);
    }
  };

  if (!isOpen) return null;

  const rememberServerUrl = async (url: string) => {
    const clean = url.trim().replace(/\/+$/, '');
    if (!clean || !REMOTE_URL_REGEX.test(clean)) return;
    const next = [clean, ...recentServers.filter((u) => u !== clean)].slice(0, 5);
    setRecentServers(next);
    await saveMetaValue('recent_servers', next);
  };

  const stopOngoingSync = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSyncing(false);
    setXmlScanning(false);
    setWaitingBrowserList(false);
  };

  // --- Tab 1: Fast XML-only Directory Picker ---
  const handlePickDirectoryFast = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setFinalReport(null);
    setIframePickerBlocked(false);

    if (canUseNativeDirectoryPicker()) {
      const controller = new AbortController();
      abortRef.current = controller;
      setXmlScanning(true);
      setXmlScanProgress({
        phase: 'listing',
        scannedFolders: 0,
        totalFolders: 0,
        currentFolder: '',
        currentSystemName: 'Sélection du répertoire…',
        totalGames: 0,
        systemsFound: 0,
        totalFilesSeen: 0,
        mediaFilesIgnored: 0,
        xmlFilesKept: 0,
        mediaLinks: {images: 0, videos: 0, manuals: 0},
      });

      try {
        const {systems, rootHandle} = await scanDirectoryHandleForXmlOnly(
          mediaBaseUrl,
          (prog) => setXmlScanProgress(prog),
          controller.signal
        );
        if (systems.length === 0) {
          setParsedLocalSystems([]);
          setSelectedLocalCodes([]);
          setErrorMessage('Aucun fichier gamelist.xml trouvé dans ce répertoire.');
          return;
        }
        await saveDirectoryHandle(rootHandle);
        await setGlobalBatoceraDirectoryHandle(rootHandle);

        setParsedLocalSystems(systems);
        setSelectedLocalCodes(systems.map((s) => s.code));
        const totalGames = systems.reduce((s, x) => s + x.games.length, 0);
        const totalLinks = systems.reduce(
          (acc, s) => ({
            images: acc.images + s.mediaLinks.images,
            videos: acc.videos + s.mediaLinks.videos,
            manuals: acc.manuals + s.mediaLinks.manuals,
          }),
          {images: 0, videos: 0, manuals: 0}
        );
        setStatusMessage(
          `${systems.length} système(s) · ${totalGames} jeux · ${totalLinks.images} jaquettes, ${totalLinks.videos} vidéos, ${totalLinks.manuals} manuels liés (lecture directe depuis le dossier).`
        );
      } catch (err) {
        const name = (err as Error)?.name;
        if (name === 'SecurityError') {
          setIframePickerBlocked(true);
        } else if (name !== 'AbortError') {
          setErrorMessage('Lecture du répertoire impossible.');
        }
      } finally {
        abortRef.current = null;
        setXmlScanning(false);
        setXmlScanProgress(null);
      }
      return;
    }

    setIframePickerBlocked(true);
  };

  const handleTriggerWebkitDirectory = () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setFinalReport(null);
    setWaitingBrowserList(true);
    dirInputRef.current?.click();
  };

  const handleFallbackDirectoryInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    setWaitingBrowserList(false);
    if (!fileList || fileList.length === 0) return;

    setErrorMessage(null);
    setStatusMessage(null);
    setXmlScanning(true);

    try {
      let lastProg: XmlScanProgress | null = null;
      const systems = await parseXmlOnlyFromFileList(fileList, mediaBaseUrl, (prog) => {
        lastProg = prog;
        setXmlScanProgress(prog);
      });

      if (systems.length === 0) {
        setParsedLocalSystems([]);
        setSelectedLocalCodes([]);
        setErrorMessage('Aucun fichier gamelist.xml détecté dans ce dossier.');
        return;
      }

      setParsedLocalSystems(systems);
      setSelectedLocalCodes(systems.map((s) => s.code));
      const totalGames = systems.reduce((s, x) => s + x.games.length, 0);
      const ignored = (lastProg as XmlScanProgress | null)?.mediaFilesIgnored || 0;
      const totalLinks = systems.reduce(
        (acc, s) => ({
          images: acc.images + s.mediaLinks.images,
          videos: acc.videos + s.mediaLinks.videos,
          manuals: acc.manuals + s.mediaLinks.manuals,
        }),
        {images: 0, videos: 0, manuals: 0}
      );

      setStatusMessage(
        `${systems.length} système(s) · ${totalGames} jeux lus (${ignored.toLocaleString('fr-FR')} fichiers médias/ROMs ignorés) · ${totalLinks.images} jaquettes, ${totalLinks.videos} vidéos, ${totalLinks.manuals} manuels liés.`
      );
    } catch {
      setErrorMessage('Impossible de lire les fichiers XML de ce répertoire.');
    } finally {
      setXmlScanning(false);
    }
  };

  const handleSaveLocalSystems = async () => {
    if (selectedLocalCodes.length === 0) return;
    setSyncing(true);
    setErrorMessage(null);
    try {
      const chosen = parsedLocalSystems.filter((s) => selectedLocalCodes.includes(s.code));
      const chosenGames = chosen.flatMap((s) => s.games);
      const links = countLinksInGames(chosenGames);

      await onGamesSynced(
        chosenGames,
        {
          serverUrl: mediaBaseUrl.trim() || config.serverUrl,
          ftpUser: ftpUser.trim() || config.ftpUser,
          ftpPass: ftpPass || config.ftpPass,
          lastSyncedAt: new Date().toISOString(),
          connectedSystems: selectedLocalCodes,
          syncMode: 'roms-dir',
        },
        mergeMode
      );

      setFinalReport({
        systemsCount: chosen.length,
        gamesCount: chosenGames.length,
        mediaLinks: links,
        mediaFilesIgnored: xmlScanProgress?.mediaFilesIgnored || 0,
        hasServerUrl: REMOTE_URL_REGEX.test(mediaBaseUrl.trim()),
      });
    } catch {
      setErrorMessage('Erreur lors de l’enregistrement local des XML.');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveMediaServerOnly = async (overrideUrl?: string) => {
    const clean = (overrideUrl ?? mediaBaseUrl).trim().replace(/\/+$/, '');
    if (!clean) return;
    setMediaBaseUrl(clean);
    setServerUrl(clean);
    await rememberServerUrl(clean);
    await onUpdateServerUrlOnly(clean, ftpUser.trim(), ftpPass);
    setStatusMessage(`Serveur média configuré : ${clean}`);
    if (finalReport) {
      setFinalReport({...finalReport, hasServerUrl: true});
    }
  };

  const describeNonJsonResponse = (res: Response, actionLabel: string): string => {
    const relay = getApiBaseUrl();
    if (relay) {
      if (res.status === 524) {
        return `Délai dépassé (HTTP 524 — timeout Cloudflare Tunnel) pendant « ${actionLabel} ». Essayez « Parcourir » ou ciblez directement un sous-dossier (/roms).`;
      }
      if (res.status === 502 || res.status === 503 || res.status === 504) {
        return `Le tunnel HTTPS (${relay}) a répondu HTTP ${res.status} pendant « ${actionLabel} ». Vérifiez que « npm run dev » tourne bien sur la VM Freebox.`;
      }
      return `Réponse inattendue (HTTP ${res.status}) du relais Node (${relay}) pendant « ${actionLabel} ». Vérifiez que l'adresse du tunnel pointe vers http://localhost:3000.`;
    }
    return `La fonction « ${actionLabel} » nécessite le serveur Node (absent sur GitHub Pages seul). Configurez un relais HTTPS ci-dessus ou utilisez « JSON GitHub ».`;
  };

  const describeNetworkError = (err: unknown, actionLabel: string): string => {
    const relay = getApiBaseUrl();
    const raw = err instanceof Error ? err.message : String(err || '');
    if (relay) {
      return `Requête « ${actionLabel} » bloquée ou interrompue vers ${relay} (${raw || 'Failed to fetch'}). Causes probables : 1) la VM exécute encore une ancienne version du serveur (mettre à jour + relancer npm run dev), 2) timeout Cloudflare Tunnel (scan trop long), ou 3) blocage réseau/CORS sur le navigateur.`;
    }
    return `Serveur proxy Node injoignable pendant « ${actionLabel} » (${raw || 'erreur réseau'}). Sur GitHub Pages, configurez l'adresse du relais HTTPS ou utilisez « JSON GitHub ».`;
  };

  const handleProbeMedia = async (targetServerUrl: string) => {
    const cleanServer = targetServerUrl.trim().replace(/\/+$/, '');
    const probeTarget = sampleMediaUrl || (cleanServer ? `${cleanServer}/snes/gamelist.xml` : '');
    if (!probeTarget) {
      setProbeFeedback({
        ok: false,
        text: 'Importez au moins un jeu ou saisissez une URL serveur pour tester.',
      });
      return;
    }
    setProbingMedia(true);
    setProbeFeedback(null);
    try {
      const res = await fetch(apiUrl('/api/batocera/probe-media'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          mediaUrl: probeTarget,
          serverUrl: cleanServer || undefined,
          ftpUser: ftpUser.trim() || undefined,
          ftpPass: ftpPass || undefined,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        if (!getApiBaseUrl()) setBackendAvailable(false);
        setProbeFeedback({
          ok: false,
          text: describeNonJsonResponse(res, 'test média'),
        });
        return;
      }
      const data = (await res.json()) as {ok?: boolean; message?: string; error?: string};
      setProbeFeedback({
        ok: Boolean(res.ok && data.ok),
        text: data.message || data.error || 'Média injoignable.',
      });
    } catch (err) {
      setProbeFeedback({ok: false, text: describeNetworkError(err, 'test média')});
    } finally {
      setProbingMedia(false);
    }
  };

  // --- Tab 2: Remote HTTP / FTPES / NAS Browser & Live Per-System Sync ---
  const handleBrowseRemote = async (targetUrl: string) => {
    if (!targetUrl.trim()) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBrowsing(true);
    try {
      const res = await fetch(apiUrl('/api/batocera/browse'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          url: targetUrl,
          ftpUser: ftpUser.trim() || undefined,
          ftpPass: ftpPass || undefined,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        if (!getApiBaseUrl()) setBackendAvailable(false);
        setErrorMessage(describeNonJsonResponse(res, 'Parcourir FTPES'));
        return;
      }
      const data = (await res.json()) as BrowseState & {error?: string};
      if (!res.ok) {
        setErrorMessage(data.error || `Répertoire distant inaccessible (HTTP ${res.status}).`);
        return;
      }
      setServerUrl(data.currentUrl);
      setMediaBaseUrl(data.currentUrl);
      setBrowseState(data);
      await rememberServerUrl(data.currentUrl);
    } catch (err) {
      setErrorMessage(describeNetworkError(err, 'Parcourir FTPES'));
    } finally {
      setBrowsing(false);
    }
  };

  const handleScanRemoteUrl = async (targetUrl = serverUrl) => {
    if (!targetUrl.trim()) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setTesting(true);
    const manualSystems = manualFoldersInput
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await fetch(apiUrl('/api/batocera/test'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          serverUrl: targetUrl,
          manualSystems,
          ftpUser: ftpUser.trim() || undefined,
          ftpPass: ftpPass || undefined,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        if (!getApiBaseUrl()) setBackendAvailable(false);
        setErrorMessage(describeNonJsonResponse(res, 'Scanner FTPES'));
        setDetectedSystems([]);
        setDetectedMode(undefined);
        return;
      }
      const data = (await res.json()) as {
        reachable?: boolean;
        mode?: 'es-json' | 'roms-dir' | 'single-dir' | 'xml';
        systems?: DetectedSystem[];
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.reachable) {
        setErrorMessage(data.error || `Serveur Batocera inaccessible (HTTP ${res.status}).`);
        setDetectedSystems([]);
        setDetectedMode(undefined);
      } else {
        await rememberServerUrl(targetUrl);
        setStatusMessage(data.message || 'Connexion établie.');
        setDetectedMode(data.mode);
        const list = data.systems || [];
        setDetectedSystems(list);
        setSelectedSystems(
          list.filter((s) => s.hasGamelist !== false).map((s) => s.name)
        );
      }
    } catch (err) {
      setErrorMessage(describeNetworkError(err, 'Scanner FTPES'));
    } finally {
      setTesting(false);
    }
  };

  const handleSyncFromServer = async () => {
    if (selectedSystems.length === 0) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setFinalReport(null);
    setSyncing(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const systemMap = new Map(detectedSystems.map((s) => [s.name, s.fullname]));
    const collectedGames: GameRecord[] = [];
    const syncedSystemCodes: string[] = [];
    const runningLinks: MediaLinkCounts = {images: 0, videos: 0, manuals: 0};

    try {
      for (let i = 0; i < selectedSystems.length; i += 1) {
        if (controller.signal.aborted) break;
        const sysCode = selectedSystems[i];
        const sysLabel = systemMap.get(sysCode) || sysCode.toUpperCase();

        setSyncProgress({
          completed: i,
          total: selectedSystems.length,
          currentSystem: sysLabel,
          gamesAccumulated: collectedGames.length,
          mediaLinks: {...runningLinks},
        });

        const res = await fetch(apiUrl('/api/batocera/sync-system'), {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          signal: controller.signal,
          body: JSON.stringify({
            serverUrl,
            system: sysCode,
            mode: detectedMode,
            systemName: sysLabel,
            ftpUser: ftpUser.trim() || undefined,
            ftpPass: ftpPass || undefined,
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as {games?: GameRecord[]};
          if (data.games && data.games.length > 0) {
            collectedGames.push(...data.games);
            syncedSystemCodes.push(sysCode);
            const l = countLinksInGames(data.games);
            runningLinks.images += l.images;
            runningLinks.videos += l.videos;
            runningLinks.manuals += l.manuals;
          }
        }

        setSyncProgress({
          completed: i + 1,
          total: selectedSystems.length,
          currentSystem: sysLabel,
          gamesAccumulated: collectedGames.length,
          mediaLinks: {...runningLinks},
        });
      }

      if (controller.signal.aborted) {
        if (collectedGames.length > 0) {
          await onGamesSynced(
            collectedGames,
            {
              serverUrl,
              ftpUser: ftpUser.trim() || undefined,
              ftpPass: ftpPass || undefined,
              lastSyncedAt: new Date().toISOString(),
              connectedSystems: syncedSystemCodes,
              syncMode: detectedMode === 'es-json' ? 'batocera' : 'roms-dir',
            },
            true
          );
          setStatusMessage(
            `Interrompu — ${collectedGames.length} fiches XML déjà reçues enregistrées.`
          );
        }
        return;
      }

      if (collectedGames.length === 0) {
        setErrorMessage('Aucun jeu scrapé détecté.');
        return;
      }

      await onGamesSynced(
        collectedGames,
        {
          serverUrl,
          ftpUser: ftpUser.trim() || undefined,
          ftpPass: ftpPass || undefined,
          lastSyncedAt: new Date().toISOString(),
          connectedSystems: syncedSystemCodes,
          syncMode: detectedMode === 'es-json' ? 'batocera' : 'roms-dir',
        },
        mergeMode
      );

      setFinalReport({
        systemsCount: syncedSystemCodes.length,
        gamesCount: collectedGames.length,
        mediaLinks: runningLinks,
        mediaFilesIgnored: 0,
        hasServerUrl: true,
      });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMessage(describeNetworkError(err, 'Synchronisation'));
      }
    } finally {
      abortRef.current = null;
      setSyncing(false);
    }
  };

  // --- Tab 3: Multi-XML File Upload ---
  const handleMultiXmlUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setFinalReport(null);
    setSyncing(true);

    try {
      const files = Array.from(fileList);
      const allGames: GameRecord[] = [];
      const cleanBase = mediaBaseUrl.trim().replace(/\/+$/, '');

      for (const file of files) {
        const xml = await file.text();
        const inferredCode =
          files.length === 1
            ? singleSysCode.trim() || 'custom'
            : file.name.replace(/\.xml$/i, '').replace(/^gamelist[-_]?/i, '') || 'custom';
        const inferredName =
          files.length === 1
            ? singleSysName.trim() || inferredCode.toUpperCase()
            : inferredCode.toUpperCase();
        const sysMediaUrl = cleanBase
          ? files.length === 1 && cleanBase.endsWith(`/${inferredCode}`)
            ? cleanBase
            : `${cleanBase}/${encodeURIComponent(inferredCode)}`
          : undefined;

        const {games} = parseXmlStringToGames(xml, inferredCode, inferredName, sysMediaUrl);
        allGames.push(...games);
      }

      if (allGames.length === 0) {
        setErrorMessage('Aucune balise <game> trouvée dans ces fichiers XML.');
        return;
      }

      const importedSystems = Array.from(new Set(allGames.map((g) => g.system)));
      const links = countLinksInGames(allGames);
      await onGamesSynced(
        allGames,
        {
          serverUrl: cleanBase || config.serverUrl,
          ftpUser: ftpUser.trim() || config.ftpUser,
          ftpPass: ftpPass || config.ftpPass,
          lastSyncedAt: new Date().toISOString(),
          connectedSystems: Array.from(
            new Set([...config.connectedSystems, ...importedSystems])
          ),
          syncMode: 'xml',
        },
        mergeMode
      );

      setFinalReport({
        systemsCount: importedSystems.length,
        gamesCount: allGames.length,
        mediaLinks: links,
        mediaFilesIgnored: 0,
        hasServerUrl: REMOTE_URL_REGEX.test(cleanBase),
      });
    } catch {
      setErrorMessage('Erreur de lecture XML.');
    } finally {
      setSyncing(false);
    }
  };

  // --- Tab 4: Portable JSON Archive for GitHub / GitHub Pages ---
  const handleDownloadArchiveJson = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setJsonBusy(true);
    try {
      const snapshot = await onBuildArchiveSnapshot();
      const jsonString = JSON.stringify(snapshot);
      const blob = new Blob([jsonString], {type: 'application/json;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'archive.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      const sizeMb = (blob.size / (1024 * 1024)).toFixed(2);
      const dossierTotal = snapshot.dossierArchive?.length || Object.keys(snapshot.dossiers).length;
      setStatusMessage(
        `archive.json exporté (${snapshot.games.length} jeux, ${dossierTotal} dossiers, ${snapshot.exhibitions.length} histoires, ${snapshot.anecdotes.length} anecdotes, ${snapshot.comparisons.length} parallèles · ${sizeMb} Mo, sans mot de passe FTPES).`
      );
    } catch {
      setErrorMessage('Impossible de générer le fichier archive.json.');
    } finally {
      setJsonBusy(false);
    }
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setJsonBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ArchiveSnapshot;
      if (!parsed || !Array.isArray(parsed.games)) {
        setErrorMessage('Fichier JSON invalide : tableau « games » manquant.');
        return;
      }
      await onImportArchiveSnapshot(parsed);
      const dossierTotal =
        parsed.dossierArchive?.length || Object.keys(parsed.dossiers || {}).length;
      setStatusMessage(
        `Archive JSON fusionnée : ${parsed.games.length} jeux, ${dossierTotal} dossiers, ${(parsed.exhibitions || []).length} histoires, ${(parsed.anecdotes || []).length} anecdotes et ${(parsed.comparisons || []).length} parallèles.`
      );
    } catch {
      setErrorMessage('Impossible de lire ce fichier JSON.');
    } finally {
      setJsonBusy(false);
    }
  };

  const handleLoadJsonFromUrl = async () => {
    const target = jsonUrlInput.trim() || './data/archive.json';
    setErrorMessage(null);
    setStatusMessage(null);
    setJsonBusy(true);
    try {
      const res = await fetch(target, {cache: 'no-cache'});
      if (!res.ok) {
        setErrorMessage(`Fichier introuvable (HTTP ${res.status}) : ${target}`);
        return;
      }
      const parsed = (await res.json()) as ArchiveSnapshot;
      if (!parsed || !Array.isArray(parsed.games)) {
        setErrorMessage('Format JSON invalide à cette adresse.');
        return;
      }
      if (parsed.games.length === 0) {
        setStatusMessage(
          `Le fichier ${target} est présent mais vide. Exportez votre base depuis la prévisualisation et remplacez public/data/archive.json sur GitHub.`
        );
        return;
      }
      await onImportArchiveSnapshot(parsed);
      const dossierTotal =
        parsed.dossierArchive?.length || Object.keys(parsed.dossiers || {}).length;
      setStatusMessage(
        `Archive fusionnée depuis ${target} : ${parsed.games.length} jeux, ${dossierTotal} dossiers, ${(parsed.exhibitions || []).length} histoires, ${(parsed.anecdotes || []).length} anecdotes et ${(parsed.comparisons || []).length} parallèles.`
      );
    } catch {
      setErrorMessage(`Impossible de charger ${target}.`);
    } finally {
      setJsonBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#04070E]/80 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[#94A3C4]/15 bg-[#0E1628] shadow-2xl">
        <div className="mx-auto my-2 h-1 w-10 rounded-full bg-[#94A3C4]/25 sm:hidden" />

        <div className="flex items-center justify-between border-b border-[#94A3C4]/15 px-4 py-3">
          <div>
            <h2 className="font-editorial text-lg font-medium text-[#EEF2FA]">
              Paramètres & Source Batocera
            </h2>
            <p className="font-mono-tabular text-[11px] text-[#94A3C4]">
              {currentGameCount} fiches XML locales · 0 média stocké
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#94A3C4] hover:bg-[#15213B] hover:text-[#EEF2FA]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          {/* Explicit Import Summary Report */}
          {finalReport && (
            <div className="rounded-xl border border-[#5EA2F8]/50 bg-[#15213B] p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#5EA2F8]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Indexation XML terminée</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded-lg bg-[#070B14] p-2">
                  <div className="font-mono-tabular text-sm font-semibold text-[#EEF2FA]">
                    {finalReport.gamesCount}
                  </div>
                  <div className="text-[10px] text-[#94A3C4]">Jeux XML</div>
                </div>
                <div className="rounded-lg bg-[#070B14] p-2">
                  <div className="font-mono-tabular text-sm font-semibold text-[#5EA2F8]">
                    {finalReport.mediaLinks.images}
                  </div>
                  <div className="text-[10px] text-[#94A3C4]">Liens jaquettes</div>
                </div>
                <div className="rounded-lg bg-[#070B14] p-2">
                  <div className="font-mono-tabular text-sm font-semibold text-[#5EA2F8]">
                    {finalReport.mediaLinks.videos}
                  </div>
                  <div className="text-[10px] text-[#94A3C4]">Liens vidéos</div>
                </div>
                <div className="rounded-lg bg-[#070B14] p-2">
                  <div className="font-mono-tabular text-sm font-semibold text-[#5EA2F8]">
                    {finalReport.mediaLinks.manuals}
                  </div>
                  <div className="text-[10px] text-[#94A3C4]">Liens manuels</div>
                </div>
              </div>
              {finalReport.mediaFilesIgnored > 0 && (
                <p className="text-[11px] text-[#94A3C4]">
                  {finalReport.mediaFilesIgnored.toLocaleString('fr-FR')} fichiers ROMs/médias
                  locaux ignorés (non copiés).
                </p>
              )}
              {!finalReport.hasServerUrl && (
                <p className="text-[11px] text-[#EEF2FA]">
                  Les liens vers les images/vidéos/manuels sont prêts : renseignez l’URL HTTP de
                  votre serveur ci-dessous pour les lire à distance.
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSyncCompleted?.();
                }}
                className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#5EA2F8] text-xs font-semibold text-[#060B16]"
              >
                <span>Ouvrir la Vidéothèque</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Compact 4-Tab Switcher */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl bg-[#070B14] p-1 border border-[#94A3C4]/12">
            <button
              type="button"
              onClick={() => setTab('folder')}
              className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium whitespace-nowrap ${
                tab === 'folder'
                  ? 'bg-[#15213B] text-[#38BDF8]'
                  : 'text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
              <span>Répertoire</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('server')}
              className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium whitespace-nowrap ${
                tab === 'server'
                  ? 'bg-[#15213B] text-[#5EA2F8]'
                  : 'text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              <Server className="h-3.5 w-3.5 shrink-0" />
              <span>FTPES / HTTPS</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('xml')}
              className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium whitespace-nowrap ${
                tab === 'xml'
                  ? 'bg-[#15213B] text-[#FBBF24]'
                  : 'text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5 shrink-0" />
              <span>XML</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('json')}
              className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium whitespace-nowrap ${
                tab === 'json'
                  ? 'bg-[#15213B] text-[#34D399]'
                  : 'text-[#94A3C4] hover:text-[#EEF2FA]'
              }`}
            >
              <Database className="h-3.5 w-3.5 shrink-0" />
              <span>JSON GitHub</span>
            </button>
          </div>

          {tab === 'folder' && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={handlePickDirectoryFast}
                disabled={xmlScanning || waitingBrowserList}
                className="flex min-h-[96px] w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#5EA2F8]/55 bg-[#070B14] p-4 text-center hover:border-[#5EA2F8] disabled:opacity-60"
              >
                <FolderOpen className="h-6 w-6 text-[#5EA2F8]" />
                <div className="text-sm font-semibold text-[#EEF2FA]">
                  {waitingBrowserList
                    ? 'En attente de la liste du navigateur…'
                    : xmlScanning
                      ? 'Extraction des XML et liens médias…'
                      : 'Parcourir le répertoire Batocera « roms »'}
                </div>
                <div className="text-[11px] text-[#94A3C4]">
                  Ne lit que gamelist.xml et _info.txt · Liens médias conservés sans copie locale
                </div>
              </button>

              <input
                ref={dirInputRef}
                type="file"
                multiple
                {...({webkitdirectory: '', directory: ''} as Record<string, string>)}
                onChange={handleFallbackDirectoryInput}
                className="hidden"
              />

              {iframePickerBlocked && (
                <div className="rounded-xl border border-[#5EA2F8]/40 bg-[#070B14] p-3 space-y-2.5 text-xs">
                  <p className="text-[#EEF2FA] leading-relaxed">
                    L’aperçu intégré bloque l’accès direct rapide aux dossiers (afin d’éviter
                    l’analyse lente des 319 000 fichiers par le navigateur).
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '/'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#5EA2F8] px-3 text-xs font-semibold text-[#060B16]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Ouvrir hors cadre (rapide)</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setTab('xml')}
                      className="min-h-[38px] rounded-lg border border-[#94A3C4]/25 bg-[#0E1628] px-3 text-xs font-medium text-[#EEF2FA]"
                    >
                      Choisir des .xml directs
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleTriggerWebkitDirectory}
                    className="w-full text-center text-[11px] text-[#94A3C4] underline hover:text-[#EEF2FA]"
                  >
                    Forcer le sélecteur dossier complet du navigateur quand même
                  </button>
                </div>
              )}

              {(waitingBrowserList || xmlScanProgress) && (
                <div className="rounded-xl border border-[#5EA2F8]/40 bg-[#070B14] p-3 text-xs space-y-1.5">
                  {waitingBrowserList ? (
                    <div className="flex items-center gap-2 text-[#EEF2FA]">
                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#5EA2F8]" />
                      <span>
                        Le navigateur recense les dossiers (seuls _info.txt et gamelist.xml seront
                        lus)…
                      </span>
                    </div>
                  ) : (
                    xmlScanProgress && (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#EEF2FA] truncate font-medium">
                            {xmlScanProgress.currentSystemName}
                          </span>
                          <span className="font-mono-tabular text-[#5EA2F8] shrink-0">
                            {xmlScanProgress.scannedFolders}/{xmlScanProgress.totalFolders || '?'} ·{' '}
                            {xmlScanProgress.totalGames} jeux
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#15213B]">
                          <div
                            className="h-full bg-[#5EA2F8] transition-all"
                            style={{
                              width: `${
                                xmlScanProgress.totalFolders > 0
                                  ? Math.round(
                                      (xmlScanProgress.scannedFolders /
                                        xmlScanProgress.totalFolders) *
                                        100
                                    )
                                  : 15
                              }%`,
                            }}
                          />
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono-tabular text-[10px] text-[#94A3C4]">
                          <span>{xmlScanProgress.mediaLinks.images} jaquettes</span>
                          <span>{xmlScanProgress.mediaLinks.videos} vidéos</span>
                          <span>{xmlScanProgress.mediaLinks.manuals} manuels</span>
                          {xmlScanProgress.mediaFilesIgnored > 0 && (
                            <span>
                              {xmlScanProgress.mediaFilesIgnored.toLocaleString('fr-FR')} fichiers
                              ignorés
                            </span>
                          )}
                        </div>
                      </>
                    )
                  )}
                </div>
              )}

              {/* Server URL for remote media streaming (HTTP/HTTPS or FTPES) */}
              <div className="space-y-1.5">
                <label className="block text-[11px] text-[#94A3C4]">
                  URL HTTP/HTTPS ou FTPES publique des médias (optionnel si dossier ouvert)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={mediaBaseUrl}
                    onChange={(e) => setMediaBaseUrl(e.target.value)}
                    placeholder="ftpes://mon-nas.fr/roms ou https://..."
                    className="min-h-[38px] flex-1 rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/50 focus:border-[#5EA2F8] focus:outline-none"
                  />
                  {mediaBaseUrl.trim() && (
                    <button
                      type="button"
                      onClick={() => void handleSaveMediaServerOnly(mediaBaseUrl)}
                      className="min-h-[38px] rounded-lg border border-[#5EA2F8]/45 bg-[#15213B] px-3 text-xs font-medium text-[#5EA2F8] shrink-0"
                    >
                      Lier URL
                    </button>
                  )}
                </div>

                {(FTP_URL_REGEX.test(mediaBaseUrl) || showFtpCreds) && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={ftpUser}
                      onChange={(e) => setFtpUser(e.target.value)}
                      placeholder="Identifiant FTPES"
                      autoComplete="username"
                      className="min-h-[36px] rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-2.5 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/50 focus:border-[#5EA2F8] focus:outline-none"
                    />
                    <input
                      type="password"
                      value={ftpPass}
                      onChange={(e) => setFtpPass(e.target.value)}
                      placeholder="Mot de passe FTPES"
                      autoComplete="current-password"
                      className="min-h-[36px] rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-2.5 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/50 focus:border-[#5EA2F8] focus:outline-none"
                    />
                  </div>
                )}

                {isPrivateLanUrl(mediaBaseUrl) && (
                  <p className="text-[11px] text-[#E07A5F]">
                    IP locale (192.168.x.x) inaccessible depuis l’hébergement distant : utilisez une
                    adresse publique FTPES (port 21 + ports passifs ouverts) ou HTTPS (DDNS/tunnel).
                  </p>
                )}

                {mediaBaseUrl.trim() && (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={probingMedia}
                      onClick={() => void handleProbeMedia(mediaBaseUrl)}
                      className="text-[11px] text-[#5EA2F8] hover:underline disabled:opacity-50"
                    >
                      {probingMedia ? 'Test média en cours…' : 'Tester un média distant'}
                    </button>
                    {!FTP_URL_REGEX.test(mediaBaseUrl) && (
                      <button
                        type="button"
                        onClick={() => setShowFtpCreds((v) => !v)}
                        className="text-[11px] text-[#94A3C4] hover:text-[#EEF2FA]"
                      >
                        {showFtpCreds ? 'Masquer FTPES' : 'Identifiants FTPES'}
                      </button>
                    )}
                  </div>
                )}
                {probeFeedback && tab === 'folder' && (
                  <p
                    className={`text-[11px] ${
                      probeFeedback.ok ? 'text-[#5EA2F8]' : 'text-[#E07A5F]'
                    }`}
                  >
                    {probeFeedback.text}
                  </p>
                )}
              </div>

              {parsedLocalSystems.length > 0 && (
                <div className="space-y-2.5 border-t border-[#94A3C4]/15 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#EEF2FA]">
                      Consoles ({selectedLocalCodes.length}/{parsedLocalSystems.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedLocalCodes(
                          selectedLocalCodes.length === parsedLocalSystems.length
                            ? []
                            : parsedLocalSystems.map((s) => s.code)
                        )
                      }
                      className="text-[#5EA2F8] hover:underline"
                    >
                      {selectedLocalCodes.length === parsedLocalSystems.length
                        ? 'Tout décocher'
                        : 'Tout cocher'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto">
                    {parsedLocalSystems.map((sys) => {
                      const active = selectedLocalCodes.includes(sys.code);
                      return (
                        <button
                          key={sys.code}
                          type="button"
                          onClick={() =>
                            setSelectedLocalCodes((prev) =>
                              prev.includes(sys.code)
                                ? prev.filter((c) => c !== sys.code)
                                : [...prev, sys.code]
                            )
                          }
                          className={`min-h-[40px] rounded-lg border px-2.5 py-1 text-left text-xs ${
                            active
                              ? 'border-[#5EA2F8]/60 bg-[#5EA2F8]/15 text-[#EEF2FA]'
                              : 'border-[#94A3C4]/12 bg-[#070B14] text-[#94A3C4]'
                          }`}
                        >
                          <div className="font-medium truncate">{sys.name}</div>
                          <div className="font-mono-tabular text-[10px] text-[#94A3C4]">
                            {sys.games.length} jeux · {sys.mediaLinks.images} img
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveLocalSystems}
                    disabled={syncing || selectedLocalCodes.length === 0}
                    className="min-h-[42px] w-full rounded-xl bg-[#5EA2F8] text-xs font-semibold text-[#060B16] hover:bg-[#77B2FA] disabled:opacity-50"
                  >
                    Enregistrer {selectedLocalCodes.length} console(s) (XML seuls)
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'server' && (
            <div className="space-y-3">
              {/* Configurable HTTPS Node Relay URL (for GitHub Pages -> Freebox Debian VM) */}
              <div className="space-y-1.5 rounded-xl border border-[#38BDF8]/30 bg-[#070B14] p-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-[#38BDF8]">
                    Serveur relais Node HTTPS (Freebox VM)
                  </label>
                  <span
                    className={`text-[10px] font-medium ${
                      backendAvailable === true
                        ? 'text-[#34D399]'
                        : backendAvailable === false
                          ? 'text-[#FBBF24]'
                          : 'text-[#94A3C4]'
                    }`}
                  >
                    {backendAvailable === true
                      ? '● Connecté'
                      : backendAvailable === false
                        ? '○ Non connecté'
                        : '…'}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={relayInput}
                    onChange={(e) => setRelayInput(e.target.value)}
                    placeholder="https://mon-tunnel.trycloudflare.com (laisser vide en local)"
                    className="min-h-[36px] flex-1 rounded-lg border border-[#94A3C4]/15 bg-[#0E1628] px-2.5 text-[11px] text-[#EEF2FA] placeholder:text-[#94A3C4]/45 focus:border-[#38BDF8] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={relayTesting}
                    onClick={() => void handleSaveAndTestRelay()}
                    className="min-h-[36px] rounded-lg bg-[#38BDF8] px-3 text-xs font-semibold text-[#060B16] disabled:opacity-50 shrink-0"
                  >
                    {relayTesting ? 'Test…' : 'Connecter'}
                  </button>
                </div>
                {relayFeedback ? (
                  <p
                    className={`text-[10px] leading-relaxed ${
                      relayFeedback.ok ? 'text-[#34D399]' : 'text-[#FB7185]'
                    }`}
                  >
                    {relayFeedback.text}
                  </p>
                ) : (
                  <p className="text-[10px] leading-relaxed text-[#94A3C4]">
                    Sur GitHub Pages, renseignez l’URL HTTPS de votre VM Debian (via Cloudflare
                    Tunnel, Tailscale Funnel ou Caddy) pour activer FTPES, images, vidéos, audio et
                    dossiers IA.
                  </p>
                )}
              </div>

              {backendAvailable === false && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#FBBF24]/40 bg-[#FBBF24]/10 p-3 text-xs text-[#EEF2FA]">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#FBBF24] mt-0.5" />
                  <div className="space-y-1.5">
                    <p className="font-medium text-[#FBBF24]">
                      Mode statique détecté (GitHub Pages)
                    </p>
                    <p className="text-[11px] leading-relaxed text-[#EEF2FA]/85">
                      Sans relais Node HTTPS connecté ci-dessus, un navigateur ne peut pas ouvrir de
                      connexion FTPES directe pour les jaquettes/vidéos.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('json')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#34D399] hover:underline"
                    >
                      <span>Ouvrir l’onglet JSON GitHub</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}

              {recentServers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {recentServers.map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => {
                        setServerUrl(u);
                        void handleBrowseRemote(u);
                      }}
                      className="min-h-[32px] rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-2.5 text-[11px] text-[#EEF2FA] hover:border-[#5EA2F8] truncate max-w-full"
                    >
                      {u}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="ftpes://mon-nas.fr:21/roms ou https://..."
                  className="min-h-[40px] flex-1 rounded-xl border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/50 focus:border-[#5EA2F8] focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={browsing || syncing || !serverUrl.trim()}
                    onClick={() => handleBrowseRemote(serverUrl)}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs font-medium text-[#EEF2FA] hover:border-[#5EA2F8] disabled:opacity-50"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-[#5EA2F8]" />
                    <span>{browsing ? '…' : 'Parcourir'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={testing || syncing || !serverUrl.trim()}
                    onClick={() => handleScanRemoteUrl(serverUrl)}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#5EA2F8] px-3.5 text-xs font-semibold text-[#060B16] hover:bg-[#77B2FA] disabled:opacity-50"
                  >
                    <Wifi className={`h-3.5 w-3.5 ${testing ? 'animate-pulse' : ''}`} />
                    <span>{testing ? 'Scan…' : 'Scanner'}</span>
                  </button>
                </div>
              </div>

              {(FTP_URL_REGEX.test(serverUrl) || showFtpCreds) && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={ftpUser}
                    onChange={(e) => setFtpUser(e.target.value)}
                    placeholder="Identifiant FTPES"
                    autoComplete="username"
                    className="min-h-[38px] rounded-xl border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/50 focus:border-[#5EA2F8] focus:outline-none"
                  />
                  <input
                    type="password"
                    value={ftpPass}
                    onChange={(e) => setFtpPass(e.target.value)}
                    placeholder="Mot de passe FTPES"
                    autoComplete="current-password"
                    className="min-h-[38px] rounded-xl border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/50 focus:border-[#5EA2F8] focus:outline-none"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                {serverUrl.trim() ? (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleSaveMediaServerOnly(serverUrl)}
                      className="font-medium text-[#5EA2F8] hover:underline"
                    >
                      Lier aux jeux déjà importés
                    </button>
                    <button
                      type="button"
                      disabled={probingMedia}
                      onClick={() => void handleProbeMedia(serverUrl)}
                      className="text-[#94A3C4] hover:text-[#EEF2FA] disabled:opacity-50"
                    >
                      {probingMedia ? 'Test média…' : 'Tester un média'}
                    </button>
                  </div>
                ) : (
                  <span className="text-[#94A3C4]">
                    Ex. ftpes://mon-domaine.fr/roms ou https://…
                  </span>
                )}
                {!FTP_URL_REGEX.test(serverUrl) && (
                  <button
                    type="button"
                    onClick={() => setShowFtpCreds((v) => !v)}
                    className="text-[#94A3C4] hover:text-[#EEF2FA]"
                  >
                    {showFtpCreds ? 'Masquer identifiants' : 'Identifiants FTPES'}
                  </button>
                )}
              </div>

              {isPrivateLanUrl(serverUrl) && (
                <p className="text-[11px] text-[#E07A5F]">
                  Attention : une IP locale (192.168.x.x) n’est pas joignable depuis Internet.
                  Utilisez votre adresse publique DDNS en FTPES (port 21 + ports passifs redirigés)
                  ou HTTPS.
                </p>
              )}

              {probeFeedback && tab === 'server' && (
                <p
                  className={`text-[11px] ${
                    probeFeedback.ok ? 'text-[#5EA2F8]' : 'text-[#E07A5F]'
                  }`}
                >
                  {probeFeedback.text}
                </p>
              )}

              {browseState && (
                <div className="rounded-xl border border-[#94A3C4]/15 bg-[#070B14] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 border-b border-[#94A3C4]/12 pb-1.5">
                    <span className="font-mono-tabular text-[11px] text-[#94A3C4] truncate">
                      {browseState.currentUrl}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleScanRemoteUrl(browseState.currentUrl)}
                      className="shrink-0 text-xs font-semibold text-[#5EA2F8] hover:underline"
                    >
                      Scanner ici
                    </button>
                  </div>

                  <div className="max-h-36 overflow-y-auto divide-y divide-[#94A3C4]/10">
                    {browseState.parentUrl && (
                      <button
                        type="button"
                        onClick={() => handleBrowseRemote(browseState.parentUrl!)}
                        className="flex min-h-[36px] w-full items-center gap-2 px-2 text-left text-xs text-[#94A3C4] hover:text-[#EEF2FA]"
                      >
                        <CornerLeftUp className="h-3.5 w-3.5 text-[#5EA2F8]" />
                        <span>.. (Parent)</span>
                      </button>
                    )}

                    {browseState.folders.map((folder) => (
                      <button
                        key={folder}
                        type="button"
                        onClick={() =>
                          handleBrowseRemote(
                            `${browseState.currentUrl}/${encodeURIComponent(folder)}`
                          )
                        }
                        className="flex min-h-[36px] w-full items-center justify-between px-2 text-left text-xs text-[#EEF2FA] hover:bg-[#15213B]"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Folder className="h-3.5 w-3.5 shrink-0 text-[#5EA2F8]" />
                          <span className="truncate">{folder}</span>
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-[#94A3C4]" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <input
                type="text"
                value={manualFoldersInput}
                onChange={(e) => setManualFoldersInput(e.target.value)}
                placeholder="Dossiers manuels si listing masqué (ex: snes, megadrive, mame)"
                className="min-h-[38px] w-full rounded-xl border border-[#94A3C4]/12 bg-[#070B14] px-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/50 focus:border-[#5EA2F8] focus:outline-none"
              />

              {detectedSystems.length > 0 && (
                <div className="space-y-2.5 border-t border-[#94A3C4]/15 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#EEF2FA]">
                      Systèmes ({selectedSystems.length}/{detectedSystems.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedSystems(
                          selectedSystems.length === detectedSystems.length
                            ? []
                            : detectedSystems.map((s) => s.name)
                        )
                      }
                      className="text-[#5EA2F8] hover:underline"
                    >
                      {selectedSystems.length === detectedSystems.length
                        ? 'Tout décocher'
                        : 'Tout cocher'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto">
                    {detectedSystems.map((sys) => {
                      const active = selectedSystems.includes(sys.name);
                      return (
                        <button
                          key={sys.name}
                          type="button"
                          onClick={() =>
                            setSelectedSystems((prev) =>
                              prev.includes(sys.name)
                                ? prev.filter((s) => s !== sys.name)
                                : [...prev, sys.name]
                            )
                          }
                          className={`min-h-[40px] rounded-lg border px-2.5 py-1 text-left text-xs ${
                            active
                              ? 'border-[#5EA2F8]/60 bg-[#5EA2F8]/15 text-[#EEF2FA]'
                              : 'border-[#94A3C4]/12 bg-[#070B14] text-[#94A3C4]'
                          }`}
                        >
                          <div className="font-medium truncate">{sys.fullname || sys.name}</div>
                          <div className="font-mono-tabular text-[10px] text-[#94A3C4] truncate">
                            /{sys.name}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {syncProgress && (
                    <div className="rounded-xl border border-[#5EA2F8]/35 bg-[#070B14] p-3 text-xs space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-[#EEF2FA] truncate">
                          {syncProgress.currentSystem}
                        </span>
                        <span className="font-mono-tabular text-[#5EA2F8]">
                          {syncProgress.completed}/{syncProgress.total} ·{' '}
                          {syncProgress.gamesAccumulated} jeux
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#15213B]">
                        <div
                          className="h-full bg-[#5EA2F8] transition-all"
                          style={{
                            width: `${
                              syncProgress.total > 0
                                ? Math.round((syncProgress.completed / syncProgress.total) * 100)
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                      <div className="font-mono-tabular text-[10px] text-[#94A3C4]">
                        Liens créés : {syncProgress.mediaLinks.images} jaquettes ·{' '}
                        {syncProgress.mediaLinks.videos} vidéos · {syncProgress.mediaLinks.manuals}{' '}
                        manuels
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleSyncFromServer}
                      disabled={syncing || selectedSystems.length === 0}
                      className="min-h-[42px] flex-1 flex items-center justify-center gap-2 rounded-xl bg-[#5EA2F8] px-4 text-xs font-semibold text-[#060B16] hover:bg-[#77B2FA] disabled:opacity-50"
                    >
                      <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                      <span>
                        {syncing
                          ? 'Synchronisation…'
                          : `Importer (${selectedSystems.length} systèmes)`}
                      </span>
                    </button>

                    {syncing && (
                      <button
                        type="button"
                        onClick={stopOngoingSync}
                        className="min-h-[42px] inline-flex items-center gap-1 rounded-xl border border-[#E07A5F]/60 bg-[#E07A5F]/15 px-3 text-xs text-[#EEF2FA]"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" />
                        <span>Stop</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'xml' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="block text-[11px] text-[#94A3C4]">
                  URL serveur des médias HTTP/HTTPS ou FTPES (optionnel)
                </label>
                <input
                  type="text"
                  value={mediaBaseUrl}
                  onChange={(e) => setMediaBaseUrl(e.target.value)}
                  placeholder="ftpes://mon-nas.fr/roms ou https://..."
                  className="min-h-[38px] w-full rounded-xl border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/50 focus:border-[#5EA2F8] focus:outline-none"
                />
                {FTP_URL_REGEX.test(mediaBaseUrl) && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={ftpUser}
                      onChange={(e) => setFtpUser(e.target.value)}
                      placeholder="Identifiant FTPES"
                      autoComplete="username"
                      className="min-h-[36px] rounded-xl border border-[#94A3C4]/15 bg-[#070B14] px-2.5 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/50 focus:border-[#5EA2F8] focus:outline-none"
                    />
                    <input
                      type="password"
                      value={ftpPass}
                      onChange={(e) => setFtpPass(e.target.value)}
                      placeholder="Mot de passe FTPES"
                      autoComplete="current-password"
                      className="min-h-[36px] rounded-xl border border-[#94A3C4]/15 bg-[#070B14] px-2.5 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/50 focus:border-[#5EA2F8] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={singleSysCode}
                  onChange={(e) => setSingleSysCode(e.target.value)}
                  placeholder="Code (snes)"
                  className="min-h-[38px] rounded-xl border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
                />
                <input
                  type="text"
                  value={singleSysName}
                  onChange={(e) => setSingleSysName(e.target.value)}
                  placeholder="Nom (Super Nintendo)"
                  className="min-h-[38px] rounded-xl border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
                />
              </div>

              <label className="flex min-h-[84px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#5EA2F8]/45 bg-[#070B14] p-4 text-center hover:border-[#5EA2F8]">
                <Upload className="h-5 w-5 text-[#5EA2F8]" />
                <span className="text-xs font-medium text-[#EEF2FA]">
                  Choisir un ou plusieurs gamelist.xml
                </span>
                <input
                  type="file"
                  multiple
                  accept=".xml,text/xml,application/xml"
                  onChange={handleMultiXmlUpload}
                  className="hidden"
                />
              </label>
            </div>
          )}

          {tab === 'json' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded-xl border border-[#38BDF8]/25 bg-[#070B14] p-2.5">
                  <div className="font-mono-tabular text-sm font-semibold text-[#38BDF8]">
                    {currentGameCount}
                  </div>
                  <div className="text-[10px] text-[#94A3C4]">Jeux</div>
                </div>
                <div className="rounded-xl border border-[#FBBF24]/25 bg-[#070B14] p-2.5">
                  <div className="font-mono-tabular text-sm font-semibold text-[#FBBF24]">
                    {dossierCount}
                  </div>
                  <div className="text-[10px] text-[#94A3C4]">Histoires</div>
                </div>
                <div className="rounded-xl border border-[#A78BFA]/25 bg-[#070B14] p-2.5">
                  <div className="font-mono-tabular text-sm font-semibold text-[#A78BFA]">
                    {comparisonCount}
                  </div>
                  <div className="text-[10px] text-[#94A3C4]">Parallèles</div>
                </div>
                <div className="rounded-xl border border-[#FB7185]/25 bg-[#070B14] p-2.5">
                  <div className="font-mono-tabular text-sm font-semibold text-[#FB7185]">
                    {anecdoteCount}
                  </div>
                  <div className="text-[10px] text-[#94A3C4]">Anecdotes</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={jsonBusy}
                  onClick={() => void handleDownloadArchiveJson()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#34D399] px-3 text-xs font-semibold text-[#060B16] hover:bg-[#52DFAC] disabled:opacity-50"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>Télécharger archive.json</span>
                </button>

                <label className="min-h-[44px] inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#34D399]/50 bg-[#070B14] px-3 text-xs font-medium text-[#EEF2FA] hover:border-[#34D399]">
                  <Upload className="h-4 w-4 shrink-0 text-[#34D399]" />
                  <span>Importer un JSON</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleImportJsonFile}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="space-y-1.5 rounded-xl border border-[#94A3C4]/15 bg-[#070B14] p-3">
                <label className="block text-[11px] font-medium text-[#EEF2FA]">
                  Charger depuis un fichier GitHub / Pages
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={jsonUrlInput}
                    onChange={(e) => setJsonUrlInput(e.target.value)}
                    placeholder="./data/archive.json"
                    className="min-h-[36px] flex-1 rounded-lg border border-[#94A3C4]/15 bg-[#0E1628] px-2.5 font-mono-tabular text-[11px] text-[#EEF2FA] focus:border-[#34D399] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={jsonBusy}
                    onClick={() => void handleLoadJsonFromUrl()}
                    className="min-h-[36px] rounded-lg border border-[#34D399]/45 bg-[#34D399]/15 px-3 text-xs font-medium text-[#34D399] disabled:opacity-50"
                  >
                    Charger
                  </button>
                </div>
                <p className="text-[10px] leading-relaxed text-[#94A3C4]">
                  Placez le fichier téléchargé dans{' '}
                  <span className="font-mono-tabular text-[#EEF2FA]">public/data/archive.json</span>{' '}
                  sur GitHub puis poussez : GitHub Pages rechargera automatiquement vos jeux,
                  histoires et parallèles. Aucun mot de passe FTPES n’est jamais inclus dans
                  l’export.
                </p>
              </div>
            </div>
          )}

          <label className="flex items-center justify-between gap-3 rounded-xl border border-[#94A3C4]/12 bg-[#070B14] px-3 py-2 cursor-pointer">
            <span className="text-[11px] text-[#94A3C4]">
              Fusionner avec la bibliothèque locale existante
            </span>
            <input
              type="checkbox"
              checked={mergeMode}
              onChange={(e) => setMergeMode(e.target.checked)}
              className="h-4 w-4 accent-[#5EA2F8]"
            />
          </label>

          {statusMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-[#5EA2F8]/35 bg-[#5EA2F8]/10 p-2.5 text-xs text-[#EEF2FA]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#5EA2F8] mt-0.5" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl border border-[#E07A5F]/45 bg-[#E07A5F]/12 p-2.5 text-xs text-[#EEF2FA]">
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-[#94A3C4]/12 pt-3">
            <button
              type="button"
              onClick={async () => {
                await onRestoreDemo();
                setStatusMessage('Collection démo restaurée.');
                setErrorMessage(null);
                setFinalReport(null);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-xs text-[#94A3C4] hover:text-[#EEF2FA]"
            >
              <HardDrive className="h-3.5 w-3.5" />
              <span>Restaurer démo</span>
            </button>

            <PWAInstallButton compact />
          </div>
        </div>
      </div>
    </div>
  );
};
