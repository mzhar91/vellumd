import { ref, computed } from 'vue';
import {
  parseGitHubRepoInput,
  loadGitHubRepoConfig,
  saveGitHubRepoConfig,
  loadGitHubToken,
  saveGitHubToken,
  getLastGitHubSyncAt,
  pullFromGitHubRepo
} from '../services/githubRepoSync.js';

export function useGitHubRepoSync({ notify, onWorkspaceSynced }) {
  const config = ref(loadGitHubRepoConfig()); // { owner, repo, branch, subpath, cleanSync } | null
  const token = ref(loadGitHubToken());
  const rememberToken = ref(Boolean(typeof localStorage !== 'undefined' && localStorage.getItem('vellum_github_repo_token')));

  const syncing = ref(false);
  const progress = ref(null); // { completed, total, currentPath }
  const lastSyncedAt = ref(null);
  const lastSummary = ref(null);
  const lastError = ref('');

  const connected = computed(() => Boolean(config.value?.owner && config.value?.repo));

  const repoLabel = computed(() => {
    if (!config.value) return '';
    const base = `${config.value.owner}/${config.value.repo}`;
    return config.value.subpath ? `${base}/${config.value.subpath}` : base;
  });

  async function init() {
    try {
      lastSyncedAt.value = await getLastGitHubSyncAt();
    } catch {
      // Ignore init errors
    }
  }

  async function connectAndPull({ repoInput, branch = '', subpath = '', pat = '', persistToken = false, cleanSync = true }) {
    if (syncing.value) return false;
    lastError.value = '';

    let parsed;
    try {
      parsed = parseGitHubRepoInput(repoInput, branch, subpath);
    } catch (err) {
      lastError.value = err.message || 'Invalid GitHub repository URL.';
      return false;
    }

    const nextConfig = {
      ...parsed,
      cleanSync: Boolean(cleanSync)
    };
    const nextToken = String(pat || '').trim();

    config.value = nextConfig;
    token.value = nextToken;
    rememberToken.value = Boolean(persistToken);

    saveGitHubRepoConfig(nextConfig);
    saveGitHubToken(nextToken, { persist: Boolean(persistToken) });

    return pullNow({ force: true });
  }

  async function pullNow({ force = false, cleanSyncOverride = undefined } = {}) {
    if (!config.value || syncing.value) return false;
    lastError.value = '';
    syncing.value = true;
    progress.value = null;

    const cleanSync = cleanSyncOverride !== undefined ? Boolean(cleanSyncOverride) : Boolean(config.value.cleanSync);

    try {
      const summary = await pullFromGitHubRepo({
        owner: config.value.owner,
        repo: config.value.repo,
        branch: config.value.branch,
        subpath: config.value.subpath,
        token: token.value,
        force,
        cleanSync,
        onProgress: (p) => {
          progress.value = p;
        }
      });

      // Persist resolved default branch if it was blank
      if (summary.branch && summary.branch !== config.value.branch) {
        config.value = { ...config.value, branch: summary.branch };
        saveGitHubRepoConfig(config.value);
      }

      lastSyncedAt.value = summary.syncedAt;
      lastSummary.value = summary;

      const hasChanges =
        summary.added > 0 || summary.updated > 0 || summary.foldersAdded > 0 || summary.removed > 0;
      if (hasChanges || force) {
        await onWorkspaceSynced?.(summary);
      }

      notify(formatSummary(summary), 'success');
      return true;
    } catch (err) {
      lastError.value = err.message || 'Could not pull from GitHub repository.';
      notify(lastError.value, 'error');
      return false;
    } finally {
      syncing.value = false;
      progress.value = null;
    }
  }

  function updateCleanSync(val) {
    if (!config.value) return;
    config.value = { ...config.value, cleanSync: Boolean(val) };
    saveGitHubRepoConfig(config.value);
  }

  function disconnect({ clearStorage = true } = {}) {
    config.value = null;
    token.value = '';
    rememberToken.value = false;
    lastSummary.value = null;
    lastError.value = '';
    if (clearStorage) {
      saveGitHubRepoConfig(null);
      saveGitHubToken('');
    }
  }

  return {
    config,
    token,
    rememberToken,
    connected,
    repoLabel,
    syncing,
    progress,
    lastSyncedAt,
    lastSummary,
    lastError,
    init,
    connectAndPull,
    pullNow,
    updateCleanSync,
    disconnect
  };
}

function formatSummary({ foldersAdded = 0, added = 0, updated = 0, removed = 0, totalScanned = 0, totalFolders = 0 }) {
  const parts = [];
  if (foldersAdded > 0) parts.push(`${foldersAdded} folder${foldersAdded > 1 ? 's' : ''}`);
  if (added > 0) parts.push(`${added} new`);
  if (updated > 0) parts.push(`${updated} updated`);
  if (removed > 0) parts.push(`${removed} cleaned`);
  if (!parts.length) {
    return totalScanned === 0 && totalFolders === 0
      ? 'No .md files found in this GitHub repository'
      : 'GitHub repository is already up to date';
  }
  return `Pulled from GitHub (${parts.join(', ')})`;
}
