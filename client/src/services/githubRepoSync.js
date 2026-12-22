import { browserStorage, normalizeRelativePath } from './browserStorage.js';

const GITHUB_API_BASE = 'https://api.github.com';
const MAX_SYNC_BYTES = 2 * 1024 * 1024;
const MAX_SYNC_FILES = 1500;
const IGNORED_DIRS = new Set(['.git', 'node_modules', 'dist', 'coverage', '__pycache__']);

const CONFIG_STORAGE_KEY = 'vellum_github_repo_config';
const TOKEN_STORAGE_KEY = 'vellum_github_repo_token';
const META_LAST_GITHUB_SYNC_KEY = 'lastGitHubRepoSyncAt';

export function parseGitHubRepoInput(rawInput, explicitBranch = '', explicitSubpath = '') {
  const input = String(rawInput || '').trim();
  if (!input) {
    throw new Error('Enter a GitHub repository URL or owner/repo.');
  }

  let owner = '';
  let repo = '';
  let branch = String(explicitBranch || '').trim();
  let subpath = String(explicitSubpath || '').trim().replace(/^\/+|\/+$/g, '');

  // SSH format: git@github.com:owner/repo(.git)
  const sshMatch = /^git@github\.com:([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git)?\/?$/i.exec(input);
  if (sshMatch) {
    owner = sshMatch[1];
    repo = sshMatch[2];
  } else if (/^https?:\/\//i.test(input)) {
    let url;
    try {
      url = new URL(input);
    } catch {
      throw new Error('Invalid GitHub repository URL.');
    }
    const host = url.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') {
      throw new Error('Only github.com repositories are supported.');
    }
    const parts = url.pathname
      .replace(/^\/+|\/+$/g, '')
      .split('/')
      .map((s) => decodeURIComponent(s));
    if (parts.length < 2) {
      throw new Error('URL must include both owner and repository name.');
    }
    owner = parts[0];
    repo = parts[1].replace(/\.git$/i, '');

    // Support pasted subfolder URLs: https://github.com/owner/repo/tree/branch/path/to/dir
    if (parts.length >= 4 && (parts[2] === 'tree' || parts[2] === 'blob')) {
      if (!branch) branch = parts[3];
      if (!subpath && parts.length > 4) {
        subpath = parts.slice(4).join('/').replace(/^\/+|\/+$/g, '');
      }
    }
  } else {
    // Shorthand: owner/repo or owner/repo/subpath
    const cleaned = input.replace(/^github\.com\//i, '').replace(/^\/+|\/+$/g, '');
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length < 2) {
      throw new Error('Use "owner/repo" or a full https://github.com/owner/repo URL.');
    }
    owner = parts[0];
    repo = parts[1].replace(/\.git$/i, '');
    if (!subpath && parts.length > 2) {
      subpath = parts.slice(2).join('/');
    }
  }

  if (!/^[a-zA-Z0-9_.-]+$/.test(owner) || !/^[a-zA-Z0-9_.-]+$/.test(repo)) {
    throw new Error('Invalid GitHub owner or repository name.');
  }

  return {
    owner,
    repo,
    branch,
    subpath
  };
}

export function decodeBase64Utf8(base64Str) {
  const clean = String(base64Str || '').replace(/\s+/g, '');
  if (!clean) return '';
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(clean, 'base64').toString('utf8');
  }
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export function loadGitHubRepoConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.owner && parsed.repo) {
      return {
        owner: String(parsed.owner),
        repo: String(parsed.repo),
        branch: String(parsed.branch || ''),
        subpath: String(parsed.subpath || ''),
        cleanSync: Boolean(parsed.cleanSync ?? true)
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveGitHubRepoConfig(config) {
  try {
    if (config && config.owner && config.repo) {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } else {
      localStorage.removeItem(CONFIG_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadGitHubToken() {
  try {
    return (sessionStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem(TOKEN_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveGitHubToken(token, { persist = false } = {}) {
  const cleaned = String(token || '').trim();
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    if (cleaned) {
      if (persist) localStorage.setItem(TOKEN_STORAGE_KEY, cleaned);
      else sessionStorage.setItem(TOKEN_STORAGE_KEY, cleaned);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function getLastGitHubSyncAt() {
  return (await browserStorage.getMeta(META_LAST_GITHUB_SYNC_KEY)) || null;
}

async function githubFetchJson(endpoint, token = '') {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${GITHUB_API_BASE}${endpoint}`, {
    method: 'GET',
    headers,
    cache: 'no-store'
  });

  if (!res.ok) {
    let msg = `GitHub API error (${res.status})`;
    try {
      const errData = await res.json();
      if (errData?.message) msg = errData.message;
    } catch {
      // Ignore JSON parse failure
    }
    if (res.status === 404) {
      throw new Error('Repository or branch not found. If it is a private repo, add a read-only Personal Access Token.');
    }
    if (res.status === 403 && /rate limit/i.test(msg)) {
      throw new Error('GitHub API rate limit reached for anonymous requests. Add a free read-only GitHub token to raise the limit.');
    }
    throw new Error(msg);
  }

  return res.json();
}

function hasIgnoredOrHiddenSegment(relPath) {
  const parts = relPath.split('/');
  return parts.some((seg) => !seg || seg.startsWith('.') || IGNORED_DIRS.has(seg));
}

export async function pullFromGitHubRepo({
  owner,
  repo,
  branch = '',
  subpath = '',
  token = '',
  force = false,
  cleanSync = true,
  onProgress = null
} = {}) {
  const encOwner = encodeURIComponent(owner);
  const encRepo = encodeURIComponent(repo);

  // 1. Resolve default branch if not provided
  let resolvedBranch = String(branch || '').trim();
  if (!resolvedBranch) {
    const repoInfo = await githubFetchJson(`/repos/${encOwner}/${encRepo}`, token);
    resolvedBranch = repoInfo?.default_branch || 'main';
  }

  // 2. Fetch full recursive Git tree (all subfolders & files at any depth!)
  const treeData = await githubFetchJson(
    `/repos/${encOwner}/${encRepo}/git/trees/${encodeURIComponent(resolvedBranch)}?recursive=1`,
    token
  );

  const normalizedSubpath = String(subpath || '').trim().replace(/^\/+|\/+$/g, '');
  const subpathPrefix = normalizedSubpath ? `${normalizedSubpath}/` : '';

  const remoteFolders = new Set();
  const remoteFiles = new Map();
  const skippedItems = [];

  for (const item of treeData?.tree || []) {
    if (!item?.path) continue;

    // Apply optional subfolder filter
    let relCandidate = item.path;
    if (normalizedSubpath) {
      if (item.path === normalizedSubpath) continue;
      if (!item.path.startsWith(subpathPrefix)) continue;
      relCandidate = item.path.slice(subpathPrefix.length);
    }

    if (!relCandidate) continue;
    if (hasIgnoredOrHiddenSegment(relCandidate)) {
      if (item.type === 'tree' && skippedItems.length < 50 && !relCandidate.startsWith('.git')) {
        skippedItems.push({ path: relCandidate, reason: 'hidden-or-ignored' });
      }
      continue;
    }

    if (item.type === 'tree') {
      try {
        const { relPath } = normalizeRelativePath(relCandidate, { expectFile: false });
        remoteFolders.add(relPath);
      } catch {
        if (skippedItems.length < 50) skippedItems.push({ path: relCandidate, reason: 'invalid-folder-name' });
      }
    } else if (item.type === 'blob' && /\.(md|markdown)$/i.test(relCandidate)) {
      if (remoteFiles.size >= MAX_SYNC_FILES) break;
      if (typeof item.size === 'number' && item.size > MAX_SYNC_BYTES) {
        if (skippedItems.length < 50) skippedItems.push({ path: relCandidate, reason: 'too-large' });
        continue;
      }
      try {
        const { relPath } = normalizeRelativePath(relCandidate, { expectFile: true });
        remoteFiles.set(relPath, {
          relPath,
          repoPath: item.path,
          sha: item.sha,
          size: item.size ?? 0
        });
      } catch {
        if (skippedItems.length < 50) skippedItems.push({ path: relCandidate, reason: 'invalid-file-name' });
      }
    }
  }

  const nowIso = new Date().toISOString();
  const localEntries = await browserStorage.getAllEntries();
  const browserFiles = new Map(localEntries.filter((e) => e.type === 'file').map((e) => [e.path, e]));
  const browserFolders = new Set(localEntries.filter((e) => e.type === 'folder').map((e) => e.path));

  let removed = 0;
  if (cleanSync) {
    const stalePaths = [];
    for (const entry of localEntries) {
      if (entry.type === 'file' && !remoteFiles.has(entry.path)) {
        stalePaths.push(entry.path);
        browserFiles.delete(entry.path);
      } else if (entry.type === 'folder' && !remoteFolders.has(entry.path)) {
        // Keep folder only if a remote file sits inside it
        let neededByFile = false;
        const folderPrefix = `${entry.path}/`;
        for (const fPath of remoteFiles.keys()) {
          if (fPath.startsWith(folderPrefix)) {
            neededByFile = true;
            break;
          }
        }
        if (!neededByFile) {
          stalePaths.push(entry.path);
          browserFolders.delete(entry.path);
        }
      }
    }
    if (stalePaths.length) {
      removed = await browserStorage.removeEntriesByPaths(stalePaths);
    }
  }

  let foldersAdded = 0;
  for (const folderPath of remoteFolders) {
    if (!browserFolders.has(folderPath)) {
      try {
        const created = await browserStorage.upsertSyncedFolder(folderPath, nowIso);
        if (created) foldersAdded++;
        browserFolders.add(folderPath);
      } catch {
        // Skip invalid folder
      }
    }
  }

  // Determine which blobs need downloading
  const filesToDownload = [];
  let unchanged = 0;

  for (const [relPath, remote] of remoteFiles.entries()) {
    const existing = browserFiles.get(relPath);
    if (!existing || force || existing.gitBlobSha !== remote.sha) {
      filesToDownload.push({ relPath, remote, isNew: !existing });
    } else {
      unchanged++;
    }
  }

  let added = 0;
  let updated = 0;
  let completed = 0;
  const totalToDownload = filesToDownload.length;

  // Bounded concurrency (6 parallel requests) to keep sync fast & polite to GitHub API
  const CONCURRENCY = 6;
  let cursor = 0;

  async function worker() {
    while (cursor < totalToDownload) {
      const idx = cursor++;
      const { relPath, remote, isNew } = filesToDownload[idx];
      try {
        const blob = await githubFetchJson(
          `/repos/${encOwner}/${encRepo}/git/blobs/${encodeURIComponent(remote.sha)}`,
          token
        );
        if (blob?.encoding !== 'base64' || typeof blob.content !== 'string') {
          if (skippedItems.length < 50) skippedItems.push({ path: relPath, reason: 'unsupported-encoding' });
          continue;
        }
        const text = decodeBase64Utf8(blob.content);
        if (text.includes('\0')) {
          if (skippedItems.length < 50) skippedItems.push({ path: relPath, reason: 'binary-file' });
          continue;
        }
        await browserStorage.upsertSyncedFile(relPath, text, nowIso, undefined, {
          gitBlobSha: remote.sha
        });
        if (isNew) added++;
        else updated++;
      } catch (err) {
        if (skippedItems.length < 50) {
          skippedItems.push({ path: relPath, reason: err?.message || 'download-failed' });
        }
      } finally {
        completed++;
        onProgress?.({ completed, total: totalToDownload, currentPath: relPath });
      }
    }
  }

  if (totalToDownload > 0) {
    const workerCount = Math.min(CONCURRENCY, totalToDownload);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  }

  const syncedAt = new Date().toISOString();
  await browserStorage.setMeta(META_LAST_GITHUB_SYNC_KEY, syncedAt);

  return {
    owner,
    repo,
    branch: resolvedBranch,
    subpath: normalizedSubpath,
    truncated: Boolean(treeData?.truncated),
    foldersAdded,
    added,
    updated,
    unchanged,
    removed,
    skippedItems,
    totalFolders: remoteFolders.size,
    totalScanned: remoteFiles.size,
    syncedAt
  };
}
