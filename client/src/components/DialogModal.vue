<template>
  <Teleport to="body">
    <Transition name="vellum-modal">
      <div
        v-if="open"
        class="vellum-modal-backdrop no-print"
        @click.self="$emit('cancel')"
        @keydown.escape.prevent="$emit('cancel')"
      >
        <form
          class="dialog-card vellum-modal-card"
          :class="{ 'is-danger': danger }"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          @submit.prevent="submit"
        >
          <div class="vellum-modal-head">
            <span class="vellum-modal-icon" :class="{ 'is-danger': danger }" aria-hidden="true">
              <!-- Danger / Delete icon -->
              <svg v-if="danger" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3.5 5h11M6.8 5V3.4h4.4V5M5 5l.6 9.2a1.2 1.2 0 001.2 1.1h4.4a1.2 1.2 0 001.2-1.1L13 5" />
                <line x1="7.5" y1="8" x2="7.5" y2="12.2" />
                <line x1="10.5" y1="8" x2="10.5" y2="12.2" />
              </svg>
              <!-- Folder icon -->
              <svg v-else-if="icon === 'folder'" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2.5 5A1.5 1.5 0 014 3.5h3.2l1.5 1.7H14A1.5 1.5 0 0115.5 6.7v6.8A1.5 1.5 0 0114 15H4a1.5 1.5 0 01-1.5-1.5V5z" />
              </svg>
              <!-- Rename / Edit icon -->
              <svg v-else-if="icon === 'rename'" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12.2 3.2l2.6 2.6-8.4 8.4-3.2.6.6-3.2 8.4-8.4z" />
              </svg>
              <!-- Default Document icon -->
              <svg v-else width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4.5 2.5h5.8L14 6.2v8.8a1.2 1.2 0 01-1.2 1.2H4.5a1.2 1.2 0 01-1.2-1.2V3.7a1.2 1.2 0 011.2-1.2z" />
                <path d="M10 2.5v4h4" />
                <line x1="6.5" y1="10.2" x2="11.5" y2="10.2" />
                <line x1="9" y1="7.7" x2="9" y2="12.7" />
              </svg>
            </span>

            <div class="vellum-modal-heading">
              <span class="vellum-modal-eyebrow" :class="{ 'is-danger': danger }">
                {{ eyebrow || (danger ? 'Confirm Action' : 'Workspace Prompt') }}
              </span>
              <h3 class="vellum-modal-title">{{ title }}</h3>
            </div>

            <button
              type="button"
              class="glass-btn glass-btn-icon"
              title="Close (Esc)"
              aria-label="Close modal"
              @click="$emit('cancel')"
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <line x1="4" y1="4" x2="12" y2="12" />
                <line x1="12" y1="4" x2="4" y2="12" />
              </svg>
            </button>
          </div>

          <div class="dialog-body">
            <p v-if="description" class="dialog-desc">{{ description }}</p>

            <div v-if="mode === 'input'" class="dialog-field">
              <input
                ref="inputRef"
                v-model="localValue"
                type="text"
                class="glass-input dialog-input"
                :placeholder="placeholder"
                autocomplete="off"
                @keydown.escape.prevent="$emit('cancel')"
              />
              <p v-if="errorMessage" class="dialog-error">{{ errorMessage }}</p>
            </div>
            <p v-else-if="errorMessage" class="dialog-error">{{ errorMessage }}</p>
          </div>

          <div class="vellum-modal-foot">
            <button type="button" class="glass-btn" @click="$emit('cancel')">Cancel</button>
            <button
              ref="confirmBtnRef"
              type="submit"
              class="glass-btn"
              :class="danger ? 'glass-btn-danger' : 'glass-btn-gold'"
              :disabled="busy"
            >
              {{ busy ? 'Working…' : confirmLabel }}
            </button>
          </div>
        </form>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, watch, nextTick, onUnmounted } from 'vue';

const props = defineProps({
  open: { type: Boolean, default: false },
  mode: { type: String, default: 'input' }, // 'input' | 'confirm'
  eyebrow: { type: String, default: '' },
  icon: { type: String, default: 'file' }, // 'file' | 'folder' | 'rename' | 'danger'
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  initialValue: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  confirmLabel: { type: String, default: 'Confirm' },
  danger: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
  errorMessage: { type: String, default: '' }
});

const emit = defineEmits(['confirm', 'cancel']);
const inputRef = ref(null);
const confirmBtnRef = ref(null);
const localValue = ref('');

function onKeydown(event) {
  if (props.open && event.key === 'Escape') {
    event.preventDefault();
    emit('cancel');
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      window.addEventListener('keydown', onKeydown);
      localValue.value = props.initialValue || '';
      nextTick(() => {
        if (props.mode === 'input' && inputRef.value) {
          inputRef.value.focus();
          inputRef.value.select();
        } else if (confirmBtnRef.value) {
          confirmBtnRef.value.focus();
        }
      });
    } else {
      window.removeEventListener('keydown', onKeydown);
    }
  }
);

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
});

function submit() {
  emit('confirm', localValue.value);
}
</script>

<style scoped>
.dialog-card {
  width: min(448px, 100%);
  display: flex;
  flex-direction: column;
}

.dialog-body {
  padding: 16px 20px 18px;
}

.dialog-desc {
  margin: 0 0 14px;
  font-size: 13px;
  line-height: 1.58;
  color: var(--ink-secondary);
}

.dialog-body > .dialog-desc:last-child {
  margin-bottom: 2px;
}

.dialog-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dialog-input {
  height: 40px;
  font-family: var(--font-mono);
  font-size: 13px;
  padding: 0 13px;
}

.dialog-error {
  margin: 2px 0 0;
  padding: 7px 10px;
  border-radius: var(--radius-xs);
  background: var(--status-danger-bg);
  border: 1px solid rgba(228, 108, 96, 0.25);
  font-size: 12px;
  color: var(--status-danger);
}
</style>
