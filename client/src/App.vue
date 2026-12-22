<template>
  <div
    class="app-root"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <TopBar
      :active-path="workspace.activeFile.value?.path || ''"
      :mode="viewMode"
      :is-dirty="editor.isDirty.value"
      :saving="editor.saving.value"
      :auto-save="editor.autoSaveEnabled.value"
      :sidebar-open="sidebarOpen"
      :toc-open="tocOpen"
      :drive-connected="driveSync.connected.value"
      :drive-syncing="driveSync.syncing.value"
      :github-connected="githubSync.connected.value"
      :github-syncing="githubSync.syncing.value"
      :local-repo-available="localRepoSync.isLocal"
      :local-repo-connected="localRepoSync.connected.value"
      :local-repo-syncing="localRepoSync.syncing.value"
      :app-update-available="appUpdater.hasUpdate.value"
      @update:mode="viewMode = $event"
      @toggle-sidebar="sidebarOpen = !sidebarOpen"
      @toggle-toc="tocOpen = !tocOpen"
      @toggle-autosave="toggleAutoSave"
      @open-search="searchOpen = true"
      @open-github-sync="githubModalOpen = true"
      @open-local-sync="localSyncModalOpen = true"
      @open-drive-sync="driveModalOpen = true"
      @open-updates="updateModalOpen = true"
      @open-reset="resetModalOpen = true"
      @save="editor.saveNow()"
      @import-file="triggerFilePicker('')"
      @export-md="handleExportMarkdown"
      @export-html="handleExportHtml"
      @print-doc="handlePrint"
    />

    <main class="workspace-shell">
      <FileTreeSidebar
        :collapsed="!sidebarOpen"
        :workspace-name="workspace.workspaceName.value"
        :tree="workspace.tree.value"
        :loading="workspace.loadingTree.value"
        :active-path="workspace.activeFile.value?.path || ''"
        :expanded-folders="workspace.expandedFolders.value"
        @select-file="handleSelectFile"
        @toggle-folder="workspace.toggleFolder"
        @new-file="openNewFileDialog"
        @new-folder="openNewFolderDialog"
        @upload-file="triggerFilePicker"
        @rename="openRenameDialog"
        @delete="openDeleteDialog"
        @refresh="workspace.refreshTree()"
        @toggle-collapse="sidebarOpen = !sidebarOpen"
      />

      <section class="main-stage glass-sheet">
        <EditorTabs
          :tabs="workspace.openTabs.value"
          :active-path="workspace.activeFile.value?.path || ''"
          :dirty-paths="editor.dirtyPaths.value"
          @select-tab="handleSelectFile"
          @close-tab="handleCloseTab"
          @close-all="handleCloseAllTabs"
          @new-file="openNewFileDialog('')"
        />

        <div
          ref="splitContainerRef"
          class="stage-panes"
          :class="`mode-${viewMode}`"
        >
          <MarkdownEditor
            v-show="viewMode === 'split' || viewMode === 'write'"
            ref="editorRef"
            v-model="editor.draftContent.value"
            :disabled="!workspace.activeFile.value"
            :style="viewMode === 'split' ? { flexBasis: `${splitPercent}%` } : {}"
            @cursor-change="({ line, col }) => editor.updateCursor(line, col)"
          />

          <div
            v-if="viewMode === 'split'"
            class="split-resizer no-print"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize editor and preview panes"
            @mousedown="startSplitResize"
          >
            <span class="split-handle"></span>
          </div>

          <MarkdownPreview
            v-show="viewMode === 'split' || viewMode === 'read'"
            ref="previewRef"
            :sanitized-html="rendered.html"
            :has-document="Boolean(workspace.activeFile.value)"
            :centered="viewMode === 'read'"
            :style="viewMode === 'split' ? { flexBasis: `${100 - splitPercent}%` } : {}"
            @active-heading="activeHeadingId = $event"
            @copied="notify('Code copied to clipboard', 'success')"
            @expand-mermaid="openMermaidZoom"
            @open-wikilink="handleOpenWikilink"
          />
        </div>

        <footer class="status-footer no-print">
          <div class="status-left">
            <span>{{ editor.stats.value.words.toLocaleString() }} words</span>
            <span class="status-dot">·</span>
            <span>{{ editor.stats.value.chars.toLocaleString() }} chars</span>
            <span class="status-dot">·</span>
            <span>{{ readingTimeLabel }}</span>
          </div>
          <div class="status-right">
            <span v-if="viewMode !== 'read'">Ln {{ editor.cursorLine.value }}, Col {{ editor.cursorCol.value }}</span>
            <span v-if="viewMode !== 'read' && formattedUpdated" class="status-dot">·</span>
            <span v-if="formattedUpdated">Updated {{ formattedUpdated }}</span>
          </div>
        </footer>
      </section>

      <TocSidebar
        v-if="tocOpen && viewMode !== 'write'"
        :items="rendered.toc"
        :active-id="activeHeadingId"
        @jump="handleJumpHeading"
      />
    </main>

    <input
      ref="fileInputRef"
      type="file"
      multiple
      accept=".md,.markdown,text/markdown,text/plain"
      class="sr-only"
      @change="onFileInputChange"
    />

    <SearchModal
      :open="searchOpen"
      :toc="rendered.toc"
      @close="searchOpen = false"
      @open-file="handleSelectFile"
      @jump-heading="handleJumpHeading"
    />

    <DialogModal
      :open="dialog.open"
      :mode="dialog.mode"
      :eyebrow="dialog.eyebrow"
      :icon="dialog.icon"
      :title="dialog.title"
      :description="dialog.description"
      :initial-value="dialog.initialValue"
      :placeholder="dialog.placeholder"
      :confirm-label="dialog.confirmLabel"
      :danger="dialog.danger"
      :busy="dialog.busy"
      :error-message="dialog.errorMessage"
      @cancel="closeDialog"
      @confirm="confirmDialog"
    />

    <GitHubRepoSyncModal
      :open="githubModalOpen"
      :connected="githubSync.connected.value"
      :config="githubSync.config.value"
      :token="githubSync.token.value"
      :remember-token="githubSync.rememberToken.value"
      :repo-label="githubSync.repoLabel.value"
      :syncing="githubSync.syncing.value"
      :progress="githubSync.progress.value"
      :last-synced-at="githubSync.lastSyncedAt.value"
      :last-summary="githubSync.lastSummary.value"
      :error-message="githubSync.lastError.value"
      @close="githubModalOpen = false"
      @connect="githubSync.connectAndPull"
      @pull-now="(force) => githubSync.pullNow({ force })"
      @toggle-clean-sync="githubSync.updateCleanSync"
      @disconnect="githubSync.disconnect"
    />

    <ResetWorkspaceModal
      :open="resetModalOpen"
      :busy="resetBusy"
      @cancel="resetModalOpen = false"
      @confirm="handleResetWorkspace"
    />

    <LocalRepoSyncModal
      v-if="localRepoSync.isLocal"
      :open="localSyncModalOpen"
      :has-picker="localRepoSync.hasPicker"
      :adapter="localRepoSync.adapter.value"
      :connected="localRepoSync.connected.value"
      :saved-folder-name="localRepoSync.savedFolderName.value"
      :active-bridge-path="localRepoSync.activeBridgePath.value"
      :dev-bridge="localRepoSync.devBridge.value"
      :browse-fn="localRepoSync.browseFolder"
      :syncing="localRepoSync.syncing.value"
      :git-pulling="localRepoSync.gitPulling.value"
      :git-info="localRepoSync.gitInfo.value"
      :last-synced-at="localRepoSync.lastSyncedAt.value"
      :last-summary="localRepoSync.lastSummary.value"
      :error-message="localRepoSync.lastError.value"
      :auto-refresh-on-focus="localRepoSync.autoRefreshOnFocus.value"
      @close="localSyncModalOpen = false"
      @select-bridge-dir="localRepoSync.selectBridgeFolderAndPull"
      @select-folder="localRepoSync.selectFolderAndPull"
      @reconnect-folder="localRepoSync.reconnectSavedFolder"
      @unlink-folder="localRepoSync.disconnectFolder"
      @git-pull-sync="localRepoSync.gitPullAndSync"
      @pull-now="(force) => localRepoSync.pullNow({ force })"
      @toggle-autorefresh="localRepoSync.toggleAutoRefresh"
    />

    <DriveSyncModal
      :open="driveModalOpen"
      :connected="driveSync.connected.value"
      :syncing="driveSync.syncing.value"
      :user="driveSync.user.value"
      :last-synced-at="driveSync.lastSyncedAt.value"
      :error-message="driveSync.lastError.value"
      :client-id="driveSync.clientId.value"
      :env-configured="driveSync.envConfigured"
      :auto-sync="driveSync.autoSync.value"
      @close="driveModalOpen = false"
      @save-client-id="driveSync.updateClientId"
      @connect="driveSync.connectAndSync"
      @sync-now="driveSync.syncNow()"
      @disconnect="driveSync.disconnect"
      @toggle-autosync="driveSync.toggleAutoSync"
    />

    <AppUpdateModal
      :open="updateModalOpen"
      :checking="appUpdater.checking.value"
      :updating="appUpdater.updating.value"
      :status="appUpdater.status.value"
      :error-message="appUpdater.lastError.value"
      :updated-result="appUpdater.updatedResult.value"
      @close="updateModalOpen = false"
      @check="appUpdater.checkForUpdates()"
      @apply="appUpdater.applyUpdate()"
      @reload="appUpdater.reloadApp()"
    />

    <MermaidZoomModal
      :open="mermaidZoom.open"
      :code="mermaidZoom.code"
      @close="mermaidZoom.open = false"
    />

    <DropZoneOverlay :active="dragActive" />
    <ToastContainer :toasts="toasts" />
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue';
import TopBar from './components/TopBar.vue';
import FileTreeSidebar from './components/FileTreeSidebar.vue';
import EditorTabs from './components/EditorTabs.vue';
import MarkdownEditor from './components/MarkdownEditor.vue';
import MarkdownPreview from './components/MarkdownPreview.vue';
import TocSidebar from './components/TocSidebar.vue';
import SearchModal from './components/SearchModal.vue';
import DialogModal from './components/DialogModal.vue';
import DriveSyncModal from './components/DriveSyncModal.vue';
import GitHubRepoSyncModal from './components/GitHubRepoSyncModal.vue';
import ResetWorkspaceModal from './components/ResetWorkspaceModal.vue';
import LocalRepoSyncModal from './components/LocalRepoSyncModal.vue';
import AppUpdateModal from './components/AppUpdateModal.vue';
import MermaidZoomModal from './components/MermaidZoomModal.vue';
import DropZoneOverlay from './components/DropZoneOverlay.vue';
import ToastContainer from './components/ToastContainer.vue';
import { useWorkspace } from './composables/useWorkspace.js';
import { useEditor } from './composables/useEditor.js';
import { useDriveSync } from './composables/useDriveSync.js';
import { useGitHubRepoSync } from './composables/useGitHubRepoSync.js';
import { useLocalRepoSync } from './composables/useLocalRepoSync.js';
import { useAppUpdater } from './composables/useAppUpdater.js';
import { browserStorage } from './services/browserStorage.js';
import { renderMarkdown } from './services/markdown.js';
import { exportDocumentAsHtml, exportDocumentAsMarkdown } from './services/exporter.js';

const viewMode = ref('split');
const sidebarOpen = ref(true);
const tocOpen = ref(true);
const searchOpen = ref(false);
const githubModalOpen = ref(false);
const resetModalOpen = ref(false);
const resetBusy = ref(false);
const driveModalOpen = ref(false);
const localSyncModalOpen = ref(false);
const updateModalOpen = ref(false);
const mermaidZoom = reactive({
  open: false,
  code: ''
});
const activeHeadingId = ref('');
const splitPercent = ref(48);

const splitContainerRef = ref(null);
const previewRef = ref(null);
const editorRef = ref(null);
const fileInputRef = ref(null);

// Toasts
const toasts = ref([]);
let toastCounter = 0;

function notify(message, type = 'info') {
  const id = ++toastCounter;
  toasts.value.push({ id, message, type });
  setTimeout(() => {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }, 3000);
}

let driveSync;
let localRepoSync;
let editor;

function triggerDriveAutoSync() {
  driveSync?.scheduleAutoSync();
}

const workspace = useWorkspace(notify, {
  onMutated: triggerDriveAutoSync,
  onPathsRenamed: (oldPath, newPath) => editor?.renameTabDrafts(oldPath, newPath),
  onPathsClosed: (paths) => {
    for (const p of paths) editor?.clearTabDraft(p);
  }
});
editor = useEditor(workspace.activeFile, notify, {
  onSaved: triggerDriveAutoSync
});

function hasPathInTree(nodes, targetPath) {
  for (const node of nodes || []) {
    if (node.path === targetPath) return true;
    if (node.children?.length && hasPathInTree(node.children, targetPath)) return true;
  }
  return false;
}

async function reloadAfterExternalSync() {
  const activePath = workspace.activeFile.value?.path;
  await workspace.refreshTree({ openFirstIfEmpty: !activePath });
  if (activePath && !editor.isDirty.value) {
    if (hasPathInTree(workspace.tree.value, activePath)) {
      await workspace.openFile(activePath);
    } else {
      workspace.activeFile.value = null;
      await workspace.refreshTree({ openFirstIfEmpty: true });
    }
  }
}

driveSync = useDriveSync({
  notify,
  onWorkspaceSynced: reloadAfterExternalSync
});

const githubSync = useGitHubRepoSync({
  notify,
  onWorkspaceSynced: reloadAfterExternalSync
});

localRepoSync = useLocalRepoSync({
  notify,
  onWorkspaceSynced: reloadAfterExternalSync
});

const appUpdater = useAppUpdater({ notify });

async function handleResetWorkspace({ includeStarter = false } = {}) {
  if (resetBusy.value) return;
  resetBusy.value = true;
  try {
    workspace.closeAllTabs();
    await browserStorage.resetWorkspace({ includeStarter });
    githubSync.disconnect({ clearStorage: true });
    await localRepoSync.disconnectFolder({ silent: true });
    await workspace.refreshTree({ openFirstIfEmpty: includeStarter });
    resetModalOpen.value = false;
    notify(
      includeStarter ? 'Workspace reset with starter guides' : 'Workspace reset — starting fresh',
      'success'
    );
  } catch (err) {
    notify(err?.message || 'Failed to reset workspace', 'error');
  } finally {
    resetBusy.value = false;
  }
}

const rendered = computed(() => renderMarkdown(editor.draftContent.value));

const readingTimeLabel = computed(() => {
  const m = editor.stats.value.minutes;
  return m <= 0 ? '0 min read' : `~${m} min read`;
});

const formattedUpdated = computed(() => {
  if (!editor.lastSavedAt.value) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      month: 'short',
      day: 'numeric'
    }).format(new Date(editor.lastSavedAt.value));
  } catch {
    return '';
  }
});

async function handleSelectFile(filePath) {
  if (workspace.activeFile.value?.path === filePath) return;
  if (editor.autoSaveEnabled.value && editor.isDirty.value) {
    await editor.saveNow({ silent: true });
  }
  await workspace.openFile(filePath);
}

async function handleCloseTab(filePath) {
  if (editor.dirtyPaths.value.has(filePath)) {
    if (editor.autoSaveEnabled.value) {
      await editor.saveTab(filePath, { silent: true });
      await workspace.closeTab(filePath);
      return;
    }
    const name = filePath.split('/').pop() || filePath;
    Object.assign(dialog, {
      open: true,
      action: 'close-dirty-tab',
      mode: 'confirm',
      eyebrow: 'Unsaved Changes',
      icon: 'danger',
      title: `Close "${name}" without saving?`,
      description: 'Auto-save is currently paused and this tab has unsaved edits. Closing it will discard those changes.',
      initialValue: '',
      placeholder: '',
      confirmLabel: 'Discard & Close',
      danger: true,
      busy: false,
      errorMessage: '',
      payload: filePath
    });
    return;
  }
  await workspace.closeTab(filePath);
}

async function handleCloseAllTabs() {
  const dirtyList = workspace.openTabs.value.filter((p) => editor.dirtyPaths.value.has(p));
  if (dirtyList.length > 0) {
    if (editor.autoSaveEnabled.value) {
      for (const p of dirtyList) {
        await editor.saveTab(p, { silent: true });
      }
      workspace.closeAllTabs();
      return;
    }
    Object.assign(dialog, {
      open: true,
      action: 'close-all-dirty-tabs',
      mode: 'confirm',
      eyebrow: 'Unsaved Changes',
      icon: 'danger',
      title: `Close all ${workspace.openTabs.value.length} tabs?`,
      description: `${dirtyList.length} open tab(s) have unsaved changes while auto-save is paused. Closing all tabs will discard unsaved edits.`,
      initialValue: '',
      placeholder: '',
      confirmLabel: 'Discard All & Close',
      danger: true,
      busy: false,
      errorMessage: '',
      payload: null
    });
    return;
  }
  workspace.closeAllTabs();
}

function openMermaidZoom(code) {
  mermaidZoom.code = code;
  mermaidZoom.open = true;
}

function collectAllFilePaths(nodes, out = []) {
  for (const node of nodes || []) {
    if (node.type === 'file') out.push(node.path);
    else if (node.children?.length) collectAllFilePaths(node.children, out);
  }
  return out;
}

async function handleOpenWikilink(rawTarget) {
  const [notePart, headingPart] = String(rawTarget || '').split('#');
  const trimmedNote = (notePart || '').trim();

  if (!trimmedNote && headingPart) {
    const slug = headingPart
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
    handleJumpHeading(slug);
    return;
  }

  const allPaths = collectAllFilePaths(workspace.tree.value);
  const cleanedNote = trimmedNote.replace(/\\/g, '/').replace(/^(?:\.\/|\/)+/, '');
  const needle = cleanedNote.toLowerCase().replace(/\.(md|markdown)$/i, '');
  const needleBase = (needle.split('/').pop() || needle).toLowerCase();

  const match =
    allPaths.find((p) => p.toLowerCase() === cleanedNote.toLowerCase()) ||
    allPaths.find((p) => p.toLowerCase().replace(/\.(md|markdown)$/i, '') === needle) ||
    allPaths.find((p) => p.toLowerCase().replace(/\.(md|markdown)$/i, '').endsWith(`/${needle}`)) ||
    allPaths.find((p) => {
      const base = (p.split('/').pop() || '').toLowerCase().replace(/\.(md|markdown)$/i, '');
      return base === needle || base === needleBase;
    });

  if (match) {
    await handleSelectFile(match);
    if (headingPart) {
      const slug = headingPart
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-');
      setTimeout(() => handleJumpHeading(slug), 120);
    }
  } else {
    notify(`Note "${trimmedNote}" not found in workspace`, 'info');
  }
}

function handleJumpHeading(id) {
  if (viewMode.value === 'write') {
    viewMode.value = 'split';
  }
  setTimeout(() => previewRef.value?.scrollToHeading(id), 30);
}

function toggleAutoSave() {
  editor.autoSaveEnabled.value = !editor.autoSaveEnabled.value;
  notify(
    editor.autoSaveEnabled.value ? 'Auto-save enabled' : 'Auto-save paused',
    'info'
  );
}

function handleExportMarkdown() {
  if (!workspace.activeFile.value) return;
  exportDocumentAsMarkdown(workspace.activeFile.value.name, editor.draftContent.value);
  notify(`Downloaded ${workspace.activeFile.value.name}`, 'success');
}

function handleExportHtml() {
  if (!workspace.activeFile.value) return;
  exportDocumentAsHtml(workspace.activeFile.value.name, editor.draftContent.value);
  notify('Exported standalone HTML', 'success');
}

function handlePrint() {
  if (!workspace.activeFile.value) return;
  if (viewMode.value === 'write') {
    viewMode.value = 'read';
    setTimeout(() => window.print(), 80);
  } else {
    window.print();
  }
}

// File picker upload
const uploadTargetFolder = ref('');

function triggerFilePicker(folderPath = '') {
  uploadTargetFolder.value = typeof folderPath === 'string' ? folderPath : '';
  fileInputRef.value?.click();
}

async function onFileInputChange(event) {
  const files = Array.from(event.target.files || []);
  const targetFolder = uploadTargetFolder.value;
  uploadTargetFolder.value = '';
  event.target.value = '';
  if (files.length) {
    await workspace.importMarkdownFiles(files, targetFolder);
  }
}

// Drag & Drop upload
const dragActive = ref(false);
let dragDepth = 0;

function onDragEnter(event) {
  if (!event.dataTransfer?.types?.includes('Files')) return;
  dragDepth++;
  dragActive.value = true;
}

function onDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dragActive.value = false;
}

async function onDrop(event) {
  dragDepth = 0;
  dragActive.value = false;
  const files = Array.from(event.dataTransfer?.files || []);
  if (files.length) {
    await workspace.importMarkdownFiles(files);
  }
}

// Dialog management (New File, New Folder, Rename, Delete)
const dialog = reactive({
  open: false,
  action: null,
  mode: 'input',
  eyebrow: '',
  icon: 'file',
  title: '',
  description: '',
  initialValue: '',
  placeholder: '',
  confirmLabel: 'Confirm',
  danger: false,
  busy: false,
  errorMessage: '',
  payload: null
});

function closeDialog() {
  dialog.open = false;
  dialog.busy = false;
  dialog.errorMessage = '';
}

function openNewFileDialog(folderPrefix = '') {
  const prefix = folderPrefix ? `${folderPrefix}/` : '';
  Object.assign(dialog, {
    open: true,
    action: 'new-file',
    mode: 'input',
    eyebrow: 'Create Document',
    icon: 'file',
    title: 'New Markdown Document',
    description: 'Enter a filename inside the workspace (e.g. notes/architecture.md).',
    initialValue: `${prefix}Untitled.md`,
    placeholder: 'folder/document-name.md',
    confirmLabel: 'Create file',
    danger: false,
    busy: false,
    errorMessage: '',
    payload: null
  });
}

function openNewFolderDialog() {
  Object.assign(dialog, {
    open: true,
    action: 'new-folder',
    mode: 'input',
    eyebrow: 'Organize Workspace',
    icon: 'folder',
    title: 'New Folder',
    description: 'Organize Markdown documents inside a workspace subfolder.',
    initialValue: '',
    placeholder: 'e.g. specs or guides/drafts',
    confirmLabel: 'Create folder',
    danger: false,
    busy: false,
    errorMessage: '',
    payload: null
  });
}

function openRenameDialog(node) {
  Object.assign(dialog, {
    open: true,
    action: 'rename',
    mode: 'input',
    eyebrow: 'Rename Entry',
    icon: 'rename',
    title: `Rename ${node.type === 'folder' ? 'Folder' : 'Document'}`,
    description: 'Specify the updated path within the workspace.',
    initialValue: node.path,
    placeholder: node.path,
    confirmLabel: 'Rename',
    danger: false,
    busy: false,
    errorMessage: '',
    payload: node
  });
}

function openDeleteDialog(node) {
  Object.assign(dialog, {
    open: true,
    action: 'delete',
    mode: 'confirm',
    eyebrow: 'Confirm Deletion',
    icon: 'danger',
    title: `Delete ${node.name}?`,
    description:
      node.type === 'folder'
        ? `This permanently deletes the folder "${node.path}" and all documents inside it from browser storage.`
        : `This permanently deletes "${node.path}" from your browser workspace.`,
    initialValue: '',
    placeholder: '',
    confirmLabel: 'Delete',
    danger: true,
    busy: false,
    errorMessage: '',
    payload: node
  });
}

async function confirmDialog(value) {
  dialog.busy = true;
  dialog.errorMessage = '';
  try {
    if (dialog.action === 'new-file') {
      const title = value.trim().split('/').pop().replace(/\.(md|markdown)$/i, '') || 'Untitled';
      await workspace.createFile(value, `# ${title}\n\n`);
    } else if (dialog.action === 'new-folder') {
      await workspace.createFolder(value);
    } else if (dialog.action === 'rename') {
      await workspace.renameEntry(dialog.payload.path, value);
    } else if (dialog.action === 'delete') {
      await workspace.deleteEntry(dialog.payload.path);
    } else if (dialog.action === 'close-dirty-tab') {
      await workspace.closeTab(dialog.payload);
    } else if (dialog.action === 'close-all-dirty-tabs') {
      workspace.closeAllTabs();
    }
    closeDialog();
  } catch (err) {
    dialog.errorMessage = err.message || 'Operation failed.';
    dialog.busy = false;
  }
}

// Split resizer
function startSplitResize(event) {
  event.preventDefault();
  const container = splitContainerRef.value;
  if (!container) return;

  const rect = container.getBoundingClientRect();
  function onMove(moveEvent) {
    const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
    splitPercent.value = Math.min(72, Math.max(28, pct));
  }
  function onUp() {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  }
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
}

// Global keyboard shortcuts
function onGlobalKeydown(event) {
  if (event.altKey && !event.metaKey && !event.ctrlKey && event.key.toLowerCase() === 'w') {
    if (workspace.activeFile.value?.path) {
      event.preventDefault();
      handleCloseTab(workspace.activeFile.value.path);
    }
    return;
  }

  const mod = event.metaKey || event.ctrlKey;
  if (!mod) return;

  const key = event.key.toLowerCase();
  if (key === 's') {
    event.preventDefault();
    editor.saveNow();
  } else if (key === 'k') {
    event.preventDefault();
    searchOpen.value = !searchOpen.value;
  } else if (key === '\\') {
    event.preventDefault();
    sidebarOpen.value = !sidebarOpen.value;
  }
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown);
  window.addEventListener('focus', localRepoSync.handleWindowFocus);
  if (window.innerWidth < 1100) {
    tocOpen.value = false;
  }
  if (window.innerWidth < 780) {
    sidebarOpen.value = false;
    viewMode.value = 'read';
  }
  workspace.refreshTree({ openFirstIfEmpty: true, restoreSavedTabs: true });
  driveSync.init();
  githubSync.init();
  localRepoSync.init();
  setTimeout(() => appUpdater.checkForUpdates({ silent: true }), 2500);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onGlobalKeydown);
  window.removeEventListener('focus', localRepoSync.handleWindowFocus);
});
</script>

<style scoped>
.app-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  overflow: hidden;
}

.workspace-shell {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  gap: 10px;
  padding: 4px 12px 12px;
}

.main-stage {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.stage-panes {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
}

.stage-panes.mode-read > *,
.stage-panes.mode-write > * {
  flex: 1 1 100%;
}

.split-resizer {
  flex: 0 0 5px;
  cursor: col-resize;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--vellum-recessed);
  border-left: 1px solid var(--glass-divider);
  border-right: 1px solid var(--glass-divider);
  transition: background 120ms ease;
}

.split-resizer:hover {
  background: #dfd3bc;
}

.split-handle {
  width: 2px;
  height: 28px;
  border-radius: 2px;
  background: rgba(115, 82, 22, 0.35);
}

.status-footer {
  flex: 0 0 auto;
  height: 30px;
  padding: 0 14px;
  border-top: 1px solid var(--glass-divider);
  background: var(--vellum-sheet-alt);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--ink-muted);
}

.status-left,
.status-right {
  display: flex;
  align-items: center;
  gap: 7px;
}

.status-dot {
  opacity: 0.45;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}

@media (max-width: 780px) {
  .workspace-shell {
    padding: 4px 10px 10px;
    gap: 8px;
  }
}
</style>
