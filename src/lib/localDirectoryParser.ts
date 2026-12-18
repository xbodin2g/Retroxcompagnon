import {XMLParser} from 'fast-xml-parser';
import type {GameRecord} from '../types';
import {cleanAndDeduplicateGames, shouldExcludeGameEntry} from './catalogCleanup';

export interface MediaLinkCounts {
  images: number;
  videos: number;
  manuals: number;
}

export interface ParsedXmlSystem {
  code: string;
  name: string;
  games: GameRecord[];
  mediaLinks: MediaLinkCounts;
}

export interface XmlScanProgress {
  phase: 'listing' | 'parsing' | 'done';
  scannedFolders: number;
  totalFolders: number;
  currentFolder: string;
  currentSystemName: string;
  totalGames: number;
  systemsFound: number;
  totalFilesSeen: number;
  mediaFilesIgnored: number;
  xmlFilesKept: number;
  mediaLinks: MediaLinkCounts;
}

export interface DirectoryPickerHandle {
  name: string;
  kind: 'directory' | 'file';
  values?: () => AsyncIterable<DirectoryPickerHandle | FilePickerHandle>;
  getFileHandle?: (name: string) => Promise<FilePickerHandle>;
  getDirectoryHandle?: (name: string) => Promise<DirectoryPickerHandle>;
  queryPermission?: (opts?: {mode?: 'read' | 'readwrite'}) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (opts?: {mode?: 'read' | 'readwrite'}) => Promise<'granted' | 'denied' | 'prompt'>;
}

export interface FilePickerHandle {
  name: string;
  kind: 'file';
  getFile: () => Promise<File>;
}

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

export function parseInfoTxtSystemName(infoText: string, fallbackFolder: string): string {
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

function parseBatoceraYear(rawDate?: string): number | undefined {
  if (!rawDate) return undefined;
  const match = String(rawDate).match(/^(\d{4})/);
  if (!match) return undefined;
  const year = Number(match[1]);
  return year >= 1970 && year <= 2035 ? year : undefined;
}

function normalizeRelativeMediaPath(systemCode: string, rawPath: string): string {
  const trimmed = rawPath.trim().replace(/\\/g, '/');
  if (trimmed.startsWith('/')) {
    const marker = `/${systemCode}/`;
    const idx = trimmed.indexOf(marker);
    if (idx !== -1) {
      return trimmed.slice(idx + marker.length);
    }
    return trimmed.replace(/^\/+/, '');
  }
  return trimmed.replace(/^\.\//, '');
}

export function isPrivateLanUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const u = new URL(rawUrl.trim());
    const h = u.hostname.toLowerCase();
    return (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h.endsWith('.local') ||
      h.startsWith('192.168.') ||
      h.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
    );
  } catch {
    return false;
  }
}

function encodePathSegments(relPath: string): string {
  return relPath
    .split('/')
    .filter((s) => s.length > 0 && s !== '.')
    .map((seg) => {
      try {
        return encodeURIComponent(decodeURIComponent(seg));
      } catch {
        return encodeURIComponent(seg);
      }
    })
    .join('/');
}

const SUPPORTED_REMOTE_SCHEMES = /^(https?|ftpes|ftps|ftp):\/\//i;

function buildMediaReference(
  _systemDirUrl: string | undefined,
  systemCode: string,
  rawMedia?: unknown
): string | undefined {
  if (!rawMedia || typeof rawMedia !== 'string') return undefined;
  const trimmed = rawMedia.trim();
  if (!trimmed) return undefined;

  if (/^(https?|ftpes|ftps|ftp):\/\//i.test(trimmed)) {
    return `/api/batocera/media?url=${encodeURIComponent(trimmed)}`;
  }

  const rel = normalizeRelativeMediaPath(systemCode, trimmed);
  return `batocera-rel://${systemCode}/${rel}`;
}

export function resolveMediaLinkWithServer(
  rawUrl: string | undefined,
  serverRootUrl: string | undefined
): string | undefined {
  if (!rawUrl || rawUrl.startsWith('idb-media://')) return undefined;
  if (!rawUrl.startsWith('batocera-rel://')) return rawUrl;

  if (!serverRootUrl || !SUPPORTED_REMOTE_SCHEMES.test(serverRootUrl.trim())) {
    return undefined;
  }

  const rest = rawUrl.slice('batocera-rel://'.length);
  const slashIdx = rest.indexOf('/');
  if (slashIdx === -1) return undefined;
  const systemCode = rest.slice(0, slashIdx);
  const relPath = rest.slice(slashIdx + 1);
  const cleanRoot = serverRootUrl
    .trim()
    .replace(/\/gamelist\.xml$/i, '')
    .replace(/\/+$/, '');
  const systemBase = cleanRoot.toLowerCase().endsWith(`/${systemCode.toLowerCase()}`)
    ? cleanRoot
    : `${cleanRoot}/${encodeURIComponent(systemCode)}`;

  const encodedRel = encodePathSegments(relPath);
  return `/api/batocera/media?url=${encodeURIComponent(`${systemBase}/${encodedRel}`)}`;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: true,
  trimValues: true,
});

export function parseXmlStringToGames(
  xmlText: string,
  systemCode: string,
  systemName: string,
  systemHttpBaseUrl?: string
): {games: GameRecord[]; mediaLinks: MediaLinkCounts} {
  const parsed = xmlParser.parse(xmlText);
  const rawGames = parsed?.gameList?.game;
  if (!rawGames) {
    return {games: [], mediaLinks: {images: 0, videos: 0, manuals: 0}};
  }
  const list = Array.isArray(rawGames) ? rawGames : [rawGames];
  const mediaLinks: MediaLinkCounts = {images: 0, videos: 0, manuals: 0};

  const parsedGames = list
    .filter((g) => g && (g.name || g.path))
    .map((g, idx) => {
      const romPath = String(g.path || `./jeu-${idx + 1}`);
      const fallbackTitle =
        romPath.split('/').pop()?.replace(/\.[^.]+$/, '') || `Jeu ${idx + 1}`;
      const name = String(g.name || fallbackTitle);
      if (shouldExcludeGameEntry(romPath, name)) {
        return null;
      }
      const releaseDate = g.releasedate ? String(g.releasedate) : undefined;
      const ratingRaw = g.rating !== undefined ? Number(g.rating) : undefined;
      const rating =
        ratingRaw !== undefined && !Number.isNaN(ratingRaw)
          ? Math.max(0, Math.min(1, ratingRaw > 1 ? ratingRaw / 5 : ratingRaw))
          : undefined;

      const image = buildMediaReference(systemHttpBaseUrl, systemCode, g.image);
      const thumbnail = buildMediaReference(systemHttpBaseUrl, systemCode, g.thumbnail);
      const marquee = buildMediaReference(systemHttpBaseUrl, systemCode, g.marquee);
      const video = buildMediaReference(systemHttpBaseUrl, systemCode, g.video);
      const manual = buildMediaReference(systemHttpBaseUrl, systemCode, g.manual);

      return {
        id: `${systemCode}:${g['@_id'] ?? romPath ?? idx}`,
        name,
        system: systemCode,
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
        image,
        thumbnail,
        marquee,
        video,
        manual,
        source: systemHttpBaseUrl ? 'batocera' : 'xml',
      } satisfies GameRecord;
    })
    .filter((g): g is NonNullable<typeof g> => g !== null);

  const games = cleanAndDeduplicateGames(parsedGames);
  for (const g of games) {
    if (g.image || g.thumbnail || g.marquee) mediaLinks.images += 1;
    if (g.video) mediaLinks.videos += 1;
    if (g.manual) mediaLinks.manuals += 1;
  }

  return {games, mediaLinks};
}

async function readFileIfExists(
  dir: DirectoryPickerHandle,
  fileName: string
): Promise<string | null> {
  if (!dir.getFileHandle) return null;
  try {
    const fh = await dir.getFileHandle(fileName);
    const file = await fh.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

export function canUseNativeDirectoryPicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as {showDirectoryPicker?: unknown}).showDirectoryPicker ===
      'function'
  );
}

const nextFrame = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Walks ONLY depth 0–1 via File System Access API: reads strictly `_info.txt` + `gamelist.xml`
 * and never walks ROM, image, video, or manual subfolders.
 */
export async function scanDirectoryHandleForXmlOnly(
  baseMediaRootUrl: string,
  onProgress?: (progress: XmlScanProgress) => void,
  signal?: AbortSignal
): Promise<{systems: ParsedXmlSystem[]; rootHandle: DirectoryPickerHandle}> {
  const pickerFn = (
    window as unknown as {
      showDirectoryPicker: (opts?: {mode?: string}) => Promise<DirectoryPickerHandle>;
    }
  ).showDirectoryPicker;

  const rootHandle = await pickerFn({mode: 'read'});
  const cleanMediaRoot = baseMediaRootUrl.trim().replace(/\/+$/, '');
  const totalMediaLinks: MediaLinkCounts = {images: 0, videos: 0, manuals: 0};

  // Case A: single system directory
  const rootXml = await readFileIfExists(rootHandle, 'gamelist.xml');
  if (rootXml) {
    const rootInfo = await readFileIfExists(rootHandle, '_info.txt');
    const code = rootHandle.name || 'batocera';
    const sysName = rootInfo ? parseInfoTxtSystemName(rootInfo, code) : code.toUpperCase();
    const sysMediaBase = cleanMediaRoot
      ? cleanMediaRoot.endsWith(`/${code}`)
        ? cleanMediaRoot
        : `${cleanMediaRoot}/${encodeURIComponent(code)}`
      : undefined;
    const {games, mediaLinks} = parseXmlStringToGames(rootXml, code, sysName, sysMediaBase);
    onProgress?.({
      phase: 'done',
      scannedFolders: 1,
      totalFolders: 1,
      currentFolder: code,
      currentSystemName: sysName,
      totalGames: games.length,
      systemsFound: games.length > 0 ? 1 : 0,
      totalFilesSeen: rootInfo ? 2 : 1,
      mediaFilesIgnored: 0,
      xmlFilesKept: rootInfo ? 2 : 1,
      mediaLinks,
    });
    return {
      systems: games.length > 0 ? [{code, name: sysName, games, mediaLinks}] : [],
      rootHandle,
    };
  }

  // Case B: root /roms directory — inspect only immediate subdirectories
  const subdirs: DirectoryPickerHandle[] = [];
  if (rootHandle.values) {
    for await (const entry of rootHandle.values()) {
      if (signal?.aborted) break;
      if (entry.kind === 'directory' && !entry.name.startsWith('.')) {
        subdirs.push(entry as DirectoryPickerHandle);
      }
    }
  }

  const results: ParsedXmlSystem[] = [];
  let totalGames = 0;
  let xmlFilesKept = 0;

  for (let i = 0; i < subdirs.length; i += 1) {
    if (signal?.aborted) break;
    const dir = subdirs[i];
    const code = dir.name;

    const [infoText, xmlText] = await Promise.all([
      readFileIfExists(dir, '_info.txt'),
      readFileIfExists(dir, 'gamelist.xml'),
    ]);

    if (infoText) xmlFilesKept += 1;
    if (xmlText) xmlFilesKept += 1;

    const sysName = infoText ? parseInfoTxtSystemName(infoText, code) : code.toUpperCase();

    if (xmlText) {
      const sysMediaBase = cleanMediaRoot
        ? `${cleanMediaRoot}/${encodeURIComponent(code)}`
        : undefined;
      const {games, mediaLinks} = parseXmlStringToGames(xmlText, code, sysName, sysMediaBase);
      if (games.length > 0) {
        totalGames += games.length;
        totalMediaLinks.images += mediaLinks.images;
        totalMediaLinks.videos += mediaLinks.videos;
        totalMediaLinks.manuals += mediaLinks.manuals;
        results.push({code, name: sysName, games, mediaLinks});
      }
    }

    onProgress?.({
      phase: i + 1 === subdirs.length ? 'done' : 'parsing',
      scannedFolders: i + 1,
      totalFolders: subdirs.length,
      currentFolder: code,
      currentSystemName: sysName,
      totalGames,
      systemsFound: results.length,
      totalFilesSeen: xmlFilesKept,
      mediaFilesIgnored: 0,
      xmlFilesKept,
      mediaLinks: {...totalMediaLinks},
    });
    await nextFrame();
  }

  results.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return {systems: results, rootHandle};
}

/**
 * Fallback parser for `<input type="file" webkitdirectory />`:
 * Skips every ROM, image, video, and manual file immediately without reading them,
 * parses ONLY `_info.txt` + `gamelist.xml`, and reports live file/link counts.
 */
export async function parseXmlOnlyFromFileList(
  fileList: FileList,
  baseMediaRootUrl: string,
  onProgress?: (progress: XmlScanProgress) => void
): Promise<ParsedXmlSystem[]> {
  const cleanMediaRoot = baseMediaRootUrl.trim().replace(/\/+$/, '');
  const relevantFiles: File[] = [];
  const totalFilesSeen = fileList.length;

  onProgress?.({
    phase: 'listing',
    scannedFolders: 0,
    totalFolders: 0,
    currentFolder: '',
    currentSystemName: 'Filtrage des fichiers XML…',
    totalGames: 0,
    systemsFound: 0,
    totalFilesSeen,
    mediaFilesIgnored: 0,
    xmlFilesKept: 0,
    mediaLinks: {images: 0, videos: 0, manuals: 0},
  });
  await nextFrame();

  for (let i = 0; i < totalFilesSeen; i += 1) {
    const f = fileList[i];
    const lower = f.name.toLowerCase();
    if (lower === 'gamelist.xml' || lower === '_info.txt') {
      relevantFiles.push(f);
    }
  }

  const xmlFilesKept = relevantFiles.length;
  const mediaFilesIgnored = Math.max(0, totalFilesSeen - xmlFilesKept);

  if (relevantFiles.length === 0) {
    return [];
  }

  const hasRootGamelist = relevantFiles.some((f) => {
    const parts = (f.webkitRelativePath || f.name).split('/');
    return parts.length === 2 && f.name.toLowerCase() === 'gamelist.xml';
  });

  const grouped = new Map<string, {infoFile?: File; xmlFile?: File}>();

  for (const file of relevantFiles) {
    const parts = (file.webkitRelativePath || file.name).split('/');
    let systemCode: string;
    if (hasRootGamelist) {
      systemCode = parts[0] || 'batocera';
    } else {
      if (parts.length < 3) continue;
      systemCode = parts[1];
    }
    if (!systemCode) continue;

    let bucket = grouped.get(systemCode);
    if (!bucket) {
      bucket = {};
      grouped.set(systemCode, bucket);
    }

    if (file.name.toLowerCase() === '_info.txt') {
      bucket.infoFile = file;
    } else if (file.name.toLowerCase() === 'gamelist.xml') {
      bucket.xmlFile = file;
    }
  }

  const entries = Array.from(grouped.entries()).filter(([, b]) => Boolean(b.xmlFile));
  const results: ParsedXmlSystem[] = [];
  let totalGames = 0;
  const totalMediaLinks: MediaLinkCounts = {images: 0, videos: 0, manuals: 0};

  for (let i = 0; i < entries.length; i += 1) {
    const [code, bucket] = entries[i];
    if (!bucket.xmlFile) continue;

    let sysName = code.toUpperCase();
    if (bucket.infoFile) {
      try {
        sysName = parseInfoTxtSystemName(await bucket.infoFile.text(), code);
      } catch {
        // fallback uppercase
      }
    }

    const xmlText = await bucket.xmlFile.text();
    const sysMediaBase = cleanMediaRoot
      ? cleanMediaRoot.endsWith(`/${code}`)
        ? cleanMediaRoot
        : `${cleanMediaRoot}/${encodeURIComponent(code)}`
      : undefined;

    const {games, mediaLinks} = parseXmlStringToGames(xmlText, code, sysName, sysMediaBase);
    if (games.length > 0) {
      totalGames += games.length;
      totalMediaLinks.images += mediaLinks.images;
      totalMediaLinks.videos += mediaLinks.videos;
      totalMediaLinks.manuals += mediaLinks.manuals;
      results.push({code, name: sysName, games, mediaLinks});
    }

    onProgress?.({
      phase: i + 1 === entries.length ? 'done' : 'parsing',
      scannedFolders: i + 1,
      totalFolders: entries.length,
      currentFolder: code,
      currentSystemName: sysName,
      totalGames,
      systemsFound: results.length,
      totalFilesSeen,
      mediaFilesIgnored,
      xmlFilesKept,
      mediaLinks: {...totalMediaLinks},
    });
    await nextFrame();
  }

  results.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return results;
}
