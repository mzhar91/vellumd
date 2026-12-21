import { ref, reactive, computed, watch } from 'vue';
import { workspaceApi } from '../services/api.js';
import { computeReadingStats } from '../services/markdown.js';

export function useEditor(activeFile, notify, { onSaved } = {}) {
  const draftContent = ref('');
  const savedContent = ref('');
  const saving = ref(false);
  const autoSaveEnabled = ref(true);
  const lastSavedAt = ref(null);
  const cursorLine = ref(1);
  const cursorCol = ref(1);

  // Per-tab draft cache so switching tabs never loses unsaved edits
  const draftsByPath = reactive({});
  let autoSaveTimer = null;
  let syncingFromWatch = false;

  const isDirty = computed(() => Boolean(activeFile.value) && draftContent.value !== savedContent.value);

  const dirtyPaths = computed(() => {
    const set = new Set();
    for (const [path, entry] of Object.entries(draftsByPath)) {
      if (entry && entry.draftContent !== entry.savedContent) {
        set.add(path);
      }
    }
    if (activeFile.value?.path && draftContent.value !== savedContent.value) {
      set.add(activeFile.value.path);
    }
    return set;
  });

  const stats = computed(() => computeReadingStats(draftContent.value));

  watch(
    () => [activeFile.value?.path, activeFile.value?.updatedAt],
    ([nextPath]) => {
      clearTimeout(autoSaveTimer);
      syncingFromWatch = true;

      if (activeFile.value && nextPath) {
        const cached = draftsByPath[nextPath];
        const remoteContent = activeFile.value.content ?? '';
        const cachedIsDirty = cached && cached.draftContent !== cached.savedContent;

        if (cachedIsDirty) {
          draftContent.value = cached.draftContent;
          savedContent.value = cached.savedContent;
          lastSavedAt.value = cached.updatedAt ?? activeFile.value.updatedAt ?? null;
        } else {
          draftContent.value = remoteContent;
          savedContent.value = remoteContent;
          lastSavedAt.value = activeFile.value.updatedAt ?? null;
          draftsByPath[nextPath] = {
            draftContent: remoteContent,
            savedContent: remoteContent,
            updatedAt: activeFile.value.updatedAt ?? null
          };
        }
      } else {
        draftContent.value = '';
        savedContent.value = '';
        lastSavedAt.value = null;
      }

      cursorLine.value = 1;
      cursorCol.value = 1;
      syncingFromWatch = false;
    },
    { immediate: true }
  );

  watch(draftContent, (nextVal) => {
    if (syncingFromWatch) return;
    const path = activeFile.value?.path;
    if (path) {
      draftsByPath[path] = {
        draftContent: nextVal,
        savedContent: savedContent.value,
        updatedAt: lastSavedAt.value
      };
    }

    clearTimeout(autoSaveTimer);
    if (autoSaveEnabled.value && isDirty.value) {
      autoSaveTimer = setTimeout(() => {
        saveNow({ silent: true });
      }, 1100);
    }
  });

  async function saveTab(targetPath, { silent = false } = {}) {
    if (!targetPath || saving.value) return false;
    const isActive = activeFile.value?.path === targetPath;
    const entry = draftsByPath[targetPath];
    const contentToSave = isActive ? draftContent.value : entry?.draftContent;
    const baseline = isActive ? savedContent.value : entry?.savedContent;

    if (contentToSave === undefined || contentToSave === baseline) return true;

    clearTimeout(autoSaveTimer);
    saving.value = true;

    try {
      const result = await workspaceApi.saveFile(targetPath, contentToSave);
      draftsByPath[targetPath] = {
        draftContent: contentToSave,
        savedContent: contentToSave,
        updatedAt: result.updatedAt
      };
      if (activeFile.value?.path === targetPath) {
        savedContent.value = contentToSave;
        lastSavedAt.value = result.updatedAt;
        activeFile.value = {
          ...activeFile.value,
          content: contentToSave,
          size: result.size,
          updatedAt: result.updatedAt
        };
      }
      if (!silent) {
        notify(`Saved ${result.name}`, 'success');
      }
      onSaved?.(result);
      return true;
    } catch (err) {
      notify(err.message || 'Failed to save document', 'error');
      return false;
    } finally {
      saving.value = false;
    }
  }

  async function saveNow({ silent = false } = {}) {
    if (!activeFile.value) return false;
    return saveTab(activeFile.value.path, { silent });
  }

  function clearTabDraft(filePath) {
    if (filePath && draftsByPath[filePath]) {
      delete draftsByPath[filePath];
    }
  }

  function renameTabDrafts(oldPath, newPath) {
    const prefix = `${oldPath}/`;
    const updates = [];
    for (const [key, val] of Object.entries(draftsByPath)) {
      if (key === oldPath) {
        updates.push([key, newPath, val]);
      } else if (key.startsWith(prefix)) {
        updates.push([key, `${newPath}${key.slice(oldPath.length)}`, val]);
      }
    }
    for (const [oldKey, newKey, val] of updates) {
      delete draftsByPath[oldKey];
      draftsByPath[newKey] = val;
    }
  }

  function updateCursor(line, col) {
    cursorLine.value = line;
    cursorCol.value = col;
  }

  return {
    draftContent,
    savedContent,
    saving,
    isDirty,
    dirtyPaths,
    autoSaveEnabled,
    lastSavedAt,
    stats,
    cursorLine,
    cursorCol,
    saveNow,
    saveTab,
    clearTabDraft,
    renameTabDrafts,
    updateCursor
  };
}
