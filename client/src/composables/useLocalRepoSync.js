import { ref, computed } from 'vue';
import {
  isLocalRuntime,
  supportsDirectoryPicker,
  getAutoRefreshOnFocusPref,
  setAutoRefreshOnFocusPref,
  getSavedBridgeDir,
  setSavedBridgeDir,
  getLastLocalSyncAt,
  getSavedDirectoryHandle,
  clearSavedDirectoryHandle,
  queryHandleReadPermission,
  requestHandleReadPermission,
  pickLocalRepoDirectoryReadOnly,
  probeDevBridge,
  browseLocalDirectories,
  getLocalRepoGitInfo,
  runLocalRepoGitPull,
  pullFromLocalRepo
} from '../services/localRepoSync.js';

export function useLocalRepoSync({ notify, onWorkspaceSynced }) {
  const isLocal = isLocalRuntime();
  const hasPicker = supportsDirectoryPicker();

  const adapter = ref('dev-bridge'); // Prefer custom-UI dev-bridge (zero native browser alerts!)
  const dirHandle = ref(null);
  const permissionGranted = ref(false);
  const devBridge = ref({ available: false, repoName: '', repoPath: '', homeDir: '' });
  const selectedBridgeDir = ref(getSavedBridgeDir());

  const syncing = ref(false);
  const gitPulling = ref(false);
  const gitInfo = ref({ isGitRepo: false, branch: '', commit: '' });
  const lastSyncedAt = ref(null);
  const lastSummary = ref(null);
  const lastError = ref('');
  const autoRefreshOnFocus = ref(getAutoRefreshOnFocusPref());

  const activeBridgePath = computed(() => selectedBridgeDir.value || '');

  const connected = computed(() => {
    if (!isLocal) return false;
    if (adapter.value === 'dev-bridge') {
      return Boolean(devBridge.value.available && selectedBridgeDir.value);
    }
    return Boolean(dirHandle.value && permissionGranted.value);
  });

  const savedFolderName = computed(() => {
    if (adapter.value === 'dev-bridge') {
      const p = activeBridgePath.value;
      if (!p) return '';
      const parts = p.replace(/[\\/]+$/, '').split(/[\\/]/);
      return parts[parts.length - 1] || p;
    }
    return dirHandle.value?.name || '';
  });

  async function init() {
    if (!isLocal) return;
    try {
      lastSyncedAt.value = await getLastLocalSyncAt();
      const [savedHandle, bridgeInfo] = await Promise.all([getSavedDirectoryHandle(), probeDevBridge()]);
      devBridge.value = bridgeInfo;

      if (bridgeInfo.available) {
        // Prefer Dev Bridge automatically so user gets our custom Vellum folder picker with zero browser popups
        adapter.value = 'dev-bridge';
        if (selectedBridgeDir.value) {
          gitInfo.value = await getLocalRepoGitInfo(selectedBridgeDir.value);
        }
      } else if (savedHandle) {
        dirHandle.value = savedHandle;
        adapter.value = 'handle';
        const perm = await queryHandleReadPermission(savedHandle);
        permissionGranted.value = perm === 'granted';
      } else if (hasPicker) {
        adapter.value = 'handle';
      }
    } catch {
      // Ignore init errors
    }
  }

  function setAdapter(nextAdapter) {
    adapter.value = nextAdapter;
    lastError.value = '';
  }

  function toggleAutoRefresh() {
    autoRefreshOnFocus.value = !autoRefreshOnFocus.value;
    setAutoRefreshOnFocusPref(autoRefreshOnFocus.value);
  }

  async function browseFolder(targetDir = '') {
    lastError.value = '';
    return browseLocalDirectories(targetDir || activeBridgePath.value || devBridge.value.homeDir || '');
  }

  async function selectBridgeFolderAndPull(dirPath) {
    lastError.value = '';
    selectedBridgeDir.value = setSavedBridgeDir(dirPath);
    adapter.value = 'dev-bridge';
    gitInfo.value = await getLocalRepoGitInfo(selectedBridgeDir.value);
    return pullNow({ force: true });
  }

  async function gitPullAndSync() {
    if (!isLocal || syncing.value || gitPulling.value) return false;
    if (adapter.value !== 'dev-bridge' || !selectedBridgeDir.value) return false;

    lastError.value = '';
    gitPulling.value = true;
    try {
      const res = await runLocalRepoGitPull(selectedBridgeDir.value);
      gitInfo.value = {
        isGitRepo: true,
        branch: res.branch || gitInfo.value.branch,
        commit: res.commit || gitInfo.value.commit
      };
      gitPulling.value = false;
      return await pullNow({ force: true });
    } catch (err) {
      lastError.value = err?.message || 'git pull failed in local repo folder.';
      notify(lastError.value, 'error');
      return false;
    } finally {
      gitPulling.value = false;
    }
  }

  async function selectFolderAndPull() {
    if (!isLocal) return false;
    lastError.value = '';
    try {
      const handle = await pickLocalRepoDirectoryReadOnly();
      dirHandle.value = handle;
      adapter.value = 'handle';
      permissionGranted.value = true;
      return await pullNow({ force: true });
    } catch (err) {
      if (err?.name === 'AbortError') return false;
      lastError.value = err.message || 'Could not select local folder.';
      notify(lastError.value, 'error');
      return false;
    }
  }

  async function reconnectSavedFolder() {
    if (!dirHandle.value) return selectFolderAndPull();
    lastError.value = '';
    try {
      const granted = await requestHandleReadPermission(dirHandle.value);
      permissionGranted.value = granted;
      if (!granted) {
        lastError.value = 'Read-only folder permission was denied.';
        return false;
      }
      return await pullNow();
    } catch (err) {
      lastError.value = err.message || 'Could not reconnect to folder.';
      notify(lastError.value, 'error');
      return false;
    }
  }

  async function disconnectFolder({ silent = false } = {}) {
    await clearSavedDirectoryHandle();
    selectedBridgeDir.value = setSavedBridgeDir('');
    dirHandle.value = null;
    permissionGranted.value = false;
    gitInfo.value = { isGitRepo: false, branch: '', commit: '' };
    lastSummary.value = null;
    lastError.value = '';
    if (!silent) {
      notify('Unlinked local repo folder (browser copies kept)', 'info');
    }
  }

  async function pullNow({ force = false, silent = false } = {}) {
    if (!isLocal || syncing.value) return false;
    lastError.value = '';

    if (adapter.value === 'handle') {
      if (!dirHandle.value) {
        if (silent) return false;
        return selectFolderAndPull();
      }
      if (!permissionGranted.value) {
        if (silent) return false;
        return reconnectSavedFolder();
      }
    } else if (!devBridge.value.available) {
      lastError.value = 'Local Vite dev bridge is not running.';
      if (!silent) notify(lastError.value, 'error');
      return false;
    } else if (!selectedBridgeDir.value) {
      lastError.value = 'Please select a local repository folder first.';
      if (!silent) notify(lastError.value, 'info');
      return false;
    }

    syncing.value = true;
    try {
      const summary = await pullFromLocalRepo({
        adapter: adapter.value,
        dirHandle: dirHandle.value,
        bridgeDir: selectedBridgeDir.value,
        force
      });
      lastSyncedAt.value = summary.syncedAt;
      lastSummary.value = summary;
      const hasChanges = summary.added > 0 || summary.updated > 0 || summary.foldersAdded > 0;
      if (hasChanges || force) {
        await onWorkspaceSynced?.(summary);
      }
      if (!silent || hasChanges) {
        notify(formatPullSummary(summary), 'success');
      }
      return true;
    } catch (err) {
      lastError.value = err.message || 'Could not pull from local repo.';
      if (!silent) notify(lastError.value, 'error');
      return false;
    } finally {
      syncing.value = false;
    }
  }

  function handleWindowFocus() {
    if (!isLocal || !connected.value || !autoRefreshOnFocus.value) return;
    pullNow({ silent: true });
  }

  return {
    isLocal,
    hasPicker,
    adapter,
    dirHandle,
    permissionGranted,
    devBridge,
    selectedBridgeDir,
    activeBridgePath,
    connected,
    savedFolderName,
    syncing,
    gitPulling,
    gitInfo,
    lastSyncedAt,
    lastSummary,
    lastError,
    autoRefreshOnFocus,
    init,
    setAdapter,
    toggleAutoRefresh,
    browseFolder,
    selectBridgeFolderAndPull,
    gitPullAndSync,
    selectFolderAndPull,
    reconnectSavedFolder,
    disconnectFolder,
    pullNow,
    handleWindowFocus
  };
}

function formatPullSummary({ foldersAdded = 0, added, updated, totalScanned, totalFolders = 0 }) {
  const parts = [];
  if (foldersAdded > 0) parts.push(`${foldersAdded} new folder${foldersAdded > 1 ? 's' : ''}`);
  if (added > 0) parts.push(`${added} new`);
  if (updated > 0) parts.push(`${updated} updated`);
  if (!parts.length) {
    return totalScanned === 0 && totalFolders === 0
      ? 'No .md files or folders found in selected local repo'
      : 'Local repo is already up to date';
  }
  return `Pulled from local repo (${parts.join(', ')})`;
}
