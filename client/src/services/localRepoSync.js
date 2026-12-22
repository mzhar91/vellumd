import { browserStorage, normalizeRelativePath } from './browserStorage.js';

const MAX_SYNC_BYTES = 2 * 1024 * 1024;
const MAX_DEPTH = 15;
const MAX_FILES = 5000;
const CLOCK_SKEW_MS = 1000;
const BRIDGE_BASE = '/__vellum_local_repo';
const BRIDGE_HEADER = { 'X-Requested-With': 'Vellum-MD' };

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'coverage',
  '__pycache__'
]);

const AUTO_REFRESH_KEY = 'vellum_local_repo_auto_refresh';
const BRIDGE_DIR_KEY = 'vellum_local_repo_bridge_dir';
const META_HANDLE_KEY = 'localRepoHandle';
const META_LAST_SYNC_KEY = 'lastLocalRepoSyncAt';

export function isLocalRuntime() {
  if (typeof window === 'undefined') return false;
  const host = (window.location.hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
}

export function supportsDirectoryPicker() {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export function getAutoRefreshOnFocusPref() {
  try {
    return localStorage.getItem(AUTO_REFRESH_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setAutoRefreshOnFocusPref(enabled) {
  try {
    localStorage.setItem(AUTO_REFRESH_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function getSavedBridgeDir() {
  try {
    return (localStorage.getItem(BRIDGE_DIR_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setSavedBridgeDir(dirPath) {
  const cleaned = String(dirPath || '').trim();
  try {
    if (cleaned) localStorage.setItem(BRIDGE_DIR_KEY, cleaned);
    else localStorage.removeItem(BRIDGE_DIR_KEY);
  } catch {
    // Ignore storage errors
  }
  return cleaned;
}

export async function getLastLocalSyncAt() {
  return (await browserStorage.getMeta(META_LAST_SYNC_KEY)) || null;
}

export async function getSavedDirectoryHandle() {
  if (!supportsDirectoryPicker()) return null;
  try {
    const handle = await browserStorage.getMeta(META_HANDLE_KEY);
    if (handle && typeof handle.getDirectoryHandle === 'function') {
      return handle;
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearSavedDirectoryHandle() {
  await browserStorage.setMeta(META_HANDLE_KEY, null);
}

// Strictly read-only permission checks — fallback only when Vite Dev Bridge is unavailable
export async function queryHandleReadPermission(handle) {
  if (!handle?.queryPermission) return 'prompt';
  try {
    return await handle.queryPermission({ mode: 'read' });
  } catch {
    return 'prompt';
  }
}

export async function requestHandleReadPermission(handle) {
  if (!handle?.requestPermission) return false;
  const state = await handle.requestPermission({ mode: 'read' });
  return state === 'granted';
}

export async function pickLocalRepoDirectoryReadOnly() {
  if (!supportsDirectoryPicker()) {
    throw new Error('This browser does not support folder selection.');
  }
  const handle = await window.showDirectoryPicker({
    id: 'vellum-local-repo-ro',
    mode: 'read'
  });
  await browserStorage.setMeta(META_HANDLE_KEY, handle);
  return handle;
}

// --- File System Access API Read-Only Scanner (Fallback) ---

async function scanDirectoryHandle(rootHandle) {
  const files = new Map();
  const folders = new Set();
  let count = 0;

  async function walk(dirHandle, prefix, depth) {
    if (depth > MAX_DEPTH || count >= MAX_FILES) return;
    for await (const [name, entry] of dirHandle.entries()) {
      if (count >= MAX_FILES) break;
      if (!name || name.startsWith('.')) continue;

      if (entry.kind === 'directory') {
        if (IGNORED_DIRS.has(name)) continue;
        const childPrefix = prefix ? `${prefix}/${name}` : name;
        try {
          const { relPath } = normalizeRelativePath(childPrefix, { expectFile: false });
          folders.add(relPath);
          await walk(entry, relPath, depth + 1);
        } catch {
          continue;
        }
      } else if (entry.kind === 'file' && /\.(md|markdown)$/i.test(name)) {
        const candidatePath = prefix ? `${prefix}/${name}` : name;
        let normalized;
        try {
          normalized = normalizeRelativePath(candidatePath, { expectFile: true });
        } catch {
          continue;
        }
        const fileObj = await entry.getFile();
        if (fileObj.size > MAX_SYNC_BYTES) continue;
        count++;
        files.set(normalized.relPath, {
          relPath: normalized.relPath,
          name,
          size: fileObj.size,
          updatedAt: new Date(fileObj.lastModified).toISOString(),
          fileHandle: entry
        });
      }
    }
  }

  await walk(rootHandle, '', 0);
  return { files, folders, skippedItems: [] };
}

async function readHandleText(entry) {
  const fileObj = await entry.fileHandle.getFile();
  return fileObj.text();
}

// --- Vite Dev-Only Read-Only Bridge Adapter (Primary on Localhost — Zero Browser Alerts!) ---

export async function probeDevBridge() {
  if (!isLocalRuntime()) return { available: false };
  try {
    const res = await fetch(`${BRIDGE_BASE}/status`, {
      headers: BRIDGE_HEADER,
      credentials: 'same-origin',
      cache: 'no-store'
    });
    if (!res.ok) return { available: false };
    const data = await res.json();
    return {
      available: Boolean(data?.available),
      repoName: data?.repoName || 'documents',
      repoPath: data?.repoPath || '',
      homeDir: data?.homeDir || ''
    };
  } catch {
    return { available: false };
  }
}

async function bridgeGet(endpoint) {
  const res = await fetch(`${BRIDGE_BASE}${endpoint}`, {
    method: 'GET',
    headers: BRIDGE_HEADER,
    credentials: 'same-origin',
    cache: 'no-store'
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Local repo bridge failed (${res.status})`);
  }
  return data;
}

export async function browseLocalDirectories(targetDir = '') {
  const q = new URLSearchParams();
  if (targetDir) q.set('dir', targetDir);
  const suffix = q.toString() ? `?${q.toString()}` : '';
  return bridgeGet(`/browse${suffix}`);
}

export async function getLocalRepoGitInfo(targetDir = '') {
  if (!targetDir) return { isGitRepo: false };
  try {
    const q = new URLSearchParams({ dir: targetDir });
    return await bridgeGet(`/git-info?${q.toString()}`);
  } catch {
    return { isGitRepo: false };
  }
}

export async function runLocalRepoGitPull(targetDir = '') {
  const q = new URLSearchParams();
  if (targetDir) q.set('dir', targetDir);
  const suffix = q.toString() ? `?${q.toString()}` : '';
  const res = await fetch(`${BRIDGE_BASE}/git-pull${suffix}`, {
    method: 'POST',
    headers: BRIDGE_HEADER,
    credentials: 'same-origin',
    cache: 'no-store'
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `git pull failed (${res.status})`);
  }
  return data;
}

async function scanDevBridge(dirPath = '') {
  const q = new URLSearchParams();
  if (dirPath) q.set('dir', dirPath);
  const suffix = q.toString() ? `?${q.toString()}` : '';
  const data = await bridgeGet(`/list${suffix}`);
  const files = new Map();
  const folders = new Set();
  const skippedItems = Array.isArray(data.skipped) ? [...data.skipped] : [];

  for (const folderPath of data.folders || []) {
    try {
      const { relPath } = normalizeRelativePath(folderPath, { expectFile: false });
      folders.add(relPath);
    } catch {
      if (skippedItems.length < 50) skippedItems.push({ path: folderPath, reason: 'invalid-folder-name' });
    }
  }

  for (const item of data.files || []) {
    try {
      const { relPath } = normalizeRelativePath(item.path, { expectFile: true });
      files.set(relPath, {
        relPath,
        name: item.name,
        size: item.size,
        updatedAt: item.updatedAt
      });
    } catch {
      if (skippedItems.length < 50) skippedItems.push({ path: item.path, reason: 'invalid-file-name' });
    }
  }
  return { files, folders, skippedItems };
}

async function readDevBridgeText(relPath, dirPath = '') {
  const q = new URLSearchParams({ path: relPath });
  if (dirPath) q.set('dir', dirPath);
  const data = await bridgeGet(`/file?${q.toString()}`);
  return data.content ?? '';
}

// --- Read-Only Pull Engine (Local Repo -> Browser IndexedDB) ---

export async function pullFromLocalRepo({
  adapter = 'dev-bridge', // 'dev-bridge' | 'handle'
  dirHandle = null,
  bridgeDir = '',
  force = false
} = {}) {
  if (!isLocalRuntime()) {
    throw new Error('Local repository sync is only available when running locally.');
  }

  const useHandle = adapter === 'handle';
  if (useHandle) {
    if (!dirHandle) {
      throw new Error('No local repository folder selected.');
    }
    const perm = await queryHandleReadPermission(dirHandle);
    if (perm !== 'granted') {
      const granted = await requestHandleReadPermission(dirHandle);
      if (!granted) {
        throw new Error('Read-only permission for the local folder was not granted.');
      }
    }
  }

  const { files: diskFiles, folders: diskFolders, skippedItems = [] } = useHandle
    ? await scanDirectoryHandle(dirHandle)
    : await scanDevBridge(bridgeDir);
  const readDisk = useHandle
    ? (entry) => readHandleText(entry)
    : (entry) => readDevBridgeText(entry.relPath, bridgeDir);

  const localEntries = await browserStorage.getAllEntries();
  const browserFiles = new Map(localEntries.filter((e) => e.type === 'file').map((e) => [e.path, e]));
  const browserFolders = new Set(localEntries.filter((e) => e.type === 'folder').map((e) => e.path));

  let foldersAdded = 0;
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  let skipped = 0;

  // Ensure all subfolders (including newly added or empty nested subfolders) appear in workspace
  const nowIso = new Date().toISOString();
  for (const folderPath of diskFolders) {
    if (!browserFolders.has(folderPath)) {
      try {
        const created = await browserStorage.upsertSyncedFolder(folderPath, nowIso);
        if (created) foldersAdded++;
        browserFolders.add(folderPath);
      } catch {
        skipped++;
      }
    }
  }

  for (const [relPath, disk] of diskFiles.entries()) {
    const existing = browserFiles.get(relPath);
    const diskMs = Date.parse(disk.updatedAt || 0);
    const localMs = existing ? Date.parse(existing.updatedAt || 0) : 0;

    try {
      if (!existing) {
        const content = await readDisk(disk);
        if (typeof content !== 'string' || content.includes('\0')) {
          skipped++;
          continue;
        }
        await browserStorage.upsertSyncedFile(relPath, content, disk.updatedAt);
        added++;
      } else if (force || diskMs > localMs + CLOCK_SKEW_MS || existing.size !== disk.size) {
        const content = await readDisk(disk);
        if (typeof content !== 'string' || content.includes('\0')) {
          skipped++;
          continue;
        }
        if (content !== existing.content || force) {
          await browserStorage.upsertSyncedFile(relPath, content, disk.updatedAt);
          updated++;
        } else {
          unchanged++;
        }
      } else {
        unchanged++;
      }
    } catch {
      skipped++;
    }
  }

  const syncedAt = new Date().toISOString();
  await browserStorage.setMeta(META_LAST_SYNC_KEY, syncedAt);

  return {
    foldersAdded,
    added,
    updated,
    unchanged,
    skipped,
    skippedItems,
    totalScanned: diskFiles.size,
    totalFolders: diskFolders.size,
    syncedAt
  };
}
