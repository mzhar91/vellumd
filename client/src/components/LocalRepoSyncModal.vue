<template>
  <Teleport to="body">
    <Transition name="vellum-modal">
      <div v-if="open" class="vellum-modal-backdrop no-print" @click.self="$emit('close')">
        <div class="sync-card vellum-modal-card" role="dialog" aria-modal="true" aria-label="Local Repository Sync (Read-Only)">
          <div class="vellum-modal-head">
            <span class="vellum-modal-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2.5 5A1.5 1.5 0 014 3.5h3.2l1.5 1.7H14A1.5 1.5 0 0115.5 6.7v6.8A1.5 1.5 0 0114 15H4a1.5 1.5 0 01-1.5-1.5V5z" />
                <path d="M9 8v4" />
                <path d="M7.2 10.3L9 12.1l1.8-1.8" />
              </svg>
            </span>

            <div class="vellum-modal-heading">
              <span class="vellum-modal-eyebrow">Read-Only · Localhost Only</span>
              <h3 class="vellum-modal-title">Local Repository Sync</h3>
            </div>

            <button
              type="button"
              class="glass-btn glass-btn-icon"
              title="Close (Esc)"
              aria-label="Close local repo sync modal"
              @click="$emit('close')"
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <line x1="4" y1="4" x2="12" y2="12" />
                <line x1="12" y1="4" x2="4" y2="12" />
              </svg>
            </button>
          </div>

          <div class="sync-body">
            <!-- Primary: Custom Vellum Local Folder Browser (Vite Dev Bridge — Zero Native Browser Alerts!) -->
            <template v-if="adapter === 'dev-bridge' && devBridge.available">
              <div class="section-box">
                <div class="info-row">
                  <span class="status-dot is-connected"></span>
                  <strong>{{ savedFolderName || devBridge.repoName }}</strong>
                  <span class="badge-pill is-gold">Read-Only · Custom Picker</span>
                </div>

                <div v-if="activeBridgePath" class="path-pill" :title="activeBridgePath">
                  {{ activeBridgePath }}
                </div>

                <p class="info-desc">
                  Reads <code>.md</code> / <code>.markdown</code> files directly from your local repository without any browser
                  permission popups. Strictly read-only — never edits or deletes files in your repo.
                </p>

                <div class="folder-btn-row">
                  <button
                    type="button"
                    class="glass-btn"
                    :disabled="syncing"
                    @click="toggleBrowser"
                  >
                    {{ browserOpen ? 'Hide Folder Picker' : 'Browse Local Folder…' }}
                  </button>
                  <button
                    v-if="activeBridgePath && devBridge.repoPath && activeBridgePath !== devBridge.repoPath"
                    type="button"
                    class="glass-btn"
                    :disabled="syncing"
                    @click="selectAndClose(devBridge.repoPath)"
                  >
                    Reset to Default
                  </button>
                </div>

                <!-- Custom Vellum Folder Browser -->
                <div v-if="browserOpen" class="vellum-browser">
                  <form class="browser-path-form" @submit.prevent="loadBrowserDir(pathInput)">
                    <input
                      v-model="pathInput"
                      type="text"
                      class="glass-input browser-path-input"
                      placeholder="~/Dev/your-repo"
                      aria-label="Local folder path"
                    />
                    <button type="submit" class="glass-btn" :disabled="browserLoading">Go</button>
                  </form>

                  <div class="browser-nav-bar">
                    <button
                      type="button"
                      class="glass-btn browser-mini-btn"
                      :disabled="browserLoading || !browserState.parentDir"
                      @click="loadBrowserDir(browserState.parentDir)"
                    >
                      ↑ Parent
                    </button>
                    <button
                      type="button"
                      class="glass-btn browser-mini-btn"
                      :disabled="browserLoading || !browserState.homeDir"
                      @click="loadBrowserDir(browserState.homeDir)"
                    >
                      Home (~)
                    </button>
                    <button
                      v-if="browserState.defaultDir"
                      type="button"
                      class="glass-btn browser-mini-btn"
                      :disabled="browserLoading"
                      @click="loadBrowserDir(browserState.defaultDir)"
                    >
                      Project
                    </button>
                    <span class="browser-md-count">
                      {{ browserState.mdCount }} .md here
                    </span>
                  </div>

                  <p v-if="browserError" class="sync-error">{{ browserError }}</p>

                  <div class="browser-list">
                    <div v-if="browserLoading" class="browser-empty">Loading folders…</div>
                    <div v-else-if="!browserState.directories.length" class="browser-empty">
                      No subfolders here. Click "Use This Folder" below to sync this directory.
                    </div>
                    <button
                      v-for="dir in browserState.directories"
                      :key="dir.path"
                      type="button"
                      class="browser-item"
                      @click="loadBrowserDir(dir.path)"
                    >
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M2 4.3A1.4 1.4 0 013.4 2.9h2.8l1.3 1.5h5.1A1.4 1.4 0 0114 5.8v6.2a1.4 1.4 0 01-1.4 1.4H3.4A1.4 1.4 0 012 12V4.3z" />
                      </svg>
                      <span class="browser-item-name">{{ dir.name }}</span>
                      <span class="browser-chevron" aria-hidden="true">›</span>
                    </button>
                  </div>

                  <div class="browser-foot">
                    <span class="browser-selected-name" :title="browserState.currentDir">
                      Selected: <strong>{{ browserState.currentName || '—' }}</strong>
                    </span>
                    <button
                      type="button"
                      class="glass-btn glass-btn-gold"
                      :disabled="syncing || browserLoading || !browserState.currentDir"
                      @click="selectAndClose(browserState.currentDir)"
                    >
                      Use This Folder &amp; Pull
                    </button>
                  </div>
                </div>
              </div>
            </template>

            <!-- Fallback: Browser File System Access API (when running static preview without dev bridge) -->
            <template v-else>
              <div class="section-box">
                <div class="info-row">
                  <span class="status-dot" :class="connected ? 'is-connected' : savedFolderName ? 'is-paused' : 'is-idle'"></span>
                  <strong>{{ savedFolderName ? savedFolderName : 'No local folder selected' }}</strong>
                  <span class="badge-pill" :class="{ 'is-gold': connected }">
                    {{ connected ? 'Read-Only Linked' : savedFolderName ? 'Needs Read Access' : 'Not Linked' }}
                  </span>
                </div>

                <p class="info-desc">
                  Running without the local Vite Dev Bridge (<code>npm run dev</code>). Browser folder selection uses the native
                  browser security confirmation dialog (controlled by Chrome/Edge and cannot be custom-styled).
                </p>

                <p v-if="!hasPicker" class="sync-warning">
                  This browser does not support File System Access API. Run <code>npm run dev</code> locally to use Vellum's built-in custom folder picker.
                </p>

                <div class="folder-btn-row">
                  <button
                    v-if="savedFolderName && !connected"
                    type="button"
                    class="glass-btn glass-btn-gold"
                    :disabled="syncing"
                    @click="$emit('reconnect-folder')"
                  >
                    {{ syncing ? 'Pulling…' : `Reconnect "${savedFolderName}" & Pull` }}
                  </button>
                  <button
                    type="button"
                    class="glass-btn"
                    :class="{ 'glass-btn-gold': !savedFolderName && hasPicker }"
                    :disabled="syncing || !hasPicker"
                    @click="$emit('select-folder')"
                  >
                    {{ savedFolderName ? 'Change Folder…' : 'Select Local Repo Folder…' }}
                  </button>
                  <button
                    v-if="savedFolderName"
                    type="button"
                    class="glass-btn"
                    :disabled="syncing"
                    @click="$emit('unlink-folder')"
                  >
                    Unlink
                  </button>
                </div>
              </div>
            </template>

            <!-- Read-Only Pull Controls -->
            <div v-if="connected" class="section-box">
              <div v-if="formattedLastSync" class="last-sync-row">
                Last pulled: <strong>{{ formattedLastSync }}</strong>
              </div>

              <div class="sync-actions">
                <button
                  type="button"
                  class="glass-btn glass-btn-gold"
                  :disabled="syncing"
                  @click="$emit('pull-now', false)"
                >
                  {{ syncing ? 'Pulling…' : 'Pull Latest from Repo' }}
                </button>
                <button
                  type="button"
                  class="glass-btn"
                  :disabled="syncing"
                  title="Re-read all markdown files from the local repository"
                  @click="$emit('pull-now', true)"
                >
                  Force Refresh All
                </button>
              </div>

              <button
                type="button"
                role="switch"
                :aria-checked="autoRefreshOnFocus"
                class="vellum-switch-row"
                :class="{ 'is-on': autoRefreshOnFocus }"
                @click="$emit('toggle-autorefresh')"
              >
                <span>Auto-pull updates when returning to this browser tab</span>
                <span class="vellum-switch-track" aria-hidden="true">
                  <span class="vellum-switch-thumb"></span>
                </span>
              </button>
            </div>

            <p v-if="errorMessage" class="sync-error">{{ errorMessage }}</p>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, reactive, computed, watch, onUnmounted } from 'vue';

const props = defineProps({
  open: { type: Boolean, default: false },
  hasPicker: { type: Boolean, default: false },
  adapter: { type: String, default: 'dev-bridge' },
  connected: { type: Boolean, default: false },
  savedFolderName: { type: String, default: '' },
  activeBridgePath: { type: String, default: '' },
  devBridge: { type: Object, default: () => ({ available: false, repoName: '', repoPath: '', homeDir: '' }) },
  browseFn: { type: Function, default: null },
  syncing: { type: Boolean, default: false },
  lastSyncedAt: { type: String, default: null },
  errorMessage: { type: String, default: '' },
  autoRefreshOnFocus: { type: Boolean, default: false }
});

const emit = defineEmits([
  'close',
  'select-bridge-dir',
  'select-folder',
  'reconnect-folder',
  'unlink-folder',
  'pull-now',
  'toggle-autorefresh'
]);

const browserOpen = ref(false);
const browserLoading = ref(false);
const browserError = ref('');
const pathInput = ref('');
const browserState = reactive({
  currentDir: '',
  currentName: '',
  parentDir: null,
  homeDir: '',
  defaultDir: '',
  mdCount: 0,
  directories: []
});

async function loadBrowserDir(targetDir = '') {
  if (!props.browseFn) return;
  browserLoading.value = true;
  browserError.value = '';
  try {
    const data = await props.browseFn(targetDir);
    Object.assign(browserState, {
      currentDir: data.currentDir || '',
      currentName: data.currentName || '',
      parentDir: data.parentDir || null,
      homeDir: data.homeDir || '',
      defaultDir: data.defaultDir || '',
      mdCount: data.mdCount || 0,
      directories: data.directories || []
    });
    pathInput.value = browserState.currentDir;
  } catch (err) {
    browserError.value = err?.message || 'Could not open that folder.';
  } finally {
    browserLoading.value = false;
  }
}

function toggleBrowser() {
  browserOpen.value = !browserOpen.value;
  if (browserOpen.value) {
    loadBrowserDir(props.activeBridgePath || '');
  }
}

function selectAndClose(dirPath) {
  if (!dirPath) return;
  browserOpen.value = false;
  emit('select-bridge-dir', dirPath);
}

function onKeydown(event) {
  if (props.open && event.key === 'Escape') {
    event.preventDefault();
    emit('close');
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      window.addEventListener('keydown', onKeydown);
    } else {
      window.removeEventListener('keydown', onKeydown);
      browserOpen.value = false;
      browserError.value = '';
    }
  }
);

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
});

const formattedLastSync = computed(() => {
  if (!props.lastSyncedAt) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).format(new Date(props.lastSyncedAt));
  } catch {
    return '';
  }
});
</script>

<style scoped>
.sync-card {
  width: min(560px, 100%);
  max-height: 88vh;
  display: flex;
  flex-direction: column;
}

.sync-body {
  padding: 16px 20px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.section-box {
  padding: 14px 15px;
  border-radius: var(--radius-md);
  background: rgba(252, 247, 236, 0.72);
  border: 1px solid rgba(138, 101, 42, 0.24);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.info-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  color: var(--ink-primary);
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: 0 0 auto;
}

.status-dot.is-connected {
  background: var(--status-saved);
  box-shadow: 0 0 6px rgba(59, 106, 71, 0.4);
}

.status-dot.is-paused {
  background: var(--status-dirty);
}

.status-dot.is-idle {
  background: var(--ink-subtle);
}

.badge-pill {
  margin-left: auto;
  font-size: 11px;
  font-weight: 500;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: rgba(138, 101, 42, 0.1);
  color: var(--ink-secondary);
  border: 1px solid rgba(138, 101, 42, 0.22);
}

.badge-pill.is-gold {
  background: rgba(178, 135, 46, 0.16);
  color: var(--gold-700);
  border-color: rgba(147, 106, 27, 0.36);
}

.path-pill {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--gold-700);
  background: rgba(235, 221, 189, 0.62);
  border: 1px solid rgba(138, 101, 42, 0.26);
  border-radius: var(--radius-xs);
  padding: 6px 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.info-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--ink-secondary);
}

.info-desc code,
.sync-warning code {
  font-family: var(--font-mono);
  font-size: 11.5px;
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(147, 106, 27, 0.13);
  color: var(--gold-700);
}

.folder-btn-row,
.sync-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

/* Custom Vellum Folder Picker */
.vellum-browser {
  margin-top: 4px;
  padding: 11px;
  border-radius: var(--radius-sm);
  background: rgba(242, 232, 207, 0.72);
  border: 1px solid rgba(138, 101, 42, 0.28);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.browser-path-form {
  display: flex;
  gap: 6px;
}

.browser-path-input {
  height: 32px;
  font-family: var(--font-mono);
  font-size: 12px;
}

.browser-nav-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.browser-mini-btn {
  height: 26px;
  padding: 0 9px;
  font-size: 11.5px;
}

.browser-md-count {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--gold-700);
  padding: 2px 7px;
  border-radius: var(--radius-pill);
  background: rgba(178, 135, 46, 0.14);
}

.browser-list {
  max-height: 195px;
  overflow-y: auto;
  border-radius: var(--radius-xs);
  border: 1px solid rgba(138, 101, 42, 0.22);
  background: rgba(252, 247, 236, 0.88);
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.browser-empty {
  padding: 18px 12px;
  text-align: center;
  font-size: 12px;
  color: var(--ink-muted);
}

.browser-item {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  width: 100%;
  text-align: left;
  padding: 6px 9px;
  border-radius: 7px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--ink-primary);
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease;
}

.browser-item svg {
  color: var(--gold-500);
  flex: 0 0 auto;
}

.browser-item:hover {
  background: rgba(178, 135, 46, 0.14);
  border-color: rgba(138, 101, 42, 0.24);
}

.browser-item-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.browser-chevron {
  color: var(--ink-subtle);
  font-size: 14px;
}

.browser-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 4px;
}

.browser-selected-name {
  font-size: 12px;
  color: var(--ink-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.last-sync-row {
  font-size: 12px;
  color: var(--ink-muted);
}

.last-sync-row strong {
  color: var(--ink-secondary);
}

.sync-warning {
  margin: 0;
  padding: 8px 10px;
  border-radius: var(--radius-xs);
  background: rgba(178, 114, 25, 0.12);
  border: 1px solid rgba(178, 114, 25, 0.28);
  color: #7c4c0a;
  font-size: 12px;
}

.sync-error {
  margin: 0;
  padding: 8px 10px;
  border-radius: var(--radius-xs);
  background: var(--status-danger-bg);
  border: 1px solid rgba(156, 51, 40, 0.25);
  color: var(--status-danger);
  font-size: 12px;
}
</style>
