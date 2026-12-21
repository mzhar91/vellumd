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
            <!-- Mode switcher when both Folder Picker and Vite Dev Bridge are available -->
            <div v-if="hasPicker && devBridge.available" class="mode-switch-row">
              <div class="glass-segmented" role="tablist" aria-label="Local read-only source">
                <button
                  type="button"
                  role="tab"
                  class="glass-segmented-btn"
                  :class="{ 'is-active': adapter === 'handle' }"
                  :aria-selected="adapter === 'handle'"
                  @click="$emit('change-adapter', 'handle')"
                >
                  Pick Any Repo Folder
                </button>
                <button
                  type="button"
                  role="tab"
                  class="glass-segmented-btn"
                  :class="{ 'is-active': adapter === 'dev-bridge' }"
                  :aria-selected="adapter === 'dev-bridge'"
                  @click="$emit('change-adapter', 'dev-bridge')"
                >
                  Project Folder ({{ devBridge.repoName }})
                </button>
              </div>
            </div>

            <!-- Read-Only Folder Picker Mode -->
            <div v-if="adapter === 'handle'" class="section-box">
              <div class="info-row">
                <span class="status-dot" :class="connected ? 'is-connected' : savedFolderName ? 'is-paused' : 'is-idle'"></span>
                <strong>{{ savedFolderName ? savedFolderName : 'No local folder selected' }}</strong>
                <span class="badge-pill" :class="{ 'is-gold': connected }">
                  {{ connected ? 'Read-Only Linked' : savedFolderName ? 'Needs Read Access' : 'Not Linked' }}
                </span>
              </div>

              <p class="info-desc">
                Pulls <code>.md</code> / <code>.markdown</code> files from your local repository into browser storage in
                <strong>strictly read-only</strong> mode. Vellum never edits, writes, or deletes files in your local repo, and automatically ignores
                <code>.git</code>, <code>node_modules</code>, and hidden files.
              </p>

              <p v-if="!hasPicker" class="sync-warning">
                This browser does not support File System Access API. Use Chrome, Edge, or Arc — or run
                <code>npm run dev</code> and switch to Project Folder mode.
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

            <!-- Vite Dev Bridge Mode (Read-Only) -->
            <div v-else class="section-box">
              <div class="info-row">
                <span class="status-dot" :class="devBridge.available ? 'is-connected' : 'is-idle'"></span>
                <strong>{{ devBridge.repoName || 'Project Local Repo' }}</strong>
                <span class="badge-pill" :class="{ 'is-gold': devBridge.available }">
                  {{ devBridge.available ? 'Read-Only Dev Bridge' : 'Unavailable' }}
                </span>
              </div>

              <div v-if="devBridge.repoPath" class="path-pill" :title="devBridge.repoPath">
                {{ devBridge.repoPath }}
              </div>

              <p class="info-desc">
                Reads <code>.md</code> files directly from your local project directory (default <code>./documents</code>, or override via
                <code>LOCAL_REPO_PATH</code> in <code>.env</code>). Strictly read-only and never included in production builds.
              </p>
            </div>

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
import { computed, watch, onUnmounted } from 'vue';

const props = defineProps({
  open: { type: Boolean, default: false },
  hasPicker: { type: Boolean, default: false },
  adapter: { type: String, default: 'handle' },
  connected: { type: Boolean, default: false },
  savedFolderName: { type: String, default: '' },
  devBridge: { type: Object, default: () => ({ available: false, repoName: '', repoPath: '' }) },
  syncing: { type: Boolean, default: false },
  lastSyncedAt: { type: String, default: null },
  errorMessage: { type: String, default: '' },
  autoRefreshOnFocus: { type: Boolean, default: false }
});

const emit = defineEmits([
  'close',
  'change-adapter',
  'select-folder',
  'reconnect-folder',
  'unlink-folder',
  'pull-now',
  'toggle-autorefresh'
]);

function onKeydown(event) {
  if (props.open && event.key === 'Escape') {
    event.preventDefault();
    emit('close');
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) window.addEventListener('keydown', onKeydown);
    else window.removeEventListener('keydown', onKeydown);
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
  width: min(540px, 100%);
  max-height: 86vh;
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

.mode-switch-row {
  display: flex;
  justify-content: center;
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
  background: rgba(230, 180, 76, 0.12);
  border: 1px solid rgba(230, 180, 76, 0.25);
  color: var(--status-dirty);
  font-size: 12px;
}

.sync-error {
  margin: 0;
  padding: 8px 10px;
  border-radius: var(--radius-xs);
  background: var(--status-danger-bg);
  border: 1px solid rgba(228, 108, 96, 0.25);
  color: var(--status-danger);
  font-size: 12px;
}
</style>
