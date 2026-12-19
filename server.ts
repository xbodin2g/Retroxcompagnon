import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import fsp from 'fs/promises';
import https from 'https';
import path from 'path';
import crypto from 'crypto';
import {execFile} from 'child_process';
import {promisify} from 'util';
import {Readable, Writable} from 'stream';
import type {ReadableStream as WebReadableStream} from 'stream/web';
import {fileURLToPath} from 'url';
import * as ftp from 'basic-ftp';
import {GoogleGenAI} from '@google/genai';
import {XMLParser} from 'fast-xml-parser';
import type {
  AnecdoteEntry,
  BatoceraConnectionConfig,
  ChiptuneAlbum,
  ChiptuneBrowseNode,
  ChiptuneTrack,
  CuratedExhibition,
  GameRecord,
  HistoricalComparison,
  HistoricalDossier,
  QuizQuestion,
  QuizStats,
} from './src/types.ts';
import {cleanAndDeduplicateGames, shouldExcludeGameEntry} from './src/lib/catalogCleanup.ts';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-helium';
const GEMINI_TIMEOUT_MS = 45_000;
const ARCHIVE_STATE_FILE = path.resolve(__dirname, '.data', 'archive-state.json');
const CHIPTUNE_CACHE_DIR = '/tmp/chiptune-mp3-cache';
const FTP_MEDIA_CACHE_DIR = '/tmp/batocera-ftp-cache';

const ftpCredsByHost = new Map<string, {user: string; password: string}>();

function rememberFtpCredentials(rawUrl?: string, ftpUser?: string, ftpPass?: string) {
  if (!rawUrl) return;
  try {
    const normalized = rawUrl.trim();
    if (!/^(ftpes|ftps|ftp):\/\//i.test(normalized)) return;
    const parsed = new URL(normalized);
    const hostKey = `${parsed.hostname.toLowerCase()}:${parsed.port || (parsed.protocol === 'ftps:' ? '990' : '21')}`;
    const urlUser = parsed.username ? decodeURIComponent(parsed.username) : '';
    const existing = ftpCredsByHost.get(hostKey);
    let user = urlUser || ftpUser?.trim() || '';
    if (
      !urlUser &&
      existing &&
      user &&
      existing.user.toLowerCase() === user.toLowerCase() &&
      existing.user !== user
    ) {
      user = existing.user;
    }
    const password = parsed.password ? decodeURIComponent(parsed.password) : ftpPass || '';
    if (user || password) {
      ftpCredsByHost.set(hostKey, {user: user || existing?.user || 'anonymous', password: password || existing?.password || ''});
    }
  } catch {
    // ignore malformed URL
  }
}

function isFtpProtocolUrl(raw?: string): boolean {
  return Boolean(raw && /^(ftpes|ftps|ftp):\/\//i.test(raw.trim()));
}

interface FtpTarget {
  protocol: 'ftpes:' | 'ftps:' | 'ftp:';
  host: string;
  port: number;
  user: string;
  password: string;
  secure: boolean | 'implicit';
  remotePath: string;
}

function parseFtpTarget(
  rawUrl: string,
  overrideCreds?: {user?: string; password?: string}
): FtpTarget {
  const parsed = new URL(rawUrl.trim());
  const protocol = parsed.protocol.toLowerCase() as 'ftpes:' | 'ftps:' | 'ftp:';
  const port = parsed.port ? Number(parsed.port) : protocol === 'ftps:' ? 990 : 21;
  const hostKey = `${parsed.hostname.toLowerCase()}:${port}`;
  const stored = ftpCredsByHost.get(hostKey);

  const urlUser = parsed.username ? decodeURIComponent(parsed.username) : '';
  const overrideUser = overrideCreds?.user?.trim() || '';
  let user = urlUser || overrideUser || stored?.user || 'anonymous';
  if (
    !urlUser &&
    stored &&
    overrideUser &&
    stored.user.toLowerCase() === overrideUser.toLowerCase() &&
    stored.user === stored.user.toLowerCase()
  ) {
    user = stored.user;
  }

  const password =
    (parsed.password ? decodeURIComponent(parsed.password) : '') ||
    overrideCreds?.password ||
    stored?.password ||
    'anonymous@';

  const secure: boolean | 'implicit' =
    protocol === 'ftpes:' ? true : protocol === 'ftps:' ? 'implicit' : false;

  const decodedPath = decodeURIComponent(parsed.pathname || '/').replace(/\/+$/, '') || '/';
  return {
    protocol,
    host: parsed.hostname,
    port,
    user,
    password,
    secure,
    remotePath: decodedPath,
  };
}

let activeFtpOps = 0;
const ftpWaitQueue: Array<() => void> = [];

async function runWithFtpSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeFtpOps >= 3) {
    await new Promise<void>((resolve) => ftpWaitQueue.push(resolve));
  }
  activeFtpOps += 1;
  try {
    return await fn();
  } finally {
    activeFtpOps -= 1;
    const next = ftpWaitQueue.shift();
    if (next) next();
  }
}

async function connectFtpClient(target: FtpTarget): Promise<{client: ftp.Client; effectiveUser: string}> {
  const client = new ftp.Client(12000);
  try {
    await client.access({
      host: target.host,
      port: target.port,
      user: target.user,
      password: target.password,
      secure: target.secure,
      secureOptions: {rejectUnauthorized: false},
    });
    const hostKey = `${target.host.toLowerCase()}:${target.port}`;
    ftpCredsByHost.set(hostKey, {user: target.user, password: target.password});
    return {client, effectiveUser: target.user};
  } catch (err) {
    client.close();
    const code = (err as {code?: number})?.code;
    const lower = target.user.toLowerCase();
    if (code === 530 && lower !== target.user) {
      const retryClient = new ftp.Client(12000);
      try {
        await retryClient.access({
          host: target.host,
          port: target.port,
          user: lower,
          password: target.password,
          secure: target.secure,
          secureOptions: {rejectUnauthorized: false},
        });
        const hostKey = `${target.host.toLowerCase()}:${target.port}`;
        ftpCredsByHost.set(hostKey, {user: lower, password: target.password});
        return {client: retryClient, effectiveUser: lower};
      } catch (retryErr) {
        retryClient.close();
        throw retryErr;
      }
    }
    throw err;
  }
}

async function withFtpClient<T>(
  target: FtpTarget,
  fn: (client: ftp.Client, effectiveUser: string) => Promise<T>
): Promise<T> {
  return runWithFtpSlot(async () => {
    const {client, effectiveUser} = await connectFtpClient(target);
    try {
      return await fn(client, effectiveUser);
    } finally {
      client.close();
    }
  });
}

async function ftpListDir(client: ftp.Client, remoteDir: string): Promise<ftp.FileInfo[]> {
  const cleanDir = remoteDir && remoteDir !== '' ? remoteDir : '/';
  await client.cd(cleanDir);
  return await client.list();
}

async function ftpDownloadToBuffer(client: ftp.Client, remoteFilePath: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const sink = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      cb();
    },
  });
  await client.downloadTo(sink, remoteFilePath);
  return Buffer.concat(chunks);
}

async function pruneDirCache(dirPath: string, maxFiles = 50): Promise<void> {
  try {
    const names = await fsp.readdir(dirPath);
    if (names.length <= maxFiles) return;
    const stats = await Promise.all(
      names.map(async (n) => {
        const full = path.join(dirPath, n);
        const st = await fsp.stat(full).catch(() => null);
        return st ? {full, mtimeMs: st.mtimeMs} : null;
      })
    );
    const sorted = stats
      .filter((x): x is {full: string; mtimeMs: number} => x !== null)
      .sort((a, b) => a.mtimeMs - b.mtimeMs);
    const removeCount = Math.max(0, sorted.length - maxFiles);
    for (let i = 0; i < removeCount; i += 1) {
      await fsp.unlink(sorted[i].full).catch(() => undefined);
    }
  } catch {
    // ignore cleanup errors
  }
}

async function ftpDownloadToCache(
  target: FtpTarget,
  overrideCreds?: {user?: string; password?: string}
): Promise<string> {
  const resolvedTarget = overrideCreds
    ? parseFtpTarget(
        `${target.protocol}//${target.host}:${target.port}${target.remotePath}`,
        overrideCreds
      )
    : target;
  await fsp.mkdir(FTP_MEDIA_CACHE_DIR, {recursive: true});
  const ext = getFileExtension(resolvedTarget.remotePath) || 'bin';
  const hash = crypto
    .createHash('sha1')
    .update(`${resolvedTarget.protocol}//${resolvedTarget.host}:${resolvedTarget.port}${resolvedTarget.remotePath}`)
    .digest('hex');
  const cachedFile = path.join(FTP_MEDIA_CACHE_DIR, `${hash}.${ext}`);
  if (fs.existsSync(cachedFile)) {
    return cachedFile;
  }

  const tmpFile = path.join(FTP_MEDIA_CACHE_DIR, `${hash}.tmp.${ext}`);
  await withFtpClient(resolvedTarget, async (client) => {
    await client.downloadTo(tmpFile, resolvedTarget.remotePath);
  });
  await fsp.rename(tmpFile, cachedFile);
  void pruneDirCache(FTP_MEDIA_CACHE_DIR, 60);
  return cachedFile;
}

const CHIPTUNE_SYNTH_EXTS = new Set([
  'spc',
  'vgz',
  'vgm',
  'nsf',
  'nsfe',
  'gbs',
  'ay',
  'hes',
  'kss',
  'sap',
  'gym',
  'mod',
  'xm',
  's3m',
  'it',
  'mptm',
  'stm',
  'med',
  '669',
]);
const DIRECT_AUDIO_EXTS = new Set(['mp3', 'ogg', 'm4a', 'wav', 'flac']);

interface PersistedArchiveState {
  games: GameRecord[];
  connectionConfig: BatoceraConnectionConfig;
  quizStats?: QuizStats;
  updatedAt: string;
}

async function readArchiveState(): Promise<PersistedArchiveState | null> {
  try {
    const raw = await fsp.readFile(ARCHIVE_STATE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as PersistedArchiveState;
    if (parsed && Array.isArray(parsed.games)) {
      if (parsed.connectionConfig?.serverUrl) {
        rememberFtpCredentials(
          parsed.connectionConfig.serverUrl,
          parsed.connectionConfig.ftpUser,
          parsed.connectionConfig.ftpPass
        );
      }
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function writeArchiveState(state: PersistedArchiveState): Promise<void> {
  rememberFtpCredentials(
    state.connectionConfig?.serverUrl,
    state.connectionConfig?.ftpUser,
    state.connectionConfig?.ftpPass
  );
  await fsp.mkdir(path.dirname(ARCHIVE_STATE_FILE), {recursive: true});
  const tmp = `${ARCHIVE_STATE_FILE}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(state), 'utf-8');
  await fsp.rename(tmp, ARCHIVE_STATE_FILE);
}

function getFileExtension(filenameOrUrl: string): string {
  const clean = filenameOrUrl.split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  return idx !== -1 ? clean.slice(idx + 1).toLowerCase() : '';
}

function isPlayableAudioExt(ext: string): boolean {
  return CHIPTUNE_SYNTH_EXTS.has(ext) || DIRECT_AUDIO_EXTS.has(ext);
}

async function pruneChiptuneCache(maxFiles = 40): Promise<void> {
  await pruneDirCache(CHIPTUNE_CACHE_DIR, maxFiles);
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY manquante. Configurez votre clé dans le panneau Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
  });
}

async function createTimedGeminiInteraction(
  label: string,
  params: {
    system_instruction?: string;
    input: string;
    response_format?: Record<string, unknown>;
    generation_config?: Record<string, unknown>;
  },
  timeoutMs = GEMINI_TIMEOUT_MS
) {
  const ai = getGeminiClient();
  const started = Date.now();
  console.log(`[gemini:${label}] start (model=${MODEL_NAME}, timeout=${timeoutMs}ms)`);

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const call = ai.interactions.create({
      ...params,
      model: MODEL_NAME,
      store: false,
      generation_config: {
        thinking_level: 'low',
        ...(params.generation_config || {}),
      },
    } as Parameters<GoogleGenAI['interactions']['create']>[0]);

    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error('GEMINI_TIMEOUT');
        reject(err);
      }, timeoutMs);
    });

    const interaction = await Promise.race([call, timeout]);
    console.log(`[gemini:${label}] done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
    return interaction as {output_text?: string};
  } catch (err) {
    console.error(
      `[gemini:${label}] failed after ${((Date.now() - started) / 1000).toFixed(1)}s:`,
      err instanceof Error ? err.message : String(err)
    );
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function sendGeminiError(res: express.Response, err: unknown, fallbackMessage: string) {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  const statusHint = (err as {status?: number; code?: number})?.status ?? (err as {code?: number})?.code;

  if (raw === 'GEMINI_TIMEOUT' || lower.includes('timeout') || lower.includes('aborted')) {
    return res.status(504).json({
      error:
        'La génération a pris trop de temps (limite de 45s atteinte). Essayez avec un sujet plus ciblé et relancez.',
    });
  }
  if (
    statusHint === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return res.status(429).json({
      error:
        'Quota Gemini temporairement atteint (limite de requêtes ou forfait du jour épuisé). Patientez quelques instants ou sélectionnez une clé API avec facturation activée dans Settings > Secrets.',
    });
  }
  if (
    statusHint === 403 ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('gemini_api_key manquante')
  ) {
    return res.status(403).json({
      error:
        'Clé API Gemini invalide ou non autorisée. Vérifiez la clé configurée dans Settings > Secrets.',
    });
  }
  if (statusHint === 404 || lower.includes('not_found')) {
    return res.status(404).json({
      error: `Modèle Gemini indisponible (${MODEL_NAME}). Vérifiez votre configuration.`,
    });
  }
  return res.status(502).json({
    error: raw || fallbackMessage,
  });
}

function validateExternalUrl(raw: string): URL {
  const trimmed = raw.trim();
  const normalized = /^(https?|ftpes|ftps|ftp):\/\//i.test(trimmed)
    ? trimmed
    : `http://${trimmed}`;
  const parsed = new URL(normalized);
  if (
    parsed.protocol !== 'http:' &&
    parsed.protocol !== 'https:' &&
    parsed.protocol !== 'ftpes:' &&
    parsed.protocol !== 'ftps:' &&
    parsed.protocol !== 'ftp:'
  ) {
    throw new Error('Protocole non supporté (utilisez https://, http:// ou ftpes://).');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.internal')
  ) {
    throw new Error('Adresse réseau non autorisée.');
  }
  return parsed;
}

function parseBatoceraYear(rawDate?: string): number | undefined {
  if (!rawDate) return undefined;
  const match = String(rawDate).match(/^(\d{4})/);
  if (!match) return undefined;
  const year = Number(match[1]);
  return year >= 1970 && year <= 2035 ? year : undefined;
}

function resolveMediaUrl(
  systemDirUrl: string,
  system: string,
  mediaPath?: string
): string | undefined {
  if (!mediaPath || typeof mediaPath !== 'string') return undefined;
  const trimmed = mediaPath.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const cleanDir = systemDirUrl.replace(/\/+$/, '');
  if (trimmed.startsWith('/')) {
    const marker = `/${system}/`;
    const idx = trimmed.indexOf(marker);
    if (idx !== -1) {
      const relativeAfterSystem = trimmed.slice(idx + marker.length);
      return `${cleanDir}/${relativeAfterSystem}`;
    }
    try {
      const origin = new URL(cleanDir).origin;
      return `${origin}${trimmed}`;
    } catch {
      return `${cleanDir}${trimmed}`;
    }
  }
  const rel = trimmed.replace(/^\.\//, '');
  return `${cleanDir}/${rel}`;
}

function parseGamelistXml(
  xmlText: string,
  system: string,
  systemName: string,
  systemDirUrl?: string
): GameRecord[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: true,
    trimValues: true,
  });
  const parsed = parser.parse(xmlText);
  const rawGames = parsed?.gameList?.game;
  if (!rawGames) return [];
  const list = Array.isArray(rawGames) ? rawGames : [rawGames];

  const parsedGames = list
    .filter((g) => g && (g.name || g.path))
    .map((g, idx) => {
      const name = String(g.name || path.basename(String(g.path || `Jeu ${idx + 1}`)));
      const romPath = String(g.path || `./${name}`);
      if (shouldExcludeGameEntry(romPath, name)) {
        return null;
      }
      const releaseDate = g.releasedate ? String(g.releasedate) : undefined;
      const ratingRaw = g.rating !== undefined ? Number(g.rating) : undefined;
      const rating =
        ratingRaw !== undefined && !Number.isNaN(ratingRaw)
          ? Math.max(0, Math.min(1, ratingRaw > 1 ? ratingRaw / 5 : ratingRaw))
          : undefined;

      // Always store relative media references as batocera-rel://<system>/<relPath>
      // so switching HTTP <-> FTPES URLs later updates every media item instantly!
      const makeMediaRef = (rawMedia?: string) => {
        if (!rawMedia || typeof rawMedia !== 'string') return undefined;
        const trimmed = rawMedia.trim().replace(/\\/g, '/');
        if (!trimmed) return undefined;
        if (/^(https?|ftpes|ftps|ftp):\/\//i.test(trimmed)) {
          return `/api/batocera/media?url=${encodeURIComponent(trimmed)}`;
        }
        let rel = trimmed.replace(/^\.\//, '');
        if (trimmed.startsWith('/')) {
          const marker = `/${system}/`;
          const idxMarker = trimmed.indexOf(marker);
          rel =
            idxMarker !== -1
              ? trimmed.slice(idxMarker + marker.length)
              : trimmed.replace(/^\/+/, '');
        }
        return `batocera-rel://${system}/${rel}`;
      };

      return {
        id: `${system}:${g['@_id'] ?? romPath ?? idx}`,
        name,
        system,
        systemName,
        path: romPath,
        releaseYear: parseBatoceraYear(releaseDate),
        releaseDate,
        developer: g.developer ? String(g.developer) : undefined,
        publisher: g.publisher ? String(g.publisher) : undefined,
        genre: g.genre ? String(g.genre) : undefined,
        players: g.players ? String(g.players) : undefined,
        rating,
        desc: g.desc ? String(g.desc) : 'Aucune description scrapée dans gamelist.xml.',
        image: makeMediaRef(g.image ? String(g.image) : undefined),
        thumbnail: makeMediaRef(g.thumbnail ? String(g.thumbnail) : undefined),
        marquee: makeMediaRef(g.marquee ? String(g.marquee) : undefined),
        video: makeMediaRef(g.video ? String(g.video) : undefined),
        manual: makeMediaRef(g.manual ? String(g.manual) : undefined),
        source: systemDirUrl ? 'batocera' : 'xml',
      } satisfies GameRecord;
    })
    .filter((g): g is NonNullable<typeof g> => g !== null);

  return cleanAndDeduplicateGames(parsedGames);
}

const COMMON_BATOCERA_SYSTEMS = [
  'nes',
  'snes',
  'n64',
  'gc',
  'wii',
  'wiiu',
  'gb',
  'gbc',
  'gba',
  'nds',
  '3ds',
  'mastersystem',
  'megadrive',
  'megacd',
  'segacd',
  'sega32x',
  'saturn',
  'dreamcast',
  'gamegear',
  'psx',
  'ps2',
  'psp',
  'pcengine',
  'pcenginecd',
  'supergrafx',
  'neogeo',
  'neogeocd',
  'mame',
  'fbneo',
  'arcade',
  'naomi',
  'atomiswave',
  'atari2600',
  'atari5200',
  'atari7800',
  'lynx',
  'jaguar',
  'amiga500',
  'amiga1200',
  'amigacd32',
  'c64',
  'amstradcpc',
  'msx',
  'zxspectrum',
  'dos',
  'scummvm',
  'ports',
  'pico8',
  'ngp',
  'ngpc',
  'wswan',
  'wswanc',
  'colecovision',
  'intellivision',
  'vectrex',
  '3do',
  'virtualboy',
];

const IGNORED_SUBDIRS = new Set([
  'images',
  'videos',
  'manuals',
  'media',
  'screenshots',
  'downloaded_images',
  'downloaded_videos',
  'bios',
  'saves',
  'themes',
  'system',
  'overlays',
  'shaders',
  'cheats',
]);

function formatSystemHeader(rawHeader: string): string {
  const acronyms = new Set([
    'NES',
    'SNES',
    'GBA',
    'GBC',
    'GB',
    'NDS',
    '3DS',
    'N64',
    'PSX',
    'PS1',
    'PS2',
    'PS3',
    'PSP',
    'MAME',
    'FBNEO',
    'MSX',
    'DOS',
    'PC',
    '3DO',
    'SNK',
    'MVS',
    'AES',
    'CD',
    'DVD',
    'II',
    'III',
    'IV',
  ]);
  return rawHeader
    .trim()
    .split(/\s+/)
    .map((word) => {
      const upper = word.toUpperCase();
      if (acronyms.has(upper)) return upper;
      if (upper.length <= 1) return upper;
      return upper.charAt(0) + upper.slice(1).toLowerCase();
    })
    .join(' ');
}

function parseInfoTxtSystemName(infoText: string, fallbackFolder: string): string {
  const systemMatch = infoText.match(/^#{1,3}\s*SYSTEM\s+(.+?)\s*#{0,3}$/im);
  if (systemMatch && systemMatch[1]) {
    return formatSystemHeader(systemMatch[1]);
  }
  const altMatch = infoText.match(/^syst[eè]me?\s*[:\-]\s*(.+)$/im);
  if (altMatch && altMatch[1]) {
    return formatSystemHeader(altMatch[1]);
  }
  const firstLine = infoText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[#\s*-]+|[#\s*-]+$/g, '').trim())
    .find((l) => l.length >= 2 && l.length <= 60);
  if (firstLine) {
    return formatSystemHeader(firstLine);
  }
  return fallbackFolder.toUpperCase();
}

function extractSubdirectoriesFromListing(body: string, contentType: string): string[] {
  const dirs = new Set<string>();
  if (contentType.includes('application/json')) {
    try {
      const parsed = JSON.parse(body) as Array<{name?: string; type?: string}>;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && item.name && (!item.type || item.type === 'directory')) {
            const clean = String(item.name).replace(/^\/+|\/+$/g, '');
            if (clean && !clean.startsWith('.') && !IGNORED_SUBDIRS.has(clean.toLowerCase())) {
              dirs.add(clean);
            }
          }
        }
      }
    } catch {
      // ignore invalid json
    }
    return Array.from(dirs);
  }

  const hrefRegex = /href\s*=\s*["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = hrefRegex.exec(body)) !== null) {
    let href = match[1].trim();
    if (
      !href ||
      href.startsWith('?') ||
      href.startsWith('#') ||
      href === '../' ||
      href === '..' ||
      href === './' ||
      href === '/' ||
      /^[a-z]+:/i.test(href)
    ) {
      continue;
    }
    // Strip trailing slash and query/hash
    href = href.split('?')[0].split('#')[0];
    const isExplicitDir = href.endsWith('/');
    if (!isExplicitDir) continue;
    const segments = href.replace(/^\/+|\/+$/g, '').split('/');
    const folder = decodeURIComponent(segments[segments.length - 1] || '');
    if (
      folder &&
      folder !== '..' &&
      folder !== '.' &&
      !folder.startsWith('.') &&
      !IGNORED_SUBDIRS.has(folder.toLowerCase())
    ) {
      dirs.add(folder);
    }
  }
  return Array.from(dirs);
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }
  const runners = Array.from({length: Math.min(concurrency, items.length)}, () => next());
  await Promise.all(runners);
  return results;
}

interface DiscoveredRomsSystem {
  name: string;
  fullname: string;
  hasInfoTxt: boolean;
  hasGamelist: boolean;
  gameCount: number | null;
}

async function probeSystemFolder(
  rootUrl: string,
  folder: string
): Promise<DiscoveredRomsSystem | null> {
  const sysDir = `${rootUrl}/${encodeURIComponent(folder)}`;
  try {
    const [infoRes, xmlHeadRes] = await Promise.all([
      fetchWithTimeout(`${sysDir}/_info.txt`, undefined, 4000).catch(() => null),
      fetchWithTimeout(`${sysDir}/gamelist.xml`, {method: 'HEAD'}, 4000).catch(() => null),
    ]);

    const hasInfoTxt = Boolean(infoRes && infoRes.ok);
    let hasGamelist = Boolean(xmlHeadRes && xmlHeadRes.ok);

    // Some static servers don't support HEAD cleanly (405)
    if (xmlHeadRes && xmlHeadRes.status === 405) {
      const xmlProbe = await fetchWithTimeout(
        `${sysDir}/gamelist.xml`,
        {headers: {Range: 'bytes=0-256'}},
        4000
      ).catch(() => null);
      hasGamelist = Boolean(xmlProbe && (xmlProbe.ok || xmlProbe.status === 206));
    }

    if (!hasInfoTxt && !hasGamelist) return null;

    let fullname = folder.toUpperCase();
    if (infoRes && infoRes.ok) {
      const txt = await infoRes.text();
      fullname = parseInfoTxtSystemName(txt, folder);
    }

    return {
      name: folder,
      fullname,
      hasInfoTxt,
      hasGamelist,
      gameCount: null,
    };
  } catch {
    return null;
  }
}

function normalizeEsApiGame(
  raw: Record<string, unknown>,
  system: string,
  systemName: string,
  baseUrl: string,
  index: number
): GameRecord {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const idVal = String(raw.id ?? raw.path ?? index);
  const wrap = (val?: unknown) => {
    if (!val || typeof val !== 'string') return undefined;
    const abs = /^https?:\/\//i.test(val)
      ? val
      : val.startsWith('/')
        ? `${cleanBase}${val}`
        : `${cleanBase}/${val}`;
    return `/api/batocera/media?url=${encodeURIComponent(abs)}`;
  };
  const releaseDate = raw.releasedate ? String(raw.releasedate) : undefined;
  const ratingRaw = raw.rating !== undefined ? Number(raw.rating) : undefined;

  return {
    id: `${system}:${idVal}`,
    name: String(raw.name || 'Jeu sans titre'),
    system,
    systemName,
    path: String(raw.path || ''),
    releaseYear: parseBatoceraYear(releaseDate),
    releaseDate,
    developer: raw.developer ? String(raw.developer) : undefined,
    publisher: raw.publisher ? String(raw.publisher) : undefined,
    genre: raw.genre ? String(raw.genre) : undefined,
    players: raw.players ? String(raw.players) : undefined,
    rating:
      ratingRaw !== undefined && !Number.isNaN(ratingRaw)
        ? Math.max(0, Math.min(1, ratingRaw > 1 ? ratingRaw / 5 : ratingRaw))
        : undefined,
    desc: raw.desc ? String(raw.desc) : 'Aucune description scrapée sur Batocera.',
    image: wrap(raw.image),
    thumbnail: wrap(raw.thumbnail),
    marquee: wrap(raw.marquee),
    video: wrap(raw.video),
    manual: wrap(raw.manual),
    source: 'batocera',
  };
}

function isLocalPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === 'batocera' ||
    h === 'batocera.local' ||
    h.startsWith('192.168.') ||
    h.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  );
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {...init, signal: controller.signal});
  } finally {
    clearTimeout(timer);
  }
}

async function createServer() {
  const app = express();

  // CORS middleware MUST run before body parsers so preflights and body errors
  // always include CORS headers when GitHub Pages calls this Node relay over HTTPS.
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
      const requestedHeaders = req.headers['access-control-request-headers'];
      res.setHeader(
        'Access-Control-Allow-Headers',
        typeof requestedHeaders === 'string' && requestedHeaders.trim()
          ? requestedHeaders
          : 'Content-Type,Authorization,Range'
      );
      res.setHeader('Access-Control-Expose-Headers', 'Content-Length,Content-Range,Accept-Ranges');
      res.setHeader('Access-Control-Max-Age', '86400');
      if (req.headers['access-control-request-private-network'] === 'true') {
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
      }
    }
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  app.use(express.json({limit: '45mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      cors: true,
      ftpesRelay: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Server-side archive state persistence (bridges iframe <-> standalone tab <-> PWA reloads)
  app.get('/api/library/state', async (_req, res) => {
    const state = await readArchiveState();
    if (state && Array.isArray(state.games)) {
      state.games = cleanAndDeduplicateGames(state.games);
    }
    return res.json({state});
  });

  app.post('/api/library/state', async (req, res) => {
    try {
      const {games, connectionConfig, quizStats} = req.body as Partial<PersistedArchiveState>;
      if (!Array.isArray(games) || !connectionConfig) {
        return res.status(400).json({error: 'games et connectionConfig requis.'});
      }
      const nextState: PersistedArchiveState = {
        games: cleanAndDeduplicateGames(games),
        connectionConfig,
        quizStats,
        updatedAt: new Date().toISOString(),
      };
      if (connectionConfig.serverUrl) {
        rememberFtpCredentials(
          connectionConfig.serverUrl,
          connectionConfig.ftpUser,
          connectionConfig.ftpPass
        );
      }
      await writeArchiveState(nextState);
      return res.json({ok: true, updatedAt: nextState.updatedAt});
    } catch {
      return res.status(500).json({error: 'Impossible de sauvegarder l’archive serveur.'});
    }
  });

  app.patch('/api/library/config', async (req, res) => {
    try {
      const {serverUrl, ftpUser, ftpPass} = req.body as {
        serverUrl?: string;
        ftpUser?: string;
        ftpPass?: string;
      };
      const cleanUrl = (serverUrl || '').trim().replace(/\/+$/, '');
      rememberFtpCredentials(cleanUrl, ftpUser, ftpPass);

      const existing = await readArchiveState();
      if (existing) {
        existing.connectionConfig = {
          ...existing.connectionConfig,
          serverUrl: cleanUrl,
          ftpUser: ftpUser !== undefined ? ftpUser : existing.connectionConfig.ftpUser,
          ftpPass: ftpPass !== undefined ? ftpPass : existing.connectionConfig.ftpPass,
        };
        existing.updatedAt = new Date().toISOString();
        await writeArchiveState(existing);
      }
      return res.json({ok: true});
    } catch {
      return res.status(500).json({error: 'Impossible de mettre à jour l’URL serveur.'});
    }
  });

  // Visual remote directory browser for HTTP or FTPES/FTPS/FTP servers hosting Batocera ROMs
  app.post('/api/batocera/browse', async (req, res) => {
    try {
      const {url, ftpUser, ftpPass} = req.body as {
        url?: string;
        ftpUser?: string;
        ftpPass?: string;
      };
      if (!url) {
        return res.status(400).json({error: 'Veuillez saisir l’adresse racine du serveur.'});
      }
      rememberFtpCredentials(url, ftpUser, ftpPass);
      const parsed = validateExternalUrl(url);

      // FTPES / FTPS / FTP directory listing
      if (isFtpProtocolUrl(parsed.toString())) {
        const target = parseFtpTarget(parsed.toString(), {user: ftpUser, password: ftpPass});
        const listing = await withFtpClient(target, async (client, effectiveUser) => {
          const entries = await ftpListDir(client, target.remotePath);
          const hasInfo = entries.some((e) => e.name.toLowerCase() === '_info.txt');
          const hasXml = entries.some((e) => e.name.toLowerCase() === 'gamelist.xml');
          let sysName: string | undefined;
          if (hasInfo) {
            try {
              const infoFile = entries.find((e) => e.name.toLowerCase() === '_info.txt')!.name;
              const infoBuf = await ftpDownloadToBuffer(
                client,
                `${target.remotePath === '/' ? '' : target.remotePath}/${infoFile}`
              );
              const folderName = path.posix.basename(target.remotePath) || 'system';
              sysName = parseInfoTxtSystemName(infoBuf.toString('utf-8'), folderName);
            } catch {
              // ignore info read error
            }
          }
          const folders = entries
            .filter(
              (e) =>
                e.isDirectory &&
                !e.name.startsWith('.') &&
                !IGNORED_SUBDIRS.has(e.name.toLowerCase())
            )
            .map((e) => e.name)
            .sort((a, b) => a.localeCompare(b));
          return {
            folders,
            hasInfoTxt: hasInfo,
            hasGamelist: hasXml,
            systemName: sysName,
            effectiveUser,
          };
        });

        const userPrefix = parsed.username ? `${encodeURIComponent(listing.effectiveUser)}@` : '';
        const cleanRoot = `${target.protocol}//${userPrefix}${target.host}${
          target.port !== (target.protocol === 'ftps:' ? 990 : 21) ? `:${target.port}` : ''
        }`;
        const encodedRemotePath =
          target.remotePath === '/'
            ? ''
            : target.remotePath
                .split('/')
                .map((seg, idx) => (idx === 0 ? '' : encodeURIComponent(seg)))
                .join('/');
        const currentUrl = encodedRemotePath ? `${cleanRoot}${encodedRemotePath}` : cleanRoot;
        let parentUrl: string | null = null;
        if (target.remotePath !== '/') {
          const idx = encodedRemotePath.lastIndexOf('/');
          const parentPath = idx <= 0 ? '' : encodedRemotePath.slice(0, idx);
          parentUrl = parentPath ? `${cleanRoot}${parentPath}` : cleanRoot;
        }

        return res.json({
          currentUrl,
          parentUrl,
          folders: listing.folders,
          hasInfoTxt: listing.hasInfoTxt,
          hasGamelist: listing.hasGamelist,
          systemName: listing.systemName,
        });
      }

      const currentUrl = parsed.toString().replace(/\/+$/, '');
      let parentUrl: string | null = null;
      if (parsed.pathname && parsed.pathname !== '/') {
        const trimmedPath = parsed.pathname.replace(/\/+$/, '');
        const idx = trimmedPath.lastIndexOf('/');
        const parentPath = idx <= 0 ? '/' : trimmedPath.slice(0, idx);
        parentUrl = `${parsed.origin}${parentPath}`.replace(/\/+$/, '');
      }

      const [dirRes, infoRes, xmlHeadRes] = await Promise.all([
        fetchWithTimeout(`${currentUrl}/`, undefined, 6000).catch(() => null),
        fetchWithTimeout(`${currentUrl}/_info.txt`, undefined, 3500).catch(() => null),
        fetchWithTimeout(`${currentUrl}/gamelist.xml`, {method: 'HEAD'}, 3500).catch(() => null),
      ]);

      if (!dirRes || !dirRes.ok) {
        return res.status(502).json({
          error: dirRes
            ? `Répertoire inaccessible (HTTP ${dirRes.status}).`
            : 'Serveur inaccessible.',
        });
      }

      const ct = dirRes.headers.get('content-type') || '';
      const body = await dirRes.text();
      const folders = extractSubdirectoriesFromListing(body, ct);

      const hasInfoTxt = Boolean(infoRes && infoRes.ok);
      const hasGamelist = Boolean(
        xmlHeadRes && (xmlHeadRes.ok || xmlHeadRes.status === 405)
      );
      const systemName =
        infoRes && infoRes.ok
          ? parseInfoTxtSystemName(
              await infoRes.text(),
              path.posix.basename(parsed.pathname.replace(/\/+$/, '')) || 'system'
            )
          : undefined;

      return res.json({
        currentUrl,
        parentUrl,
        folders,
        hasInfoTxt,
        hasGamelist,
        systemName,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la navigation distante.';
      console.error('[batocera/browse] error:', msg);
      return res.status(502).json({error: msg});
    }
  });

  // Test connection to Batocera server (Live ES OR HTTP/HTTPS OR FTPES/FTPS/FTP ROMs Directory)
  app.post('/api/batocera/test', async (req, res) => {
    try {
      const {serverUrl, manualSystems, ftpUser, ftpPass} = req.body as {
        serverUrl?: string;
        manualSystems?: string[];
        ftpUser?: string;
        ftpPass?: string;
      };
      if (!serverUrl) {
        return res.status(400).json({error: 'Veuillez fournir une URL de serveur Batocera.'});
      }
      rememberFtpCredentials(serverUrl, ftpUser, ftpPass);
      const parsed = validateExternalUrl(serverUrl);
      const base = parsed.toString().replace(/\/+$/, '');

      // 0. FTPES / FTPS / FTP server scan
      if (isFtpProtocolUrl(base)) {
        const target = parseFtpTarget(base, {user: ftpUser, password: ftpPass});
        const scanStart = Date.now();
        // Stay well under Cloudflare Tunnel's ~100s origin timeout (524 HTML has no CORS headers).
        const SCAN_BUDGET_MS = 50_000;
        console.log(
          `[batocera/test] FTP scan start: ${target.protocol}//${target.host}:${target.port}${target.remotePath} (user=${target.user})`
        );
        const discovered = await withFtpClient(target, async (client) => {
          const entries = await ftpListDir(client, target.remotePath);
          const prefix = target.remotePath === '/' ? '' : target.remotePath;
          const rootHasXml = entries.some((e) => e.name.toLowerCase() === 'gamelist.xml');
          if (rootHasXml) {
            const folderName = path.posix.basename(target.remotePath) || 'batocera';
            let fullname = folderName.toUpperCase();
            const infoEntry = entries.find((e) => e.name.toLowerCase() === '_info.txt');
            if (infoEntry) {
              const infoBuf = await ftpDownloadToBuffer(client, `${prefix}/${infoEntry.name}`);
              fullname = parseInfoTxtSystemName(infoBuf.toString('utf-8'), folderName);
            }
            return {
              mode: 'single-dir' as const,
              systems: [
                {
                  name: folderName,
                  fullname,
                  hasInfoTxt: Boolean(infoEntry),
                  hasGamelist: true,
                  gameCount: null,
                },
              ],
            };
          }

          const listedSubdirs = entries
            .filter(
              (e) =>
                e.isDirectory &&
                !e.name.startsWith('.') &&
                !IGNORED_SUBDIRS.has(e.name.toLowerCase())
            )
            .map((e) => e.name);
          const subdirs =
            manualSystems && manualSystems.length > 0 ? manualSystems : listedSubdirs;

          // Read _info.txt eagerly for small folders; for huge collections (>35 folders),
          // defer _info.txt reading to per-system sync so discovery finishes in seconds.
          const readInfoDuringScan = subdirs.length <= 35;
          const verifiedTarget: FtpTarget = {
            ...target,
            user:
              ftpCredsByHost.get(`${target.host.toLowerCase()}:${target.port}`)?.user ||
              target.user,
          };

          const systems: DiscoveredRomsSystem[] = [];
          const workerCount = subdirs.length > 12 ? 2 : 1;
          let cursor = 0;
          let hitTimeBudget = false;

          const scanWorker = async (workerClient: ftp.Client) => {
            while (cursor < subdirs.length) {
              if (Date.now() - scanStart > SCAN_BUDGET_MS) {
                hitTimeBudget = true;
                break;
              }
              const dirName = subdirs[cursor];
              cursor += 1;
              try {
                const subEntries = await ftpListDir(workerClient, `${prefix}/${dirName}`);
                const infoEntry = subEntries.find((e) => e.name.toLowerCase() === '_info.txt');
                const xmlEntry = subEntries.find((e) => e.name.toLowerCase() === 'gamelist.xml');
                if (!infoEntry && !xmlEntry) continue;
                let fullname = dirName.toUpperCase();
                if (readInfoDuringScan && infoEntry) {
                  try {
                    const infoBuf = await ftpDownloadToBuffer(
                      workerClient,
                      `${prefix}/${dirName}/${infoEntry.name}`
                    );
                    fullname = parseInfoTxtSystemName(infoBuf.toString('utf-8'), dirName);
                  } catch {
                    // fallback uppercase
                  }
                }
                systems.push({
                  name: dirName,
                  fullname,
                  hasInfoTxt: Boolean(infoEntry),
                  hasGamelist: Boolean(xmlEntry),
                  gameCount: null,
                });
              } catch {
                // ignore unreadable subdirectory
              }
            }
          };

          if (workerCount === 2) {
            let secondClient: ftp.Client | null = null;
            try {
              const extra = await connectFtpClient(verifiedTarget);
              secondClient = extra.client;
            } catch {
              secondClient = null;
            }
            try {
              if (secondClient) {
                await Promise.all([scanWorker(client), scanWorker(secondClient)]);
              } else {
                await scanWorker(client);
              }
            } finally {
              secondClient?.close();
            }
          } else {
            await scanWorker(client);
          }

          systems.sort((a, b) => a.name.localeCompare(b.name));
          return {
            mode: 'roms-dir' as const,
            systems,
            partial: hitTimeBudget,
            scannedCount: cursor,
            totalDirs: subdirs.length,
          };
        });

        const elapsedSec = ((Date.now() - scanStart) / 1000).toFixed(1);
        console.log(
          `[batocera/test] FTP scan done in ${elapsedSec}s: ${discovered.systems.length} systems` +
            (discovered.partial ? ` (partial ${discovered.scannedCount}/${discovered.totalDirs})` : '')
        );

        return res.json({
          reachable: true,
          mode: discovered.mode,
          systems: discovered.systems,
          partial: Boolean('partial' in discovered && discovered.partial),
          message:
            'partial' in discovered && discovered.partial
              ? `${discovered.systems.length} système(s) détecté(s) (${discovered.scannedCount}/${discovered.totalDirs} dossiers scannés en ${elapsedSec}s — limite de temps atteinte pour éviter un timeout Cloudflare). Utilisez « Parcourir » ou ciblez directement le dossier /roms.`
              : `${discovered.systems.length} système(s) détecté(s) via FTPES/FTP (${elapsedSec}s).`,
        });
      }

      // 1. Direct XML URL
      if (base.toLowerCase().endsWith('.xml')) {
        const xmlRes = await fetchWithTimeout(base);
        if (!xmlRes.ok) {
          return res.status(502).json({
            reachable: false,
            error: `Le serveur a répondu avec le statut ${xmlRes.status}.`,
          });
        }
        return res.json({
          reachable: true,
          mode: 'xml',
          systems: [{name: 'custom', fullname: 'Catalogue XML', gameCount: null}],
          message: 'Fichier gamelist.xml détecté et accessible.',
        });
      }

      // 2. Live EmulationStation /systems JSON endpoint
      try {
        const sysRes = await fetchWithTimeout(
          `${base}/systems`,
          {headers: {Accept: 'application/json'}},
          4000
        );
        if (sysRes.ok) {
          const contentType = sysRes.headers.get('content-type') || '';
          if (contentType.includes('application/json')) {
            const systemsData = (await sysRes.json()) as Array<Record<string, unknown>>;
            const systems = Array.isArray(systemsData)
              ? systemsData.map((s) => ({
                  name: String(s.name || s.id || ''),
                  fullname: String(s.fullname || s.name || ''),
                  gameCount: typeof s.visibleGames === 'number' ? s.visibleGames : null,
                }))
              : [];
            return res.json({
              reachable: true,
              mode: 'es-json',
              systems,
              message: `EmulationStation en ligne connecté (${systems.length} systèmes détectés).`,
            });
          }
        }
      } catch {
        // Not a live ES port 1234 server; proceed to direct ROMs folder scan
      }

      // 3. Check if URL points directly to a single system folder (has _info.txt or gamelist.xml)
      const [singleInfo, singleXml] = await Promise.all([
        fetchWithTimeout(`${base}/_info.txt`, undefined, 4000).catch(() => null),
        fetchWithTimeout(`${base}/gamelist.xml`, {method: 'HEAD'}, 4000).catch(() => null),
      ]);
      if ((singleInfo && singleInfo.ok) || (singleXml && singleXml.ok)) {
        const folderName = path.posix.basename(parsed.pathname.replace(/\/+$/, '')) || 'custom';
        const fullname =
          singleInfo && singleInfo.ok
            ? parseInfoTxtSystemName(await singleInfo.text(), folderName)
            : folderName.toUpperCase();
        return res.json({
          reachable: true,
          mode: 'single-dir',
          systems: [
            {
              name: folderName,
              fullname,
              hasInfoTxt: Boolean(singleInfo && singleInfo.ok),
              hasGamelist: Boolean(singleXml && singleXml.ok),
              gameCount: null,
            },
          ],
          message: `Répertoire système détecté via _info.txt : ${fullname}.`,
        });
      }

      // 4. Direct ROMs directory scan (Apache/Nginx/Synology/Caddy autoindex OR Batocera system list probe)
      const rootRes = await fetchWithTimeout(`${base}/`, undefined, 6000).catch(() => null);
      let candidateDirs: string[] = [];

      if (rootRes && rootRes.ok) {
        const ct = rootRes.headers.get('content-type') || '';
        const body = await rootRes.text();
        candidateDirs = extractSubdirectoriesFromListing(body, ct);
      }

      if (manualSystems && manualSystems.length > 0) {
        candidateDirs = Array.from(new Set([...candidateDirs, ...manualSystems]));
      }

      if (candidateDirs.length === 0) {
        candidateDirs = COMMON_BATOCERA_SYSTEMS;
      }

      const probed = await runWithConcurrency(candidateDirs, 10, (folder) =>
        probeSystemFolder(base, folder)
      );
      const discovered = probed.filter((item): item is DiscoveredRomsSystem => item !== null);

      if (discovered.length > 0) {
        return res.json({
          reachable: true,
          mode: 'roms-dir',
          systems: discovered,
          message: `${discovered.length} systèmes identifiés via _info.txt et gamelist.xml (Batocera éteint compatible).`,
        });
      }

      if (rootRes && rootRes.ok) {
        return res.json({
          reachable: true,
          mode: 'web-root',
          systems: [],
          message:
            'Serveur HTTP joignable mais aucun sous-dossier avec _info.txt ou gamelist.xml n’a été listé. Vérifiez le chemin (ex. /roms) ou saisissez vos dossiers systèmes.',
        });
      }

      return res.status(502).json({
        reachable: false,
        error: rootRes
          ? `Serveur joignable mais statut HTTP ${rootRes.status}.`
          : 'Serveur inaccessible.',
      });
    } catch (err) {
      const {serverUrl} = req.body as {serverUrl?: string};
      let isLan = false;
      try {
        if (serverUrl) isLan = isLocalPrivateHost(validateExternalUrl(serverUrl).hostname);
      } catch {
        // ignore
      }
      const message =
        err instanceof Error ? err.message : 'Impossible de joindre le serveur Batocera.';
      console.error('[batocera/test] error:', message);
      return res.status(502).json({
        reachable: false,
        isPrivateLan: isLan,
        error: isLan
          ? 'Adresse locale privée (LAN) inaccessible directement depuis le serveur distant. Utilisez un tunnel HTTPS (Tailscale Funnel / Cloudflare Tunnel) ou importez votre gamelist.xml.'
          : `Connexion impossible : ${message}`,
      });
    }
  });

  // Sync systems and scraped games in parallel (supports Direct ROMs Directory + _info.txt + Live ES)
  app.post('/api/batocera/sync', async (req, res) => {
    try {
      const {
        serverUrl,
        systems: requestedSystems,
        mode,
        systemNames,
      } = req.body as {
        serverUrl?: string;
        systems?: string[];
        mode?: 'es-json' | 'roms-dir' | 'single-dir' | 'xml';
        systemNames?: Record<string, string>;
      };
      if (!serverUrl) {
        return res.status(400).json({error: 'URL du serveur Batocera requise.'});
      }
      const parsed = validateExternalUrl(serverUrl);
      const base = parsed.toString().replace(/\/+$/, '');

      // Case 1: direct gamelist.xml URL
      if (base.toLowerCase().endsWith('.xml') || mode === 'xml') {
        const xmlRes = await fetchWithTimeout(base, undefined, 12000);
        if (!xmlRes.ok) {
          return res.status(502).json({error: `Erreur HTTP ${xmlRes.status} sur ${base}`});
        }
        const xmlText = await xmlRes.text();
        const dirBase = base.replace(/\/[^/]+$/, '');
        const games = parseGamelistXml(xmlText, 'batocera', 'Collection Batocera', dirBase);
        return res.json({games, systems: ['batocera']});
      }

      // Case 2: URL points directly to one system folder
      if (mode === 'single-dir') {
        const folderName = path.posix.basename(parsed.pathname.replace(/\/+$/, '')) || 'custom';
        const [infoRes, xmlRes] = await Promise.all([
          fetchWithTimeout(`${base}/_info.txt`, undefined, 5000).catch(() => null),
          fetchWithTimeout(`${base}/gamelist.xml`, undefined, 15000),
        ]);
        if (!xmlRes.ok) {
          return res.status(502).json({error: `gamelist.xml introuvable (HTTP ${xmlRes.status}).`});
        }
        const fullname =
          infoRes && infoRes.ok
            ? parseInfoTxtSystemName(await infoRes.text(), folderName)
            : systemNames?.[folderName] || folderName.toUpperCase();
        const games = parseGamelistXml(await xmlRes.text(), folderName, fullname, base);
        return res.json({games, systems: [folderName]});
      }

      // Case 3: Direct ROMs directory tree (parallel fetch of _info.txt + gamelist.xml per system)
      if (mode === 'roms-dir') {
        const targets = requestedSystems && requestedSystems.length > 0 ? requestedSystems : [];
        if (targets.length === 0) {
          return res.status(400).json({error: 'Aucun système sélectionné à synchroniser.'});
        }

        const batches = await runWithConcurrency(targets, 6, async (sysFolder) => {
          const sysDir = `${base}/${encodeURIComponent(sysFolder)}`;
          try {
            const [infoRes, xmlRes] = await Promise.all([
              systemNames?.[sysFolder]
                ? Promise.resolve(null)
                : fetchWithTimeout(`${sysDir}/_info.txt`, undefined, 5000).catch(() => null),
              fetchWithTimeout(`${sysDir}/gamelist.xml`, undefined, 15000).catch(() => null),
            ]);

            if (!xmlRes || !xmlRes.ok) return [] as GameRecord[];

            let fullname = systemNames?.[sysFolder] || sysFolder.toUpperCase();
            if (infoRes && infoRes.ok) {
              fullname = parseInfoTxtSystemName(await infoRes.text(), sysFolder);
            }
            const xmlText = await xmlRes.text();
            return parseGamelistXml(xmlText, sysFolder, fullname, sysDir);
          } catch {
            return [] as GameRecord[];
          }
        });

        const collectedGames = batches.flat();
        return res.json({
          games: collectedGames,
          systems: targets,
        });
      }

      // Case 4: Live EmulationStation Web API (/systems -> /systems/:sys/games)
      const sysRes = await fetchWithTimeout(`${base}/systems`, {
        headers: {Accept: 'application/json'},
      });
      if (!sysRes.ok) {
        return res.status(502).json({
          error: `Le serveur Batocera n'a pas exposé /systems (HTTP ${sysRes.status}).`,
        });
      }
      const systemsRaw = (await sysRes.json()) as Array<Record<string, unknown>>;
      const allSystems = Array.isArray(systemsRaw) ? systemsRaw : [];
      const targetSystems =
        requestedSystems && requestedSystems.length > 0
          ? allSystems.filter((s) => requestedSystems.includes(String(s.name)))
          : allSystems.slice(0, 12);

      const perSystemGames = await runWithConcurrency(targetSystems, 6, async (sysObj) => {
        const sysName = String(sysObj.name || '');
        const sysFull = String(sysObj.fullname || sysName);
        if (!sysName) return [] as GameRecord[];
        try {
          const gRes = await fetchWithTimeout(
            `${base}/systems/${encodeURIComponent(sysName)}/games`,
            {headers: {Accept: 'application/json'}},
            10000
          );
          if (gRes.ok) {
            const ct = gRes.headers.get('content-type') || '';
            if (ct.includes('application/json')) {
              const gList = (await gRes.json()) as Array<Record<string, unknown>>;
              if (Array.isArray(gList)) {
                return gList.map((item, idx) =>
                  normalizeEsApiGame(item, sysName, sysFull, base, idx)
                );
              }
            }
          }
          const sysDir = `${base}/roms/${encodeURIComponent(sysName)}`;
          const xmlFallback = await fetchWithTimeout(`${sysDir}/gamelist.xml`, undefined, 10000);
          if (xmlFallback.ok) {
            const xmlText = await xmlFallback.text();
            return parseGamelistXml(xmlText, sysName, sysFull, sysDir);
          }
        } catch {
          // ignore failing system
        }
        return [] as GameRecord[];
      });

      return res.json({
        games: perSystemGames.flat(),
        systems: targetSystems.map((s) => String(s.name)),
      });
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Erreur lors de la synchronisation Batocera.',
      });
    }
  });

  // Sync ONE system cleanly so the client can display real-time progress without timeouts
  app.post('/api/batocera/sync-system', async (req, res) => {
    try {
      const {serverUrl, system, mode, systemName, ftpUser, ftpPass} = req.body as {
        serverUrl?: string;
        system?: string;
        mode?: 'es-json' | 'roms-dir' | 'single-dir' | 'xml';
        systemName?: string;
        ftpUser?: string;
        ftpPass?: string;
      };
      if (!serverUrl || !system) {
        return res.status(400).json({error: 'serverUrl et system requis.'});
      }
      rememberFtpCredentials(serverUrl, ftpUser, ftpPass);
      const parsed = validateExternalUrl(serverUrl);
      const base = parsed.toString().replace(/\/+$/, '');

      // FTPES / FTPS / FTP per-system XML download (zero media copy)
      if (isFtpProtocolUrl(base)) {
        const target = parseFtpTarget(base, {user: ftpUser, password: ftpPass});
        const prefix = target.remotePath === '/' ? '' : target.remotePath;
        const sysRemoteDir =
          mode === 'single-dir' ? target.remotePath : `${prefix}/${system}`;
        const result = await withFtpClient(target, async (client) => {
          const entries = await ftpListDir(client, sysRemoteDir);
          const xmlEntry = entries.find((e) => e.name.toLowerCase() === 'gamelist.xml');
          if (!xmlEntry) {
            return {resolvedName: systemName || system.toUpperCase(), games: [] as GameRecord[]};
          }
          let resolvedName = systemName || system.toUpperCase();
          if (!systemName || systemName === system.toUpperCase()) {
            const infoEntry = entries.find((e) => e.name.toLowerCase() === '_info.txt');
            if (infoEntry) {
              const infoBuf = await ftpDownloadToBuffer(
                client,
                `${sysRemoteDir === '/' ? '' : sysRemoteDir}/${infoEntry.name}`
              );
              resolvedName = parseInfoTxtSystemName(infoBuf.toString('utf-8'), system);
            }
          }
          const xmlBuf = await ftpDownloadToBuffer(
            client,
            `${sysRemoteDir === '/' ? '' : sysRemoteDir}/${xmlEntry.name}`
          );
          const games = parseGamelistXml(xmlBuf.toString('utf-8'), system, resolvedName, base);
          return {resolvedName, games};
        });
        return res.json({system, systemName: result.resolvedName, games: result.games});
      }

      if (mode === 'xml' || base.toLowerCase().endsWith('.xml')) {
        const xmlRes = await fetchWithTimeout(base, undefined, 15000);
        if (!xmlRes.ok) {
          return res.status(502).json({error: `Erreur HTTP ${xmlRes.status} sur ${base}`});
        }
        const xmlText = await xmlRes.text();
        const dirBase = base.replace(/\/[^/]+$/, '');
        const games = parseGamelistXml(
          xmlText,
          system,
          systemName || 'Catalogue XML',
          dirBase
        );
        return res.json({system, systemName: systemName || 'Catalogue XML', games});
      }

      if (mode === 'single-dir') {
        const [infoRes, xmlRes] = await Promise.all([
          fetchWithTimeout(`${base}/_info.txt`, undefined, 5000).catch(() => null),
          fetchWithTimeout(`${base}/gamelist.xml`, undefined, 20000),
        ]);
        if (!xmlRes.ok) {
          return res.status(502).json({error: `gamelist.xml introuvable (HTTP ${xmlRes.status}).`});
        }
        const resolvedName =
          infoRes && infoRes.ok
            ? parseInfoTxtSystemName(await infoRes.text(), system)
            : systemName || system.toUpperCase();
        const games = parseGamelistXml(await xmlRes.text(), system, resolvedName, base);
        return res.json({system, systemName: resolvedName, games});
      }

      if (mode === 'roms-dir') {
        const sysDir = `${base}/${encodeURIComponent(system)}`;
        const [infoRes, xmlRes] = await Promise.all([
          systemName
            ? Promise.resolve(null)
            : fetchWithTimeout(`${sysDir}/_info.txt`, undefined, 5000).catch(() => null),
          fetchWithTimeout(`${sysDir}/gamelist.xml`, undefined, 20000).catch(() => null),
        ]);
        if (!xmlRes || !xmlRes.ok) {
          return res.json({
            system,
            systemName: systemName || system.toUpperCase(),
            games: [],
          });
        }
        const resolvedName =
          infoRes && infoRes.ok
            ? parseInfoTxtSystemName(await infoRes.text(), system)
            : systemName || system.toUpperCase();
        const games = parseGamelistXml(await xmlRes.text(), system, resolvedName, sysDir);
        return res.json({system, systemName: resolvedName, games});
      }

      // Live ES API fallback for one system
      const resolvedName = systemName || system.toUpperCase();
      try {
        const gRes = await fetchWithTimeout(
          `${base}/systems/${encodeURIComponent(system)}/games`,
          {headers: {Accept: 'application/json'}},
          15000
        );
        if (gRes.ok) {
          const ct = gRes.headers.get('content-type') || '';
          if (ct.includes('application/json')) {
            const gList = (await gRes.json()) as Array<Record<string, unknown>>;
            if (Array.isArray(gList)) {
              return res.json({
                system,
                systemName: resolvedName,
                games: gList.map((item, idx) =>
                  normalizeEsApiGame(item, system, resolvedName, base, idx)
                ),
              });
            }
          }
        }
      } catch {
        // fallback to /roms/<sys>/gamelist.xml
      }

      const sysDir = `${base}/roms/${encodeURIComponent(system)}`;
      const xmlFallback = await fetchWithTimeout(`${sysDir}/gamelist.xml`, undefined, 15000).catch(
        () => null
      );
      if (xmlFallback && xmlFallback.ok) {
        const games = parseGamelistXml(
          await xmlFallback.text(),
          system,
          resolvedName,
          sysDir
        );
        return res.json({system, systemName: resolvedName, games});
      }

      return res.json({system, systemName: resolvedName, games: []});
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Erreur sur ce système.',
      });
    }
  });

  // Parse uploaded or pasted gamelist.xml
  app.post('/api/batocera/parse-xml', (req, res) => {
    try {
      const {xml, system, systemName, baseMediaUrl} = req.body as {
        xml?: string;
        system?: string;
        systemName?: string;
        baseMediaUrl?: string;
      };
      if (!xml || !xml.trim()) {
        return res.status(400).json({error: 'Contenu XML vide.'});
      }
      const sys = (system || 'custom').trim();
      const sysFull = (systemName || sys.toUpperCase()).trim();
      const games = parseGamelistXml(xml, sys, sysFull, baseMediaUrl?.trim() || undefined);
      return res.json({games});
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Impossible de parser ce gamelist.xml.',
      });
    }
  });

  // Streaming Media proxy (HTTP/HTTPS with self-signed TLS support OR FTPES/FTPS/FTP cached Range proxy)
  app.get('/api/batocera/media', async (req, res) => {
    try {
      const targetUrl = String(req.query.url || '');
      if (!targetUrl) {
        return res.status(400).send('URL manquante');
      }
      const parsed = validateExternalUrl(targetUrl);

      // Case 1: FTPES / FTPS / FTP -> download to local LRU cache and serve via sendFile (206 Range support!)
      if (isFtpProtocolUrl(parsed.toString())) {
        if (ftpCredsByHost.size === 0) {
          await readArchiveState();
        }
        const target = parseFtpTarget(parsed.toString());
        const cachedFile = await ftpDownloadToCache(target);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.sendFile(cachedFile);
      }

      // Case 2: HTTP / HTTPS (with fallback for self-signed NAS HTTPS certificates)
      const headers: Record<string, string> = {};
      if (req.headers.range) {
        headers.Range = String(req.headers.range);
      }

      try {
        const upstream = await fetchWithTimeout(
          parsed.toString(),
          {headers, redirect: 'follow'},
          20000
        );
        if (!upstream.ok && upstream.status !== 206) {
          return res.status(upstream.status).send(`Erreur média (HTTP ${upstream.status})`);
        }
        res.status(upstream.status);
        for (const h of [
          'content-type',
          'content-length',
          'content-range',
          'accept-ranges',
          'cache-control',
        ]) {
          const val = upstream.headers.get(h);
          if (val) res.setHeader(h, val);
        }
        if (!upstream.body) {
          return res.end();
        }
        const nodeStream = Readable.fromWeb(upstream.body as unknown as WebReadableStream);
        nodeStream.on('error', () => {
          if (!res.headersSent) res.status(502);
          res.end();
        });
        return nodeStream.pipe(res);
      } catch (fetchErr) {
        // Retry self-signed HTTPS servers cleanly using Node https module
        if (parsed.protocol === 'https:') {
          return await new Promise<void>((resolve) => {
            const reqHttps = https.request(
              parsed.toString(),
              {headers, rejectUnauthorized: false, timeout: 20000},
              (upRes) => {
                res.status(upRes.statusCode || 200);
                for (const h of [
                  'content-type',
                  'content-length',
                  'content-range',
                  'accept-ranges',
                  'cache-control',
                ]) {
                  const val = upRes.headers[h];
                  if (val) res.setHeader(h, val);
                }
                upRes.pipe(res);
                upRes.on('end', resolve);
              }
            );
            reqHttps.on('error', () => {
              if (!res.headersSent) res.status(502).send('Média HTTPS inaccessible');
              resolve();
            });
            reqHttps.end();
          });
        }
        throw fetchErr;
      }
    } catch {
      return res.status(502).send('Média Batocera inaccessible');
    }
  });

  // Quick diagnostic endpoint to test if a media link (HTTP/HTTPS or FTPES) actually responds
  app.post('/api/batocera/probe-media', async (req, res) => {
    try {
      const {mediaUrl, serverUrl, ftpUser, ftpPass} = req.body as {
        mediaUrl?: string;
        serverUrl?: string;
        ftpUser?: string;
        ftpPass?: string;
      };
      if (!mediaUrl) {
        return res.status(400).json({ok: false, error: 'Aucun lien média à tester.'});
      }
      rememberFtpCredentials(serverUrl, ftpUser, ftpPass);

      let resolvedTarget = mediaUrl;
      if (mediaUrl.startsWith('batocera-rel://') && serverUrl) {
        const rest = mediaUrl.slice('batocera-rel://'.length);
        const slashIdx = rest.indexOf('/');
        if (slashIdx !== -1) {
          const sys = rest.slice(0, slashIdx);
          const rel = rest.slice(slashIdx + 1);
          const cleanRoot = serverUrl.trim().replace(/\/+$/, '');
          const sysBase = cleanRoot.toLowerCase().endsWith(`/${sys.toLowerCase()}`)
            ? cleanRoot
            : `${cleanRoot}/${sys}`;
          resolvedTarget = `${sysBase}/${rel}`;
        }
      } else if (mediaUrl.startsWith('/api/batocera/media?url=')) {
        resolvedTarget = decodeURIComponent(
          mediaUrl.slice('/api/batocera/media?url='.length)
        );
      }

      const parsed = validateExternalUrl(resolvedTarget);
      if (isFtpProtocolUrl(parsed.toString())) {
        const target = parseFtpTarget(parsed.toString(), {user: ftpUser, password: ftpPass});
        const size = await withFtpClient(target, async (client) => {
          return await client.size(target.remotePath);
        });
        return res.json({
          ok: true,
          message: `Média FTPES joignable (${Math.round(size / 1024)} Ko) : ${target.remotePath}`,
        });
      }

      try {
        const probe = await fetchWithTimeout(parsed.toString(), {method: 'HEAD'}, 8000);
        if (!probe.ok) {
          return res.status(502).json({
            ok: false,
            error: `Le serveur a répondu HTTP ${probe.status} pour ${parsed.pathname}`,
          });
        }
        return res.json({
          ok: true,
          message: `Média HTTP joignable (${probe.headers.get('content-type') || 'ok'})`,
        });
      } catch (probeErr) {
        if (parsed.protocol === 'https:') {
          const headResult = await new Promise<{status: number; contentType?: string}>(
            (resolve, reject) => {
              const reqHttps = https.request(
                parsed.toString(),
                {method: 'HEAD', rejectUnauthorized: false, timeout: 8000},
                (upRes) => {
                  upRes.resume();
                  resolve({
                    status: upRes.statusCode || 0,
                    contentType: upRes.headers['content-type'],
                  });
                }
              );
              reqHttps.on('error', reject);
              reqHttps.end();
            }
          );
          if (headResult.status >= 200 && headResult.status < 400) {
            return res.json({
              ok: true,
              message: `Média HTTPS (certificat auto-signé) joignable (${headResult.contentType || 'ok'})`,
            });
          }
          return res.status(502).json({
            ok: false,
            error: `Le serveur HTTPS a répondu HTTP ${headResult.status} pour ${parsed.pathname}`,
          });
        }
        throw probeErr;
      }
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Serveur média injoignable.',
      });
    }
  });

  // Launch game remotely on Batocera
  app.post('/api/batocera/launch', async (req, res) => {
    try {
      const {serverUrl, romPath} = req.body as {serverUrl?: string; romPath?: string};
      if (!serverUrl || !romPath) {
        return res.status(400).json({error: 'serverUrl et romPath requis.'});
      }
      const parsed = validateExternalUrl(serverUrl);
      const base = parsed.toString().replace(/\/+$/, '');
      const launchRes = await fetchWithTimeout(`${base}/launch`, {
        method: 'POST',
        headers: {'Content-Type': 'text/plain'},
        body: romPath,
      });
      if (!launchRes.ok) {
        return res.status(502).json({
          error: `Batocera a refusé le lancement (HTTP ${launchRes.status}).`,
        });
      }
      return res.json({ok: true, message: 'Jeu lancé sur votre machine Batocera.'});
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Erreur lors du lancement distant.',
      });
    }
  });

  // Gemini History Specialist: Complete Historical Dossier + Collection Parallels
  app.post('/api/history/dossier', async (req, res) => {
    try {
      const {game, catalogContext, focusAngle} = req.body as {
        game?: GameRecord;
        focusAngle?: string;
        catalogContext?: Array<{
          id: string;
          name: string;
          systemName: string;
          releaseYear?: number;
          developer?: string;
          genre?: string;
        }>;
      };
      if (!game) {
        return res.status(400).json({error: 'Données du jeu manquantes.'});
      }

      const peers = (catalogContext || [])
        .filter((g) => g.id !== game.id)
        .slice(0, 45)
        .map(
          (g) =>
            `- ID="${g.id}" | "${g.name}" (${g.systemName}, ${g.releaseYear ?? 'année inconnue'}, studio: ${g.developer ?? 'inconnu'}, genre: ${g.genre ?? 'inconnu'})`
        )
        .join('\n');

      const trimmedAngle = focusAngle?.trim();
      const angleBlock = trimmedAngle
        ? `\nOrientation / sujet prioritaire demandé par l'utilisateur : « ${trimmedAngle} ». Mets particulièrement l'accent sur cet angle tout en gardant la structure demandée.\n`
        : '';

      const prompt = `Analyse historiquement ce jeu issu d'une collection Batocera :
Jeu cible : "${game.name}"
Système : ${game.systemName} (${game.system})
Année : ${game.releaseYear ?? 'inconnue'}
Développeur : ${game.developer ?? 'inconnu'}
Éditeur : ${game.publisher ?? 'inconnu'}
Genre : ${game.genre ?? 'inconnu'}
Description scrapée : ${(game.desc || '').slice(0, 900)}
${angleBlock}
Voici d'autres jeux présents dans la collection personnelle de l'utilisateur (pour établir des parallèles concrets uniquement avec ces IDs existants) :
${peers || '(Aucun autre jeu fourni)'}

Rédige un dossier historique concis, rigoureux et passionnant en français couvrant :
1. Contexte de l'époque de sortie.
2. Créateurs clés, histoire du studio et patte artistique.
3. Technique, évolution graphique et sonore sur ce support.
4. Évolution du game design, prédécesseurs et héritiers.
5. Destin commercial (succès majeur, succès d'estime, échec commercial ou culte tardif) et explication précise.
6. Origine arcade vs portage console (ou architecture console native).
7. Adaptations éventuelles en film, série, animé ou bande dessinée.
8. 3 anecdotes de développement mémorables et véridiques.
9. 3 parallèles historiques précis reliant ce jeu à d'autres titres de la liste ci-dessus (en utilisant exactement leur targetGameId et targetGameName) sur des axes variés : same_creator, same_studio, same_era, graphics_evolution, game_design_evolution, arcade_vs_console, commercial_destiny, media_adaptation.`;

      const interaction = await createTimedGeminiInteraction('dossier', {
        system_instruction:
          "Tu es un conservateur et historien spécialiste du jeu vidéo de niveau muséal. Tu réponds en français clair, précis, concis et factuel, sans inventer de faux détails techniques. Tu relies toujours l'œuvre à l'histoire globale du médium et aux autres jeux de la collection fournis.",
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              eraContext: {type: 'string'},
              creatorsAndStudio: {
                type: 'object',
                properties: {
                  keyCreators: {type: 'array', items: {type: 'string'}},
                  studioStory: {type: 'string'},
                  signatureStyle: {type: 'string'},
                },
                required: ['keyCreators', 'studioStory', 'signatureStyle'],
              },
              graphicsAndTech: {
                type: 'object',
                properties: {
                  hardwareNotes: {type: 'string'},
                  visualInnovations: {type: 'string'},
                  audioNotes: {type: 'string'},
                },
                required: ['hardwareNotes', 'visualInnovations', 'audioNotes'],
              },
              gameDesignEvolution: {
                type: 'object',
                properties: {
                  coreMechanics: {type: 'string'},
                  legacyAndInfluence: {type: 'string'},
                  predecessors: {type: 'array', items: {type: 'string'}},
                  successors: {type: 'array', items: {type: 'string'}},
                },
                required: ['coreMechanics', 'legacyAndInfluence', 'predecessors', 'successors'],
              },
              commercialFate: {
                type: 'object',
                properties: {
                  outcome: {
                    type: 'string',
                    enum: ['succes_majeur', 'succes_estime', 'echec_commercial', 'culte_tardif'],
                  },
                  verdictLabel: {type: 'string'},
                  explanation: {type: 'string'},
                  salesContext: {type: 'string'},
                },
                required: ['outcome', 'verdictLabel', 'explanation', 'salesContext'],
              },
              arcadeVsConsole: {
                type: 'object',
                properties: {
                  isArcadeOrigin: {type: 'boolean'},
                  comparison: {type: 'string'},
                },
                required: ['isArcadeOrigin', 'comparison'],
              },
              mediaAdaptations: {
                type: 'object',
                properties: {
                  hasAdaptations: {type: 'boolean'},
                  details: {type: 'string'},
                },
                required: ['hasAdaptations', 'details'],
              },
              anecdotes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: {type: 'string'},
                    detail: {type: 'string'},
                    category: {type: 'string'},
                  },
                  required: ['title', 'detail', 'category'],
                },
              },
              collectionParallels: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    targetGameId: {type: 'string'},
                    targetGameName: {type: 'string'},
                    axis: {
                      type: 'string',
                      enum: [
                        'same_creator',
                        'same_studio',
                        'same_era',
                        'graphics_evolution',
                        'game_design_evolution',
                        'arcade_vs_console',
                        'commercial_destiny',
                        'media_adaptation',
                      ],
                    },
                    axisLabel: {type: 'string'},
                    connectionSummary: {type: 'string'},
                    contrastHighlight: {type: 'string'},
                  },
                  required: [
                    'targetGameId',
                    'targetGameName',
                    'axis',
                    'axisLabel',
                    'connectionSummary',
                    'contrastHighlight',
                  ],
                },
              },
            },
            required: [
              'eraContext',
              'creatorsAndStudio',
              'graphicsAndTech',
              'gameDesignEvolution',
              'commercialFate',
              'arcadeVsConsole',
              'mediaAdaptations',
              'anecdotes',
              'collectionParallels',
            ],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        return res.status(502).json({error: 'Réponse vide du spécialiste historique.'});
      }
      const parsed = JSON.parse(rawJson) as Omit<
        HistoricalDossier,
        'gameId' | 'gameName' | 'generatedAt'
      >;
      const nowIso = new Date().toISOString();
      const dossier: HistoricalDossier = {
        ...parsed,
        dossierId: `dossier-${game.id}-${Date.now()}`,
        focusAngle: trimmedAngle || undefined,
        gameId: game.id,
        gameName: game.name,
        generatedAt: nowIso,
      };
      return res.json({dossier});
    } catch (err) {
      return sendGeminiError(res, err, 'Erreur lors de la génération du dossier historique.');
    }
  });

  // Gemini History Specialist: Side-by-Side Comparison of 2 Games from User's Library
  app.post('/api/history/compare', async (req, res) => {
    try {
      const {gameA, gameB, focusAxis} = req.body as {
        gameA?: GameRecord;
        gameB?: GameRecord;
        focusAxis?: string;
      };
      if (!gameA || !gameB) {
        return res.status(400).json({error: 'Deux jeux sont nécessaires pour établir un parallèle.'});
      }

      const prompt = `Mets en parallèle ces deux jeux de la collection Batocera sous l'angle de l'histoire du jeu vidéo :

Jeu A : "${gameA.name}" (${gameA.systemName}, ${gameA.releaseYear ?? 'année inconnue'}, studio: ${gameA.developer ?? 'inconnu'}, éditeur: ${gameA.publisher ?? 'inconnu'}, genre: ${gameA.genre ?? 'inconnu'})
Description A : ${(gameA.desc || '').slice(0, 600)}

Jeu B : "${gameB.name}" (${gameB.systemName}, ${gameB.releaseYear ?? 'année inconnue'}, studio: ${gameB.developer ?? 'inconnu'}, éditeur: ${gameB.publisher ?? 'inconnu'}, genre: ${gameB.genre ?? 'inconnu'})
Description B : ${(gameB.desc || '').slice(0, 600)}

${focusAxis ? `Angle prioritaire demandé : ${focusAxis}` : 'Analyse tous les points de convergence et de rupture pertinents (graphismes, game design, créateurs/studios, destin commercial, arcade/console, adaptations, contexte de sortie).'}

Fais ressortir des liens intellectuels stimulants, concrets et instructifs pour redécouvrir ces deux œuvres.`;

      const interaction = await createTimedGeminiInteraction('compare', {
        system_instruction:
          "Tu es commissaire d'exposition d'un musée d'histoire du jeu vidéo. Compare deux œuvres avec rigueur historique, technique et culturelle en français, de manière concise.",
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              headline: {type: 'string'},
              sharedAxes: {type: 'array', items: {type: 'string'}},
              synthesis: {type: 'string'},
              graphicsComparison: {type: 'string'},
              gameDesignComparison: {type: 'string'},
              commercialComparison: {type: 'string'},
              creatorsAndContext: {type: 'string'},
              surprisingLink: {type: 'string'},
            },
            required: [
              'headline',
              'sharedAxes',
              'synthesis',
              'graphicsComparison',
              'gameDesignComparison',
              'commercialComparison',
              'creatorsAndContext',
              'surprisingLink',
            ],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        return res.status(502).json({error: 'Réponse comparative vide.'});
      }
      const parsed = JSON.parse(rawJson) as Omit<HistoricalComparison, 'gameAId' | 'gameBId'>;
      const comparison: HistoricalComparison = {
        ...parsed,
        gameAId: gameA.id,
        gameBId: gameB.id,
        focusAxis: focusAxis || undefined,
        createdAt: new Date().toISOString(),
      };
      return res.json({comparison});
    } catch (err) {
      return sendGeminiError(res, err, 'Erreur lors de la comparaison historique.');
    }
  });

  // Gemini History Specialist: Dynamic Quiz Grounded in User's Batocera Collection
  app.post('/api/history/quiz', async (req, res) => {
    try {
      const {games, theme, count = 6} = req.body as {
        games?: GameRecord[];
        theme?: string;
        count?: number;
      };
      if (!games || games.length === 0) {
        return res.status(400).json({error: 'Collection vide pour générer un quiz.'});
      }

      const sample = games
        .slice(0, 35)
        .map(
          (g) =>
            `ID="${g.id}" | "${g.name}" (${g.systemName}, ${g.releaseYear ?? '?'}, studio: ${g.developer ?? '?'}, genre: ${g.genre ?? '?'})`
        )
        .join('\n');

      const safeCount = Math.max(3, Math.min(10, Number(count) || 6));
      const prompt = `Génère ${safeCount} questions de quiz passionnantes sur l'histoire du jeu vidéo, ancrées exclusivement dans les jeux suivants issus du serveur Batocera de l'utilisateur :
${sample}

${theme ? `Thématique souhaitée : ${theme}` : 'Varie les angles : créateurs, studios, anecdotes de développement, évolutions graphiques, game design, portages arcade, succès/flops commerciaux, sorties simultanées et adaptations films/séries.'}

Chaque question doit citer un jeu exact de la liste (avec son gameId exact), proposer 4 options plausibles et donner une explication historique riche.`;

      const interaction = await createTimedGeminiInteraction('quiz', {
        system_instruction:
          "Tu es maître de conférence en histoire du jeu vidéo. Crée des questions justes, surprenantes et éducatives en français, avec des distracteurs crédibles.",
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: {type: 'string'},
                gameId: {type: 'string'},
                gameName: {type: 'string'},
                axis: {
                  type: 'string',
                  enum: [
                    'same_creator',
                    'same_studio',
                    'same_era',
                    'graphics_evolution',
                    'game_design_evolution',
                    'arcade_vs_console',
                    'commercial_destiny',
                    'media_adaptation',
                  ],
                },
                axisLabel: {type: 'string'},
                question: {type: 'string'},
                options: {type: 'array', items: {type: 'string'}},
                correctIndex: {type: 'integer'},
                explanation: {type: 'string'},
                difficulty: {
                  type: 'string',
                  enum: ['classique', 'erudit', 'conservateur'],
                },
              },
              required: [
                'id',
                'gameId',
                'gameName',
                'axis',
                'axisLabel',
                'question',
                'options',
                'correctIndex',
                'explanation',
                'difficulty',
              ],
            },
          },
        },
      });

      const rawJson = interaction.output_text?.trim() || '[]';
      const questions = JSON.parse(rawJson) as QuizQuestion[];
      return res.json({questions});
    } catch (err) {
      return sendGeminiError(res, err, 'Erreur lors de la génération du quiz.');
    }
  });

  // Gemini History Specialist: Curate Thematic Exhibitions Across the User's Server
  app.post('/api/history/curate', async (req, res) => {
    try {
      const {games, topic, focusAxis} = req.body as {
        games?: Array<Partial<GameRecord>>;
        topic?: string;
        focusAxis?: string;
      };
      if (!games || games.length < 2) {
        return res.status(400).json({error: 'Au moins 2 jeux sont nécessaires.'});
      }

      const catalog = games
        .slice(0, 50)
        .map(
          (g) =>
            `ID="${g.id}" | "${g.name}" (${g.systemName || g.system || '?'}, ${g.releaseYear ?? '?'}, ${g.developer ?? '?'}, ${g.genre ?? '?'})`
        )
        .join('\n');

      const trimmedTopic = topic?.trim();
      const trimmedAxis = focusAxis?.trim() && focusAxis !== 'all' ? focusAxis.trim() : '';
      const orientationLines = [
        trimmedTopic ? `Sujet / fil conducteur demandé par l'utilisateur : « ${trimmedTopic} ».` : '',
        trimmedAxis ? `Axe historique prioritaire : ${trimmedAxis}.` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const prompt = `Observe cette collection Batocera et conçois 4 expositions thématiques muséales concises qui mettent ces jeux en parallèle sous un angle historique captivant :
${catalog}

${orientationLines || "Varie les angles : évolution graphique, lignée de créateurs, batailles de la même année, portages arcade, succès/flops commerciaux, adaptations cinéma/séries."}

Utilise exclusivement les IDs de jeux présents dans la liste ci-dessus.`;

      const interaction = await createTimedGeminiInteraction('curate', {
        system_instruction:
          "Tu es commissaire d'exposition d'un musée du patrimoine vidéoludique. Tu conçois des parcours transversaux captivants et concis en français.",
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: {type: 'string'},
                title: {type: 'string'},
                subtitle: {type: 'string'},
                axis: {
                  type: 'string',
                  enum: [
                    'same_creator',
                    'same_studio',
                    'same_era',
                    'graphics_evolution',
                    'game_design_evolution',
                    'arcade_vs_console',
                    'commercial_destiny',
                    'media_adaptation',
                  ],
                },
                curatorialNote: {type: 'string'},
                gameIds: {type: 'array', items: {type: 'string'}},
              },
              required: ['id', 'title', 'subtitle', 'axis', 'curatorialNote', 'gameIds'],
            },
          },
        },
      });

      const rawJson = interaction.output_text?.trim() || '[]';
      const parsedExhibitions = JSON.parse(rawJson) as CuratedExhibition[];
      const stamp = Date.now();
      const createdAt = new Date(stamp).toISOString();
      const exhibitions: CuratedExhibition[] = parsedExhibitions.map((ex, idx) => ({
        ...ex,
        id: `expo-${stamp}-${idx}`,
        topic: trimmedTopic || undefined,
        createdAt,
      }));
      return res.json({exhibitions});
    } catch (err) {
      return sendGeminiError(res, err, 'Erreur lors de la création des expositions.');
    }
  });

  // Gemini History Specialist: Generate Verified Historical Anecdotes for the User's Collection
  app.post('/api/history/anecdotes', async (req, res) => {
    try {
      const {games, category, topic} = req.body as {
        games?: Array<Partial<GameRecord>>;
        category?: string;
        topic?: string;
      };
      if (!games || games.length === 0) {
        return res.status(400).json({error: 'Collection vide pour générer des anecdotes.'});
      }

      const sample = games
        .slice(0, 35)
        .map(
          (g) =>
            `ID="${g.id}" | "${g.name}" (${g.systemName || g.system || '?'}, ${g.releaseYear ?? '?'}, studio: ${g.developer ?? '?'}, genre: ${g.genre ?? '?'})`
        )
        .join('\n');

      const trimmedTopic = topic?.trim();
      const prompt = `Sélectionne 6 jeux variés dans cette collection Batocera et partage pour chacun une anecdote historique vraie, méconnue et documentée (secret de développement, bug devenu culte, anecdote technique ou matérielle, histoire de studio, censure, flop/succès inattendu ou clin d'œil cinéma) :
${sample}

${category && category !== 'all' ? `Privilégie l'angle : ${category}` : 'Varie les catégories : Game Design, Technique, Culture, Secret, Studio, Commercial.'}
${trimmedTopic ? `Orientation / sujet demandé : « ${trimmedTopic} ».` : ''}

Utilise exclusivement les gameId et gameName exacts de la liste fournie.`;

      const interaction = await createTimedGeminiInteraction('anecdotes', {
        system_instruction:
          "Tu es historien du jeu vidéo et archiviste muséal. Tu rédiges des anecdotes véridiques, précises et concises en français sans jamais inventer de faux faits.",
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: {type: 'string'},
                gameId: {type: 'string'},
                gameName: {type: 'string'},
                title: {type: 'string'},
                detail: {type: 'string'},
                category: {
                  type: 'string',
                  enum: ['Game Design', 'Technique', 'Culture', 'Secret', 'Studio', 'Commercial'],
                },
              },
              required: ['id', 'gameId', 'gameName', 'title', 'detail', 'category'],
            },
          },
        },
      });

      const rawJson = interaction.output_text?.trim() || '[]';
      const parsed = JSON.parse(rawJson) as AnecdoteEntry[];
      const gameMap = new Map(games.map((g) => [g.id, g]));
      const stamp = Date.now();
      const createdAt = new Date(stamp).toISOString();
      const enriched = parsed.map((item, idx) => {
        const ref = gameMap.get(item.gameId);
        return {
          ...item,
          id: `anec-${stamp}-${idx}`,
          systemName: ref?.systemName,
          releaseYear: ref?.releaseYear,
          topic: trimmedTopic || undefined,
          createdAt,
        };
      });
      return res.json({anecdotes: enriched});
    } catch (err) {
      return sendGeminiError(
        res,
        err,
        'Erreur lors de la génération des anecdotes historiques.'
      );
    }
  });

  // Direct https://chiptune.app/browse Directory Explorer
  app.get('/api/chiptunes/browse', async (req, res) => {
    try {
      const rawPath = String(req.query.path || '/').trim() || '/';
      const browsePath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
      const apiUrl = `https://chiptune.app/api/browse?path=${encodeURIComponent(browsePath)}`;

      const upstream = await fetchWithTimeout(
        apiUrl,
        {headers: {'User-Agent': 'Mozilla/5.0 BatoceraArchive/1.0'}},
        10000
      );
      if (!upstream.ok) {
        return res.status(502).json({error: `chiptune.app indisponible (HTTP ${upstream.status}).`});
      }

      const rawItems = (await upstream.json()) as Array<{
        path?: string;
        type?: 'directory' | 'file';
        size?: number;
        count?: number;
        songId?: string | null;
        href?: string | null;
        url?: string | null;
      }>;

      const nodes: ChiptuneBrowseNode[] = [];
      for (const item of rawItems) {
        if (!item.path) continue;
        const segments = item.path.split('/');
        const name = segments[segments.length - 1] || item.path;
        if (item.type === 'directory') {
          // Skip folders that only contain raw MIDI/SID without synth support when at root
          if (
            browsePath === '/' &&
            (/MIDI/i.test(name) || /High Voltage SID/i.test(name) || /Farbrausch/i.test(name))
          ) {
            continue;
          }
          nodes.push({
            name,
            path: `/${item.path}`,
            type: 'directory',
            count: item.count,
            size: item.size,
            sourceUrl: `https://chiptune.app/browse/${item.path.split('/').map(encodeURIComponent).join('/')}`,
          });
        } else if (item.type === 'file' && item.href) {
          const ext = getFileExtension(item.path);
          if (!isPlayableAudioExt(ext)) continue;
          nodes.push({
            name: name.replace(/\.[^.]+$/, ''),
            path: `/${item.path}`,
            type: 'file',
            size: item.size,
            format: ext.toUpperCase(),
            streamUrl: `/api/chiptunes/stream?url=${encodeURIComponent(item.href)}`,
            sourceUrl: item.url ? `https://chiptune.app${item.url}` : undefined,
          });
        }
      }

      return res.json({currentPath: browsePath, items: nodes});
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Erreur lors de la navigation sur chiptune.app.',
      });
    }
  });

  // Zophar's Domain Music Systems + Catalog Browser (https://www.zophar.net/music/x68000, etc.)
  const decodeHtml = (str: string) =>
    str
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#0*39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  let zopharSystemsCache: {
    expiresAt: number;
    systems: Array<{slug: string; name: string; category: 'consoles' | 'computers' | 'formats'}>;
  } | null = null;

  app.get('/api/chiptunes/zophar/systems', async (_req, res) => {
    try {
      if (zopharSystemsCache && zopharSystemsCache.expiresAt > Date.now()) {
        return res.json({systems: zopharSystemsCache.systems});
      }
      const upstream = await fetchWithTimeout(
        'https://www.zophar.net/music/x68000',
        {headers: {'User-Agent': 'Mozilla/5.0 BatoceraArchive/1.0'}},
        10000
      );
      if (!upstream.ok) {
        return res.status(502).json({error: `Zophar indisponible (HTTP ${upstream.status}).`});
      }
      const html = await upstream.text();
      const sidebarMatch = html.match(/<div id="sidebar">([\s\S]*?)<h2>Music By Letter<\/h2>/i);
      const sidebarHtml = sidebarMatch ? sidebarMatch[1] : '';
      const systems: Array<{slug: string; name: string; category: 'consoles' | 'computers' | 'formats'}> =
        [];

      const extractSection = (
        heading: string,
        category: 'consoles' | 'computers' | 'formats'
      ) => {
        const secRegex = new RegExp(`<h2>${heading}<\\/h2>\\s*<ul>([\\s\\S]*?)<\\/ul>`, 'i');
        const m = sidebarHtml.match(secRegex);
        if (!m) return;
        const linkRegex = /href="\/music\/([^"/?#]+)">([^<]+)<\/a>/gi;
        let lm: RegExpExecArray | null;
        while ((lm = linkRegex.exec(m[1])) !== null) {
          const slug = lm[1].trim();
          const name = decodeHtml(lm[2]);
          if (slug && name && slug !== 'hsvc') {
            systems.push({slug, name, category});
          }
        }
      };

      extractSection('Consoles', 'consoles');
      extractSection('Computers', 'computers');
      extractSection('Emulated Files', 'formats');

      zopharSystemsCache = {
        expiresAt: Date.now() + 6 * 60 * 60 * 1000,
        systems,
      };
      return res.json({systems});
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : "Zophar's Domain injoignable.",
      });
    }
  });

  app.get('/api/chiptunes/zophar/system', async (req, res) => {
    try {
      const slug = String(req.query.slug || 'x68000')
        .trim()
        .replace(/[^a-z0-9_-]/gi, '');
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const targetUrl =
        page > 1
          ? `https://www.zophar.net/music/${encodeURIComponent(slug)}?page=${page}`
          : `https://www.zophar.net/music/${encodeURIComponent(slug)}`;

      const upstream = await fetchWithTimeout(
        targetUrl,
        {headers: {'User-Agent': 'Mozilla/5.0 BatoceraArchive/1.0'}},
        10000
      );
      if (!upstream.ok) {
        return res.status(502).json({error: `Page Zophar indisponible (HTTP ${upstream.status}).`});
      }
      const html = await upstream.text();
      const albums: ChiptuneAlbum[] = [];
      const rowRegex =
        /<tr class="regularrow[^"]*">([\s\S]*?)<\/tr>/gi;
      let rm: RegExpExecArray | null;
      while ((rm = rowRegex.exec(html)) !== null) {
        const row = rm[1];
        const linkMatch = row.match(
          /<td class="name">\s*<a href="(\/music\/([^"/]+)\/([^"]+))">([^<]+)<\/a>/i
        );
        if (!linkMatch) continue;
        const sysSlug = linkMatch[2];
        const gameSlug = linkMatch[3];
        const title = decodeHtml(linkMatch[4]);
        const yearMatch = row.match(/<td class="year">([^<]*)<\/td>/i);
        const devMatch = row.match(/<td class="developer">([^<]*)<\/td>/i);
        const metaParts = [
          sysSlug.toUpperCase(),
          yearMatch ? decodeHtml(yearMatch[1]) : '',
          devMatch ? decodeHtml(devMatch[1]) : '',
        ].filter(Boolean);
        albums.push({
          identifier: `zophar:${sysSlug}/${gameSlug}`,
          title,
          creator: `${metaParts.join(' · ')} · Zophar`,
          provider: 'zophar.net',
          sourceUrl: `https://www.zophar.net${linkMatch[1]}`,
        });
      }

      const hasNextPage = new RegExp(`href="[^"]*page=${page + 1}"`, 'i').test(html);
      return res.json({slug, page, hasNextPage, albums});
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : "Erreur lors de la lecture de Zophar's Domain.",
      });
    }
  });

  function extractArchiveMachineHint(title: string): string {
    const t = title.toLowerCase();
    if (/\bx68000\b/.test(t)) return 'Sharp X68000';
    if (/\bsnes\b|super nintendo|super famicom|\bspc\b/.test(t)) return 'Super Nintendo';
    if (/\bmega\s*drive\b|\bgenesis\b/.test(t)) return 'Sega Mega Drive';
    if (/\bnes\b|famicom|\bnsf\b/.test(t)) return 'Nintendo NES';
    if (/\barcade\b|\bmame\b|\bcps[-\s]?[123]\b/.test(t)) return 'Arcade';
    if (/\bneo\s*geo\b|\bmvs\b|\baes\b/.test(t)) return 'SNK Neo Geo';
    if (/\bgame\s*boy\s*advance\b|\bgba\b/.test(t)) return 'Game Boy Advance';
    if (/\bgame\s*boy\b|\bgbc\b/.test(t)) return 'Game Boy';
    if (/\bplaystation\s*2\b|\bps2\b/.test(t)) return 'PlayStation 2';
    if (/\bplaystation\b|\bpsx\b|\bps1\b/.test(t)) return 'PlayStation';
    if (/\bn64\b|nintendo\s*64/.test(t)) return 'Nintendo 64';
    if (/\bpc[-\s]?engine\b|turbografx/.test(t)) return 'PC Engine';
    if (/\bpc[-\s]?98\b/.test(t)) return 'NEC PC-98';
    if (/\bamiga\b/.test(t)) return 'Commodore Amiga';
    if (/\bc64\b|commodore\s*64/.test(t)) return 'Commodore 64';
    if (/\bdreamcast\b/.test(t)) return 'Dreamcast';
    if (/\bsaturn\b/.test(t)) return 'Sega Saturn';
    if (/\bmsx\b/.test(t)) return 'MSX';
    return 'OST / Multi-machines';
  }

  function buildMachineMatcher(system: string, systemName: string): (machine: string) => boolean {
    const raw = `${system} ${systemName}`.toLowerCase();
    const groups: Array<{test: RegExp; match: RegExp}> = [
      {test: /\bsnes\b|\bsfc\b|super\s*nintendo|super\s*famicom/, match: /snes|super\s*nintendo|super\s*famicom|\bspc\b|\bsfc\b/i},
      {test: /\bnes\b|nintendo\s*entertainment|famicom/, match: /\bnes\b|nintendo\s*\(nsfe\)|nintendo\s*nes|famicom|\bnsf\b/i},
      {test: /megadrive|mega\s*drive|genesis/, match: /genesis|mega\s*drive|megadrive/i},
      {test: /mastersystem|master\s*system|\bsms\b/, match: /master\s*system|\bsms\b/i},
      {test: /gamegear|game\s*gear/, match: /game\s*gear/i},
      {test: /\bgbc\b|game\s*boy\s*color/, match: /game\s*boy\s*color|game\s*boy|gameboy|\bgbs\b/i},
      {test: /\bgba\b|game\s*boy\s*advance/, match: /game\s*boy\s*advance|\bgba\b|\bgsf\b/i},
      {test: /\bgb\b|game\s*boy/, match: /game\s*boy|gameboy|\bgbs\b/i},
      {test: /\bn64\b|nintendo\s*64/, match: /nintendo\s*64|\bn64\b|\busf\b/i},
      {test: /\bnds\b|nintendo\s*ds/, match: /nintendo\s*ds|\bnds\b|\b2sf\b/i},
      {test: /x68000/, match: /x68000/i},
      {test: /pc98|pc-98/, match: /pc[-\s]?98/i},
      {test: /pcengine|pc\s*engine|turbografx/, match: /pc[-\s]?engine|turbografx|\bhes\b/i},
      {test: /neogeo|neo\s*geo/, match: /neo\s*geo|arcade/i},
      {test: /mame|fbneo|arcade|cps1|cps2|cps3|naomi|atomiswave|model2|model3|daphne|hbmame/, match: /arcade|mame|cps|neo\s*geo|naomi|sega\s*system|konami/i},
      {test: /\bpsx\b|\bps1\b|playstation(?!\s*2)/, match: /playstation(?!\s*2)|\bps1\b|\bpsx\b|\bpsf\b/i},
      {test: /\bps2\b|playstation\s*2/, match: /playstation\s*2|\bps2\b|\bpsf2\b/i},
      {test: /saturn/, match: /saturn|\bssf\b/i},
      {test: /dreamcast/, match: /dreamcast|\bdsf\b/i},
      {test: /amiga/, match: /amiga|game\s*mods|modarchive/i},
      {test: /c64|commodore\s*64/, match: /commodore\s*64|\bc64\b|hvsc|\bsid\b/i},
      {test: /\bmsx\b/, match: /\bmsx\b/i},
      {test: /\bdos\b|\bwindows\b|\bheroic\b|\bpc\b/, match: /\bpc\b|\bdos\b|adlib|mt-?32|scumm|sound\s*blaster/i},
    ];

    const matchedPatterns = groups.filter((g) => g.test.test(raw)).map((g) => g.match);
    if (matchedPatterns.length === 0 && !raw.trim()) {
      return () => false;
    }

    const tokens = raw
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter((t) => t.length >= 3 && !['the', 'and', 'for', 'sega', 'nintendo', 'sony', 'nec'].includes(t));

    return (machine: string) => {
      if (!machine) return false;
      if (matchedPatterns.some((rx) => rx.test(machine))) return true;
      const ml = machine.toLowerCase();
      return tokens.some((tok) => ml.includes(tok));
    };
  }

  const TITLE_STOPWORDS = new Set([
    'the',
    'of',
    'and',
    'a',
    'an',
    'de',
    'la',
    'le',
    'les',
    'du',
    'des',
    'in',
    'on',
    'at',
    'to',
    'for',
  ]);

  const NUMERAL_EQUIV: Record<string, string> = {
    '1': 'i',
    i: '1',
    '2': 'ii',
    ii: '2',
    '3': 'iii',
    iii: '3',
    '4': 'iv',
    iv: '4',
    '5': 'v',
    v: '5',
    '6': 'vi',
    vi: '6',
    '7': 'vii',
    vii: '7',
    '8': 'viii',
    viii: '8',
    '9': 'ix',
    ix: '9',
    '10': 'x',
    x: '10',
  };

  function normalizeForTitleMatch(raw: string): string {
    return raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\(.*?\)|\[.*?\]/g, ' ')
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getSignificantTitleTokens(normalized: string): string[] {
    const all = normalized.split(' ').filter(Boolean);
    const filtered = all.filter(
      (w) => !TITLE_STOPWORDS.has(w) && (w.length >= 2 || /^\d+$/.test(w))
    );
    return filtered.length > 0 ? filtered : all;
  }

  function matchesGameTitleStrict(
    candidateRaw: string,
    queryClean: string,
    exactPhraseOnly = false
  ): boolean {
    const qNorm = normalizeForTitleMatch(queryClean);
    const cNorm = normalizeForTitleMatch(candidateRaw);
    if (!qNorm) return true;
    if (!cNorm) return false;

    const escaped = qNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const phraseRx = new RegExp(`(?:^| )${escaped}(?: |$)`);
    if (phraseRx.test(cNorm)) return true;

    const qTokens = getSignificantTitleTokens(qNorm);
    if (exactPhraseOnly) {
      if (qTokens.length === 0) return false;
      const joinedPattern = qTokens
        .map((t) => {
          const alt = NUMERAL_EQUIV[t];
          return alt ? `(?:${t}|${alt})` : t;
        })
        .join(' ');
      return new RegExp(`(?:^| )${joinedPattern}(?: |$)`).test(cNorm);
    }

    const cTokens = new Set(cNorm.split(' ').filter(Boolean));
    if (qTokens.length === 0) return false;
    return qTokens.every((tok) => {
      if (cTokens.has(tok)) return true;
      const alt = NUMERAL_EQUIV[tok];
      return Boolean(alt && cTokens.has(alt));
    });
  }

  // Unified RetroTunes Search: queries chiptune.app (incl. VGMRips) + Zophar's Domain + Internet Archive OSTs
  app.get('/api/chiptunes/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const system = String(req.query.system || '').trim();
      const systemName = String(req.query.systemName || '').trim();

      const cleanTitle = q
        .replace(/\(.*?\)|\[.*?\]/g, ' ')
        .replace(/[:\-–—_]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      const matchesPriorityMachine = buildMachineMatcher(system, systemName);
      const albums: ChiptuneAlbum[] = [];

      // 1. Search chiptune.app (incl. VGMRips mirror) + Zophar's Domain in parallel
      const zopharPromise = cleanTitle
        ? fetchWithTimeout(
            `https://www.zophar.net/music/search?search=${encodeURIComponent(cleanTitle)}`,
            {headers: {'User-Agent': 'Mozilla/5.0 BatoceraArchive/1.0'}},
            8000
          )
            .then(async (zRes) => {
              if (!zRes.ok) return [] as ChiptuneAlbum[];
              const html = await zRes.text();
              const foundZ: ChiptuneAlbum[] = [];
              const rowRegex = /<tr class="regularrow[^"]*">([\s\S]*?)<\/tr>/gi;
              let rm: RegExpExecArray | null;
              while ((rm = rowRegex.exec(html)) !== null && foundZ.length < 35) {
                const row = rm[1];
                const linkMatch = row.match(
                  /<td class="name">\s*<a href="(\/music\/([^"/]+)\/([^"]+))">([^<]+)<\/a>/i
                );
                if (!linkMatch) continue;
                const decodedTitle = decodeHtml(linkMatch[4]);
                // Strictly require the game title to match requested query
                if (!matchesGameTitleStrict(decodedTitle, cleanTitle, false)) continue;

                const consoleMatch = row.match(/<td class="console">([^<]*)<\/td>/i);
                const yearMatch = row.match(/<td class="year">([^<]*)<\/td>/i);
                const machineLabel = consoleMatch
                  ? decodeHtml(consoleMatch[1]).trim()
                  : linkMatch[2].toUpperCase();
                const info = [
                  machineLabel,
                  yearMatch ? decodeHtml(yearMatch[1]) : '',
                  'Zophar MP3',
                ]
                  .filter(Boolean)
                  .join(' · ');
                foundZ.push({
                  identifier: `zophar:${linkMatch[2]}/${linkMatch[3]}`,
                  title: decodedTitle,
                  creator: info,
                  machine: machineLabel,
                  provider: 'zophar.net',
                  sourceUrl: `https://www.zophar.net${linkMatch[1]}`,
                });
              }
              return foundZ;
            })
            .catch(() => [] as ChiptuneAlbum[])
        : Promise.resolve([] as ChiptuneAlbum[]);

      const chiptunePromise = cleanTitle
        ? fetchWithTimeout(
            `https://chiptune.app/api/search?query=${encodeURIComponent(cleanTitle)}&limit=250`,
            {headers: {'User-Agent': 'Mozilla/5.0 BatoceraArchive/1.0'}},
            8500
          )
            .then(async (chipRes) => {
              if (!chipRes.ok) return [] as ChiptuneAlbum[];
              const chipData = (await chipRes.json()) as {
                items?: Array<{file?: string; song_id?: string; href?: string}>;
              };
              const folderCounts = new Map<
                string,
                {
                  title: string;
                  creator: string;
                  machine: string;
                  count: number;
                  isVgmRips: boolean;
                  matchedByFileOnly: boolean;
                  firstFileLabel: string;
                }
              >();

              for (const item of chipData.items || []) {
                if (!item.file) continue;
                const ext = getFileExtension(item.file);
                if (!isPlayableAudioExt(ext)) continue;
                const lastSlash = item.file.lastIndexOf('/');
                if (lastSlash <= 0) continue;

                const folderPath = item.file.slice(0, lastSlash);
                const rawFileName = item.file.slice(lastSlash + 1);
                const fileBaseName = rawFileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
                const parts = folderPath.split('/');
                const folderName = parts[parts.length - 1] || folderPath;
                const rootCollection = parts[0] || 'chiptune.app';
                const isVgmRips = rootCollection === 'VGM Rips';

                const folderMatches = matchesGameTitleStrict(folderName, cleanTitle, false);
                const fileExactMatches = matchesGameTitleStrict(fileBaseName, cleanTitle, true);

                // Reject unrelated folders (e.g. "Captain Commando" whose track #18 is named "Boss 7 (Blood)")
                if (!folderMatches && !fileExactMatches) continue;

                const machineLabel =
                  isVgmRips && parts[1]
                    ? parts[1]
                    : rootCollection === 'modarchive.org' || rootCollection === 'modland.com'
                      ? 'Amiga / Tracker'
                      : rootCollection.replace(/\s*\(NSFE\)/i, '');

                const existing = folderCounts.get(folderPath);
                if (existing) {
                  existing.count += 1;
                  if (folderMatches) existing.matchedByFileOnly = false;
                } else {
                  folderCounts.set(folderPath, {
                    title: folderMatches ? folderName : fileBaseName,
                    creator: folderMatches
                      ? `${machineLabel} (${ext.toUpperCase()})`
                      : `${rootCollection} · ${folderName} (${ext.toUpperCase()})`,
                    machine: machineLabel,
                    count: 1,
                    isVgmRips,
                    matchedByFileOnly: !folderMatches,
                    firstFileLabel: fileBaseName,
                  });
                }
              }

              return Array.from(folderCounts.entries())
                .sort((a, b) => {
                  if (a[1].matchedByFileOnly !== b[1].matchedByFileOnly) {
                    return a[1].matchedByFileOnly ? 1 : -1;
                  }
                  return b[1].count - a[1].count;
                })
                .slice(0, 30)
                .map(([folderPath, info]) => ({
                  identifier: info.matchedByFileOnly
                    ? `chiptunematch:${folderPath}||${cleanTitle}`
                    : `chiptune:${folderPath}`,
                  title: info.title,
                  creator: `${info.creator} · ${info.isVgmRips ? 'VGMRips' : 'chiptune.app'}`,
                  machine: info.machine,
                  trackCount: info.count,
                  provider: info.isVgmRips ? ('vgmrips' as const) : ('chiptune.app' as const),
                  sourceUrl: `https://chiptune.app/browse/${folderPath
                    .split('/')
                    .map(encodeURIComponent)
                    .join('/')}`,
                }));
            })
            .catch(() => [] as ChiptuneAlbum[])
        : Promise.resolve([] as ChiptuneAlbum[]);

      const [chipMatches, zopharMatches] = await Promise.all([chiptunePromise, zopharPromise]);
      albums.push(...chipMatches, ...zopharMatches);

      // 2. Complement with Internet Archive OSTs (MP3/OGG) — strictly filtered by title
      try {
        const systemHint = system ? ` AND (${system})` : '';
        const audioConstraint =
          '(soundtrack OR ost OR music OR vgm OR chiptune OR gamerip OR spc OR nsf OR genesis OR snes OR nes OR arcade) NOT (podcast OR episode OR "Ep." OR interview OR talk)';

        const luceneQuery = cleanTitle
          ? `mediatype:audio AND (title:"${cleanTitle}" OR (${cleanTitle
              .split(' ')
              .filter((w) => w.length >= 2)
              .slice(0, 4)
              .map((w) => `title:${w}`)
              .join(' AND ')})) AND ${audioConstraint}`
          : `mediatype:audio AND ${audioConstraint}${systemHint}`;

        const searchUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
          luceneQuery
        )}&fl[]=identifier,title,creator,downloads&sort[]=downloads+desc&rows=18&output=json`;

        const iaRes = await fetchWithTimeout(searchUrl, undefined, 7000);
        if (iaRes.ok) {
          const data = (await iaRes.json()) as {
            response?: {
              docs?: Array<{
                identifier?: string;
                title?: string;
                creator?: string | string[];
                downloads?: number;
              }>;
            };
          };
          for (const d of data?.response?.docs || []) {
            if (!d.identifier || !d.title) continue;
            const titleStr = String(d.title);
            if (cleanTitle && !matchesGameTitleStrict(titleStr, cleanTitle, false)) continue;
            const machineLabel = extractArchiveMachineHint(titleStr);
            albums.push({
              identifier: String(d.identifier),
              title: titleStr,
              creator: Array.isArray(d.creator)
                ? d.creator.join(', ')
                : d.creator
                  ? String(d.creator)
                  : 'Archive.org OST',
              machine: machineLabel,
              downloads: typeof d.downloads === 'number' ? d.downloads : undefined,
              provider: 'archive.org',
              sourceUrl: `https://archive.org/details/${encodeURIComponent(String(d.identifier))}`,
            });
          }
        }
      } catch {
        // ignore if Archive.org times out when primary sources already returned matches
      }

      const enriched = albums.map((a) => {
        const machine = (a.machine || 'Autres machines').trim();
        const isPriority =
          matchesPriorityMachine(machine) || matchesPriorityMachine(a.title);
        return {
          ...a,
          machine,
          isPriorityMachine: isPriority,
        };
      });

      const providerRank = (p?: ChiptuneAlbum['provider']): number => {
        if (p === 'zophar.net') return 0;
        if (p === 'vgmrips') return 1;
        if (p === 'chiptune.app') return 2;
        return 3;
      };

      enriched.sort((a, b) => {
        if (Boolean(a.isPriorityMachine) !== Boolean(b.isPriorityMachine)) {
          return a.isPriorityMachine ? -1 : 1;
        }
        const mCmp = (a.machine || '').localeCompare(b.machine || '', 'fr', {
          sensitivity: 'base',
        });
        if (mCmp !== 0) return mCmp;
        const pCmp = providerRank(a.provider) - providerRank(b.provider);
        if (pCmp !== 0) return pCmp;
        return (b.trackCount || 0) - (a.trackCount || 0);
      });

      return res.json({albums: enriched});
    } catch (err) {
      return res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la recherche musicale en ligne.',
      });
    }
  });

  // Tracklist Fetcher for chiptune.app (incl. VGMRips), Zophar's Domain, AND Internet Archive items
  app.get('/api/chiptunes/tracks/:identifier', async (req, res) => {
    try {
      const identifier = String(req.params.identifier || '').trim();
      if (!identifier) {
        return res.status(400).json({error: 'Identifiant album requis.'});
      }

      // Case 0: Zophar's Domain (`zophar:<sysSlug>/<gameSlug>`)
      if (identifier.startsWith('zophar:')) {
        const zPath = identifier.slice('zophar:'.length).replace(/^\/+/, '');
        const zUrl = `https://www.zophar.net/music/${zPath
          .split('/')
          .map((s) => encodeURIComponent(s))
          .join('/')}`;
        const zRes = await fetchWithTimeout(
          zUrl,
          {headers: {'User-Agent': 'Mozilla/5.0 BatoceraArchive/1.0'}},
          10000
        );
        if (!zRes.ok) {
          return res.status(502).json({error: `Album Zophar inaccessible (HTTP ${zRes.status}).`});
        }
        const html = await zRes.text();
        const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
        const albumTitle = titleMatch
          ? decodeHtml(titleMatch[1].replace(/\s*-\s*Zophar's Domain.*$/i, ''))
          : zPath;
        const mediaPathMatch = html.match(/mediaPath\s*=\s*'([^']+)'/i);
        const tracksArrayMatch = html.match(/tracks\s*=\s*(\[[\s\S]*?\])\s*,\s*(?:buildTrack|trackCount|extension|$)/i);

        if (!mediaPathMatch || !tracksArrayMatch) {
          return res.json({albumTitle, tracks: []});
        }

        const mediaPath = mediaPathMatch[1].endsWith('/')
          ? mediaPathMatch[1]
          : `${mediaPathMatch[1]}/`;

        // Sanitize trailing commas just in case
        const sanitizedJson = tracksArrayMatch[1].replace(/,\s*]/g, ']');
        const parsedTracks = JSON.parse(sanitizedJson) as Array<{
          track?: number;
          name?: string;
          length?: string;
          file?: string;
        }>;

        const sysLabel = zPath.split('/')[0]?.toUpperCase() || 'Zophar';
        const tracks: ChiptuneTrack[] = parsedTracks
          .filter((t) => Boolean(t.file))
          .map((t, idx) => {
            let durSec: number | undefined;
            if (t.length && /^\d+:\d+$/.test(t.length.trim())) {
              const [m, s] = t.length.trim().split(':').map(Number);
              durSec = m * 60 + s;
            }
            const rawMp3Url = /^https?:\/\//i.test(t.file!)
              ? t.file!
              : `${mediaPath}${t.file!.replace(/^\/+/, '')}`;
            return {
              id: `zophar:${zPath}:${t.track ?? idx + 1}`,
              albumIdentifier: identifier,
              albumTitle,
              title: decodeHtml(t.name || `Piste ${idx + 1}`),
              artist: `${sysLabel} · Zophar's Domain`,
              format: getFileExtension(t.file!).toUpperCase() || 'MP3',
              trackNumber: typeof t.track === 'number' ? t.track : idx + 1,
              durationSeconds: durSec,
              streamUrl: `/api/chiptunes/stream?url=${encodeURIComponent(rawMp3Url)}`,
            };
          });

        return res.json({albumTitle, tracks});
      }

      // Case 1: chiptune.app directory (`chiptune:<folderPath>`) or filtered file match (`chiptunematch:<folderPath>||<query>`)
      if (identifier.startsWith('chiptune:') || identifier.startsWith('chiptunematch:')) {
        const isFiltered = identifier.startsWith('chiptunematch:');
        const rawPayload = isFiltered
          ? identifier.slice('chiptunematch:'.length)
          : identifier.slice('chiptune:'.length);
        const [rawFolder, matchQuery = ''] = isFiltered ? rawPayload.split('||') : [rawPayload, ''];
        const folderPath = rawFolder.replace(/^\/+/, '');
        const browseRes = await fetchWithTimeout(
          `https://chiptune.app/api/browse?path=${encodeURIComponent(`/${folderPath}`)}`,
          {headers: {'User-Agent': 'Mozilla/5.0 BatoceraArchive/1.0'}},
          10000
        );
        if (!browseRes.ok) {
          return res.status(502).json({error: 'Dossier chiptune.app inaccessible.'});
        }
        const rawItems = (await browseRes.json()) as Array<{
          path?: string;
          type?: string;
          href?: string | null;
        }>;
        const parts = folderPath.split('/');
        const albumTitle = isFiltered && matchQuery ? matchQuery : parts[parts.length - 1] || folderPath;
        const collectionName = parts[0] || 'chiptune.app';

        const tracks: ChiptuneTrack[] = [];
        for (const item of rawItems) {
          if (item.type !== 'file' || !item.path || !item.href) continue;
          const ext = getFileExtension(item.path);
          if (!isPlayableAudioExt(ext)) continue;
          const rawName = item.path.split('/').pop() || item.path;
          const baseNoExt = rawName.replace(/\.[^.]+$/, '');
          if (isFiltered && matchQuery) {
            if (!matchesGameTitleStrict(baseNoExt.replace(/[_]+/g, ' '), matchQuery, true)) {
              continue;
            }
          }
          const cleanName = baseNoExt.replace(/^\d+[\s._-]*/, '').replace(/[_]+/g, ' ').trim();
          tracks.push({
            id: `chiptune:${item.path}`,
            albumIdentifier: identifier,
            albumTitle,
            title: cleanName || rawName,
            artist: collectionName,
            format: ext.toUpperCase(),
            trackNumber: tracks.length + 1,
            durationSeconds: DIRECT_AUDIO_EXTS.has(ext) ? undefined : 180,
            streamUrl: `/api/chiptunes/stream?url=${encodeURIComponent(item.href)}`,
          });
        }
        return res.json({albumTitle, tracks});
      }

      // Case 2: Internet Archive item
      const metaUrl = `https://archive.org/metadata/${encodeURIComponent(identifier)}`;
      const metaRes = await fetchWithTimeout(metaUrl, undefined, 10000);
      if (!metaRes.ok) {
        return res.status(502).json({
          error: `Impossible de lire la liste des pistes (HTTP ${metaRes.status}).`,
        });
      }

      const meta = (await metaRes.json()) as {
        metadata?: {title?: string; creator?: string | string[]};
        files?: Array<{
          name?: string;
          title?: string;
          artist?: string;
          creator?: string;
          track?: string | number;
          length?: string | number;
          format?: string;
        }>;
      };

      const albumTitle = String(meta?.metadata?.title || identifier);
      const albumCreator = Array.isArray(meta?.metadata?.creator)
        ? meta.metadata.creator.join(', ')
        : meta?.metadata?.creator;

      const files = meta?.files || [];
      const audioFiles = files.filter(
        (f) => f.name && /\.(mp3|ogg|m4a)$/i.test(f.name) && !f.name.startsWith('__')
      );

      const byStem = new Map<string, (typeof audioFiles)[number]>();
      for (const f of audioFiles) {
        if (!f.name) continue;
        const stem = f.name.replace(/\.[^.]+$/, '');
        const existing = byStem.get(stem);
        if (!existing || (/\.mp3$/i.test(f.name) && !/\.mp3$/i.test(existing.name || ''))) {
          byStem.set(stem, f);
        }
      }

      const tracks: ChiptuneTrack[] = Array.from(byStem.values())
        .map((f, idx) => {
          const filename = String(f.name);
          const cleanName = filename
            .replace(/\.[^.]+$/, '')
            .replace(/^.*\//, '')
            .replace(/^\d+[\s._-]*/, '');
          const trackNum = f.track ? parseInt(String(f.track), 10) || idx + 1 : idx + 1;
          const dur = f.length ? parseFloat(String(f.length)) : undefined;
          const encodedFilePath = filename
            .split('/')
            .map((seg) => encodeURIComponent(seg))
            .join('/');
          const rawUrl = `https://archive.org/download/${encodeURIComponent(
            identifier
          )}/${encodedFilePath}`;

          return {
            id: `${identifier}:${filename}`,
            albumIdentifier: identifier,
            albumTitle,
            title: f.title ? String(f.title) : cleanName || `Piste ${idx + 1}`,
            artist: f.artist || f.creator || albumCreator,
            format: getFileExtension(filename).toUpperCase(),
            trackNumber: trackNum,
            durationSeconds: dur && !Number.isNaN(dur) ? Math.round(dur) : undefined,
            streamUrl: `/api/chiptunes/stream?url=${encodeURIComponent(rawUrl)}`,
          };
        })
        .sort((a, b) => a.trackNumber - b.trackNumber || a.title.localeCompare(b.title));

      return res.json({albumTitle, tracks});
    } catch (err) {
      return res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la récupération des pistes audio.',
      });
    }
  });

  // Universal Chiptune & Audio Streamer (converts .spc/.vgz/.nsf/.gbs/.mod to cached MP3 with Range support)
  app.get('/api/chiptunes/stream', async (req, res) => {
    try {
      const targetUrl = String(req.query.url || '');
      if (!targetUrl) {
        return res.status(400).send('URL audio manquante');
      }
      const parsed = validateExternalUrl(targetUrl);
      const ext = getFileExtension(parsed.pathname);

      // Direct MP3/OGG/M4A proxy with 206 Range pass-through
      if (!CHIPTUNE_SYNTH_EXTS.has(ext)) {
        const headers: Record<string, string> = {
          'User-Agent': 'Mozilla/5.0 BatoceraArchive/1.0',
        };
        if (parsed.hostname.endsWith('zophar.net')) {
          headers.Referer = 'https://www.zophar.net/';
        }
        if (req.headers.range) headers.Range = String(req.headers.range);
        const upstream = await fetchWithTimeout(
          parsed.toString(),
          {headers, redirect: 'follow'},
          20000
        );
        if (!upstream.ok && upstream.status !== 206) {
          return res.status(upstream.status).send('Flux audio indisponible');
        }
        res.status(upstream.status);
        for (const h of [
          'content-type',
          'content-length',
          'content-range',
          'accept-ranges',
          'cache-control',
        ]) {
          const val = upstream.headers.get(h);
          if (val) res.setHeader(h, val);
        }
        if (!upstream.body) return res.end();
        const stream = Readable.fromWeb(upstream.body as unknown as WebReadableStream);
        return stream.pipe(res);
      }

      // Chiptune / Tracker synthesis via ffmpeg (libgme / libopenmpt) -> MP3 cached for instant Range seeking
      await fsp.mkdir(CHIPTUNE_CACHE_DIR, {recursive: true});
      const hash = crypto.createHash('sha1').update(parsed.toString()).digest('hex');
      const cachedMp3 = path.join(CHIPTUNE_CACHE_DIR, `${hash}.mp3`);

      if (!fs.existsSync(cachedMp3)) {
        const upstream = await fetchWithTimeout(
          parsed.toString(),
          {headers: {'User-Agent': 'Mozilla/5.0 BatoceraArchive/1.0'}, redirect: 'follow'},
          15000
        );
        if (!upstream.ok) {
          return res.status(502).send('Fichier chiptune inaccessible.');
        }
        const rawBuf = Buffer.from(await upstream.arrayBuffer());
        const tmpIn = path.join(CHIPTUNE_CACHE_DIR, `${hash}.${ext}`);
        const tmpOut = path.join(CHIPTUNE_CACHE_DIR, `${hash}.tmp.mp3`);
        await fsp.writeFile(tmpIn, rawBuf);
        try {
          await execFileAsync('ffmpeg', [
            '-y',
            '-v',
            'error',
            '-i',
            tmpIn,
            '-t',
            '180',
            '-c:a',
            'libmp3lame',
            '-b:a',
            '192k',
            tmpOut,
          ]);
          await fsp.rename(tmpOut, cachedMp3);
        } finally {
          await fsp.unlink(tmpIn).catch(() => undefined);
          await fsp.unlink(tmpOut).catch(() => undefined);
        }
        void pruneChiptuneCache(45);
      }

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.sendFile(cachedMp3);
    } catch (err) {
      return res.status(502).send(
        err instanceof Error ? err.message : 'Erreur de lecture audio.'
      );
    }
  });

  // Ensure API errors always return JSON (with CORS headers already applied)
  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status =
      typeof (err as {status?: number})?.status === 'number'
        ? (err as {status: number}).status
        : 500;
    const msg = err instanceof Error ? err.message : 'Erreur interne du serveur Node.';
    console.error('[api] unhandled error:', msg);
    if (!res.headersSent) {
      res.status(status).json({error: msg});
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Batocera Archive server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
