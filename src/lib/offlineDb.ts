import type {
  AnecdoteEntry,
  BatoceraConnectionConfig,
  CuratedExhibition,
  GameRecord,
  HistoricalComparison,
  HistoricalDossier,
  QuizStats,
} from '../types';

const DB_NAME = 'batocera_archive_db';
const DB_VERSION = 2;

const STORE_GAMES = 'games';
const STORE_DOSSIERS = 'dossiers';
const STORE_COMPARISONS = 'comparisons';
const STORE_EXHIBITIONS = 'exhibitions';
const STORE_META = 'meta';
const STORE_MEDIA = 'media';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_GAMES)) {
        db.createObjectStore(STORE_GAMES, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_DOSSIERS)) {
        db.createObjectStore(STORE_DOSSIERS, {keyPath: 'gameId'});
      }
      if (!db.objectStoreNames.contains(STORE_COMPARISONS)) {
        db.createObjectStore(STORE_COMPARISONS, {keyPath: 'pairKey'});
      }
      if (!db.objectStoreNames.contains(STORE_EXHIBITIONS)) {
        db.createObjectStore(STORE_EXHIBITIONS, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, {keyPath: 'key'});
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA, {keyPath: 'key'});
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = run(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      })
  );
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore unsupported environments
  }
  return false;
}

export async function loadGamesFromDb(): Promise<GameRecord[]> {
  try {
    return await txPromise<GameRecord[]>(STORE_GAMES, 'readonly', (s) => s.getAll());
  } catch {
    return [];
  }
}

export async function saveGamesToDb(games: GameRecord[]): Promise<void> {
  await requestPersistentStorage();
  const db = await openDb();
  try {
    // Clear store cleanly first
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_GAMES, 'readwrite');
      tx.objectStore(STORE_GAMES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('IDB transaction aborted'));
    });

    // Write in chunks of 800 to keep mobile IndexedDB transactions fast and reliable
    const CHUNK = 800;
    for (let i = 0; i < games.length; i += CHUNK) {
      const slice = games.slice(i, i + CHUNK);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_GAMES, 'readwrite');
        const store = tx.objectStore(STORE_GAMES);
        for (const g of slice) {
          store.put(g);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IDB chunk aborted'));
      });
    }
  } finally {
    db.close();
  }
}

export async function upsertGameInDb(game: GameRecord): Promise<void> {
  await txPromise(STORE_GAMES, 'readwrite', (s) => s.put(game));
}

export async function saveDirectoryHandle(handle: unknown): Promise<void> {
  try {
    await txPromise(STORE_META, 'readwrite', (s) => s.put({key: 'roms_dir_handle', value: handle}));
  } catch {
    // ignore if browser blocks structured clone of FileSystemDirectoryHandle
  }
}

export async function loadDirectoryHandle<T = unknown>(): Promise<T | null> {
  try {
    const row = await txPromise<{key: string; value: T} | undefined>(
      STORE_META,
      'readonly',
      (s) => s.get('roms_dir_handle')
    );
    return row ? row.value : null;
  } catch {
    return null;
  }
}

export async function loadAllDossiersFromDb(): Promise<Record<string, HistoricalDossier>> {
  try {
    const all = await txPromise<HistoricalDossier[]>(STORE_DOSSIERS, 'readonly', (s) => s.getAll());
    const map: Record<string, HistoricalDossier> = {};
    for (const d of all) map[d.gameId] = d;
    return map;
  } catch {
    return {};
  }
}

export async function saveDossierToDb(dossier: HistoricalDossier): Promise<void> {
  await txPromise(STORE_DOSSIERS, 'readwrite', (s) => s.put(dossier));
}

export async function deleteDossierFromDb(gameId: string): Promise<void> {
  await txPromise(STORE_DOSSIERS, 'readwrite', (s) => s.delete(gameId));
}

export async function loadDossierArchiveFromDb(): Promise<HistoricalDossier[]> {
  return loadMetaValue<HistoricalDossier[]>('dossier_archive', []);
}

export async function saveDossierArchiveToDb(archive: HistoricalDossier[]): Promise<void> {
  await saveMetaValue('dossier_archive', archive);
}

export async function saveAllDossiersToDb(
  dossiers: Record<string, HistoricalDossier>
): Promise<void> {
  const list = Object.values(dossiers);
  if (list.length === 0) return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DOSSIERS, 'readwrite');
      const store = tx.objectStore(STORE_DOSSIERS);
      for (const d of list) {
        store.put(d);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function makePairKey(a: string, b: string): string {
  return [a, b].sort().join('__');
}

export async function loadAllComparisonsFromDb(): Promise<HistoricalComparison[]> {
  try {
    const all = await txPromise<(HistoricalComparison & {pairKey?: string})[]>(
      STORE_COMPARISONS,
      'readonly',
      (s) => s.getAll()
    );
    return all.map(({pairKey: _pk, ...rest}) => rest);
  } catch {
    return [];
  }
}

export async function loadComparisonFromDb(
  gameAId: string,
  gameBId: string
): Promise<HistoricalComparison | undefined> {
  try {
    const res = await txPromise<(HistoricalComparison & {pairKey: string}) | undefined>(
      STORE_COMPARISONS,
      'readonly',
      (s) => s.get(makePairKey(gameAId, gameBId))
    );
    return res;
  } catch {
    return undefined;
  }
}

export async function saveComparisonToDb(comparison: HistoricalComparison): Promise<void> {
  await txPromise(STORE_COMPARISONS, 'readwrite', (s) =>
    s.put({...comparison, pairKey: makePairKey(comparison.gameAId, comparison.gameBId)})
  );
}

export async function deleteComparisonFromDb(gameAId: string, gameBId: string): Promise<void> {
  await txPromise(STORE_COMPARISONS, 'readwrite', (s) => s.delete(makePairKey(gameAId, gameBId)));
}

export async function saveAllComparisonsToDb(
  comparisons: HistoricalComparison[]
): Promise<void> {
  if (comparisons.length === 0) return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_COMPARISONS, 'readwrite');
      const store = tx.objectStore(STORE_COMPARISONS);
      for (const c of comparisons) {
        store.put({...c, pairKey: makePairKey(c.gameAId, c.gameBId)});
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function loadExhibitionsFromDb(): Promise<CuratedExhibition[]> {
  try {
    return await txPromise<CuratedExhibition[]>(STORE_EXHIBITIONS, 'readonly', (s) => s.getAll());
  } catch {
    return [];
  }
}

export async function saveExhibitionsToDb(exhibitions: CuratedExhibition[]): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EXHIBITIONS, 'readwrite');
    const store = tx.objectStore(STORE_EXHIBITIONS);
    store.clear();
    for (const ex of exhibitions) store.put(ex);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function loadMetaValue<T>(key: string, fallback: T): Promise<T> {
  try {
    const row = await txPromise<{key: string; value: T} | undefined>(
      STORE_META,
      'readonly',
      (s) => s.get(key)
    );
    return row ? row.value : fallback;
  } catch {
    return fallback;
  }
}

export async function saveMetaValue<T>(key: string, value: T): Promise<void> {
  await txPromise(STORE_META, 'readwrite', (s) => s.put({key, value}));
}

export async function loadCachedAnecdotes(): Promise<AnecdoteEntry[]> {
  return loadMetaValue<AnecdoteEntry[]>('cached_anecdotes', []);
}

export async function saveCachedAnecdotes(anecdotes: AnecdoteEntry[]): Promise<void> {
  await saveMetaValue('cached_anecdotes', anecdotes);
}

export const DEFAULT_CONNECTION_CONFIG: BatoceraConnectionConfig = {
  serverUrl: '',
  connectedSystems: [],
  syncMode: 'demo',
};

export const DEFAULT_QUIZ_STATS: QuizStats = {
  totalAnswered: 0,
  totalCorrect: 0,
  bestStreak: 0,
  currentStreak: 0,
  masteredGameIds: [],
};
