import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
  GitCompareArrows,
  Headphones,
  Heart,
  Image as ImageIcon,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
  Tv,
} from 'lucide-react';
import {useResolvedMediaUrl} from '../hooks/useResolvedMediaUrl';
import {apiUrl} from '../lib/apiClient';
import type {
  BatoceraConnectionConfig,
  ChiptuneAlbum,
  ChiptuneTrack,
  GameRecord,
  HistoricalDossier,
} from '../types';
import {GameArtwork} from './GameArtwork';

interface GameDetailViewProps {
  game: GameRecord;
  allGames: GameRecord[];
  cachedDossier?: HistoricalDossier;
  connectionConfig: BatoceraConnectionConfig;
  activeTrack?: ChiptuneTrack | null;
  isPlayingAudio?: boolean;
  onPlayTrackList?: (tracks: ChiptuneTrack[], startIndex: number) => void;
  onToggleAudioPlay?: () => void;
  onOpenSettings?: () => void;
  onBack: () => void;
  onSelectGame: (game: GameRecord) => void;
  onUpdateGame: (updated: GameRecord) => Promise<void>;
  onDossierLoaded: (dossier: HistoricalDossier) => Promise<void>;
  onCompareWith: (gameA: GameRecord, gameB?: GameRecord) => void;
}

export const GameDetailView: React.FC<GameDetailViewProps> = ({
  game,
  allGames,
  cachedDossier,
  connectionConfig,
  activeTrack,
  isPlayingAudio,
  onPlayTrackList,
  onToggleAudioPlay,
  onOpenSettings,
  onBack,
  onSelectGame,
  onUpdateGame,
  onDossierLoaded,
  onCompareWith,
}) => {
  const [activeTab, setActiveTab] = useState<'fiche' | 'history' | 'parallels' | 'notes'>('fiche');
  const [mediaMode, setMediaMode] = useState<'image' | 'video' | 'manual' | 'audio'>('image');
  const [openSection, setOpenSection] = useState<string>('era');
  const [dossier, setDossier] = useState<HistoricalDossier | undefined>(cachedDossier);
  const [loadingDossier, setLoadingDossier] = useState(false);
  const [dossierError, setDossierError] = useState<string | null>(null);
  const [launchStatus, setLaunchStatus] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState(game.personalNote || '');
  const [noteSaved, setNoteSaved] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [audioAlbums, setAudioAlbums] = useState<ChiptuneAlbum[]>([]);
  const [selectedAudioAlbum, setSelectedAudioAlbum] = useState<ChiptuneAlbum | null>(null);
  const [audioTracks, setAudioTracks] = useState<ChiptuneTrack[]>([]);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [videoFailed, setVideoFailed] = useState(false);
  const resolvedVideo = useResolvedMediaUrl(game.video);
  const resolvedManual = useResolvedMediaUrl(game.manual);

  useEffect(() => {
    setDossier(cachedDossier);
    setDossierError(null);
    setMediaMode('image');
    setNoteDraft(game.personalNote || '');
    setLaunchStatus(null);
    setAudioAlbums([]);
    setSelectedAudioAlbum(null);
    setAudioTracks([]);
    setAudioError(null);
    setVideoFailed(false);
  }, [game.id, cachedDossier, game.personalNote]);

  const audioMachineGroups = useMemo(() => {
    const groups: Array<{
      machine: string;
      isPriority: boolean;
      albums: ChiptuneAlbum[];
    }> = [];
    const byKey = new Map<string, number>();

    for (const album of audioAlbums) {
      const machineLabel = (album.machine || 'Autres machines').trim();
      const key = `${album.isPriorityMachine ? '1' : '0'}::${machineLabel.toLowerCase()}`;
      const existingIdx = byKey.get(key);
      if (existingIdx !== undefined) {
        groups[existingIdx].albums.push(album);
      } else {
        byKey.set(key, groups.length);
        groups.push({
          machine: machineLabel,
          isPriority: Boolean(album.isPriorityMachine),
          albums: [album],
        });
      }
    }
    return groups;
  }, [audioAlbums]);

  const loadTracksForAlbum = async (album: ChiptuneAlbum) => {
    setSelectedAudioAlbum(album);
    setAudioTracks([]);
    setAudioError(null);
    setLoadingAudio(true);
    try {
      const tracksRes = await fetch(
        apiUrl(`/api/chiptunes/tracks/${encodeURIComponent(album.identifier)}`)
      );
      const ct = tracksRes.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        setAudioError('Le lecteur audio requiert le serveur local Node.');
        return;
      }
      const tracksData = (await tracksRes.json()) as {tracks?: ChiptuneTrack[]; error?: string};
      if (!tracksRes.ok || !tracksData.tracks || tracksData.tracks.length === 0) {
        setAudioError('Aucune piste audio lisible dans cet album.');
        return;
      }
      setAudioTracks(tracksData.tracks);
    } catch {
      setAudioError('Impossible de charger les pistes de cet album.');
    } finally {
      setLoadingAudio(false);
    }
  };

  const loadGameSoundtrack = async () => {
    setMediaMode('audio');
    if (audioAlbums.length > 0 || loadingAudio) return;
    setLoadingAudio(true);
    setAudioError(null);
    try {
      const params = new URLSearchParams({
        q: game.name,
        system: game.system,
        systemName: game.systemName,
      });
      const searchRes = await fetch(apiUrl(`/api/chiptunes/search?${params.toString()}`));
      const ct = searchRes.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        setAudioError(
          'Les archives musicales nécessitent le serveur Node (indisponible en mode GitHub Pages seul).'
        );
        return;
      }
      const searchData = (await searchRes.json()) as {albums?: ChiptuneAlbum[]; error?: string};
      if (!searchRes.ok || !searchData.albums || searchData.albums.length === 0) {
        setAudioError('Aucune bande-son trouvée sur Zophar, VGMRips, chiptune.app ou Archive.org.');
        return;
      }
      setAudioAlbums(searchData.albums);
      await loadTracksForAlbum(searchData.albums[0]);
    } catch {
      setAudioError('Archives RetroTunes injoignables.');
    } finally {
      setLoadingAudio(false);
    }
  };

  const fetchHistoricalDossier = async () => {
    setLoadingDossier(true);
    setDossierError(null);
    try {
      const res = await fetch(apiUrl('/api/history/dossier'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          game,
          catalogContext: allGames.map((g) => ({
            id: g.id,
            name: g.name,
            systemName: g.systemName,
            releaseYear: g.releaseYear,
            developer: g.developer,
            genre: g.genre,
          })),
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        setDossierError(
          "La génération d'éléments historiques par IA nécessite le serveur Node (avec clé Gemini configurée)."
        );
        return;
      }
      const data = (await res.json()) as {dossier?: HistoricalDossier; error?: string};
      if (!res.ok || !data.dossier) {
        setDossierError(data.error || "Impossible de consulter l'historien pour ce jeu.");
        return;
      }
      setDossier(data.dossier);
      await onDossierLoaded(data.dossier);
    } catch {
      setDossierError('Connexion au serveur requise pour générer un nouveau dossier.');
    } finally {
      setLoadingDossier(false);
    }
  };

  const handleLaunchOnBatocera = async () => {
    if (!connectionConfig.serverUrl || !game.path) return;
    setLaunchStatus('Lancement…');
    try {
      const res = await fetch(apiUrl('/api/batocera/launch'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          serverUrl: connectionConfig.serverUrl,
          romPath: game.path,
        }),
      });
      const data = (await res.json()) as {ok?: boolean; message?: string; error?: string};
      setLaunchStatus(
        res.ok && data.ok
          ? data.message || 'Lancé sur Batocera.'
          : data.error || 'Échec du lancement.'
      );
    } catch {
      setLaunchStatus('Batocera injoignable.');
    }
  };

  const handleSaveNote = async () => {
    await onUpdateGame({...game, personalNote: noteDraft});
    setNoteSaved(true);
    setTimeout(() => setNoteSaved(false), 1800);
  };

  const openHistoryTab = (tab: 'history' | 'parallels') => {
    setActiveTab(tab);
    if (!dossier && !loadingDossier) {
      void fetchHistoricalDossier();
    }
  };

  return (
    <div className="space-y-3 pb-6">
      {/* Compact Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#94A3C4]/15 bg-[#0E1628] px-3 text-xs font-medium text-[#EEF2FA]"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-[#5EA2F8]" />
          <span>Retour</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateGame({...game, favorite: !game.favorite})}
            className={`min-h-[38px] inline-flex items-center gap-1 rounded-lg border px-2.5 text-xs ${
              game.favorite
                ? 'border-[#E07A5F] bg-[#E07A5F]/15 text-[#EEF2FA]'
                : 'border-[#94A3C4]/15 bg-[#0E1628] text-[#94A3C4]'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${game.favorite ? 'fill-[#E07A5F] text-[#E07A5F]' : ''}`} />
            <span className="hidden sm:inline">Favori</span>
          </button>

          <button
            type="button"
            onClick={() => onCompareWith(game)}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#5EA2F8]/40 bg-[#5EA2F8]/10 px-2.5 text-xs font-medium text-[#5EA2F8]"
          >
            <GitCompareArrows className="h-3.5 w-3.5" />
            <span>Parallèle</span>
          </button>
        </div>
      </div>

      {/* Compact Layout: Media + Content Tabs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        <div className="lg:col-span-5 space-y-2">
          <div className="overflow-hidden rounded-xl border border-[#94A3C4]/15 bg-[#0E1628]">
            {mediaMode === 'video' ? (
              resolvedVideo && !videoFailed ? (
                <div className="aspect-[4/3] bg-black">
                  <video
                    src={resolvedVideo}
                    controls
                    autoPlay
                    playsInline
                    onError={() => setVideoFailed(true)}
                    className="h-full w-full object-contain"
                  />
                </div>
              ) : (
                <div className="aspect-[4/3] flex flex-col items-center justify-center gap-2 bg-[#070B14] p-4 text-center text-xs">
                  <p className="text-[#EEF2FA] font-medium">Vidéo non accessible</p>
                  <p className="text-[11px] text-[#94A3C4]">
                    {!resolvedVideo
                      ? 'Configurez l’URL HTTP publique du serveur ou autorisez la lecture du dossier local.'
                      : 'Le serveur Batocera ou le format vidéo ne répond pas.'}
                  </p>
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="min-h-[36px] rounded-lg border border-[#5EA2F8]/45 px-3 text-xs text-[#5EA2F8]"
                    >
                      Ouvrir Paramètres
                    </button>
                  )}
                </div>
              )
            ) : mediaMode === 'manual' ? (
              resolvedManual ? (
                <div className="aspect-[3/4] bg-[#070B14]">
                  <iframe
                    title={`Manuel de ${game.name}`}
                    src={resolvedManual}
                    className="h-full w-full border-0"
                  />
                </div>
              ) : (
                <div className="aspect-[4/3] flex flex-col items-center justify-center gap-2 bg-[#070B14] p-4 text-center text-xs">
                  <p className="text-[#EEF2FA] font-medium">Manuel non accessible</p>
                  <p className="text-[11px] text-[#94A3C4]">
                    Configurez l’URL HTTP publique ou réautorisez le dossier local.
                  </p>
                </div>
              )
            ) : mediaMode === 'audio' ? (
              <div className="min-h-[300px] max-h-[520px] flex flex-col bg-[#070B14]">
                <div className="flex items-center justify-between gap-2 border-b border-[#34D399]/20 bg-[#0E1628] px-3 py-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-[#EEF2FA] truncate">
                      {selectedAudioAlbum?.title || `Musiques · ${game.name}`}
                    </div>
                    <div className="text-[10px] text-[#34D399] truncate">
                      {audioAlbums.length > 0
                        ? `${audioAlbums.length} source(s) · ${audioMachineGroups.length} machine(s) · priorité ${game.systemName}`
                        : `Recherche multi-sites (${game.systemName} prioritaire)`}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {selectedAudioAlbum && (
                      <a
                        href={selectedAudioAlbum.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Ouvrir la source"
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-[#94A3C4]/20 text-[#94A3C4] hover:text-[#34D399]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {audioTracks.length > 0 && onPlayTrackList && (
                      <button
                        type="button"
                        onClick={() => onPlayTrackList(audioTracks, 0)}
                        className="min-h-[28px] rounded-md bg-[#34D399] px-2.5 text-[11px] font-semibold text-[#060B16]"
                      >
                        Tout lire
                      </button>
                    )}
                  </div>
                </div>

                {/* All Referenced Sources Classified by Machine (Priority on Game's Machine) */}
                {audioMachineGroups.length > 0 && (
                  <div className="max-h-[195px] overflow-y-auto border-b border-[#94A3C4]/15 bg-[#0B1120] p-2 space-y-2">
                    {audioMachineGroups.map((group) => (
                      <div key={`${group.isPriority ? 'p' : 'o'}-${group.machine}`} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 px-1">
                          <span
                            className={`text-[10px] font-semibold uppercase tracking-wide ${
                              group.isPriority ? 'text-[#34D399]' : 'text-[#94A3C4]'
                            }`}
                          >
                            {group.isPriority ? `★ ${group.machine} (Machine du jeu)` : group.machine}
                          </span>
                          <span className="font-mono-tabular text-[10px] text-[#94A3C4]/70">
                            {group.albums.length}
                          </span>
                        </div>
                        <div className="space-y-1">
                          {group.albums.map((alb) => {
                            const isSelected = selectedAudioAlbum?.identifier === alb.identifier;
                            const badgeColor =
                              alb.provider === 'zophar.net'
                                ? 'border-[#FBBF24]/40 bg-[#FBBF24]/15 text-[#FBBF24]'
                                : alb.provider === 'vgmrips'
                                  ? 'border-[#34D399]/40 bg-[#34D399]/15 text-[#34D399]'
                                  : alb.provider === 'chiptune.app'
                                    ? 'border-[#5EA2F8]/40 bg-[#5EA2F8]/15 text-[#5EA2F8]'
                                    : 'border-[#A78BFA]/40 bg-[#A78BFA]/15 text-[#A78BFA]';
                            const badgeText =
                              alb.provider === 'zophar.net'
                                ? 'Zophar'
                                : alb.provider === 'vgmrips'
                                  ? 'VGMRips'
                                  : alb.provider === 'chiptune.app'
                                    ? 'chiptune.app'
                                    : 'Archive';
                            return (
                              <button
                                key={alb.identifier}
                                type="button"
                                onClick={() => void loadTracksForAlbum(alb)}
                                className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                                  isSelected
                                    ? 'border-[#34D399] bg-[#15213B] text-[#EEF2FA]'
                                    : group.isPriority
                                      ? 'border-[#34D399]/25 bg-[#0E1628] text-[#EEF2FA] hover:border-[#34D399]/60'
                                      : 'border-[#94A3C4]/12 bg-[#0E1628]/80 text-[#94A3C4] hover:text-[#EEF2FA]'
                                }`}
                              >
                                <span className="text-[11px] font-medium truncate flex-1">
                                  {alb.title}
                                </span>
                                <span className="flex items-center gap-1.5 shrink-0">
                                  {typeof alb.trackCount === 'number' && (
                                    <span className="font-mono-tabular text-[10px] text-[#94A3C4]">
                                      {alb.trackCount}p
                                    </span>
                                  )}
                                  <span
                                    className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${badgeColor}`}
                                  >
                                    {badgeText}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex-1 overflow-y-auto divide-y divide-[#94A3C4]/10 min-h-[140px]">
                  {loadingAudio ? (
                    <div className="flex h-full min-h-[130px] items-center justify-center gap-2 text-xs text-[#94A3C4]">
                      <RefreshCw className="h-4 w-4 animate-spin text-[#34D399]" />
                      <span>Chargement des sources & pistes…</span>
                    </div>
                  ) : audioError ? (
                    <div className="flex h-full min-h-[130px] items-center justify-center p-4 text-center text-xs text-[#94A3C4]">
                      {audioError}
                    </div>
                  ) : (
                    audioTracks.map((t, idx) => {
                      const isCurrent = activeTrack?.id === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            if (isCurrent) {
                              onToggleAudioPlay?.();
                            } else {
                              onPlayTrackList?.(audioTracks, idx);
                            }
                          }}
                          className={`flex min-h-[38px] w-full items-center gap-2 px-3 py-1.5 text-left text-xs ${
                            isCurrent ? 'bg-[#15213B] text-[#34D399]' : 'text-[#EEF2FA] hover:bg-[#0E1628]'
                          }`}
                        >
                          {isCurrent && isPlayingAudio ? (
                            <Pause className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
                          ) : (
                            <Play className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
                          )}
                          <span className="truncate flex-1">{t.title}</span>
                          {t.format && (
                            <span className="font-mono-tabular text-[10px] text-[#94A3C4] shrink-0">
                              {t.format}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <GameArtwork game={game} aspect="landscape" showBadges={false} />
            )}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => setMediaMode('image')}
              className={`min-h-[38px] flex items-center justify-center gap-1 rounded-lg border text-xs ${
                mediaMode === 'image'
                  ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                  : 'border-[#94A3C4]/15 bg-[#0E1628] text-[#94A3C4]'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              <span className="truncate">Jaquette</span>
            </button>
            <button
              type="button"
              disabled={!game.video}
              onClick={() => setMediaMode('video')}
              className={`min-h-[38px] flex items-center justify-center gap-1 rounded-lg border text-xs disabled:opacity-40 ${
                mediaMode === 'video'
                  ? 'border-[#A78BFA] bg-[#A78BFA]/15 text-[#A78BFA]'
                  : 'border-[#94A3C4]/15 bg-[#0E1628] text-[#94A3C4]'
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              <span className="truncate">Vidéo</span>
            </button>
            <button
              type="button"
              disabled={!game.manual}
              onClick={() => setMediaMode('manual')}
              className={`min-h-[38px] flex items-center justify-center gap-1 rounded-lg border text-xs disabled:opacity-40 ${
                mediaMode === 'manual'
                  ? 'border-[#FBBF24] bg-[#FBBF24]/15 text-[#FBBF24]'
                  : 'border-[#94A3C4]/15 bg-[#0E1628] text-[#94A3C4]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="truncate">Manuel</span>
            </button>
            <button
              type="button"
              onClick={loadGameSoundtrack}
              className={`min-h-[38px] flex items-center justify-center gap-1 rounded-lg border text-xs ${
                mediaMode === 'audio'
                  ? 'border-[#34D399] bg-[#34D399]/15 text-[#34D399]'
                  : 'border-[#94A3C4]/15 bg-[#0E1628] text-[#94A3C4]'
              }`}
            >
              <Headphones className="h-3.5 w-3.5" />
              <span className="truncate">Audio</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-3">
          <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3.5 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#5EA2F8]">
              <span>{game.systemName}</span>
              {game.releaseYear && <span className="font-mono-tabular">· {game.releaseYear}</span>}
              {game.developer && <span className="text-[#94A3C4]">· {game.developer}</span>}
            </div>
            <h1 className="font-editorial text-2xl font-medium text-[#EEF2FA] leading-tight">
              {game.name}
            </h1>

            {connectionConfig.serverUrl &&
              connectionConfig.syncMode === 'batocera' &&
              game.source === 'batocera' && (
                <div className="pt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLaunchOnBatocera}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[#5EA2F8] px-3 text-xs font-semibold text-[#060B16]"
                  >
                    <Tv className="h-3.5 w-3.5" />
                    <span>Lancer sur Batocera</span>
                  </button>
                  {launchStatus && <span className="text-[11px] text-[#94A3C4]">{launchStatus}</span>}
                </div>
              )}
          </div>

          {/* 4 Compact Tabs */}
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-1">
            {[
              {id: 'fiche', label: 'Fiche'},
              {id: 'history', label: 'Histoire'},
              {id: 'parallels', label: 'Parallèles'},
              {id: 'notes', label: 'Notes'},
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (t.id === 'history' || t.id === 'parallels') {
                    openHistoryTab(t.id);
                  } else {
                    setActiveTab(t.id as 'fiche' | 'notes');
                  }
                }}
                className={`min-h-[36px] rounded-lg text-xs font-medium ${
                  activeTab === t.id
                    ? 'bg-[#15213B] text-[#5EA2F8]'
                    : 'text-[#94A3C4] hover:text-[#EEF2FA]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeTab === 'fiche' && (
            <div className="space-y-2.5">
              <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3.5">
                <p className="text-xs sm:text-sm leading-relaxed text-[#EEF2FA]/90">
                  {game.desc}
                </p>
              </div>
              <dl className="divide-y divide-[#94A3C4]/12 rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] px-3.5 text-xs">
                <div className="flex justify-between py-2">
                  <dt className="text-[#94A3C4]">Genre</dt>
                  <dd className="text-[#EEF2FA]">{game.genre || '—'}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#94A3C4]">Éditeur</dt>
                  <dd className="text-[#EEF2FA]">{game.publisher || '—'}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#94A3C4]">Joueurs</dt>
                  <dd className="font-mono-tabular text-[#EEF2FA]">{game.players || '1'}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#94A3C4]">Note</dt>
                  <dd className="font-mono-tabular text-[#5EA2F8]">
                    {game.rating !== undefined ? `${Math.round(game.rating * 100)} / 100` : '—'}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {(activeTab === 'history' || activeTab === 'parallels') && (
            <div className="space-y-2.5">
              {loadingDossier ? (
                <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-6 text-center space-y-2">
                  <Sparkles className="mx-auto h-5 w-5 text-[#5EA2F8] animate-pulse" />
                  <p className="text-xs text-[#EEF2FA]">Rédaction du dossier historique…</p>
                </div>
              ) : dossierError ? (
                <div className="rounded-xl border border-[#E07A5F]/40 bg-[#E07A5F]/10 p-3.5 space-y-2">
                  <p className="text-xs text-[#EEF2FA]">{dossierError}</p>
                  <button
                    type="button"
                    onClick={fetchHistoricalDossier}
                    className="min-h-[38px] rounded-lg bg-[#5EA2F8] px-3 text-xs font-semibold text-[#060B16]"
                  >
                    Réessayer
                  </button>
                </div>
              ) : !dossier ? (
                <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-5 text-center">
                  <button
                    type="button"
                    onClick={fetchHistoricalDossier}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[#5EA2F8] px-4 text-xs font-semibold text-[#060B16]"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Générer le dossier historique</span>
                  </button>
                </div>
              ) : activeTab === 'history' ? (
                <div className="space-y-2">
                  {[
                    {
                      key: 'era',
                      title: '01. Contexte & Créateurs',
                      body: `${dossier.eraContext}\n\n${dossier.creatorsAndStudio.keyCreators.join(' · ')} — ${dossier.creatorsAndStudio.studioStory}`,
                    },
                    {
                      key: 'tech',
                      title: '02. Technique, Graphismes & Game Design',
                      body: `${dossier.graphicsAndTech.hardwareNotes} ${dossier.graphicsAndTech.visualInnovations}\n\nGame design : ${dossier.gameDesignEvolution.coreMechanics} ${dossier.gameDesignEvolution.legacyAndInfluence}`,
                    },
                    {
                      key: 'fate',
                      title: '03. Succès, Arcade & Adaptations',
                      body: `${dossier.commercialFate.verdictLabel} — ${dossier.commercialFate.explanation}\n\nArcade/Console : ${dossier.arcadeVsConsole.comparison}\n\nAdaptations : ${dossier.mediaAdaptations.details}`,
                    },
                    {
                      key: 'anecdotes',
                      title: `04. Anecdotes (${dossier.anecdotes.length})`,
                      body: dossier.anecdotes
                        .map((a) => `• ${a.title} : ${a.detail}`)
                        .join('\n\n'),
                    },
                  ].map((sec) => {
                    const isOpen = openSection === sec.key;
                    return (
                      <div
                        key={sec.key}
                        className="overflow-hidden rounded-xl border border-[#94A3C4]/15 bg-[#0E1628]"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenSection(isOpen ? '' : sec.key)}
                          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[#EEF2FA] hover:bg-[#15213B]/50"
                        >
                          <span>{sec.title}</span>
                          {isOpen ? (
                            <ChevronUp className="h-4 w-4 text-[#94A3C4]" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-[#94A3C4]" />
                          )}
                        </button>
                        {isOpen && (
                          <div className="border-t border-[#94A3C4]/12 p-3.5 text-xs leading-relaxed text-[#EEF2FA]/90 whitespace-pre-line">
                            {sec.body}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  {dossier.collectionParallels.map((p, idx) => {
                    const target = allGames.find(
                      (g) =>
                        g.id === p.targetGameId ||
                        g.name.toLowerCase() === p.targetGameName.toLowerCase()
                    );
                    return (
                      <div
                        key={`${p.targetGameId}-${idx}`}
                        className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#5EA2F8] font-medium">{p.axisLabel}</span>
                          {target && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => onCompareWith(game, target)}
                                className="text-[#94A3C4] underline hover:text-[#5EA2F8]"
                              >
                                Comparer
                              </button>
                              <button
                                type="button"
                                onClick={() => onSelectGame(target)}
                                className="font-semibold text-[#EEF2FA] hover:text-[#5EA2F8]"
                              >
                                Ouvrir →
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="font-editorial text-sm text-[#EEF2FA]">
                          {p.targetGameName}
                        </div>
                        <p className="text-xs text-[#EEF2FA]/85">{p.connectionSummary}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'notes' && (
            <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#EEF2FA]">Carnet personnel</span>
                <button
                  type="button"
                  onClick={() => onUpdateGame({...game, played: !game.played})}
                  className={`min-h-[34px] inline-flex items-center gap-1 rounded-lg border px-2.5 text-xs ${
                    game.played
                      ? 'border-[#5EA2F8] bg-[#5EA2F8]/15 text-[#5EA2F8]'
                      : 'border-[#94A3C4]/15 text-[#94A3C4]'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{game.played ? 'Exploré' : 'Marquer exploré'}</span>
                </button>
              </div>
              <textarea
                rows={4}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Vos notes personnelles sur ce jeu…"
                className="w-full rounded-lg border border-[#94A3C4]/15 bg-[#070B14] p-2.5 text-xs text-[#EEF2FA] placeholder:text-[#94A3C4]/50 focus:border-[#5EA2F8] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSaveNote}
                className="min-h-[38px] rounded-lg bg-[#5EA2F8] px-4 text-xs font-semibold text-[#060B16]"
              >
                {noteSaved ? 'Enregistré' : 'Enregistrer'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
