<template>
  <Teleport to="body">
    <Transition name="vellum-modal">
      <div v-if="open" class="vellum-modal-backdrop no-print" @click.self="$emit('close')">
        <div class="sync-card vellum-modal-card" role="dialog" aria-modal="true" aria-label="Browser Storage and Google Drive Sync">
          <div class="vellum-modal-head">
            <span class="vellum-modal-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4.8 14h8.6a2.7 2.7 0 00.3-5.4A4.2 4.2 0 005.7 7.6 3.1 3.1 0 004.8 14z" />
              </svg>
            </span>

            <div class="vellum-modal-heading">
              <span class="vellum-modal-eyebrow">Pure Static Storage</span>
              <h3 class="vellum-modal-title">Browser &amp; Google Drive Sync</h3>
            </div>

            <button
              type="button"
              class="glass-btn glass-btn-icon"
              title="Close (Esc)"
              aria-label="Close sync panel"
              @click="$emit('close')"
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <line x1="4" y1="4" x2="12" y2="12" />
                <line x1="12" y1="4" x2="4" y2="12" />
              </svg>
            </button>
          </div>

          <div class="sync-body">
            <!-- Local IndexedDB Status -->
            <div class="info-box">
              <div class="info-row">
                <span class="status-dot is-local"></span>
                <strong>Browser Storage (IndexedDB)</strong>
                <span class="badge-pill">Active · Offline-Ready</span>
              </div>
              <p class="info-desc">
                All Markdown notes are saved locally in this browser with zero backend server. You can optionally sync your
                <code>Vellum Workspace</code> folder directly to your own Google Drive.
              </p>
            </div>

            <!-- Google Drive Section -->
            <div class="drive-section">
              <div class="info-row">
                <span class="status-dot" :class="connected ? 'is-connected' : 'is-idle'"></span>
                <strong>Google Drive Sync</strong>
                <span class="badge-pill" :class="{ 'is-gold': connected }">
                  {{ connected ? 'Connected' : 'Not Connected' }}
                </span>
              </div>

              <div v-if="connected && user" class="account-box">
                <div class="account-meta">
                  <span class="account-name">{{ user.name }}</span>
                  <span class="account-email">{{ user.email }}</span>
                </div>
                <span class="scope-tag" title="Vellum can only access files it creates in Vellum Workspace">
                  drive.file only
                </span>
              </div>

              <div v-if="formattedLastSync" class="last-sync-row">
                Last synced: <strong>{{ formattedLastSync }}</strong>
              </div>

              <!-- Client ID Configuration (when not hardcoded via env) -->
              <div v-if="!envConfigured" class="client-id-block">
                <label class="field-label" for="google-client-id-input">
                  Google OAuth Client ID (Free Tier — No Billing Required)
                </label>
                <div class="client-id-row">
                  <input
                    id="google-client-id-input"
                    v-model="draftClientId"
                    type="text"
                    class="glass-input"
                    placeholder="1234567890-xxxx.apps.googleusercontent.com"
                    autocomplete="off"
                  />
                  <button
                    type="button"
                    class="glass-btn"
                    :disabled="draftClientId.trim() === clientId"
                    @click="handleSaveClientId"
                  >
                    Save ID
                  </button>
                </div>

                <details class="setup-guide">
                  <summary>How to get a free Google Client ID (2 min, no credit card)</summary>
                  <ol>
                    <li>Open <strong>console.cloud.google.com</strong> with any free Google account and create a project.</li>
                    <li>Go to <strong>APIs &amp; Services → Library</strong> and enable <strong>Google Drive API</strong>.</li>
                    <li>Go to <strong>OAuth consent screen</strong> → External → add scope <code>.../auth/drive.file</code> and add your Gmail under <strong>Test users</strong>.</li>
                    <li>Go to <strong>Credentials → Create Credentials → OAuth client ID</strong> → Web application → add <code>{{ currentOrigin }}</code> under <strong>Authorized JavaScript origins</strong>.</li>
                    <li>Paste the generated Client ID above (or set <code>VITE_GOOGLE_CLIENT_ID</code> in <code>.env</code>).</li>
                  </ol>
                </details>
              </div>

              <!-- Custom Auto-sync switch -->
              <button
                v-if="connected"
                type="button"
                role="switch"
                :aria-checked="autoSync"
                class="vellum-switch-row"
                :class="{ 'is-on': autoSync }"
                @click="$emit('toggle-autosync')"
              >
                <span>Auto-sync to Google Drive shortly after saving changes</span>
                <span class="vellum-switch-track" aria-hidden="true">
                  <span class="vellum-switch-thumb"></span>
                </span>
              </button>

              <p v-if="errorMessage" class="sync-error">{{ errorMessage }}</p>

              <!-- Action Buttons -->
              <div class="sync-actions">
                <template v-if="connected">
                  <button
                    type="button"
                    class="glass-btn glass-btn-gold"
                    :disabled="syncing"
                    @click="$emit('sync-now')"
                  >
                    {{ syncing ? 'Syncing…' : 'Sync Now' }}
                  </button>
                  <button
                    type="button"
                    class="glass-btn"
                    :disabled="syncing"
                    @click="$emit('disconnect')"
                  >
                    Disconnect
                  </button>
                </template>
                <template v-else>
                  <button
                    type="button"
                    class="glass-btn glass-btn-gold"
                    :disabled="syncing || !effectiveClientId"
                    @click="handleConnectClick"
                  >
                    {{ syncing ? 'Connecting…' : 'Connect Google Drive' }}
                  </button>
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, onUnmounted } from 'vue';

const props = defineProps({
  open: { type: Boolean, default: false },
  connected: { type: Boolean, default: false },
  syncing: { type: Boolean, default: false },
  user: { type: Object, default: null },
  lastSyncedAt: { type: String, default: null },
  errorMessage: { type: String, default: '' },
  clientId: { type: String, default: '' },
  envConfigured: { type: Boolean, default: false },
  autoSync: { type: Boolean, default: false }
});

const emit = defineEmits(['close', 'save-client-id', 'connect', 'sync-now', 'disconnect', 'toggle-autosync']);

const draftClientId = ref(props.clientId);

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
      draftClientId.value = props.clientId;
      window.addEventListener('keydown', onKeydown);
    } else {
      window.removeEventListener('keydown', onKeydown);
    }
  }
);

watch(
  () => props.clientId,
  (val) => {
    draftClientId.value = val;
  }
);

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
});

const effectiveClientId = computed(() => (draftClientId.value || props.clientId || '').trim());

const currentOrigin = computed(() => {
  if (typeof window === 'undefined') return 'http://127.0.0.1:1710';
  return window.location.origin;
});

const formattedLastSync = computed(() => {
  if (!props.lastSyncedAt) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(props.lastSyncedAt));
  } catch {
    return '';
  }
});

function handleSaveClientId() {
  emit('save-client-id', draftClientId.value.trim());
}

function handleConnectClick() {
  if (!props.envConfigured && draftClientId.value.trim() !== props.clientId) {
    emit('save-client-id', draftClientId.value.trim());
  }
  emit('connect');
}
</script>

<style scoped>
.sync-card {
  width: min(520px, 100%);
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

.info-box,
.drive-section {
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

.status-dot.is-local,
.status-dot.is-connected {
  background: var(--status-saved);
  box-shadow: 0 0 6px rgba(59, 106, 71, 0.4);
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

.info-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--ink-secondary);
}

.info-desc code,
.setup-guide code {
  font-family: var(--font-mono);
  font-size: 11.5px;
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(147, 106, 27, 0.13);
  color: var(--gold-700);
}

.account-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 11px;
  border-radius: var(--radius-sm);
  background: rgba(235, 221, 189, 0.55);
  border: 1px solid rgba(138, 101, 42, 0.26);
}

.account-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.account-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-primary);
}

.account-email {
  font-size: 11.5px;
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
}

.scope-tag {
  font-family: var(--font-mono);
  font-size: 10.5px;
  padding: 2px 7px;
  border-radius: var(--radius-pill);
  background: rgba(107, 196, 133, 0.12);
  color: var(--status-saved);
  border: 1px solid rgba(107, 196, 133, 0.24);
  flex: 0 0 auto;
}

.last-sync-row {
  font-size: 12px;
  color: var(--ink-muted);
}

.last-sync-row strong {
  color: var(--ink-secondary);
}

.client-id-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.field-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-secondary);
}

.client-id-row {
  display: flex;
  gap: 8px;
}

.client-id-row .glass-input {
  flex: 1 1 auto;
  font-family: var(--font-mono);
  font-size: 12px;
}

.setup-guide {
  font-size: 12px;
  color: var(--ink-muted);
  background: rgba(255, 244, 210, 0.03);
  border: 1px solid var(--glass-divider);
  border-radius: var(--radius-sm);
  padding: 8px 11px;
}

.setup-guide summary {
  cursor: pointer;
  color: var(--gold-600);
  font-weight: 500;
}

.setup-guide ol {
  margin: 8px 0 2px;
  padding-left: 18px;
  line-height: 1.6;
  color: var(--ink-secondary);
}

.setup-guide li {
  margin-bottom: 4px;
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

.sync-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 4px;
}
</style>
