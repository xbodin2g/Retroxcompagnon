import type {GameRecord} from '../types';

export type SystemGenerationId =
  | 'all'
  | 'gen1_2'
  | 'gen3'
  | 'gen4'
  | 'gen5'
  | 'gen6'
  | 'gen7_plus'
  | 'handheld'
  | 'arcade'
  | 'pc_micro';

export interface SystemGenerationInfo {
  id: Exclude<SystemGenerationId, 'all'>;
  label: string;
  shortLabel: string;
  order: number;
}

export const SYSTEM_GENERATIONS: SystemGenerationInfo[] = [
  {id: 'gen1_2', label: 'Gén. 1–2 (1972–1982)', shortLabel: 'Gén. 1–2', order: 1},
  {id: 'gen3', label: 'Gén. 3 · 8-bit (1983–1989)', shortLabel: 'Gén. 3 (8-bit)', order: 2},
  {id: 'gen4', label: 'Gén. 4 · 16-bit (1988–1995)', shortLabel: 'Gén. 4 (16-bit)', order: 3},
  {id: 'gen5', label: 'Gén. 5 · 32/64-bit (1993–2000)', shortLabel: 'Gén. 5 (32/64-bit)', order: 4},
  {id: 'gen6', label: 'Gén. 6 · 128-bit (1998–2006)', shortLabel: 'Gén. 6 (128-bit)', order: 5},
  {id: 'gen7_plus', label: 'Gén. 7+ · HD & Moderne', shortLabel: 'Gén. 7+', order: 6},
  {id: 'handheld', label: 'Consoles Portables', shortLabel: 'Portables', order: 7},
  {id: 'arcade', label: 'Arcade', shortLabel: 'Arcade', order: 8},
  {id: 'pc_micro', label: 'Micros & PC', shortLabel: 'PC / Micros', order: 9},
];

export interface CanonicalSystemInfo {
  groupId: string;
  groupName: string;
  generation: Exclude<SystemGenerationId, 'all'>;
}

const ARCADE_CODES = new Set([
  'arcade',
  'mame',
  'mame2003',
  'mame2003plus',
  'mame2010',
  'mame2016',
  'hbmame',
  'fbneo',
  'fba',
  'cps1',
  'cps2',
  'cps3',
  'neogeo',
  'naomi',
  'naomi2',
  'atomiswave',
  'model2',
  'model3',
  'hikaru',
  'cave',
  'cave3rd',
  'daphne',
  'singe',
  'chihiro',
  'triforce',
  'lindbergh',
  'namco2x6',
  'taitox',
  'teknoparrot',
  'gaelco',
  'sega',
]);

const PC_CODES = new Set([
  'pc',
  'dos',
  'windows',
  'windows_installers',
  'heroic',
  'steam',
  'lutris',
  'wine',
  'flatpak',
  'ports',
  'scummvm',
  'openbor',
  'easyrpg',
  'solarus',
]);

const SYSTEM_ALIASES: Record<string, CanonicalSystemInfo> = {
  // Consoles de salon par génération
  atari2600: {groupId: 'atari2600', groupName: 'Atari 2600', generation: 'gen1_2'},
  atari5200: {groupId: 'atari5200', groupName: 'Atari 5200', generation: 'gen1_2'},
  colecovision: {groupId: 'colecovision', groupName: 'ColecoVision', generation: 'gen1_2'},
  intellivision: {groupId: 'intellivision', groupName: 'Intellivision', generation: 'gen1_2'},
  odyssey2: {groupId: 'odyssey2', groupName: 'Videopac / Odyssey²', generation: 'gen1_2'},
  videopac: {groupId: 'odyssey2', groupName: 'Videopac / Odyssey²', generation: 'gen1_2'},
  vectrex: {groupId: 'vectrex', groupName: 'Vectrex', generation: 'gen1_2'},
  channelf: {groupId: 'channelf', groupName: 'Fairchild Channel F', generation: 'gen1_2'},
  arcadia: {groupId: 'arcadia', groupName: 'Arcadia 2001', generation: 'gen1_2'},
  astrocade: {groupId: 'astrocade', groupName: 'Bally Astrocade', generation: 'gen1_2'},
  astrocde: {groupId: 'astrocade', groupName: 'Bally Astrocade', generation: 'gen1_2'},
  advision: {groupId: 'advision', groupName: 'Adventure Vision', generation: 'gen1_2'},
  pv1000: {groupId: 'pv1000', groupName: 'Casio PV-1000', generation: 'gen1_2'},
  apfm1000: {groupId: 'apfm1000', groupName: 'APF-MP1000', generation: 'gen1_2'},

  nes: {groupId: 'nes', groupName: 'NES / Famicom', generation: 'gen3'},
  famicom: {groupId: 'nes', groupName: 'NES / Famicom', generation: 'gen3'},
  fds: {groupId: 'nes', groupName: 'NES / Famicom', generation: 'gen3'},
  mastersystem: {groupId: 'mastersystem', groupName: 'Sega Master System', generation: 'gen3'},
  sg1000: {groupId: 'sg1000', groupName: 'Sega SG-1000', generation: 'gen3'},
  atari7800: {groupId: 'atari7800', groupName: 'Atari 7800', generation: 'gen3'},

  snes: {groupId: 'snes', groupName: 'Super Nintendo', generation: 'gen4'},
  'snes-msu1': {groupId: 'snes', groupName: 'Super Nintendo', generation: 'gen4'},
  snesmsu1: {groupId: 'snes', groupName: 'Super Nintendo', generation: 'gen4'},
  sfc: {groupId: 'snes', groupName: 'Super Nintendo', generation: 'gen4'},
  satellaview: {groupId: 'snes', groupName: 'Super Nintendo', generation: 'gen4'},
  sufami: {groupId: 'snes', groupName: 'Super Nintendo', generation: 'gen4'},
  megadrive: {groupId: 'megadrive', groupName: 'Mega Drive / Genesis', generation: 'gen4'},
  genesis: {groupId: 'megadrive', groupName: 'Mega Drive / Genesis', generation: 'gen4'},
  'megadrive-msu': {groupId: 'megadrive', groupName: 'Mega Drive / Genesis', generation: 'gen4'},
  megacd: {groupId: 'segacd', groupName: 'Mega-CD / Sega CD', generation: 'gen4'},
  segacd: {groupId: 'segacd', groupName: 'Mega-CD / Sega CD', generation: 'gen4'},
  sega32x: {groupId: 'sega32x', groupName: 'Sega 32X', generation: 'gen4'},
  pcengine: {groupId: 'pcengine', groupName: 'PC Engine / TurboGrafx', generation: 'gen4'},
  tg16: {groupId: 'pcengine', groupName: 'PC Engine / TurboGrafx', generation: 'gen4'},
  pcenginecd: {groupId: 'pcengine', groupName: 'PC Engine / TurboGrafx', generation: 'gen4'},
  tgcd: {groupId: 'pcengine', groupName: 'PC Engine / TurboGrafx', generation: 'gen4'},
  supergrafx: {groupId: 'pcengine', groupName: 'PC Engine / TurboGrafx', generation: 'gen4'},
  neogeocd: {groupId: 'neogeocd', groupName: 'Neo Geo CD', generation: 'gen4'},
  cdi: {groupId: 'cdi', groupName: 'Philips CD-i', generation: 'gen4'},

  psx: {groupId: 'psx', groupName: 'PlayStation', generation: 'gen5'},
  ps1: {groupId: 'psx', groupName: 'PlayStation', generation: 'gen5'},
  saturn: {groupId: 'saturn', groupName: 'Sega Saturn', generation: 'gen5'},
  n64: {groupId: 'n64', groupName: 'Nintendo 64', generation: 'gen5'},
  n64dd: {groupId: 'n64', groupName: 'Nintendo 64', generation: 'gen5'},
  '3do': {groupId: '3do', groupName: '3DO', generation: 'gen5'},
  jaguar: {groupId: 'jaguar', groupName: 'Atari Jaguar', generation: 'gen5'},
  jaguarcd: {groupId: 'jaguar', groupName: 'Atari Jaguar', generation: 'gen5'},
  pcfx: {groupId: 'pcfx', groupName: 'PC-FX', generation: 'gen5'},
  amigacd32: {groupId: 'amigacd32', groupName: 'Amiga CD32', generation: 'gen5'},
  amigacdtv: {groupId: 'amigacd32', groupName: 'Amiga CDTV / CD32', generation: 'gen5'},

  dreamcast: {groupId: 'dreamcast', groupName: 'Dreamcast', generation: 'gen6'},
  ps2: {groupId: 'ps2', groupName: 'PlayStation 2', generation: 'gen6'},
  gc: {groupId: 'gc', groupName: 'GameCube', generation: 'gen6'},
  gamecube: {groupId: 'gc', groupName: 'GameCube', generation: 'gen6'},
  xbox: {groupId: 'xbox', groupName: 'Xbox', generation: 'gen6'},

  ps3: {groupId: 'ps3', groupName: 'PlayStation 3', generation: 'gen7_plus'},
  xbox360: {groupId: 'xbox360', groupName: 'Xbox 360', generation: 'gen7_plus'},
  wii: {groupId: 'wii', groupName: 'Wii', generation: 'gen7_plus'},
  wiiu: {groupId: 'wiiu', groupName: 'Wii U', generation: 'gen7_plus'},
  switch: {groupId: 'switch', groupName: 'Nintendo Switch', generation: 'gen7_plus'},

  // Portables
  gb: {groupId: 'gb', groupName: 'Game Boy', generation: 'handheld'},
  sgb: {groupId: 'gb', groupName: 'Game Boy', generation: 'handheld'},
  'sgb-msu1': {groupId: 'gb', groupName: 'Game Boy', generation: 'handheld'},
  gbc: {groupId: 'gbc', groupName: 'Game Boy Color', generation: 'handheld'},
  gba: {groupId: 'gba', groupName: 'Game Boy Advance', generation: 'handheld'},
  nds: {groupId: 'nds', groupName: 'Nintendo DS', generation: 'handheld'},
  '3ds': {groupId: '3ds', groupName: 'Nintendo 3DS', generation: 'handheld'},
  virtualboy: {groupId: 'virtualboy', groupName: 'Virtual Boy', generation: 'handheld'},
  gamegear: {groupId: 'gamegear', groupName: 'Game Gear', generation: 'handheld'},
  lynx: {groupId: 'lynx', groupName: 'Atari Lynx', generation: 'handheld'},
  ngp: {groupId: 'ngp', groupName: 'Neo Geo Pocket', generation: 'handheld'},
  ngpc: {groupId: 'ngp', groupName: 'Neo Geo Pocket', generation: 'handheld'},
  wswan: {groupId: 'wswan', groupName: 'WonderSwan', generation: 'handheld'},
  wswanc: {groupId: 'wswan', groupName: 'WonderSwan', generation: 'handheld'},
  psp: {groupId: 'psp', groupName: 'PSP', generation: 'handheld'},
  psvita: {groupId: 'psvita', groupName: 'PS Vita', generation: 'handheld'},
  pokemini: {groupId: 'pokemini', groupName: 'Pokémon Mini', generation: 'handheld'},
  pico8: {groupId: 'pico8', groupName: 'PICO-8', generation: 'handheld'},
  arduboy: {groupId: 'arduboy', groupName: 'Arduboy', generation: 'handheld'},
  gp32: {groupId: 'gp32', groupName: 'GP32', generation: 'handheld'},
  supervision: {groupId: 'supervision', groupName: 'Watara Supervision', generation: 'handheld'},
  gamate: {groupId: 'gamate', groupName: 'Gamate', generation: 'handheld'},
  gamecom: {groupId: 'gamecom', groupName: 'Tiger Game.com', generation: 'handheld'},

  // Micros (non-PC)
  amiga500: {groupId: 'amiga', groupName: 'Commodore Amiga', generation: 'pc_micro'},
  amiga1200: {groupId: 'amiga', groupName: 'Commodore Amiga', generation: 'pc_micro'},
  amiga: {groupId: 'amiga', groupName: 'Commodore Amiga', generation: 'pc_micro'},
  atarist: {groupId: 'atarist', groupName: 'Atari ST', generation: 'pc_micro'},
  atari800: {groupId: 'atari8bit', groupName: 'Atari 8-bit / XEGS', generation: 'pc_micro'},
  xegs: {groupId: 'atari8bit', groupName: 'Atari 8-bit / XEGS', generation: 'pc_micro'},
  c64: {groupId: 'c64', groupName: 'Commodore 64', generation: 'pc_micro'},
  c128: {groupId: 'c64', groupName: 'Commodore 64', generation: 'pc_micro'},
  c20: {groupId: 'c20', groupName: 'Commodore VIC-20', generation: 'pc_micro'},
  amstradcpc: {groupId: 'amstradcpc', groupName: 'Amstrad CPC', generation: 'pc_micro'},
  pcw: {groupId: 'pcw', groupName: 'Amstrad PCW', generation: 'pc_micro'},
  zxspectrum: {groupId: 'zxspectrum', groupName: 'ZX Spectrum', generation: 'pc_micro'},
  zx81: {groupId: 'zx81', groupName: 'ZX81', generation: 'pc_micro'},
  msx: {groupId: 'msx', groupName: 'MSX', generation: 'pc_micro'},
  msx1: {groupId: 'msx', groupName: 'MSX', generation: 'pc_micro'},
  msx2: {groupId: 'msx', groupName: 'MSX', generation: 'pc_micro'},
  msx2plus: {groupId: 'msx', groupName: 'MSX', generation: 'pc_micro'},
  'msx-turbor': {groupId: 'msx', groupName: 'MSX', generation: 'pc_micro'},
  x68000: {groupId: 'x68000', groupName: 'Sharp X68000', generation: 'pc_micro'},
  x1: {groupId: 'x1', groupName: 'Sharp X1', generation: 'pc_micro'},
  fmtowns: {groupId: 'fmtowns', groupName: 'FM Towns', generation: 'pc_micro'},
  pc88: {groupId: 'pc88', groupName: 'NEC PC-88', generation: 'pc_micro'},
  pc98: {groupId: 'pc98', groupName: 'NEC PC-98', generation: 'pc_micro'},
  pc60: {groupId: 'pc60', groupName: 'NEC PC-6001', generation: 'pc_micro'},
  apple2: {groupId: 'apple2', groupName: 'Apple II', generation: 'pc_micro'},
  apple2gs: {groupId: 'apple2gs', groupName: 'Apple IIgs', generation: 'pc_micro'},
  macintosh: {groupId: 'macintosh', groupName: 'Macintosh', generation: 'pc_micro'},
  thomson: {groupId: 'thomson', groupName: 'Thomson MO/TO', generation: 'pc_micro'},
  oricatmos: {groupId: 'oricatmos', groupName: 'Oric Atmos', generation: 'pc_micro'},
  bbc: {groupId: 'bbc', groupName: 'BBC Micro', generation: 'pc_micro'},
  bbcmicro: {groupId: 'bbc', groupName: 'BBC Micro', generation: 'pc_micro'},
  samcoupe: {groupId: 'samcoupe', groupName: 'SAM Coupé', generation: 'pc_micro'},
  archimedes: {groupId: 'archimedes', groupName: 'Acorn Archimedes', generation: 'pc_micro'},
  electron: {groupId: 'electron', groupName: 'Acorn Electron', generation: 'pc_micro'},
  atom: {groupId: 'atom', groupName: 'Acorn Atom', generation: 'pc_micro'},
};

export function classifySystem(code: string, systemName?: string): CanonicalSystemInfo {
  const c = (code || '').trim().toLowerCase();
  const n = (systemName || '').trim();
  const nLow = n.toLowerCase();

  if (
    ARCADE_CODES.has(c) ||
    c.startsWith('mame') ||
    c.startsWith('fbneo') ||
    c.startsWith('cps') ||
    /\b(mame|fbneo|final\s*burn|arcade|naomi|atomiswave|model\s*[23]|daphne|neogeo)\b/i.test(
      `${c} ${nLow}`
    )
  ) {
    return {groupId: 'arcade', groupName: 'Arcade', generation: 'arcade'};
  }

  if (
    PC_CODES.has(c) ||
    c.startsWith('windows') ||
    c.startsWith('heroic') ||
    /\b(heroic|windows|ms-dos|dosbox|steam|lutris)\b/i.test(`${c} ${nLow}`)
  ) {
    return {groupId: 'pc', groupName: 'PC', generation: 'pc_micro'};
  }

  if (SYSTEM_ALIASES[c]) {
    return SYSTEM_ALIASES[c];
  }

  // Fallback: merge systems sharing identical display label (case-insensitive)
  const fallbackName = n || c.toUpperCase() || 'Autre';
  const normalizedGroupId = fallbackName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  return {
    groupId: normalizedGroupId || c || 'other',
    groupName: fallbackName,
    generation: 'pc_micro',
  };
}

/**
 * Filter out hidden dotfiles (._*, .DS_Store, etc.) and BIOS entries
 * while avoiding false positives on real titles such as BioShock or Bioship Paladin.
 */
export function shouldExcludeGameEntry(rawPath?: string, name?: string): boolean {
  const p = (rawPath || '').trim().replace(/\\/g, '/');
  const title = (name || '').trim();
  const segments = p.split('/').filter((s) => s && s !== '.');
  const filename = segments[segments.length - 1] || p;

  // 1. Entries starting with "." (excluding relative "./" prefix already handled above)
  if (filename.startsWith('.') || title.startsWith('.')) {
    return true;
  }
  if (segments.some((seg) => seg.startsWith('.'))) {
    return true;
  }

  // 2. Files or entries containing "bios" as a token (e.g. [BIOS], gba_bios.bin, neogeo bios, etc.)
  const biosTokenRegex = /(?:^|[^a-z0-9])bios(?:[^a-z0-9]|$)/i;
  if (biosTokenRegex.test(filename) || biosTokenRegex.test(title)) {
    return true;
  }

  return false;
}

const DISC_TOKEN_REGEX =
  /(?:[\(\[]\s*|(?<=[\s._-]))(?:disc|disk|cd|gd-?rom|dvd|tape|side|face)\s*(?:no\.?|n°|#)?\s*([0-9]{1,2}|[a-d])(?:\s*(?:of|sur|\/)\s*[0-9]{1,2})?(?:\s*[\)\]])?(?=$|[\s._\-\)\]])/gi;

export function extractDiscInfo(
  name: string,
  rawPath?: string
): {baseKey: string; discRank: number | null; isMultiDisc: boolean} {
  let lowestRank: number | null = null;
  const checkText = `${name} ${rawPath || ''}`;

  let match: RegExpExecArray | null;
  DISC_TOKEN_REGEX.lastIndex = 0;
  while ((match = DISC_TOKEN_REGEX.exec(checkText)) !== null) {
    const token = (match[1] || '').toLowerCase();
    let rank: number | null = null;
    if (/^\d+$/.test(token)) {
      rank = parseInt(token, 10);
    } else if (token === 'a') rank = 1;
    else if (token === 'b') rank = 2;
    else if (token === 'c') rank = 3;
    else if (token === 'd') rank = 4;

    if (rank !== null && (lowestRank === null || rank < lowestRank)) {
      lowestRank = rank;
    }
  }

  const strippedName = name
    .replace(DISC_TOKEN_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  return {
    baseKey: strippedName,
    discRank: lowestRank,
    isMultiDisc: lowestRank !== null,
  };
}

function scoreGameRichness(g: GameRecord): number {
  let score = 0;
  if (g.favorite) score += 20;
  if (g.played) score += 10;
  if (g.personalNote) score += 10;
  if (g.image) score += 6;
  if (g.video) score += 5;
  if (g.manual) score += 3;
  if (g.thumbnail) score += 2;
  if (g.desc && !g.desc.startsWith('Aucune description')) score += 2;
  if (g.releaseYear) score += 1;
  return score;
}

/**
 * Clean a catalog of games:
 * - Removes dotfiles (".*") and "bios" files
 * - Collapses multi-disc entries to Disc 1 only
 * - Removes duplicate titles within the same canonical system
 */
export function cleanAndDeduplicateGames(games: GameRecord[]): GameRecord[] {
  const bestByKey = new Map<string, {game: GameRecord; discRank: number; richness: number}>();

  for (const g of games) {
    if (shouldExcludeGameEntry(g.path, g.name)) continue;

    const sys = classifySystem(g.system, g.systemName);
    const {baseKey, discRank} = extractDiscInfo(g.name, g.path);
    const normalizedTitle = (baseKey || g.name.trim().toLowerCase())
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    const dedupeKey = `${sys.groupId}::${normalizedTitle}`;
    const effectiveDiscRank = discRank ?? 1;
    const richness = scoreGameRichness(g);

    const existing = bestByKey.get(dedupeKey);
    if (!existing) {
      bestByKey.set(dedupeKey, {game: g, discRank: effectiveDiscRank, richness});
      continue;
    }

    // Prefer Disc 1 (smallest disc number); if same disc number, keep richest metadata
    if (effectiveDiscRank < existing.discRank) {
      bestByKey.set(dedupeKey, {game: g, discRank: effectiveDiscRank, richness});
    } else if (effectiveDiscRank === existing.discRank && richness > existing.richness) {
      bestByKey.set(dedupeKey, {game: g, discRank: effectiveDiscRank, richness});
    }
  }

  return Array.from(bestByKey.values()).map((entry) => entry.game);
}
