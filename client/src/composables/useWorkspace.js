import { ref } from 'vue';
import { workspaceApi } from '../services/api.js';

const TABS_STORAGE_KEY = 'vellum_open_tabs';
const ACTIVE_TAB_STORAGE_KEY = 'vellum_active_tab';

function loadStoredTabs() {
  try {
    const raw = localStorage.getItem(TABS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((p) => typeof p === 'string' && p.trim()) : [];
  } catch {
    return [];
  }
}

function loadStoredActiveTab() {
  try {
    return localStorage.getItem(ACTIVE_TAB_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function persistTabs(tabs, activePath) {
  try {
    localStorage.setItem(TABS_STORAGE_KEY, JSON.stringify(tabs));
    if (activePath) localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, activePath);
    else localStorage.removeItem(ACTIVE_TAB_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function useWorkspace(notify, { onMutated, onPathsRenamed, onPathsClosed } = {}) {
  const workspaceName = ref('Browser Local');
  const tree = ref([]);
  const loadingTree = ref(false);
  const loadingFile = ref(false);

  const activeFile = ref(null); // { path, name, content, size, updatedAt }
  const openTabs = ref([]); // ordered array of file paths
  const expandedFolders = ref(new Set(['guides']));

  function findFirstFile(nodes) {
    for (const node of nodes) {
      if (node.type === 'file') return node;
    }
    for (const node of nodes) {
      if (node.type === 'folder' && node.children?.length) {
        const found = findFirstFile(node.children);
        if (found) return found;
      }
    }
    return null;
  }

  function findByPath(nodes, targetPath) {
    for (const node of nodes) {
      if (node.path === targetPath) return node;
      if (node.children?.length) {
        const found = findByPath(node.children, targetPath);
        if (found) return found;
      }
    }
    return null;
  }

  function addTab(filePath) {
    if (!filePath) return;
    if (!openTabs.value.includes(filePath)) {
      openTabs.value = [...openTabs.value, filePath];
    }
    persistTabs(openTabs.value, activeFile.value?.path || filePath);
  }

  async function refreshTree({ openFirstIfEmpty = false, restoreSavedTabs = false } = {}) {
    loadingTree.value = true;
    try {
      const data = await workspaceApi.getTree();
      workspaceName.value = data.workspaceName || 'Browser Local';
      tree.value = data.entries || [];

      if (restoreSavedTabs && openTabs.value.length === 0) {
        const stored = loadStoredTabs().filter((p) => {
          const found = findByPath(tree.value, p);
          return found && found.type === 'file';
        });
        if (stored.length > 0) {
          openTabs.value = stored;
          const storedActive = loadStoredActiveTab();
          const target = stored.includes(storedActive) ? storedActive : stored[0];
          await openFile(target);
          return;
        }
      }

      // Prune any open tabs that no longer exist in tree
      const existingTabs = openTabs.value.filter((p) => {
        const found = findByPath(tree.value, p);
        return found && found.type === 'file';
      });
      if (existingTabs.length !== openTabs.value.length) {
        openTabs.value = existingTabs;
        persistTabs(openTabs.value, activeFile.value?.path || '');
      }

      if (openFirstIfEmpty && !activeFile.value) {
        const welcome = findByPath(tree.value, 'Welcome.md') || findFirstFile(tree.value);
        if (welcome) {
          await openFile(welcome.path);
        }
      }
    } catch (err) {
      notify(err.message || 'Failed to load workspace tree', 'error');
    } finally {
      loadingTree.value = false;
    }
  }

  async function openFile(filePath) {
    loadingFile.value = true;
    try {
      const doc = await workspaceApi.readFile(filePath);
      activeFile.value = doc;
      addTab(doc.path);

      // Expand ancestor folders automatically
      const parts = filePath.split('/');
      if (parts.length > 1) {
        const next = new Set(expandedFolders.value);
        let acc = '';
        for (let i = 0; i < parts.length - 1; i++) {
          acc = acc ? `${acc}/${parts[i]}` : parts[i];
          next.add(acc);
        }
        expandedFolders.value = next;
      }
      persistTabs(openTabs.value, doc.path);
      return doc;
    } catch (err) {
      notify(err.message || 'Could not open document', 'error');
      return null;
    } finally {
      loadingFile.value = false;
    }
  }

  async function closeTab(filePath) {
    const idx = openTabs.value.indexOf(filePath);
    if (idx === -1) return;

    const nextTabs = openTabs.value.filter((p) => p !== filePath);
    openTabs.value = nextTabs;
    onPathsClosed?.([filePath]);

    if (activeFile.value?.path === filePath) {
      if (nextTabs.length > 0) {
        const nextIdx = Math.min(idx, nextTabs.length - 1);
        await openFile(nextTabs[nextIdx]);
      } else {
        activeFile.value = null;
        persistTabs([], '');
      }
    } else {
      persistTabs(nextTabs, activeFile.value?.path || '');
    }
  }

  async function closeOtherTabs(keepPath) {
    const closed = openTabs.value.filter((p) => p !== keepPath);
    openTabs.value = openTabs.value.includes(keepPath) ? [keepPath] : [];
    if (closed.length) onPathsClosed?.(closed);
    if (activeFile.value?.path !== keepPath && keepPath) {
      await openFile(keepPath);
    } else {
      persistTabs(openTabs.value, activeFile.value?.path || '');
    }
  }

  function closeAllTabs() {
    const closed = [...openTabs.value];
    openTabs.value = [];
    activeFile.value = null;
    if (closed.length) onPathsClosed?.(closed);
    persistTabs([], '');
  }

  function toggleFolder(folderPath) {
    const next = new Set(expandedFolders.value);
    if (next.has(folderPath)) next.delete(folderPath);
    else next.add(folderPath);
    expandedFolders.value = next;
  }

  async function createFile(rawPath, content = '') {
    let targetPath = rawPath.trim();
    if (targetPath && !/\.(md|markdown)$/i.test(targetPath)) {
      targetPath += '.md';
    }
    const created = await workspaceApi.createFile(targetPath, content);
    await refreshTree();
    activeFile.value = created;
    addTab(created.path);
    notify(`Created ${created.name}`, 'success');
    onMutated?.();
    return created;
  }

  async function createFolder(folderPath) {
    const created = await workspaceApi.createFolder(folderPath.trim());
    const next = new Set(expandedFolders.value);
    next.add(created.path);
    expandedFolders.value = next;
    await refreshTree();
    notify(`Created folder ${created.name}`, 'success');
    onMutated?.();
    return created;
  }

  async function renameEntry(oldPath, newPath) {
    const renamed = await workspaceApi.renameEntry(oldPath, newPath.trim());
    const prefix = `${renamed.oldPath}/`;

    // Update open tabs paths in place
    openTabs.value = openTabs.value.map((p) => {
      if (p === renamed.oldPath) return renamed.newPath;
      if (p.startsWith(prefix)) return `${renamed.newPath}${p.slice(renamed.oldPath.length)}`;
      return p;
    });
    onPathsRenamed?.(renamed.oldPath, renamed.newPath);

    await refreshTree();
    if (activeFile.value) {
      if (activeFile.value.path === renamed.oldPath) {
        await openFile(renamed.newPath);
      } else if (activeFile.value.path.startsWith(prefix)) {
        const updatedPath = renamed.newPath + activeFile.value.path.slice(renamed.oldPath.length);
        await openFile(updatedPath);
      }
    }
    persistTabs(openTabs.value, activeFile.value?.path || '');
    notify(`Renamed to ${renamed.name}`, 'success');
    onMutated?.();
    return renamed;
  }

  async function deleteEntry(targetPath) {
    await workspaceApi.deleteEntry(targetPath);
    const prefix = `${targetPath}/`;

    const removedTabs = openTabs.value.filter((p) => p === targetPath || p.startsWith(prefix));
    const activeIdx = activeFile.value ? openTabs.value.indexOf(activeFile.value.path) : -1;
    const wasActive =
      activeFile.value &&
      (activeFile.value.path === targetPath || activeFile.value.path.startsWith(prefix));

    openTabs.value = openTabs.value.filter((p) => p !== targetPath && !p.startsWith(prefix));
    if (removedTabs.length) onPathsClosed?.(removedTabs);

    if (wasActive) {
      activeFile.value = null;
    }

    await refreshTree();

    if (wasActive && openTabs.value.length > 0) {
      const nextIdx = Math.min(Math.max(0, activeIdx), openTabs.value.length - 1);
      await openFile(openTabs.value[nextIdx]);
    } else {
      persistTabs(openTabs.value, activeFile.value?.path || '');
    }

    notify(`Deleted ${targetPath}`, 'success');
    onMutated?.();
  }

  async function importMarkdownFile(file, targetFolder = '', { silent = false } = {}) {
    if (!file) return null;
    if (!/\.(md|markdown)$/i.test(file.name)) {
      notify(`"${file.name}" skipped — only .md or .markdown files are supported.`, 'error');
      return null;
    }
    if (file.size > 2 * 1024 * 1024) {
      notify(`"${file.name}" exceeds the 2 MB maximum size limit.`, 'error');
      return null;
    }

    const text = await file.text();
    if (text.includes('\0')) {
      notify(`"${file.name}" rejected — binary files are not allowed.`, 'error');
      return null;
    }

    // Sanitize filename to match strict server/storage allowlist
    let safeName = file.name.replace(/[^a-zA-Z0-9 _.-]/g, '-').replace(/^[.-]+/, '');
    if (!/^[a-zA-Z0-9]/.test(safeName)) safeName = `doc-${safeName}`;
    if (!/\.(md|markdown)$/i.test(safeName)) safeName += '.md';

    const folderPrefix = targetFolder ? `${targetFolder.replace(/^\/+|\/+$/g, '')}/` : '';

    // Handle filename collision gracefully by appending a counter
    let candidate = `${folderPrefix}${safeName}`;
    const base = safeName.replace(/\.(md|markdown)$/i, '');
    const ext = safeName.match(/\.(md|markdown)$/i)?.[0] || '.md';
    let attempt = 1;

    while (attempt <= 20) {
      try {
        const created = await workspaceApi.createFile(candidate, text);
        if (targetFolder) {
          const next = new Set(expandedFolders.value);
          next.add(targetFolder.replace(/^\/+|\/+$/g, ''));
          expandedFolders.value = next;
        }
        await refreshTree();
        activeFile.value = created;
        addTab(created.path);
        if (!silent) {
          notify(`Uploaded ${created.path}`, 'success');
        }
        onMutated?.();
        return created;
      } catch (err) {
        if (err.code === 'ALREADY_EXISTS') {
          attempt++;
          candidate = `${folderPrefix}${base}-${attempt}${ext}`;
        } else {
          notify(err.message || 'Upload failed', 'error');
          return null;
        }
      }
    }
    notify('Could not find an available filename for upload.', 'error');
    return null;
  }

  async function importMarkdownFiles(files, targetFolder = '') {
    const list = Array.from(files || []);
    if (!list.length) return [];
    const uploaded = [];
    const isBatch = list.length > 1;
    for (const file of list) {
      const created = await importMarkdownFile(file, targetFolder, { silent: isBatch });
      if (created) uploaded.push(created);
    }
    if (isBatch && uploaded.length > 0) {
      notify(
        `Uploaded ${uploaded.length} file${uploaded.length > 1 ? 's' : ''}${targetFolder ? ` to ${targetFolder}` : ''}`,
        'success'
      );
    }
    return uploaded;
  }

  return {
    workspaceName,
    tree,
    loadingTree,
    loadingFile,
    activeFile,
    openTabs,
    expandedFolders,
    refreshTree,
    openFile,
    closeTab,
    closeOtherTabs,
    closeAllTabs,
    toggleFolder,
    createFile,
    createFolder,
    renameEntry,
    deleteEntry,
    importMarkdownFile,
    importMarkdownFiles
  };
}
