<template>
  <Teleport to="body">
    <Transition name="vellum-modal">
      <div v-if="open" class="vellum-modal-backdrop no-print" @click.self="$emit('close')">
        <div class="update-card vellum-modal-card" role="dialog" aria-modal="true" aria-label="Vellum MD App Updates">
          <div class="vellum-modal-head">
            <span class="vellum-modal-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M14.8 9a5.8 5.8 0 11-1.5-3.9" />
                <path d="M14.8 2.8v3h-3" />
                <path d="M9 6.3v3.3l2.1 1.3" />
              </svg>
            </span>

            <div class="vellum-modal-heading">
              <span class="vellum-modal-eyebrow">
                {{ status.mode === 'local-git' ? 'Local Source Updater' : 'Web App Updater' }}
              </span>
              <h3 class="vellum-modal-title">Vellum MD Updates</h3>
            </div>

            <button
              type="button"
              class="glass-btn glass-btn-icon"
              title="Close (Esc)"
              aria-label="Close updates dialog"
              @click="$emit('close')"
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <line x1="4" y1="4" x2="12" y2="12" />
                <line x1="12" y1="4" x2="4" y2="12" />
              </svg>
            </button>
          </div>

          <div class="update-body">
            <!-- Current version & repo summary -->
            <div class="section-box">
              <div class="info-row">
                <span
                  class="status-dot"
                  :class="status.updateAvailable ? 'is-update' : 'is-current'"
                ></span>
                <strong>Vellum MD v{{ status.version }}</strong>
                <span class="badge-pill" :class="{ 'is-gold': status.updateAvailable }">
                  {{
                    checking
                      ? 'Checking…'
                      : status.updateAvailable
                        ? status.mode === 'local-git'
                          ? `${status.behindCount} Update${status.behindCount > 1 ? 's' : ''} Available`
                          : 'New Build Ready'
                        : 'Up to Date'
                  }}
                </span>
              </div>

              <div v-if="status.mode === 'local-git' && status.isGitRepo" class="meta-grid">
                <div class="meta-item">
                  <span class="meta-label">Branch</span>
                  <code class="meta-val">{{ status.branch }}</code>
                </div>
                <div class="meta-item">
                  <span class="meta-label">Current Commit</span>
                  <code class="meta-val">{{ status.currentCommit || '—' }}</code>
                </div>
                <div v-if="status.remoteCommit" class="meta-item">
                  <span class="meta-label">Latest Remote</span>
                  <code class="meta-val">{{ status.remoteCommit }}</code>
                </div>
              </div>

              <p v-if="status.message" class="info-desc">{{ status.message }}</p>

              <p v-if="formattedCheckedAt" class="checked-row">
                Last checked: <strong>{{ formattedCheckedAt }}</strong>
              </p>
            </div>

            <!-- Incoming commits list (Local Git mode) -->
            <div v-if="status.updateAvailable && status.commits?.length" class="section-box">
              <div class="commits-title">Incoming Source Changes</div>
              <ul class="commits-list">
                <li v-for="c in status.commits" :key="c.hash" class="commit-row">
                  <code class="commit-hash">{{ c.hash }}</code>
                  <span class="commit-msg">{{ c.subject }}</span>
                  <span v-if="c.relTime" class="commit-time">{{ c.relTime }}</span>
                </li>
              </ul>
            </div>

            <!-- Dirty working tree warning -->
            <p v-if="status.mode === 'local-git' && status.dirtyWorkingTree" class="update-warning">
              Uncommitted local code modifications detected in this folder. Commit or stash your local changes before applying a Git update from the UI.
            </p>

            <!-- Fetch or apply error -->
            <p v-if="status.fetchError || errorMessage" class="update-error">
              {{ errorMessage || status.fetchError }}
            </p>

            <!-- Success notice -->
            <p v-if="updatedResult?.updated" class="update-success">
              Updated from <code>{{ updatedResult.previousCommit }}</code> to <code>{{ updatedResult.newCommit }}</code>
              <span v-if="updatedResult.depsUpdated"> and refreshed npm dependencies</span>. Reloading app…
            </p>
          </div>

          <div class="vellum-modal-foot">
            <button
              type="button"
              class="glass-btn"
              :disabled="checking || updating"
              @click="$emit('check')"
            >
              {{ checking ? 'Checking…' : 'Check for Updates' }}
            </button>

            <button
              v-if="status.updateAvailable"
              type="button"
              class="glass-btn glass-btn-gold"
              :disabled="updating || checking || (status.mode === 'local-git' && status.dirtyWorkingTree)"
              @click="$emit('apply')"
            >
              {{
                updating
                  ? 'Updating Source…'
                  : status.mode === 'local-git'
                    ? 'Pull Update & Reload'
                    : 'Reload to Latest'
              }}
            </button>

            <button
              v-else-if="updatedResult?.updated"
              type="button"
              class="glass-btn glass-btn-gold"
              @click="$emit('reload')"
            >
              Reload Now
            </button>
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
  checking: { type: Boolean, default: false },
  updating: { type: Boolean, default: false },
  status: { type: Object, required: true },
  errorMessage: { type: String, default: '' },
  updatedResult: { type: Object, default: null }
});

const emit = defineEmits(['close', 'check', 'apply', 'reload']);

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
      if (!props.checking && !props.updating) {
        emit('check');
      }
    } else {
      window.removeEventListener('keydown', onKeydown);
    }
  }
);

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
});

const formattedCheckedAt = computed(() => {
  if (!props.status?.checkedAt) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).format(new Date(props.status.checkedAt));
  } catch {
    return '';
  }
});
</script>

<style scoped>
.update-card {
  width: min(520px, 100%);
  max-height: 85vh;
  display: flex;
  flex-direction: column;
}

.update-body {
  padding: 16px 20px 18px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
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

.status-dot.is-current {
  background: var(--status-saved);
  box-shadow: 0 0 6px rgba(59, 106, 71, 0.4);
}

.status-dot.is-update {
  background: var(--status-dirty);
  box-shadow: 0 0 7px rgba(168, 107, 24, 0.55);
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
  background: rgba(178, 135, 46, 0.18);
  color: var(--gold-700);
  border-color: rgba(147, 106, 27, 0.42);
  font-weight: 600;
}

.meta-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px;
}

.meta-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 10px;
  border-radius: var(--radius-xs);
  background: rgba(235, 221, 189, 0.5);
  border: 1px solid rgba(138, 101, 42, 0.2);
}

.meta-label {
  font-size: 10.5px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
}

.meta-val {
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 600;
  color: var(--gold-700);
}

.info-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--ink-secondary);
}

.checked-row {
  margin: 0;
  font-size: 11.5px;
  color: var(--ink-muted);
}

.commits-title {
  font-size: 11.5px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--gold-600);
}

.commits-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.commit-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12.5px;
  color: var(--ink-primary);
}

.commit-hash {
  font-family: var(--font-mono);
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 5px;
  background: rgba(147, 106, 27, 0.14);
  color: var(--gold-700);
  flex: 0 0 auto;
}

.commit-msg {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.commit-time {
  font-size: 11px;
  color: var(--ink-muted);
  flex: 0 0 auto;
}

.update-warning {
  margin: 0;
  padding: 9px 11px;
  border-radius: var(--radius-xs);
  background: rgba(178, 114, 25, 0.13);
  border: 1px solid rgba(178, 114, 25, 0.3);
  color: #7c4c0a;
  font-size: 12px;
  line-height: 1.5;
}

.update-error {
  margin: 0;
  padding: 9px 11px;
  border-radius: var(--radius-xs);
  background: var(--status-danger-bg);
  border: 1px solid rgba(156, 51, 40, 0.28);
  color: var(--status-danger);
  font-size: 12px;
  line-height: 1.5;
}

.update-success {
  margin: 0;
  padding: 9px 11px;
  border-radius: var(--radius-xs);
  background: rgba(59, 106, 71, 0.12);
  border: 1px solid rgba(59, 106, 71, 0.28);
  color: var(--status-saved);
  font-size: 12px;
  line-height: 1.5;
}

.update-success code {
  font-family: var(--font-mono);
  font-weight: 600;
}
</style>
