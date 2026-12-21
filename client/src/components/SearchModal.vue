<template>
  <Teleport to="body">
    <Transition name="vellum-modal">
      <div v-if="open" class="vellum-modal-backdrop search-backdrop no-print" @click.self="$emit('close')">
        <div class="search-dialog vellum-modal-card" role="dialog" aria-modal="true" aria-label="Search workspace">
        <div class="search-input-wrap">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
            <circle cx="7" cy="7" r="4.8" />
            <line x1="10.7" y1="10.7" x2="14" y2="14" />
          </svg>
          <input
            ref="inputRef"
            v-model="query"
            type="search"
            class="search-field"
            placeholder="Search files, content, or headings…"
            @keydown.escape="$emit('close')"
          />
          <button type="button" class="glass-btn esc-btn" @click="$emit('close')">Esc</button>
        </div>

        <div class="search-results">
          <!-- Matching headings in active document -->
          <div v-if="matchedHeadings.length" class="result-section">
            <div class="result-label">In current document</div>
            <button
              v-for="item in matchedHeadings"
              :key="item.id"
              type="button"
              class="result-row"
              @click="selectHeading(item.id)"
            >
              <span class="result-badge">H{{ item.level }}</span>
              <span class="result-title">{{ item.text }}</span>
            </button>
          </div>

          <!-- Workspace search results -->
          <div class="result-section">
            <div class="result-label">
              {{ searching ? 'Searching workspace…' : query.trim() ? 'Workspace matches' : 'Type to search across all Markdown files' }}
            </div>

            <div v-if="query.trim() && !searching && !results.length" class="result-empty">
              No matches found for "{{ query.trim() }}".
            </div>

            <button
              v-for="res in results"
              :key="res.path"
              type="button"
              class="result-row is-file"
              @click="selectFile(res.path)"
            >
              <div class="result-file-top">
                <span class="result-title">{{ res.name }}</span>
                <span class="result-path">{{ res.path }}</span>
              </div>
              <div v-if="res.matches?.length" class="result-snippets">
                <div v-for="m in res.matches" :key="m.line" class="snippet-line">
                  <span class="snippet-ln">L{{ m.line }}</span>
                  <span class="snippet-text">{{ m.snippet }}</span>
                </div>
              </div>
            </button>
          </div>
        </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue';
import { workspaceApi } from '../services/api.js';

const props = defineProps({
  open: { type: Boolean, default: false },
  toc: { type: Array, default: () => [] }
});

const emit = defineEmits(['close', 'open-file', 'jump-heading']);

const inputRef = ref(null);
const query = ref('');
const results = ref([]);
const searching = ref(false);

let debounceTimer = null;

const matchedHeadings = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return props.toc.slice(0, 6);
  return props.toc.filter((h) => h.text.toLowerCase().includes(q)).slice(0, 8);
});

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      query.value = '';
      results.value = [];
      nextTick(() => inputRef.value?.focus());
    }
  }
);

watch(query, (val) => {
  clearTimeout(debounceTimer);
  const trimmed = val.trim();
  if (!trimmed) {
    results.value = [];
    searching.value = false;
    return;
  }

  searching.value = true;
  debounceTimer = setTimeout(async () => {
    try {
      const data = await workspaceApi.search(trimmed);
      if (query.value.trim() === trimmed) {
        results.value = data.results || [];
      }
    } catch {
      results.value = [];
    } finally {
      searching.value = false;
    }
  }, 180);
});

function selectFile(path) {
  emit('open-file', path);
  emit('close');
}

function selectHeading(id) {
  emit('jump-heading', id);
  emit('close');
}
</script>

<style scoped>
.search-backdrop {
  align-items: flex-start;
  padding-top: 11vh;
}

.search-dialog {
  width: min(600px, calc(100vw - 32px));
  max-height: 70vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.search-input-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--glass-divider);
  color: var(--gold-600);
}

.search-field {
  flex: 1 1 auto;
  border: 0;
  background: transparent;
  font-size: 15px;
  color: var(--ink-primary);
}

.search-field:focus {
  outline: none;
}

.esc-btn {
  height: 25px;
  padding: 0 9px;
  font-size: 11px;
  color: var(--ink-muted);
}

.search-results {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 10px;
}

.result-section + .result-section {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--glass-divider);
}

.result-label {
  padding: 4px 10px 6px;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
}

.result-empty {
  padding: 14px 10px;
  font-size: 13px;
  color: var(--ink-muted);
}

.result-row {
  appearance: none;
  width: 100%;
  border: 1px solid transparent;
  background: transparent;
  text-align: left;
  padding: 8px 10px;
  border-radius: 10px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: background 120ms ease, border-color 120ms ease;
}

.result-row.is-file {
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
}

.result-row:hover {
  background: var(--glass-hover);
  border-color: rgba(176, 134, 52, 0.22);
}

.result-badge {
  font-family: var(--font-mono);
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(196, 154, 69, 0.16);
  color: var(--gold-700);
}

.result-file-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.result-title {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--ink-primary);
}

.result-path {
  font-size: 11.5px;
  color: var(--ink-muted);
  font-family: var(--font-mono);
}

.result-snippets {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.snippet-line {
  display: flex;
  gap: 8px;
  font-size: 12px;
  color: var(--ink-secondary);
}

.snippet-ln {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--gold-600);
  flex: 0 0 auto;
}

.snippet-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
