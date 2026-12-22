<template>
  <Teleport to="body">
    <Transition name="vellum-modal">
      <div v-if="open" class="vellum-modal-backdrop no-print" @click.self="$emit('close')">
        <div class="gh-card vellum-modal-card" role="dialog" aria-modal="true" aria-label="GitHub Repository Sync">
          <div class="vellum-modal-head">
            <span class="vellum-modal-icon" aria-hidden="true">
              <svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor">
                <path fill-rule="evenodd" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
              </svg>
            </span>

            <div class="vellum-modal-heading">
              <span class="vellum-modal-eyebrow">Online Repository · Read-Only · Pure Static</span>
              <h3 class="vellum-modal-title">GitHub Repo Sync</h3>
            </div>

            <button
              type="button"
              class="glass-btn glass-btn-icon"
              title="Close (Esc)"
              aria-label="Close GitHub repo sync modal"
              @click="$emit('close')"
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <line x1="4" y1="4" x2="12" y2="12" />
                <line x1="12" y1="4" x2="4" y2="12" />
              </svg>
            </button>
          </div>

          <div class="gh-body">
            <!-- Connected Repo Summary & Pull Actions -->
            <div v-if="connected && !editingConfig" class="section-box">
              <div class="info-row">
                <span class="status-dot is-connected"></span>
                <strong class="repo-title" :title="repoLabel">{{ repoLabel }}</strong>
                <span class="badge-pill">{{ config.branch || 'default' }}</span>
              </div>

              <div v-if="formattedLastSync" class="last-sync-row">
                Last pulled: <strong>{{ formattedLastSync }}</strong>
                <span v-if="lastSummary" class="scan-stats">
                  · {{ lastSummary.totalFolders || 0 }} folders, {{ lastSummary.totalScanned || 0 }} .md files
                </span>
              </div>

              <div v-if="syncing && progress" class="progress-row">
                Downloading {{ progress.completed }} / {{ progress.total }}: <code>{{ progress.currentPath }}</code>
              </div>

              <div class="sync-actions">
                <button
                  type="button"
                  class="glass-btn glass-btn-gold"
                  :disabled="syncing"
                  @click="$emit('pull-now', false)"
                >
                  {{ syncing ? 'Pulling…' : 'Pull Latest from GitHub' }}
                </button>
                <button
                  type="button"
                  class="glass-btn"
                  :disabled="syncing"
                  title="Re-download all markdown files from GitHub"
                  @click="$emit('pull-now', true)"
                >
                  Force Refresh All
                </button>
                <button
                  type="button"
                  class="glass-btn"
                  :disabled="syncing"
                  @click="startEdit"
                >
                  Change Repo
                </button>
                <button
                  type="button"
                  class="glass-btn"
                  :disabled="syncing"
                  @click="$emit('disconnect')"
                >
                  Disconnect
                </button>
              </div>

              <button
                type="button"
                role="switch"
                :aria-checked="config.cleanSync"
                class="vellum-switch-row"
                :class="{ 'is-on': config.cleanSync }"
                @click="$emit('toggle-clean-sync', !config.cleanSync)"
              >
                <span>Clean sync (mirror repo &amp; remove stale files from browser)</span>
                <span class="vellum-switch-track" aria-hidden="true">
                  <span class="vellum-switch-thumb"></span>
                </span>
              </button>

              <details v-if="lastSummary?.skippedItems?.length" class="skipped-box">
                <summary>{{ lastSummary.skippedItems.length }} skipped item(s) during scan</summary>
                <ul class="skipped-list">
                  <li v-for="(item, idx) in lastSummary.skippedItems" :key="idx">
                    <code>{{ item.path }}</code>
                    <span class="skipped-reason">{{ item.reason }}</span>
                  </li>
                </ul>
              </details>
            </div>

            <!-- Connect / Configure GitHub Repository Form -->
            <form v-else class="section-box" @submit.prevent="handleSubmit">
              <p class="info-desc">
                Pull Markdown folders &amp; documents directly from any <strong>GitHub repository</strong> into your browser —
                works online or locally without needing a local clone.
              </p>

              <label class="field-group">
                <span class="field-label">GitHub Repository URL or <code>owner/repo</code></span>
                <input
                  v-model="form.repoInput"
                  type="text"
                  class="glass-input mono-input"
                  placeholder="https://github.com/owner/repo or owner/repo"
                  autocomplete="off"
                  required
                />
              </label>

              <div class="field-grid">
                <label class="field-group">
                  <span class="field-label">Branch <span class="opt">(optional)</span></span>
                  <input
                    v-model="form.branch"
                    type="text"
                    class="glass-input mono-input"
                    placeholder="Auto-detect default"
                    autocomplete="off"
                  />
                </label>

                <label class="field-group">
                  <span class="field-label">Subfolder <span class="opt">(optional)</span></span>
                  <input
                    v-model="form.subpath"
                    type="text"
                    class="glass-input mono-input"
                    placeholder="e.g. docs or 07-Dev-Handoff"
                    autocomplete="off"
                  />
                </label>
              </div>

              <label class="field-group">
                <span class="field-label">Personal Access Token <span class="opt">(only needed for private repos)</span></span>
                <input
                  v-model="form.pat"
                  type="password"
                  class="glass-input mono-input"
                  placeholder="github_pat_… (Contents: Read-only)"
                  autocomplete="off"
                />
              </label>

              <button
                v-if="form.pat.trim()"
                type="button"
                role="switch"
                :aria-checked="form.persistToken"
                class="vellum-switch-row"
                :class="{ 'is-on': form.persistToken }"
                @click="form.persistToken = !form.persistToken"
              >
                <span>Remember token in this browser (otherwise cleared when tab closes)</span>
                <span class="vellum-switch-track" aria-hidden="true">
                  <span class="vellum-switch-thumb"></span>
                </span>
              </button>

              <button
                type="button"
                role="switch"
                :aria-checked="form.cleanSync"
                class="vellum-switch-row"
                :class="{ 'is-on': form.cleanSync }"
                @click="form.cleanSync = !form.cleanSync"
              >
                <span>Clean sync (replace old browser workspace with this repo)</span>
                <span class="vellum-switch-track" aria-hidden="true">
                  <span class="vellum-switch-thumb"></span>
                </span>
              </button>

              <div v-if="syncing && progress" class="progress-row">
                Downloading {{ progress.completed }} / {{ progress.total }}: <code>{{ progress.currentPath }}</code>
              </div>

              <div class="sync-actions">
                <button
                  type="submit"
                  class="glass-btn glass-btn-gold"
                  :disabled="syncing || !form.repoInput.trim()"
                >
                  {{ syncing ? 'Pulling Repository…' : 'Connect & Pull Repository' }}
                </button>
                <button
                  v-if="connected && editingConfig"
                  type="button"
                  class="glass-btn"
                  :disabled="syncing"
                  @click="editingConfig = false"
                >
                  Cancel
                </button>
              </div>
            </form>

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
  connected: { type: Boolean, default: false },
  config: { type: Object, default: null },
  token: { type: String, default: '' },
  rememberToken: { type: Boolean, default: false },
  repoLabel: { type: String, default: '' },
  syncing: { type: Boolean, default: false },
  progress: { type: Object, default: null },
  lastSyncedAt: { type: String, default: null },
  lastSummary: { type: Object, default: null },
  errorMessage: { type: String, default: '' }
});

const emit = defineEmits(['close', 'connect', 'pull-now', 'toggle-clean-sync', 'disconnect']);

const editingConfig = ref(false);
const form = reactive({
  repoInput: '',
  branch: '',
  subpath: '',
  pat: '',
  persistToken: false,
  cleanSync: true
});

function populateForm() {
  if (props.config) {
    form.repoInput = `${props.config.owner}/${props.config.repo}`;
    form.branch = props.config.branch || '';
    form.subpath = props.config.subpath || '';
    form.cleanSync = Boolean(props.config.cleanSync ?? true);
  } else {
    form.repoInput = '';
    form.branch = '';
    form.subpath = '';
    form.cleanSync = true;
  }
  form.pat = props.token || '';
  form.persistToken = Boolean(props.rememberToken);
}

function startEdit() {
  populateForm();
  editingConfig.value = true;
}

async function handleSubmit() {
  emit('connect', {
    repoInput: form.repoInput,
    branch: form.branch,
    subpath: form.subpath,
    pat: form.pat,
    persistToken: form.persistToken,
    cleanSync: form.cleanSync
  });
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
      editingConfig.value = !props.connected;
      populateForm();
      window.addEventListener('keydown', onKeydown);
    } else {
      window.removeEventListener('keydown', onKeydown);
      editingConfig.value = false;
    }
  }
);

watch(
  () => props.connected,
  (isConn) => {
    if (isConn && !props.syncing) {
      editingConfig.value = false;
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
.gh-card {
  width: min(560px, 100%);
  max-height: 88vh;
  display: flex;
  flex-direction: column;
}

.gh-body {
  padding: 16px 18px 18px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.section-box {
  padding: 14px 15px;
  border-radius: var(--radius-md);
  background: var(--vellum-sheet-alt);
  border: 1px solid var(--glass-divider);
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.info-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  color: var(--ink-primary);
}

.repo-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: 0 0 auto;
}

.status-dot.is-connected {
  background: var(--status-saved);
}

.badge-pill {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  padding: 2px 7px;
  border-radius: 5px;
  background: var(--vellum-recessed);
  color: var(--ink-secondary);
  border: 1px solid var(--glass-divider);
  flex: 0 0 auto;
}

.info-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--ink-secondary);
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.field-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-secondary);
}

.field-label .opt {
  font-weight: 400;
  color: var(--ink-muted);
}

.field-label code {
  font-family: var(--font-mono);
  font-size: 11px;
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--vellum-recessed);
  color: var(--ink-primary);
}

.field-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.mono-input {
  font-family: var(--font-mono);
  font-size: 12px;
}

.last-sync-row {
  font-size: 12px;
  color: var(--ink-muted);
}

.last-sync-row strong {
  color: var(--ink-secondary);
}

.scan-stats {
  color: var(--ink-muted);
}

.progress-row {
  font-size: 12px;
  color: var(--ink-secondary);
  padding: 7px 10px;
  border-radius: var(--radius-xs);
  background: var(--vellum-recessed);
  border: 1px solid var(--glass-divider);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.progress-row code {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--ink-primary);
}

.sync-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.skipped-box {
  font-size: 11.5px;
  color: var(--ink-secondary);
  background: var(--vellum-recessed);
  border: 1px solid var(--glass-divider);
  border-radius: var(--radius-xs);
  padding: 6px 9px;
}

.skipped-box summary {
  cursor: pointer;
  font-weight: 500;
  color: var(--status-dirty);
}

.skipped-list {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  max-height: 110px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.skipped-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.skipped-list code {
  font-family: var(--font-mono);
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.skipped-reason {
  font-size: 10.5px;
  color: var(--ink-muted);
  flex: 0 0 auto;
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

@media (max-width: 520px) {
  .field-grid {
    grid-template-columns: 1fr;
  }
}
</style>
