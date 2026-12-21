import { ref, computed } from 'vue';
import { getAppVersion, checkAppUpdate, applyLocalGitUpdate } from '../services/appUpdater.js';

export function useAppUpdater({ notify }) {
  const checking = ref(false);
  const updating = ref(false);
  const status = ref({
    mode: 'web-static',
    version: getAppVersion(),
    updateAvailable: false,
    isGitRepo: false,
    hasRemote: false,
    branch: '',
    currentCommit: '',
    remoteCommit: '',
    behindCount: 0,
    commits: [],
    dirtyWorkingTree: false,
    fetchError: '',
    message: '',
    checkedAt: null
  });
  const lastError = ref('');
  const updatedResult = ref(null);

  const hasUpdate = computed(() => Boolean(status.value?.updateAvailable));

  async function checkForUpdates({ silent = false } = {}) {
    if (checking.value || updating.value) return false;
    checking.value = true;
    lastError.value = '';
    try {
      const result = await checkAppUpdate();
      status.value = {
        ...status.value,
        ...result
      };
      if (!silent) {
        if (result.fetchError) {
          notify(`Could not check remote: ${result.fetchError}`, 'error');
        } else if (result.updateAvailable) {
          const msg =
            result.mode === 'local-git'
              ? `${result.behindCount} new update commit${result.behindCount > 1 ? 's' : ''} available`
              : 'A new web version of Vellum MD is available';
          notify(msg, 'info');
        } else {
          notify('Vellum MD is up to date', 'success');
        }
      }
      return true;
    } catch (err) {
      lastError.value = err?.message || 'Failed to check for updates.';
      if (!silent) {
        notify(lastError.value, 'error');
      }
      return false;
    } finally {
      checking.value = false;
    }
  }

  async function applyUpdate() {
    if (updating.value) return false;
    lastError.value = '';

    // Static web deployment -> reload browser to pick up new CDN assets
    if (status.value.mode === 'web-static') {
      window.location.reload();
      return true;
    }

    updating.value = true;
    try {
      const result = await applyLocalGitUpdate();
      updatedResult.value = result;
      status.value = {
        ...status.value,
        updateAvailable: false,
        behindCount: 0,
        commits: [],
        currentCommit: result.newCommit || status.value.currentCommit,
        version: result.version || status.value.version
      };
      notify(
        result.updated
          ? `Updated to ${result.newCommit}${result.depsUpdated ? ' (dependencies refreshed)' : ''}. Reloading…`
          : 'Already on the latest commit.',
        'success'
      );
      if (result.updated) {
        setTimeout(() => {
          window.location.reload();
        }, 1200);
      }
      return true;
    } catch (err) {
      lastError.value = err?.message || 'Update failed.';
      notify(lastError.value, 'error');
      return false;
    } finally {
      updating.value = false;
    }
  }

  function reloadApp() {
    window.location.reload();
  }

  return {
    checking,
    updating,
    status,
    hasUpdate,
    lastError,
    updatedResult,
    checkForUpdates,
    applyUpdate,
    reloadApp
  };
}
