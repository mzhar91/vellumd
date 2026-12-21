import { browserStorage, normalizeRelativePath } from './browserStorage.js';

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const WORKSPACE_FOLDER_NAME = 'Vellum Workspace';
const CLIENT_ID_STORAGE_KEY = 'vellum_google_client_id';
const AUTO_SYNC_STORAGE_KEY = 'vellum_google_auto_sync';
const MAX_SYNC_BYTES = 2 * 1024 * 1024;
const CLOCK_SKEW_MS = 2000;

let gisLoadPromise = null;
let tokenClient = null;
let tokenClientForId = '';
let accessToken = null;
let tokenExpiresAt = 0;

function getEnvClientId() {
  try {
    return (import.meta.env?.VITE_GOOGLE_CLIENT_ID || '').trim();
  } catch {
    return '';
  }
}

export function getGoogleClientId() {
  const envId = getEnvClientId();
  if (envId) return envId;
  try {
    return (localStorage.getItem(CLIENT_ID_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function isEnvClientIdConfigured() {
  return Boolean(getEnvClientId());
}

export function saveCustomGoogleClientId(rawId) {
  const cleaned = String(rawId || '').trim();
  try {
    if (cleaned) {
      localStorage.setItem(CLIENT_ID_STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(CLIENT_ID_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction errors
  }
  if (cleaned !== tokenClientForId) {
    tokenClient = null;
    tokenClientForId = '';
  }
  return cleaned;
}

export function getAutoSyncPreference() {
  try {
    return localStorage.getItem(AUTO_SYNC_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setAutoSyncPreference(enabled) {
  try {
    localStorage.setItem(AUTO_SYNC_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function hasActiveDriveSession() {
  return Boolean(accessToken && Date.now() < tokenExpiresAt - 15_000);
}

function loadGisScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Drive sync is only available in the browser.'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Identity Services.')), {
        once: true
      });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Could not load Google Identity script. Check your internet connection or CSP.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export async function requestDriveAccessToken({ interactive = true } = {}) {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('Google OAuth Client ID is not configured yet.');
  }

  if (hasActiveDriveSession()) {
    return accessToken;
  }

  await loadGisScript();
  if (!window.google?.accounts?.oauth2) {
    throw new Error('Google OAuth client failed to initialize.');
  }

  return new Promise((resolve, reject) => {
    const handleCallback = (response) => {
      if (response.error) {
        reject(new Error(response.error_description || `Google sign-in failed (${response.error}).`));
        return;
      }
      accessToken = response.access_token;
      const expiresInSec = Number(response.expires_in || 3600);
      tokenExpiresAt = Date.now() + expiresInSec * 1000;
      resolve(accessToken);
    };

    if (!tokenClient || tokenClientForId !== clientId) {
      tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPE,
        callback: handleCallback
      });
      tokenClientForId = clientId;
    } else {
      tokenClient.callback = handleCallback;
    }

    tokenClient.error_callback = (err) => {
      reject(new Error(err?.message || 'Google authorization was cancelled or blocked by popup blocker.'));
    };

    tokenClient.requestAccessToken({
      prompt: interactive ? 'consent' : ''
    });
  });
}

export async function fetchDriveUser() {
  const data = await driveFetch(`${DRIVE_API}/about?fields=user(displayName,emailAddress)`);
  return {
    name: data?.user?.displayName || 'Google User',
    email: data?.user?.emailAddress || ''
  };
}

export function disconnectDrive() {
  const tokenToRevoke = accessToken;
  accessToken = null;
  tokenExpiresAt = 0;

  if (tokenToRevoke && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(tokenToRevoke, () => {});
    } catch {
      // Ignore revoke errors
    }
  }
}

function escapeQueryValue(val) {
  return String(val).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFetch(url, options = {}) {
  if (!hasActiveDriveSession()) {
    throw new Error('Google Drive session expired. Please reconnect to sync.');
  }

  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(url, {
    ...options,
    headers
  });

  if (response.status === 401) {
    accessToken = null;
    tokenExpiresAt = 0;
    throw new Error('Google Drive session expired. Click Connect to sign in again.');
  }

  if (!response.ok) {
    let detail = `Google Drive API error (${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson?.error?.message) detail = errJson.error.message;
    } catch {
      // Ignore parse error
    }
    throw new Error(detail);
  }

  if (options.rawText) {
    return response.text();
  }
  if (response.status === 204) return null;
  return response.json();
}

async function listChildren(parentId) {
  const all = [];
  let pageToken = '';

  do {
    const q = `'${escapeQueryValue(parentId)}' in parents and trashed = false`;
    const params = new URLSearchParams({
      q,
      fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,size,appProperties,parents)',
      pageSize: '1000',
      spaces: 'drive'
    });
    if (pageToken) params.set('pageToken', pageToken);

    const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`);
    if (Array.isArray(res.files)) {
      all.push(...res.files);
    }
    pageToken = res.nextPageToken || '';
  } while (pageToken);

  return all;
}

async function createDriveFolder(name, parentId = null, extraAppProperties = {}) {
  const metadata = {
    name,
    mimeType: FOLDER_MIME,
    appProperties: extraAppProperties
  };
  if (parentId) {
    metadata.parents = [parentId];
  }

  return driveFetch(`${DRIVE_API}/files?fields=id,name,modifiedTime`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata)
  });
}

async function ensureWorkspaceRootFolder() {
  // 1. Check by Vellum root appProperty first
  const propParams = new URLSearchParams({
    q: `mimeType = '${FOLDER_MIME}' and trashed = false and appProperties has { key='vellumRoot' and value='true' }`,
    fields: 'files(id,name)',
    pageSize: '5',
    spaces: 'drive'
  });
  const byProp = await driveFetch(`${DRIVE_API}/files?${propParams.toString()}`);
  if (byProp.files?.length) {
    return byProp.files[0].id;
  }

  // 2. Fallback: find folder named "Vellum Workspace" in root created by this app
  const nameParams = new URLSearchParams({
    q: `mimeType = '${FOLDER_MIME}' and name = '${escapeQueryValue(WORKSPACE_FOLDER_NAME)}' and 'root' in parents and trashed = false`,
    fields: 'files(id,name)',
    pageSize: '5',
    spaces: 'drive'
  });
  const byName = await driveFetch(`${DRIVE_API}/files?${nameParams.toString()}`);
  if (byName.files?.length) {
    const id = byName.files[0].id;
    await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appProperties: { vellumRoot: 'true' } })
    });
    return id;
  }

  // 3. Create fresh Vellum Workspace folder in Drive root
  const created = await createDriveFolder(WORKSPACE_FOLDER_NAME, 'root', { vellumRoot: 'true' });
  return created.id;
}

function buildMultipartBody(metadata, contentText) {
  const boundary = `vellum_boundary_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: text/markdown; charset=UTF-8\r\n\r\n` +
    `${contentText}\r\n` +
    `--${boundary}--`;
  return { boundary, body };
}

async function uploadNewDriveFile(name, parentId, relPath, contentText) {
  const { boundary, body } = buildMultipartBody(
    {
      name,
      parents: [parentId],
      mimeType: 'text/markdown',
      appProperties: { vellumPath: relPath }
    },
    contentText
  );

  return driveFetch(`${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,modifiedTime`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  });
}

async function updateExistingDriveFile(fileId, name, relPath, contentText, { addParentId, removeParentId } = {}) {
  const { boundary, body } = buildMultipartBody(
    {
      name,
      mimeType: 'text/markdown',
      appProperties: { vellumPath: relPath }
    },
    contentText
  );

  const params = new URLSearchParams({
    uploadType: 'multipart',
    fields: 'id,name,modifiedTime'
  });
  if (addParentId) params.set('addParents', addParentId);
  if (removeParentId) params.set('removeParents', removeParentId);

  return driveFetch(`${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}?${params.toString()}`, {
    method: 'PATCH',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  });
}

async function downloadDriveFileContent(fileId) {
  return driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    rawText: true
  });
}

async function trashDriveFile(fileId) {
  await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trashed: true })
  });
}

export async function syncWithGoogleDrive() {
  if (!hasActiveDriveSession()) {
    throw new Error('Please connect to Google Drive first.');
  }

  const rootFolderId = await ensureWorkspaceRootFolder();

  // Recursively scan remote files & folders inside Vellum Workspace
  const remoteFolderIds = new Map([['', rootFolderId]]);
  const remoteFiles = new Map(); // relPath -> Drive file metadata

  async function walkRemote(folderId, prefix, depth) {
    if (depth > 10) return;
    const children = await listChildren(folderId);
    for (const item of children) {
      const childPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.mimeType === FOLDER_MIME) {
        remoteFolderIds.set(childPath, item.id);
        await walkRemote(item.id, childPath, depth + 1);
      } else if (/\.(md|markdown)$/i.test(item.name)) {
        try {
          const { relPath } = normalizeRelativePath(childPath, { expectFile: true });
          const existing = remoteFiles.get(relPath);
          if (!existing || Date.parse(item.modifiedTime) > Date.parse(existing.modifiedTime)) {
            remoteFiles.set(relPath, {
              ...item,
              relPath,
              parentId: folderId
            });
          }
        } catch {
          // Skip files whose names do not satisfy workspace allowlist
        }
      }
    }
  }

  await walkRemote(rootFolderId, '', 0);

  async function ensureRemoteFolderPath(folderRelPath) {
    if (!folderRelPath) return rootFolderId;
    if (remoteFolderIds.has(folderRelPath)) return remoteFolderIds.get(folderRelPath);

    const parts = folderRelPath.split('/');
    let acc = '';
    let parentId = rootFolderId;
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      if (remoteFolderIds.has(acc)) {
        parentId = remoteFolderIds.get(acc);
      } else {
        const created = await createDriveFolder(part, parentId);
        remoteFolderIds.set(acc, created.id);
        parentId = created.id;
      }
    }
    return parentId;
  }

  const localEntries = await browserStorage.getAllEntries();
  const localFiles = new Map(localEntries.filter((e) => e.type === 'file').map((e) => [e.path, e]));
  const tombstones = (await browserStorage.getMeta('tombstones')) || {};

  let pushed = 0;
  let pulled = 0;
  let trashed = 0;
  let unchanged = 0;

  // 1. Handle local deletions (move matching remote file to Drive trash if deletion is newer)
  const remainingTombstones = {};
  for (const [relPath, tomb] of Object.entries(tombstones)) {
    if (localFiles.has(relPath)) continue;
    const remote = remoteFiles.get(relPath);
    if (remote) {
      const deletedMs = Date.parse(tomb.deletedAt || 0);
      const remoteMs = Date.parse(remote.modifiedTime || 0);
      if (deletedMs >= remoteMs - CLOCK_SKEW_MS) {
        await trashDriveFile(remote.id);
        remoteFiles.delete(relPath);
        trashed++;
      }
    } else if (tomb.driveFileId) {
      // File may have been moved/renamed; safe best-effort trash if still active
      try {
        await trashDriveFile(tomb.driveFileId);
        trashed++;
      } catch {
        // Already gone
      }
    }
  }

  // 2. Reconcile all paths present locally and/or remotely
  const allPaths = new Set([...localFiles.keys(), ...remoteFiles.keys()]);

  for (const relPath of allPaths) {
    const local = localFiles.get(relPath);
    const remote = remoteFiles.get(relPath);
    const parentRel = relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : '';
    const fileName = relPath.includes('/') ? relPath.slice(relPath.lastIndexOf('/') + 1) : relPath;

    if (local && !remote) {
      // Upload new local file to Drive
      const parentId = await ensureRemoteFolderPath(parentRel);
      const uploaded = await uploadNewDriveFile(fileName, parentId, relPath, local.content || '');
      await browserStorage.setDriveFileId(relPath, uploaded.id, uploaded.modifiedTime);
      pushed++;
    } else if (!local && remote) {
      // Download remote file to local IndexedDB
      if (Number(remote.size || 0) > MAX_SYNC_BYTES) continue;
      const content = await downloadDriveFileContent(remote.id);
      if (typeof content !== 'string' || content.includes('\0')) continue;
      await browserStorage.upsertSyncedFile(
        relPath,
        content,
        remote.modifiedTime || new Date().toISOString(),
        remote.id
      );
      pulled++;
    } else if (local && remote) {
      const localMs = Date.parse(local.updatedAt || 0);
      const remoteMs = Date.parse(remote.modifiedTime || 0);

      if (localMs > remoteMs + CLOCK_SKEW_MS) {
        // Local is newer -> push update to Drive
        const targetParentId = await ensureRemoteFolderPath(parentRel);
        const moveOpts =
          remote.parentId && remote.parentId !== targetParentId
            ? { addParentId: targetParentId, removeParentId: remote.parentId }
            : {};
        const updated = await updateExistingDriveFile(remote.id, fileName, relPath, local.content || '', moveOpts);
        await browserStorage.setDriveFileId(relPath, updated.id, updated.modifiedTime);
        pushed++;
      } else if (remoteMs > localMs + CLOCK_SKEW_MS) {
        // Remote is newer -> pull update to local
        if (Number(remote.size || 0) > MAX_SYNC_BYTES) continue;
        const content = await downloadDriveFileContent(remote.id);
        if (typeof content !== 'string' || content.includes('\0')) continue;
        await browserStorage.upsertSyncedFile(
          relPath,
          content,
          remote.modifiedTime || new Date().toISOString(),
          remote.id
        );
        pulled++;
      } else {
        if (local.driveFileId !== remote.id) {
          await browserStorage.setDriveFileId(relPath, remote.id);
        }
        unchanged++;
      }
    }
  }

  const syncedAt = new Date().toISOString();
  await browserStorage.setMeta('tombstones', remainingTombstones);
  await browserStorage.setMeta('lastDriveSyncAt', syncedAt);

  return { pushed, pulled, trashed, unchanged, syncedAt };
}

export async function getLastSyncTimestamp() {
  return (await browserStorage.getMeta('lastDriveSyncAt')) || null;
}
