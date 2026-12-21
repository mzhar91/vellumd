<template>
  <aside
    class="sidebar-left glass-panel no-print"
    :class="{ 'is-collapsed': collapsed }"
    aria-label="Workspace files"
  >
    <!-- Minimized Rail View -->
    <div v-if="collapsed" class="sidebar-rail">
      <button
        type="button"
        class="glass-btn glass-btn-icon rail-expand-btn"
        title="Expand workspace (⌘\)"
        aria-label="Expand workspace"
        @click="$emit('toggle-collapse')"
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M6 3.5L10.5 8L6 12.5" />
          <line x1="2.8" y1="3" x2="2.8" y2="13" />
        </svg>
      </button>

      <span class="rail-divider" aria-hidden="true"></span>

      <button
        type="button"
        class="glass-btn glass-btn-icon"
        title="Upload .md file(s)"
        aria-label="Upload markdown file"
        @click="$emit('upload-file', '')"
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
          <path d="M8 10V2.5" />
          <path d="M5.2 5.3L8 2.5l2.8 2.8" />
          <path d="M2.5 11.5v1.3a1.2 1.2 0 001.2 1.2h8.6a1.2 1.2 0 001.2-1.2v-1.3" />
        </svg>
      </button>

      <button
        type="button"
        class="glass-btn glass-btn-icon"
        title="New Markdown file"
        aria-label="New Markdown file"
        @click="$emit('new-file', '')"
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 2h5.2L12.5 5.3V13a1 1 0 01-1 1H4a1 1 0 01-1-1V3a1 1 0 011-1z" />
          <line x1="8" y1="7" x2="8" y2="11" />
          <line x1="6" y1="9" x2="10" y2="9" />
        </svg>
      </button>

      <button
        type="button"
        class="glass-btn glass-btn-icon"
        title="New folder"
        aria-label="New folder"
        @click="$emit('new-folder')"
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
          <path d="M2 4.3A1.4 1.4 0 013.4 2.9h2.8l1.3 1.5h5.1A1.4 1.4 0 0114 5.8v6.2a1.4 1.4 0 01-1.4 1.4H3.4A1.4 1.4 0 012 12V4.3z" />
          <line x1="8" y1="7.2" x2="8" y2="10.8" />
          <line x1="6.2" y1="9" x2="9.8" y2="9" />
        </svg>
      </button>

      <button
        type="button"
        class="rail-label-btn"
        title="Expand workspace (⌘\)"
        aria-label="Expand workspace"
        @click="$emit('toggle-collapse')"
      >
        <span class="rail-label">Workspace</span>
      </button>
    </div>

    <!-- Expanded Workspace View -->
    <template v-else>
      <div class="sidebar-head">
        <div class="sidebar-title-group">
          <span class="sidebar-eyebrow">Workspace</span>
          <span class="sidebar-folder-name" :title="workspaceName">{{ workspaceName }}</span>
        </div>
        <div class="sidebar-head-actions">
          <button
            type="button"
            class="glass-btn glass-btn-icon"
            title="New Markdown file"
            aria-label="New Markdown file"
            @click="$emit('new-file', '')"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 2h5.2L12.5 5.3V13a1 1 0 01-1 1H4a1 1 0 01-1-1V3a1 1 0 011-1z" />
              <line x1="8" y1="7" x2="8" y2="11" />
              <line x1="6" y1="9" x2="10" y2="9" />
            </svg>
          </button>
          <button
            type="button"
            class="glass-btn glass-btn-icon"
            title="New folder"
            aria-label="New folder"
            @click="$emit('new-folder')"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
              <path d="M2 4.3A1.4 1.4 0 013.4 2.9h2.8l1.3 1.5h5.1A1.4 1.4 0 0114 5.8v6.2a1.4 1.4 0 01-1.4 1.4H3.4A1.4 1.4 0 012 12V4.3z" />
              <line x1="8" y1="7.2" x2="8" y2="10.8" />
              <line x1="6.2" y1="9" x2="9.8" y2="9" />
            </svg>
          </button>
          <button
            type="button"
            class="glass-btn glass-btn-icon"
            title="Upload .md file(s)"
            aria-label="Upload markdown file"
            @click="$emit('upload-file', '')"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
              <path d="M8 10V2.5" />
              <path d="M5.2 5.3L8 2.5l2.8 2.8" />
              <path d="M2.5 11.5v1.3a1.2 1.2 0 001.2 1.2h8.6a1.2 1.2 0 001.2-1.2v-1.3" />
            </svg>
          </button>
          <button
            type="button"
            class="glass-btn glass-btn-icon"
            title="Refresh workspace"
            aria-label="Refresh workspace"
            @click="$emit('refresh')"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
              <path d="M13.3 8a5.3 5.3 0 11-1.3-3.5" />
              <path d="M13.3 2.5v2.7h-2.7" />
            </svg>
          </button>
          <button
            type="button"
            class="glass-btn glass-btn-icon"
            title="Minimize workspace (⌘\)"
            aria-label="Minimize workspace"
            @click="$emit('toggle-collapse')"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M10 3.5L5.5 8L10 12.5" />
              <line x1="13.2" y1="3" x2="13.2" y2="13" />
            </svg>
          </button>
        </div>
      </div>

      <div class="sidebar-filter">
        <input
          v-model="filterQuery"
          type="search"
          class="glass-input filter-input"
          placeholder="Filter files…"
          aria-label="Filter files by name"
        />
      </div>

      <div class="sidebar-scroll">
        <div v-if="loading" class="sidebar-empty">Loading files…</div>
        <div v-else-if="!filteredTree.length" class="sidebar-empty">
          <p>{{ filterQuery ? 'No matching files.' : 'No Markdown files yet.' }}</p>
          <div v-if="!filterQuery" class="empty-actions">
            <button type="button" class="glass-btn" @click="$emit('new-file', '')">
              Create note
            </button>
            <button type="button" class="glass-btn glass-btn-gold" @click="$emit('upload-file', '')">
              Upload .md
            </button>
          </div>
        </div>
        <ul v-else class="tree-root">
          <FileTreeNode
            v-for="node in filteredTree"
            :key="node.path"
            :node="node"
            :depth="0"
            :active-path="activePath"
            :expanded-folders="effectiveExpanded"
            @select-file="$emit('select-file', $event)"
            @toggle-folder="$emit('toggle-folder', $event)"
            @new-in-folder="$emit('new-file', $event)"
            @upload-to-folder="$emit('upload-file', $event)"
            @rename="$emit('rename', $event)"
            @delete="$emit('delete', $event)"
          />
        </ul>
      </div>

      <div class="sidebar-foot">
        <button
          type="button"
          class="upload-foot-btn"
          @click="$emit('upload-file', '')"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M8 10V2.5" />
            <path d="M5.2 5.3L8 2.5l2.8 2.8" />
            <path d="M2.5 11.5v1.3a1.2 1.2 0 001.2 1.2h8.6a1.2 1.2 0 001.2-1.2v-1.3" />
          </svg>
          <span>Upload <code>.md</code> file</span>
        </button>
        <span class="foot-hint">or drag &amp; drop anywhere</span>
      </div>
    </template>
  </aside>
</template>

<script setup>
import { ref, computed } from 'vue';
import FileTreeNode from './FileTreeNode.vue';

const props = defineProps({
  workspaceName: { type: String, default: 'documents' },
  tree: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  activePath: { type: String, default: '' },
  expandedFolders: { type: Object, required: true },
  collapsed: { type: Boolean, default: false }
});

defineEmits([
  'select-file',
  'toggle-folder',
  'new-file',
  'new-folder',
  'upload-file',
  'rename',
  'delete',
  'refresh',
  'toggle-collapse'
]);

const filterQuery = ref('');

function filterNodes(nodes, needle, autoExpandSet) {
  const result = [];
  for (const node of nodes) {
    if (node.type === 'file') {
      if (node.name.toLowerCase().includes(needle) || node.path.toLowerCase().includes(needle)) {
        result.push(node);
      }
    } else if (node.type === 'folder') {
      const children = filterNodes(node.children || [], needle, autoExpandSet);
      if (node.name.toLowerCase().includes(needle) || children.length > 0) {
        autoExpandSet.add(node.path);
        result.push({ ...node, children });
      }
    }
  }
  return result;
}

const filteredBundle = computed(() => {
  const needle = filterQuery.value.trim().toLowerCase();
  if (!needle) {
    return { nodes: props.tree, expanded: props.expandedFolders };
  }
  const expanded = new Set(props.expandedFolders);
  const nodes = filterNodes(props.tree, needle, expanded);
  return { nodes, expanded };
});

const filteredTree = computed(() => filteredBundle.value.nodes);
const effectiveExpanded = computed(() => filteredBundle.value.expanded);
</script>

<style scoped>
.sidebar-left {
  width: 268px;
  flex: 0 0 268px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition: width 220ms var(--ease-fluid), flex-basis 220ms var(--ease-fluid);
}

.sidebar-left.is-collapsed {
  width: 46px;
  flex: 0 0 46px;
}

.sidebar-rail {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 10px 6px 14px;
  gap: 6px;
}

.rail-divider {
  width: 22px;
  height: 1px;
  background: var(--glass-divider);
  margin: 2px 0;
}

.rail-label-btn {
  margin-top: auto;
  appearance: none;
  border: 0;
  background: transparent;
  padding: 10px 4px;
  cursor: pointer;
  border-radius: 10px;
  color: var(--gold-600);
  transition: background var(--duration-fast) ease, color var(--duration-fast) ease;
}

.rail-label-btn:hover {
  background: var(--glass-hover);
  color: var(--gold-700);
}

.rail-label {
  display: block;
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  font-size: 10.5px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.12em;
}

.sidebar-head {
  padding: 13px 10px 10px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  border-bottom: 1px solid var(--glass-divider);
}

.sidebar-title-group {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.sidebar-eyebrow {
  font-size: 10.5px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--gold-600);
}

.sidebar-folder-name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sidebar-head-actions {
  display: flex;
  align-items: center;
  gap: 1px;
  flex: 0 0 auto;
}

.sidebar-head-actions .glass-btn-icon {
  width: 28px;
  height: 28px;
}

.sidebar-filter {
  padding: 10px 12px 6px;
}

.filter-input {
  height: 30px;
  font-size: 12.5px;
  border-radius: var(--radius-sm);
}

.sidebar-scroll {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 4px 8px 12px;
}

.tree-root {
  margin: 0;
  padding: 0;
}

.sidebar-empty {
  padding: 28px 14px;
  text-align: center;
  color: var(--ink-muted);
  font-size: 12.5px;
}

.sidebar-empty p {
  margin: 0 0 12px;
}

.empty-actions {
  display: flex;
  justify-content: center;
  gap: 8px;
  flex-wrap: wrap;
}

.sidebar-foot {
  padding: 10px 12px;
  border-top: 1px solid var(--glass-divider);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}

.upload-foot-btn {
  width: 100%;
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  border: 1px dashed var(--glass-border-gold);
  background: var(--vellum-sheet);
  color: var(--ink-secondary);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background var(--duration-fast) ease, border-color var(--duration-fast) ease, color var(--duration-fast) ease;
}

.upload-foot-btn:hover {
  background: var(--vellum-recessed);
  border-color: var(--gold-500);
  color: var(--ink-primary);
}

.upload-foot-btn code {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--gold-700);
}

.foot-hint {
  font-size: 11px;
  color: var(--ink-muted);
}

@media (max-width: 780px) {
  .sidebar-left.is-collapsed {
    display: none;
  }
}
</style>
