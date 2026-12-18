import {useEffect, useState, useSyncExternalStore} from 'react';
import {apiUrl, getApiBaseUrl, subscribeApiBaseUrl} from '../lib/apiClient';
import {
  isPrivateLanUrl,
  resolveMediaLinkWithServer,
  type DirectoryPickerHandle,
} from '../lib/localDirectoryParser';

type DirPermState = 'none' | 'prompt' | 'granted' | 'denied';

let globalServerRootUrl = '';
let globalDirHandle: DirectoryPickerHandle | null = null;
let globalDirPerm: DirPermState = 'none';

const listeners = new Set<() => void>();
const blobUrlCache = new Map<string, string>();
const MAX_BLOB_CACHE = 120;

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function setGlobalBatoceraServerUrl(url: string) {
  const clean = url.trim();
  if (clean === globalServerRootUrl) return;
  globalServerRootUrl = clean;
  emitChange();
}

export async function setGlobalBatoceraDirectoryHandle(handle: DirectoryPickerHandle | null) {
  globalDirHandle = handle;
  // Clear cached blob URLs when directory changes
  for (const url of blobUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  blobUrlCache.clear();

  if (!handle) {
    globalDirPerm = 'none';
    emitChange();
    return;
  }

  try {
    const state = handle.queryPermission ? await handle.queryPermission({mode: 'read'}) : 'granted';
    globalDirPerm = state;
  } catch {
    globalDirPerm = 'prompt';
  }
  emitChange();
}

export async function requestGlobalDirectoryPermission(): Promise<boolean> {
  if (!globalDirHandle) return false;
  try {
    const state = globalDirHandle.requestPermission
      ? await globalDirHandle.requestPermission({mode: 'read'})
      : 'granted';
    globalDirPerm = state;
    emitChange();
    return state === 'granted';
  } catch {
    return false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const unsubApi = subscribeApiBaseUrl(listener);
  return () => {
    listeners.delete(listener);
    unsubApi();
  };
}

function getStoreSnapshot() {
  return `${globalServerRootUrl}::${getApiBaseUrl()}::${globalDirPerm}::${globalDirHandle?.name || ''}`;
}

export function useDirectoryPermissionState(): DirPermState {
  useSyncExternalStore(subscribe, getStoreSnapshot, getStoreSnapshot);
  return globalDirPerm;
}

async function readRelFileFromHandle(
  handle: DirectoryPickerHandle,
  systemCode: string,
  relPath: string
): Promise<string | undefined> {
  const cacheKey = `${systemCode}/${relPath}`;
  const cached = blobUrlCache.get(cacheKey);
  if (cached) return cached;

  if (!handle.getDirectoryHandle && !handle.getFileHandle) return undefined;

  const segments = relPath
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.');
  if (segments.length === 0) return undefined;

  const tryWalk = async (startDir: DirectoryPickerHandle, parts: string[]) => {
    let curr: DirectoryPickerHandle = startDir;
    for (let i = 0; i < parts.length - 1; i += 1) {
      if (!curr.getDirectoryHandle) return undefined;
      curr = await curr.getDirectoryHandle(parts[i]);
    }
    const fileName = parts[parts.length - 1];
    if (!curr.getFileHandle) return undefined;
    const fh = await curr.getFileHandle(fileName);
    return await fh.getFile();
  };

  let file: File | undefined;
  try {
    // Root /roms handle: dive into <systemCode> subfolder first
    if (handle.getDirectoryHandle && handle.name.toLowerCase() !== systemCode.toLowerCase()) {
      const sysDir = await handle.getDirectoryHandle(systemCode);
      file = await tryWalk(sysDir, segments);
    }
  } catch {
    // Maybe handle already IS the single system directory
  }

  if (!file) {
    try {
      file = await tryWalk(handle, segments);
    } catch {
      return undefined;
    }
  }

  if (!file) return undefined;

  const objUrl = URL.createObjectURL(file);
  if (blobUrlCache.size >= MAX_BLOB_CACHE) {
    const oldestKey = blobUrlCache.keys().next().value;
    if (oldestKey) {
      const oldUrl = blobUrlCache.get(oldestKey);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      blobUrlCache.delete(oldestKey);
    }
  }
  blobUrlCache.set(cacheKey, objUrl);
  return objUrl;
}

export function useResolvedMediaUrl(rawUrl?: string, overrideServerUrl?: string): string | undefined {
  useSyncExternalStore(subscribe, getStoreSnapshot, getStoreSnapshot);
  const activeServerUrl = overrideServerUrl ?? globalServerRootUrl;
  const [localBlobUrl, setLocalBlobUrl] = useState<string | undefined>(undefined);

  const canUsePublicServer = Boolean(
    activeServerUrl &&
      /^(https?|ftpes|ftps|ftp):\/\//i.test(activeServerUrl) &&
      !isPrivateLanUrl(activeServerUrl)
  );
  const shouldReadFromHandle = Boolean(
    rawUrl &&
      rawUrl.startsWith('batocera-rel://') &&
      !canUsePublicServer &&
      globalDirHandle &&
      globalDirPerm === 'granted'
  );

  useEffect(() => {
    let cancelled = false;
    if (!shouldReadFromHandle || !rawUrl || !globalDirHandle) {
      setLocalBlobUrl(undefined);
      return;
    }
    const rest = rawUrl.slice('batocera-rel://'.length);
    const slashIdx = rest.indexOf('/');
    if (slashIdx === -1) return;
    const systemCode = rest.slice(0, slashIdx);
    const relPath = rest.slice(slashIdx + 1);

    const cached = blobUrlCache.get(`${systemCode}/${relPath}`);
    if (cached) {
      setLocalBlobUrl(cached);
      return;
    }

    void readRelFileFromHandle(globalDirHandle, systemCode, relPath).then((url) => {
      if (!cancelled) setLocalBlobUrl(url);
    });

    return () => {
      cancelled = true;
    };
  }, [rawUrl, shouldReadFromHandle, globalDirPerm]);

  if (!rawUrl || rawUrl.startsWith('idb-media://')) {
    return undefined;
  }
  if (rawUrl.startsWith('batocera-rel://')) {
    if (canUsePublicServer) {
      const resolved = resolveMediaLinkWithServer(rawUrl, activeServerUrl);
      return resolved ? apiUrl(resolved) : undefined;
    }
    if (localBlobUrl) {
      return localBlobUrl;
    }
    const resolved = resolveMediaLinkWithServer(rawUrl, activeServerUrl);
    return resolved ? apiUrl(resolved) : undefined;
  }
  return apiUrl(rawUrl);
}
