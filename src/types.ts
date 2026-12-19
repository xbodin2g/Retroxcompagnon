export type HistoricalAxis =
  | 'same_creator'
  | 'same_studio'
  | 'same_era'
  | 'graphics_evolution'
  | 'game_design_evolution'
  | 'arcade_vs_console'
  | 'commercial_destiny'
  | 'media_adaptation';

export const HISTORICAL_AXIS_LABELS: Record<HistoricalAxis, string> = {
  same_creator: 'Même créateur',
  same_studio: 'Même studio',
  same_era: 'Sortie contemporaine',
  graphics_evolution: 'Évolution graphique',
  game_design_evolution: 'Évolution du game design',
  arcade_vs_console: 'Arcade vers console',
  commercial_destiny: 'Succès & échecs commerciaux',
  media_adaptation: 'Adaptation cinéma & séries',
};

export interface GameRecord {
  id: string;
  name: string;
  system: string;
  systemName: string;
  path: string;
  releaseYear?: number;
  releaseDate?: string;
  developer?: string;
  publisher?: string;
  genre?: string;
  players?: string;
  rating?: number;
  desc: string;
  image?: string;
  thumbnail?: string;
  marquee?: string;
  video?: string;
  manual?: string;
  source: 'batocera' | 'xml' | 'demo';
  favorite?: boolean;
  played?: boolean;
  personalNote?: string;
  curatorialPlate?: 'castlevania' | 'afterburner' | 'samurai' | 'metroid' | 'streetofrage' | 'archival';
  eraTag?: string;
}

export interface CollectionParallel {
  targetGameId: string;
  targetGameName: string;
  axis: HistoricalAxis;
  axisLabel: string;
  connectionSummary: string;
  contrastHighlight: string;
}

export interface HistoricalAnecdote {
  title: string;
  detail: string;
  category: string;
}

export interface AnecdoteEntry {
  id: string;
  gameId: string;
  gameName: string;
  systemName?: string;
  releaseYear?: number;
  title: string;
  detail: string;
  category: string;
  topic?: string;
  createdAt?: string;
}

export interface HistoricalDossier {
  dossierId?: string;
  focusAngle?: string;
  gameId: string;
  gameName: string;
  generatedAt: string;
  eraContext: string;
  creatorsAndStudio: {
    keyCreators: string[];
    studioStory: string;
    signatureStyle: string;
  };
  graphicsAndTech: {
    hardwareNotes: string;
    visualInnovations: string;
    audioNotes: string;
  };
  gameDesignEvolution: {
    coreMechanics: string;
    legacyAndInfluence: string;
    predecessors: string[];
    successors: string[];
  };
  commercialFate: {
    outcome: 'succes_majeur' | 'succes_estime' | 'echec_commercial' | 'culte_tardif';
    verdictLabel: string;
    explanation: string;
    salesContext: string;
  };
  arcadeVsConsole: {
    isArcadeOrigin: boolean;
    comparison: string;
  };
  mediaAdaptations: {
    hasAdaptations: boolean;
    details: string;
  };
  anecdotes: HistoricalAnecdote[];
  collectionParallels: CollectionParallel[];
}

export interface HistoricalComparison {
  gameAId: string;
  gameBId: string;
  headline: string;
  sharedAxes: string[];
  synthesis: string;
  graphicsComparison: string;
  gameDesignComparison: string;
  commercialComparison: string;
  creatorsAndContext: string;
  surprisingLink: string;
  focusAxis?: string;
  createdAt?: string;
}

export interface CuratedExhibition {
  id: string;
  title: string;
  subtitle: string;
  axis: HistoricalAxis;
  curatorialNote: string;
  gameIds: string[];
  topic?: string;
  createdAt?: string;
}

export interface QuizQuestion {
  id: string;
  gameId: string;
  gameName: string;
  axis: HistoricalAxis;
  axisLabel: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: 'classique' | 'erudit' | 'conservateur';
}

export interface BatoceraConnectionConfig {
  serverUrl: string;
  ftpUser?: string;
  ftpPass?: string;
  lastSyncedAt?: string;
  connectedSystems: string[];
  syncMode: 'batocera' | 'roms-dir' | 'xml' | 'demo';
}

export interface QuizStats {
  totalAnswered: number;
  totalCorrect: number;
  bestStreak: number;
  currentStreak: number;
  masteredGameIds: string[];
}

export interface ChiptuneAlbum {
  identifier: string;
  title: string;
  creator?: string;
  machine?: string;
  isPriorityMachine?: boolean;
  downloads?: number;
  trackCount?: number;
  provider?: 'chiptune.app' | 'vgmrips' | 'zophar.net' | 'archive.org';
  sourceUrl: string;
}

export interface ChiptuneTrack {
  id: string;
  albumIdentifier: string;
  albumTitle: string;
  title: string;
  artist?: string;
  format?: string;
  trackNumber: number;
  durationSeconds?: number;
  streamUrl: string;
}

export interface ChiptuneBrowseNode {
  name: string;
  path: string;
  type: 'directory' | 'file';
  count?: number;
  size?: number;
  format?: string;
  streamUrl?: string;
  sourceUrl?: string;
}

export interface ArchiveSnapshot {
  format: 'batocera-archive-json';
  version: 1;
  exportedAt: string | null;
  games: GameRecord[];
  dossiers: Record<string, HistoricalDossier>;
  dossierArchive?: HistoricalDossier[];
  comparisons: HistoricalComparison[];
  exhibitions: CuratedExhibition[];
  anecdotes: AnecdoteEntry[];
  quizStats?: QuizStats;
  connectionConfig?: Omit<BatoceraConnectionConfig, 'ftpPass'>;
}


