import { ref, computed } from 'vue';
import {
  isLocalRuntime,
  supportsDirectoryPicker,
  getAutoRefreshOnFocusPref,
  setAutoRefreshOnFocusPref,
  getLastLocalSyncAt,
  getSavedDirectoryHandle,
  clearSavedDirectoryHandle,
  queryHandleReadPermission,
  requestHandleReadPermission,
  pickLocalRepoDirectoryReadOnly,
  probeDevBridge,
  pullFromLocalRepo
} from '../services/localRepoSync.js';

export function useLocalRepoSync({ notify, onWorkspaceSynced }) {
  const isLocal = isLocalRuntime();
  const hasPicker = supportsDirectoryPicker();

  const adapter = ref(hasPicker ? 'handle' : 'dev-bridge'); // 'handle' | 'dev-bridge'
  const dirHandle = ref(null);
  const permissionGranted = ref(false);
  const devBridge = ref({ available: false, repoName: '', repoPath: '' });

  const syncing = ref(false);
  const lastSyncedAt = ref(null);
  const lastError = ref('');
  const autoRefreshOnFocus = ref(getAutoRefreshOnFocusPref());

  const connected = computed(() => {
    if (!isLocal) return false;
    if (adapter.value === 'handle') {
      return Boolean(dirHandle.value && permissionGranted.value);
    }
    return Boolean(devBridge.value.available);
  });

  const savedFolderName = computed(() => {
    if (adapter.value === 'handle') {
      return dirHandle.value?.name || '';
    }
    return devBridge.value.repoName || '';
  });

  async function init() {
    if (!isLocal) return;
    try {
      lastSyncedAt.value = await getLastLocalSyncAt();
      const [savedHandle, bridgeInfo] = await Promise.all([getSavedDirectoryHandle(), probeDevBridge()]);
      devBridge.value = bridgeInfo;

      if (savedHandle) {
        dirHandle.value = savedHandle;
        adapter.value = 'handle';
        const perm = await queryHandleReadPermission(savedHandle);
        permissionGranted.value = perm === 'granted';
      } else if (!hasPicker && bridgeInfo.available) {
        adapter.value = 'dev-bridge';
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

  async function disconnectFolder() {
    await clearSavedDirectoryHandle();
    dirHandle.value = null;
    permissionGranted.value = false;
    lastError.value = '';
    notify('Unlinked local repo folder (browser copies kept)', 'info');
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
    }

    syncing.value = true;
    try {
      const summary = await pullFromLocalRepo({
        adapter: adapter.value,
        dirHandle: dirHandle.value,
        force
      });
      lastSyncedAt.value = summary.syncedAt;
      if (summary.added > 0 || summary.updated > 0 || force) {
        await onWorkspaceSynced?.(summary);
      }
      if (!silent || summary.added > 0 || summary.updated > 0) {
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
    connected,
    savedFolderName,
    syncing,
    lastSyncedAt,
    lastError,
    autoRefreshOnFocus,
    init,
    setAdapter,
    toggleAutoRefresh,
    selectFolderAndPull,
    reconnectSavedFolder,
    disconnectFolder,
    pullNow,
    handleWindowFocus
  };
}

function formatPullSummary({ added, updated, totalScanned }) {
  const parts = [];
  if (added > 0) parts.push(`${added} new`);
  if (updated > 0) parts.push(`${updated} updated`);
  if (!parts.length) {
    return totalScanned === 0
      ? 'No .md files found in selected local repo'
      : 'Local repo is already up to date';
  }
  return `Pulled from local repo (${parts.join(', ')})`;
}
