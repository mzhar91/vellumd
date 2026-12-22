const DB_NAME = 'vellum-md-workspace';
const DB_VERSION = 1;
const STORE_ENTRIES = 'entries';
const STORE_META = 'meta';

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB max per markdown document
const MAX_TREE_DEPTH = 15;

const INVALID_SEGMENT_CHARS_RE = /[<>:"/\\|?*\x00-\x1F\x7F]/;
const MARKDOWN_EXT_RE = /\.(md|markdown)$/i;
const CONTROL_CHAR_RE = /[\x00-\x1F\x7F]/;

function isValidFolderSegment(seg) {
  if (!seg || seg.length > 120) return false;
  if (seg === '.' || seg === '..' || seg.startsWith('.')) return false;
  return !INVALID_SEGMENT_CHARS_RE.test(seg);
}

function isValidFileSegment(seg) {
  if (!seg || seg.length > 160) return false;
  if (seg === '.' || seg === '..' || seg.startsWith('.')) return false;
  if (INVALID_SEGMENT_CHARS_RE.test(seg) || !MARKDOWN_EXT_RE.test(seg)) return false;
  return seg.replace(MARKDOWN_EXT_RE, '').trim().length > 0;
}

const STARTER_FILES = [
  {
    path: 'Welcome.md',
    content: `# Welcome to Vellum MD

A calm, **pure-static** Markdown workspace crafted with an authentic historical parchment aesthetic by **Harry Kurniawan**.

## How Your Notes Are Stored

- **Local Browser Storage (IndexedDB)**: Every edit, file, and folder is saved instantly right in your browser — fast, private, and works offline.
- **Google Drive Sync (Optional)**: Connect your own Google Drive from the top bar to sync your workspace across devices using the privacy-first \`drive.file\` scope (Vellum MD can only access its own \`Vellum Workspace\` folder).
- **Zero Server Storage**: Your documents never touch any third-party backend server.

## Quick Shortcuts

| Shortcut | Action |
| --- | --- |
| \`⌘S\` / \`Ctrl+S\` | Save immediately |
| \`⌘K\` / \`Ctrl+K\` | Search files, content & headings |
| \`⌘\\\` / \`Ctrl+\\\` | Minimize / expand workspace sidebar |
| \`⌘B\` / \`⌘I\` | Bold / Italic in editor |

## Checklist

- [x] Offline-first IndexedDB storage
- [x] Drag & drop or upload \`.md\` files
- [ ] Connect Google Drive for cross-device sync
`
  },
  {
    path: 'guides/Markdown-Guide.md',
    content: `# Markdown Guide

Use standard **GitHub Flavored Markdown (GFM)** syntax with live preview and syntax highlighting.

## Code Blocks

\`\`\`js
function greet(name) {
  return \`Hello, \${name}!\`;
}

console.log(greet('Vellum'));
\`\`\`

## Blockquotes

> Simplicity is prerequisite for reliability.
> — Edsger W. Dijkstra

## Mermaid Diagrams

\`\`\`mermaid
flowchart LR
  A[Write Markdown] --> B[Live Preview]
  B --> C[(Browser IndexedDB)]
  C -.-> D[Google Drive Sync]
\`\`\`

## Tables

| Feature | Status |
| --- | --- |
| Live Split Preview | Ready |
| Mermaid Diagrams | Ready |
| Table of Contents | Ready |
| Export HTML & Raw \`.md\` | Ready |
| Google Drive Sync | Optional |
`
  }
];

export class StorageError extends Error {
  constructor(message, code = 'BAD_REQUEST') {
    super(message);
    this.name = 'StorageError';
    this.code = code;
  }
}

export function normalizeRelativePath(rawPath, { expectFile = true } = {}) {
  if (typeof rawPath !== 'string') {
    throw new StorageError('Path must be a string.', 'INVALID_PATH');
  }
  if (CONTROL_CHAR_RE.test(rawPath) || rawPath.includes('\\')) {
    throw new StorageError('Path contains disallowed characters.', 'INVALID_PATH');
  }

  const trimmed = rawPath.trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) {
    throw new StorageError('Path cannot be empty.', 'INVALID_PATH');
  }

  const segments = trimmed.split('/');
  if (segments.length > MAX_TREE_DEPTH) {
    throw new StorageError('Directory nesting limit exceeded.', 'PATH_TOO_DEEP');
  }

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg || seg === '.' || seg === '..' || seg.startsWith('.')) {
      throw new StorageError('Invalid or hidden path segment.', 'INVALID_SEGMENT');
    }
    const isLast = i === segments.length - 1;
    if (isLast && expectFile) {
      if (!isValidFileSegment(seg)) {
        throw new StorageError(
          'Filename must be a valid .md or .markdown name without disallowed path characters.',
          'INVALID_FILENAME'
        );
      }
    } else if (!isValidFolderSegment(seg)) {
      throw new StorageError(
        'Folder names cannot start with a dot or contain disallowed path characters.',
        'INVALID_FOLDERNAME'
      );
    }
  }

  return { relPath: segments.join('/'), segments };
}

export function validateMarkdownContent(content) {
  if (typeof content !== 'string') {
    throw new StorageError('Document content must be text.', 'INVALID_CONTENT');
  }
  if (content.includes('\0')) {
    throw new StorageError('Binary content is not allowed.', 'BINARY_CONTENT');
  }
  const bytes = new TextEncoder().encode(content).byteLength;
  if (bytes > MAX_FILE_BYTES) {
    throw new StorageError('Document exceeds maximum allowed size (2 MB).', 'FILE_TOO_LARGE');
  }
  return bytes;
}

function getBaseName(relPath) {
  const idx = relPath.lastIndexOf('/');
  return idx === -1 ? relPath : relPath.slice(idx + 1);
}

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new StorageError('IndexedDB is not available in this browser.', 'NO_STORAGE'));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
        db.createObjectStore(STORE_ENTRIES, { keyPath: 'path' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new StorageError('Failed to open local browser storage.', 'DB_ERROR'));
  });
  return dbPromise;
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

async function getMeta(key) {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readonly');
  const row = await reqToPromise(tx.objectStore(STORE_META).get(key));
  return row ? row.value : undefined;
}

async function setMeta(key, value) {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readwrite');
  tx.objectStore(STORE_META).put({ key, value });
  await txDone(tx);
}

let seedPromise = null;

async function ensureSeeded() {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const alreadySeeded = await getMeta('seeded');
    if (alreadySeeded) return;

    const db = await openDb();
    const tx = db.transaction([STORE_ENTRIES, STORE_META], 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);
    const existingCount = await reqToPromise(store.count());

    if (existingCount === 0) {
      const now = new Date().toISOString();
      const createdFolders = new Set();

      for (const starter of STARTER_FILES) {
        const { relPath, segments } = normalizeRelativePath(starter.path, { expectFile: true });
        for (let i = 0; i < segments.length - 1; i++) {
          const folderPath = segments.slice(0, i + 1).join('/');
          if (!createdFolders.has(folderPath)) {
            createdFolders.add(folderPath);
            store.put({
              path: folderPath,
              type: 'folder',
              name: segments[i],
              updatedAt: now
            });
          }
        }
        const size = validateMarkdownContent(starter.content);
        store.put({
          path: relPath,
          type: 'file',
          name: getBaseName(relPath),
          content: starter.content,
          size,
          updatedAt: now
        });
      }
    }

    tx.objectStore(STORE_META).put({ key: 'seeded', value: true });
    await txDone(tx);
  })();
  return seedPromise;
}

async function getAllEntries() {
  await ensureSeeded();
  const db = await openDb();
  const tx = db.transaction(STORE_ENTRIES, 'readonly');
  return reqToPromise(tx.objectStore(STORE_ENTRIES).getAll());
}

async function recordTombstone(relPath, driveFileId = null) {
  const now = new Date().toISOString();
  const tombstones = (await getMeta('tombstones')) || {};
  tombstones[relPath] = {
    path: relPath,
    driveFileId: driveFileId || tombstones[relPath]?.driveFileId || null,
    deletedAt: now
  };
  await setMeta('tombstones', tombstones);

  const localTombstones = (await getMeta('localTombstones')) || {};
  localTombstones[relPath] = {
    path: relPath,
    deletedAt: now
  };
  await setMeta('localTombstones', localTombstones);
}

async function clearTombstone(relPath) {
  const tombstones = (await getMeta('tombstones')) || {};
  if (tombstones[relPath]) {
    delete tombstones[relPath];
    await setMeta('tombstones', tombstones);
  }
  const localTombstones = (await getMeta('localTombstones')) || {};
  if (localTombstones[relPath]) {
    delete localTombstones[relPath];
    await setMeta('localTombstones', localTombstones);
  }
}

function buildTreeFromEntries(entries) {
  const folderMap = new Map();
  const rootNodes = [];

  function ensureFolderNode(folderPath) {
    if (folderMap.has(folderPath)) return folderMap.get(folderPath);
    const parts = folderPath.split('/');
    const node = {
      type: 'folder',
      name: parts[parts.length - 1],
      path: folderPath,
      children: []
    };
    folderMap.set(folderPath, node);

    if (parts.length === 1) {
      rootNodes.push(node);
    } else {
      const parentPath = parts.slice(0, -1).join('/');
      const parent = ensureFolderNode(parentPath);
      parent.children.push(node);
    }
    return node;
  }

  // First register all explicit folders
  for (const entry of entries) {
    if (entry.type === 'folder') {
      ensureFolderNode(entry.path);
    }
  }

  // Then place all files into their parent folders
  for (const entry of entries) {
    if (entry.type !== 'file') continue;
    const fileNode = {
      type: 'file',
      name: entry.name || getBaseName(entry.path),
      path: entry.path,
      size: entry.size ?? 0,
      updatedAt: entry.updatedAt
    };

    const parts = entry.path.split('/');
    if (parts.length === 1) {
      rootNodes.push(fileNode);
    } else {
      const parentPath = parts.slice(0, -1).join('/');
      const parent = ensureFolderNode(parentPath);
      parent.children.push(fileNode);
    }
  }

  function sortNodes(nodes) {
    const folders = nodes.filter((n) => n.type === 'folder');
    const files = nodes.filter((n) => n.type === 'file');
    folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const folder of folders) {
      folder.children = sortNodes(folder.children);
    }
    return [...folders, ...files];
  }

  return sortNodes(rootNodes);
}

export const browserStorage = {
  async getTree() {
    const entries = await getAllEntries();
    const tree = buildTreeFromEntries(entries);
    return {
      workspaceName: 'Browser Local',
      entries: tree,
      totalEntries: entries.length
    };
  },

  async readFile(rawPath) {
    await ensureSeeded();
    const { relPath } = normalizeRelativePath(rawPath, { expectFile: true });
    const db = await openDb();
    const tx = db.transaction(STORE_ENTRIES, 'readonly');
    const row = await reqToPromise(tx.objectStore(STORE_ENTRIES).get(relPath));
    if (!row || row.type !== 'file') {
      throw new StorageError('Requested document was not found.', 'NOT_FOUND');
    }
    return {
      path: row.path,
      name: row.name,
      content: row.content,
      size: row.size,
      updatedAt: row.updatedAt
    };
  },

  async saveFile(rawPath, content) {
    await ensureSeeded();
    const size = validateMarkdownContent(content);
    const { relPath } = normalizeRelativePath(rawPath, { expectFile: true });

    const db = await openDb();
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);
    const existing = await reqToPromise(store.get(relPath));
    if (!existing || existing.type !== 'file') {
      throw new StorageError('Requested document was not found.', 'NOT_FOUND');
    }

    const updatedAt = new Date().toISOString();
    const updated = {
      ...existing,
      content,
      size,
      updatedAt
    };
    store.put(updated);
    await txDone(tx);

    return {
      path: updated.path,
      name: updated.name,
      size: updated.size,
      updatedAt: updated.updatedAt
    };
  },

  async createFile(rawPath, content = '') {
    await ensureSeeded();
    const size = validateMarkdownContent(content);
    const { relPath, segments } = normalizeRelativePath(rawPath, { expectFile: true });

    const db = await openDb();
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);

    const existing = await reqToPromise(store.get(relPath));
    if (existing) {
      throw new StorageError('A file with that name already exists.', 'ALREADY_EXISTS');
    }

    const now = new Date().toISOString();
    // Ensure parent folders exist
    for (let i = 0; i < segments.length - 1; i++) {
      const folderPath = segments.slice(0, i + 1).join('/');
      const parentExisting = await reqToPromise(store.get(folderPath));
      if (!parentExisting) {
        store.put({
          path: folderPath,
          type: 'folder',
          name: segments[i],
          updatedAt: now
        });
      }
    }

    const record = {
      path: relPath,
      type: 'file',
      name: getBaseName(relPath),
      content,
      size,
      updatedAt: now
    };
    store.put(record);
    await txDone(tx);
    await clearTombstone(relPath);

    return {
      path: record.path,
      name: record.name,
      content: record.content,
      size: record.size,
      updatedAt: record.updatedAt
    };
  },

  async createFolder(rawPath) {
    await ensureSeeded();
    const { relPath, segments } = normalizeRelativePath(rawPath, { expectFile: false });

    const db = await openDb();
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);

    const existing = await reqToPromise(store.get(relPath));
    if (existing) {
      throw new StorageError('A folder with that name already exists.', 'ALREADY_EXISTS');
    }

    const now = new Date().toISOString();
    for (let i = 0; i < segments.length; i++) {
      const folderPath = segments.slice(0, i + 1).join('/');
      const cur = await reqToPromise(store.get(folderPath));
      if (!cur) {
        store.put({
          path: folderPath,
          type: 'folder',
          name: segments[i],
          updatedAt: now
        });
      }
    }
    await txDone(tx);

    return {
      type: 'folder',
      name: getBaseName(relPath),
      path: relPath
    };
  },

  async renameEntry(rawOldPath, rawNewPath) {
    await ensureSeeded();
    const all = await getAllEntries();
    const trimmedOld = String(rawOldPath || '').trim().replace(/^\/+|\/+$/g, '');
    const existing = all.find((e) => e.path === trimmedOld);
    if (!existing) {
      throw new StorageError('Requested item was not found.', 'NOT_FOUND');
    }

    const isFile = existing.type === 'file';
    const { relPath: newRel, segments } = normalizeRelativePath(rawNewPath, { expectFile: isFile });

    if (existing.path === newRel) {
      return {
        oldPath: existing.path,
        newPath: newRel,
        name: getBaseName(newRel),
        type: existing.type
      };
    }

    if (!isFile && newRel.startsWith(`${existing.path}/`)) {
      throw new StorageError('Cannot move a folder inside itself.', 'INVALID_MOVE');
    }

    if (all.some((e) => e.path === newRel)) {
      throw new StorageError('Destination already exists.', 'ALREADY_EXISTS');
    }

    const now = new Date().toISOString();
    const db = await openDb();
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);

    // Ensure new ancestor folders exist
    for (let i = 0; i < segments.length - 1; i++) {
      const folderPath = segments.slice(0, i + 1).join('/');
      const ancestor = await reqToPromise(store.get(folderPath));
      if (!ancestor) {
        store.put({
          path: folderPath,
          type: 'folder',
          name: segments[i],
          updatedAt: now
        });
      }
    }

    const oldPathsToTombstone = [];

    if (isFile) {
      store.delete(existing.path);
      store.put({
        ...existing,
        path: newRel,
        name: getBaseName(newRel),
        updatedAt: now
      });
      oldPathsToTombstone.push({ path: existing.path, driveFileId: null });
    } else {
      const prefix = `${existing.path}/`;
      const descendants = all.filter((e) => e.path === existing.path || e.path.startsWith(prefix));
      for (const item of descendants) {
        const updatedPath =
          item.path === existing.path ? newRel : `${newRel}${item.path.slice(existing.path.length)}`;
        store.delete(item.path);
        store.put({
          ...item,
          path: updatedPath,
          name: getBaseName(updatedPath),
          updatedAt: now
        });
        if (item.type === 'file') {
          oldPathsToTombstone.push({ path: item.path, driveFileId: null });
        }
      }
    }

    await txDone(tx);
    for (const item of oldPathsToTombstone) {
      await clearTombstone(newRel);
      if (item.path !== newRel) {
        await recordTombstone(item.path, item.driveFileId);
      }
    }

    return {
      oldPath: existing.path,
      newPath: newRel,
      name: getBaseName(newRel),
      type: existing.type
    };
  },

  async deleteEntry(rawPath) {
    await ensureSeeded();
    const all = await getAllEntries();
    const trimmed = String(rawPath || '').trim().replace(/^\/+|\/+$/g, '');
    const existing = all.find((e) => e.path === trimmed);
    if (!existing) {
      throw new StorageError('Requested item was not found.', 'NOT_FOUND');
    }

    const prefix = `${existing.path}/`;
    const toDelete = all.filter((e) => e.path === existing.path || e.path.startsWith(prefix));

    const db = await openDb();
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);
    for (const item of toDelete) {
      store.delete(item.path);
    }
    await txDone(tx);

    for (const item of toDelete) {
      if (item.type === 'file') {
        await recordTombstone(item.path, item.driveFileId || null);
      }
    }

    return { deleted: existing.path };
  },

  async search(rawQuery) {
    await ensureSeeded();
    if (typeof rawQuery !== 'string') {
      throw new StorageError('Search query must be a string.', 'INVALID_QUERY');
    }
    const query = rawQuery.trim();
    if (!query || query.length > 120) {
      return { query, results: [] };
    }

    const needle = query.toLowerCase();
    const all = await getAllEntries();
    const files = all
      .filter((e) => e.type === 'file')
      .sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));

    const results = [];
    for (const file of files) {
      if (results.length >= 40) break;
      const nameMatch = file.path.toLowerCase().includes(needle);
      const matches = [];
      const lines = (file.content || '').split(/\r?\n/);

      for (let idx = 0; idx < lines.length; idx++) {
        if (lines[idx].toLowerCase().includes(needle)) {
          matches.push({
            line: idx + 1,
            snippet: lines[idx].trim().slice(0, 140)
          });
          if (matches.length >= 3) break;
        }
      }

      if (nameMatch || matches.length > 0) {
        results.push({
          path: file.path,
          name: file.name,
          nameMatch,
          matches
        });
      }
    }

    return { query, results };
  },

  // Sync helpers used by Google Drive & Local Repo sync services
  getAllEntries,
  getMeta,
  setMeta,

  async upsertSyncedFolder(rawPath, updatedAt = null) {
    await ensureSeeded();
    const { relPath, segments } = normalizeRelativePath(rawPath, { expectFile: false });

    const db = await openDb();
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);
    const ts = updatedAt || new Date().toISOString();

    let created = false;
    for (let i = 0; i < segments.length; i++) {
      const folderPath = segments.slice(0, i + 1).join('/');
      const cur = await reqToPromise(store.get(folderPath));
      if (!cur) {
        store.put({
          path: folderPath,
          type: 'folder',
          name: segments[i],
          updatedAt: ts
        });
        if (folderPath === relPath) created = true;
      }
    }
    await txDone(tx);
    return created;
  },

  async upsertSyncedFile(rawPath, content, updatedAt, driveFileId = undefined, extraMeta = null) {
    await ensureSeeded();
    const size = validateMarkdownContent(content);
    const { relPath, segments } = normalizeRelativePath(rawPath, { expectFile: true });

    const db = await openDb();
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);
    const existing = await reqToPromise(store.get(relPath));

    for (let i = 0; i < segments.length - 1; i++) {
      const folderPath = segments.slice(0, i + 1).join('/');
      const cur = await reqToPromise(store.get(folderPath));
      if (!cur) {
        store.put({
          path: folderPath,
          type: 'folder',
          name: segments[i],
          updatedAt
        });
      }
    }

    store.put({
      path: relPath,
      type: 'file',
      name: getBaseName(relPath),
      content,
      size,
      updatedAt,
      driveFileId: driveFileId !== undefined ? driveFileId : existing?.driveFileId || null,
      ...(extraMeta && typeof extraMeta === 'object' ? extraMeta : {})
    });
    await txDone(tx);
    await clearTombstone(relPath);
  },

  async removeEntriesByPaths(paths = []) {
    if (!paths.length) return 0;
    await ensureSeeded();
    const db = await openDb();
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);
    for (const p of paths) {
      store.delete(p);
    }
    await txDone(tx);
    return paths.length;
  },

  async resetWorkspace({ includeStarter = false } = {}) {
    const db = await openDb();
    const tx = db.transaction([STORE_ENTRIES, STORE_META], 'readwrite');
    const entriesStore = tx.objectStore(STORE_ENTRIES);
    const metaStore = tx.objectStore(STORE_META);

    entriesStore.clear();
    metaStore.clear();

    if (includeStarter) {
      const now = new Date().toISOString();
      const createdFolders = new Set();
      for (const starter of STARTER_FILES) {
        const { relPath, segments } = normalizeRelativePath(starter.path, { expectFile: true });
        for (let i = 0; i < segments.length - 1; i++) {
          const folderPath = segments.slice(0, i + 1).join('/');
          if (!createdFolders.has(folderPath)) {
            createdFolders.add(folderPath);
            entriesStore.put({
              path: folderPath,
              type: 'folder',
              name: segments[i],
              updatedAt: now
            });
          }
        }
        const size = validateMarkdownContent(starter.content);
        entriesStore.put({
          path: relPath,
          type: 'file',
          name: getBaseName(relPath),
          content: starter.content,
          size,
          updatedAt: now
        });
      }
    }

    // Mark seeded=true so an intentionally blank reset stays fresh on reload
    metaStore.put({ key: 'seeded', value: true });
    await txDone(tx);
    seedPromise = Promise.resolve();
  },

  async setSyncedTimestamp(relPath, syncedUpdatedAt) {
    const db = await openDb();
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);
    const existing = await reqToPromise(store.get(relPath));
    if (existing && existing.type === 'file') {
      store.put({
        ...existing,
        updatedAt: syncedUpdatedAt
      });
    }
    await txDone(tx);
  },

  async setDriveFileId(relPath, driveFileId, syncedUpdatedAt = null) {
    const db = await openDb();
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);
    const existing = await reqToPromise(store.get(relPath));
    if (existing && existing.type === 'file') {
      store.put({
        ...existing,
        driveFileId,
        updatedAt: syncedUpdatedAt || existing.updatedAt
      });
    }
    await txDone(tx);
  }
};
