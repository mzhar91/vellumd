<template>
  <Teleport to="body">
    <Transition name="vellum-modal">
      <div v-if="open" class="vellum-modal-backdrop no-print" @click.self="$emit('cancel')">
        <div class="reset-card vellum-modal-card is-danger" role="dialog" aria-modal="true" aria-label="Reset Workspace Data">
          <div class="vellum-modal-head">
            <span class="vellum-modal-icon is-danger" aria-hidden="true">
              <svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 5h12" />
                <path d="M6.5 5V3.5a1 1 0 011-1h3a1 1 0 011 1V5" />
                <path d="M4.8 5l.7 9.2a1.3 1.3 0 001.3 1.3h4.4a1.3 1.3 0 001.3-1.3L13.2 5" />
              </svg>
            </span>

            <div class="vellum-modal-heading">
              <span class="vellum-modal-eyebrow is-danger">Fresh Start · Browser Storage Only</span>
              <h3 class="vellum-modal-title">Reset Workspace Data?</h3>
            </div>

            <button
              type="button"
              class="glass-btn glass-btn-icon"
              title="Close (Esc)"
              aria-label="Close reset dialog"
              @click="$emit('cancel')"
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <line x1="4" y1="4" x2="12" y2="12" />
                <line x1="12" y1="4" x2="4" y2="12" />
              </svg>
            </button>
          </div>

          <div class="reset-body">
            <p class="reset-desc">
              This clears all cached files, folders, open tabs, and saved sync links stored in this browser
              so Vellum MD starts completely fresh. Files inside your online GitHub repo, Google Drive, or local disk are
              <strong>never</strong> modified or deleted.
            </p>

            <button
              type="button"
              role="switch"
              :aria-checked="includeStarter"
              class="vellum-switch-row"
              :class="{ 'is-on': includeStarter }"
              @click="includeStarter = !includeStarter"
            >
              <span>Include starter guide notes after reset (leave off for completely blank)</span>
              <span class="vellum-switch-track" aria-hidden="true">
                <span class="vellum-switch-thumb"></span>
              </span>
            </button>
          </div>

          <div class="vellum-modal-foot">
            <button type="button" class="glass-btn" :disabled="busy" @click="$emit('cancel')">
              Cancel
            </button>
            <button
              type="button"
              class="glass-btn glass-btn-danger"
              :disabled="busy"
              @click="$emit('confirm', { includeStarter })"
            >
              {{ busy ? 'Resetting…' : 'Reset Workspace' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, watch, onUnmounted } from 'vue';

const props = defineProps({
  open: { type: Boolean, default: false },
  busy: { type: Boolean, default: false }
});

const emit = defineEmits(['cancel', 'confirm']);
const includeStarter = ref(false);

function onKeydown(event) {
  if (props.open && !props.busy && event.key === 'Escape') {
    event.preventDefault();
    emit('cancel');
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      includeStarter.value = false;
      window.addEventListener('keydown', onKeydown);
    } else {
      window.removeEventListener('keydown', onKeydown);
    }
  }
);

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
});
</script>

<style scoped>
.reset-card {
  width: min(460px, 100%);
  display: flex;
  flex-direction: column;
}

.reset-body {
  padding: 16px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.reset-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--ink-secondary);
}
</style>
