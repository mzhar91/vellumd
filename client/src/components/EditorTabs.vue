<template>
  <div v-if="tabs.length" class="tabs-bar no-print" role="tablist" aria-label="Open documents">
    <div ref="scrollerRef" class="tabs-scroller" @wheel.prevent="onWheelScroll">
      <div
        v-for="tab in enrichedTabs"
        :key="tab.path"
        role="tab"
        tabindex="0"
        class="tab-item"
        :class="{
          'is-active': tab.path === activePath,
          'is-dirty': dirtyPaths.has(tab.path)
        }"
        :aria-selected="tab.path === activePath"
        :title="tab.path"
        @click="$emit('select-tab', tab.path)"
        @keydown.enter.prevent="$emit('select-tab', tab.path)"
        @keydown.space.prevent="$emit('select-tab', tab.path)"
        @auxclick.middle.prevent="$emit('close-tab', tab.path)"
      >
        <span class="tab-icon" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 2h5.5L13 5.5V13a1 1 0 01-1 1H4a1 1 0 01-1-1V3a1 1 0 011-1z" />
            <path d="M9.5 2v3.5H13" />
          </svg>
        </span>

        <span class="tab-name">{{ tab.fileName }}</span>
        <span v-if="tab.folderHint" class="tab-folder">{{ tab.folderHint }}</span>

        <button
          type="button"
          class="tab-close-btn"
          :title="dirtyPaths.has(tab.path) ? 'Unsaved changes · Close tab' : 'Close tab'"
          :aria-label="`Close ${tab.fileName}`"
          @click.stop="$emit('close-tab', tab.path)"
        >
          <span v-if="dirtyPaths.has(tab.path)" class="tab-dirty-dot" aria-hidden="true"></span>
          <svg class="tab-close-icon" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
            <line x1="2.8" y1="2.8" x2="9.2" y2="9.2" />
            <line x1="9.2" y1="2.8" x2="2.8" y2="9.2" />
          </svg>
        </button>
      </div>
    </div>

    <div class="tabs-actions">
      <button
        type="button"
        class="tabs-action-btn"
        title="New Markdown tab"
        aria-label="New Markdown file"
        @click="$emit('new-file')"
      >
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
          <line x1="7" y1="2.5" x2="7" y2="11.5" />
          <line x1="2.5" y1="7" x2="11.5" y2="7" />
        </svg>
      </button>

      <button
        v-if="tabs.length > 1"
        type="button"
        class="tabs-action-btn"
        title="Close all tabs"
        aria-label="Close all open tabs"
        @click="$emit('close-all')"
      >
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
          <rect x="2" y="2.5" width="7.5" height="7.5" rx="1.5" />
          <path d="M5 11.5h5.5A1.5 1.5 0 0012 10V4.5" />
          <line x1="4.4" y1="4.9" x2="7.1" y2="7.6" />
          <line x1="7.1" y1="4.9" x2="4.4" y2="7.6" />
        </svg>
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue';

const props = defineProps({
  tabs: { type: Array, default: () => [] },
  activePath: { type: String, default: '' },
  dirtyPaths: { type: Object, required: true }
});

defineEmits(['select-tab', 'close-tab', 'close-all', 'new-file']);

const scrollerRef = ref(null);

const enrichedTabs = computed(() => {
  const nameCounts = new Map();
  const parsed = props.tabs.map((fullPath) => {
    const slashIdx = fullPath.lastIndexOf('/');
    const fileName = slashIdx === -1 ? fullPath : fullPath.slice(slashIdx + 1);
    const parentFolder = slashIdx === -1 ? '' : fullPath.slice(0, slashIdx);
    nameCounts.set(fileName, (nameCounts.get(fileName) || 0) + 1);
    return { path: fullPath, fileName, parentFolder };
  });

  return parsed.map((item) => ({
    ...item,
    folderHint: (nameCounts.get(item.fileName) || 0) > 1 ? item.parentFolder : ''
  }));
});

function onWheelScroll(event) {
  if (!scrollerRef.value) return;
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  scrollerRef.value.scrollLeft += delta;
}

watch(
  () => props.activePath,
  () => {
    nextTick(() => {
      const el = scrollerRef.value?.querySelector('.tab-item.is-active');
      el?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    });
  }
);
</script>

<style scoped>
.tabs-bar {
  flex: 0 0 auto;
  height: 38px;
  display: flex;
  align-items: stretch;
  background: rgba(227, 214, 184, 0.88);
  border-bottom: 1px solid var(--glass-divider);
  user-select: none;
}

.tabs-scroller {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: stretch;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
}

.tabs-scroller::-webkit-scrollbar {
  display: none;
}

.tab-item {
  position: relative;
  flex: 0 0 auto;
  max-width: 220px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px 0 12px;
  border-right: 1px solid rgba(138, 101, 42, 0.18);
  color: var(--ink-muted);
  font-size: 12.5px;
  cursor: pointer;
  transition: background var(--duration-fast) ease, color var(--duration-fast) ease;
}

.tab-item:hover {
  background: rgba(246, 238, 219, 0.55);
  color: var(--ink-primary);
}

.tab-item.is-active {
  background: #f6eedb;
  color: var(--gold-700);
  font-weight: 600;
}

.tab-item.is-active::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(90deg, var(--gold-500), var(--gold-400), var(--gold-500));
}

.tab-item.is-active::after {
  content: '';
  position: absolute;
  bottom: -1px;
  left: 0;
  right: 0;
  height: 1px;
  background: #f6eedb;
}

.tab-icon {
  display: inline-flex;
  align-items: center;
  color: var(--gold-500);
  opacity: 0.78;
  flex: 0 0 auto;
}

.tab-item.is-active .tab-icon {
  color: var(--gold-600);
  opacity: 1;
}

.tab-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tab-folder {
  font-size: 11px;
  color: var(--ink-subtle);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 72px;
}

.tab-close-btn {
  appearance: none;
  border: 0;
  background: transparent;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  padding: 0;
  margin-left: 2px;
  flex: 0 0 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-muted);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, opacity 120ms ease;
}

.tab-close-btn:hover {
  background: rgba(138, 101, 42, 0.18);
  color: var(--gold-700);
}

.tab-close-icon {
  opacity: 0;
  transition: opacity 120ms ease;
}

.tab-item:hover .tab-close-icon,
.tab-item.is-active .tab-close-icon,
.tab-close-btn:focus-visible .tab-close-icon {
  opacity: 1;
}

/* When dirty, show dot by default and swap to X on hover */
.tab-item.is-dirty .tab-close-icon {
  display: none;
}

.tab-item.is-dirty .tab-close-btn:hover .tab-close-icon,
.tab-item.is-dirty .tab-close-btn:focus-visible .tab-close-icon {
  display: block;
  opacity: 1;
}

.tab-dirty-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--status-dirty);
  box-shadow: 0 0 4px rgba(168, 107, 24, 0.4);
}

.tab-item.is-dirty .tab-close-btn:hover .tab-dirty-dot,
.tab-item.is-dirty .tab-close-btn:focus-visible .tab-dirty-dot {
  display: none;
}

.tabs-actions {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0 7px;
  border-left: 1px solid rgba(138, 101, 42, 0.18);
}

.tabs-action-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  width: 26px;
  height: 26px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-muted);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}

.tabs-action-btn:hover {
  background: var(--glass-hover);
  border-color: rgba(212, 175, 69, 0.24);
  color: var(--gold-700);
}
</style>
