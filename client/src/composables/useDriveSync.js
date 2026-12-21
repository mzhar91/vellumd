import { ref } from 'vue';
import {
  getGoogleClientId,
  isEnvClientIdConfigured,
  saveCustomGoogleClientId,
  getAutoSyncPreference,
  setAutoSyncPreference,
  hasActiveDriveSession,
  requestDriveAccessToken,
  fetchDriveUser,
  disconnectDrive,
  syncWithGoogleDrive,
  getLastSyncTimestamp
} from '../services/googleDrive.js';

export function useDriveSync({ notify, onWorkspaceSynced }) {
  const connected = ref(false);
  const syncing = ref(false);
  const user = ref(null);
  const lastSyncedAt = ref(null);
  const lastError = ref('');
  const clientId = ref(getGoogleClientId());
  const envConfigured = isEnvClientIdConfigured();
  const autoSync = ref(getAutoSyncPreference());

  let autoSyncTimer = null;

  async function init() {
    try {
      lastSyncedAt.value = await getLastSyncTimestamp();
    } catch {
      // Ignore initial read error
    }
  }

  function updateClientId(value) {
    clientId.value = saveCustomGoogleClientId(value);
    lastError.value = '';
  }

  function toggleAutoSync() {
    autoSync.value = !autoSync.value;
    setAutoSyncPreference(autoSync.value);
  }

  async function connectAndSync() {
    lastError.value = '';
    if (!clientId.value) {
      lastError.value = 'Enter your free Google OAuth Client ID first.';
      return false;
    }

    syncing.value = true;
    try {
      await requestDriveAccessToken({ interactive: true });
      connected.value = true;
      user.value = await fetchDriveUser();
      const summary = await syncWithGoogleDrive();
      lastSyncedAt.value = summary.syncedAt;
      await onWorkspaceSynced?.(summary);
      notify(formatSyncSummary(summary), 'success');
      return true;
    } catch (err) {
      lastError.value = err.message || 'Could not connect to Google Drive.';
      if (!hasActiveDriveSession()) {
        connected.value = false;
        user.value = null;
      }
      notify(lastError.value, 'error');
      return false;
    } finally {
      syncing.value = false;
    }
  }

  async function syncNow({ silent = false } = {}) {
    if (syncing.value) return false;
    lastError.value = '';

    if (!hasActiveDriveSession()) {
      connected.value = false;
      if (silent) return false;
      return connectAndSync();
    }

    syncing.value = true;
    try {
      const summary = await syncWithGoogleDrive();
      lastSyncedAt.value = summary.syncedAt;
      await onWorkspaceSynced?.(summary);
      if (!silent || summary.pulled > 0) {
        notify(formatSyncSummary(summary), 'success');
      }
      return true;
    } catch (err) {
      lastError.value = err.message || 'Google Drive sync failed.';
      if (!hasActiveDriveSession()) {
        connected.value = false;
      }
      if (!silent) {
        notify(lastError.value, 'error');
      }
      return false;
    } finally {
      syncing.value = false;
    }
  }

  function scheduleAutoSync() {
    if (!connected.value || !autoSync.value || !hasActiveDriveSession()) return;
    clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(() => {
      syncNow({ silent: true });
    }, 3500);
  }

  function disconnect() {
    clearTimeout(autoSyncTimer);
    disconnectDrive();
    connected.value = false;
    user.value = null;
    lastError.value = '';
    notify('Disconnected from Google Drive (local notes kept in browser)', 'info');
  }

  return {
    connected,
    syncing,
    user,
    lastSyncedAt,
    lastError,
    clientId,
    envConfigured,
    autoSync,
    init,
    updateClientId,
    toggleAutoSync,
    connectAndSync,
    syncNow,
    scheduleAutoSync,
    disconnect
  };
}

function formatSyncSummary({ pushed, pulled, trashed }) {
  const parts = [];
  if (pushed > 0) parts.push(`${pushed} uploaded`);
  if (pulled > 0) parts.push(`${pulled} downloaded`);
  if (trashed > 0) parts.push(`${trashed} removed`);
  if (!parts.length) return 'Google Drive is already up to date';
  return `Drive synced (${parts.join(', ')})`;
}
