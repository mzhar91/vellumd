<template>
  <li class="tree-item">
    <div
      class="tree-row"
      :class="{
        'is-active': node.type === 'file' && node.path === activePath,
        'is-folder': node.type === 'folder'
      }"
      :style="{ paddingLeft: `${10 + depth * 15}px` }"
      role="button"
      tabindex="0"
      @click="handleClick"
      @keydown.enter.prevent="handleClick"
      @keydown.space.prevent="handleClick"
    >
      <span class="tree-chevron" aria-hidden="true">
        <svg
          v-if="node.type === 'folder'"
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          :class="{ 'is-open': isExpanded }"
        >
          <path d="M4.5 2.5L8 6L4.5 9.5" />
        </svg>
      </span>

      <span class="tree-icon" aria-hidden="true">
        <svg
          v-if="node.type === 'folder'"
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M2 4.2A1.5 1.5 0 013.5 2.7h2.7l1.4 1.6h4.9A1.5 1.5 0 0114 5.8v6.2a1.5 1.5 0 01-1.5 1.5h-9A1.5 1.5 0 012 12V4.2z" />
        </svg>
        <svg
          v-else
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M4 2h5.5L13 5.5V13a1 1 0 01-1 1H4a1 1 0 01-1-1V3a1 1 0 011-1z" />
          <path d="M9.5 2v3.5H13" />
        </svg>
      </span>

      <span class="tree-label" :title="node.path">{{ displayName }}</span>

      <span class="tree-actions" @click.stop>
        <button
          v-if="node.type === 'folder'"
          type="button"
          class="tree-action-btn"
          title="Upload .md to folder"
          aria-label="Upload markdown file to folder"
          @click="$emit('upload-to-folder', node.path)"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
            <path d="M6 8V2.3" />
            <path d="M3.8 4.4L6 2.2l2.2 2.2" />
            <path d="M2 8.8v.8A1 1 0 003 10.5h6a1 1 0 001-.9v-.8" />
          </svg>
        </button>
        <button
          v-if="node.type === 'folder'"
          type="button"
          class="tree-action-btn"
          title="New file in folder"
          aria-label="New file in folder"
          @click="$emit('new-in-folder', node.path)"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
            <line x1="6" y1="2.2" x2="6" y2="9.8" />
            <line x1="2.2" y1="6" x2="9.8" y2="6" />
          </svg>
        </button>
        <button
          type="button"
          class="tree-action-btn"
          title="Rename"
          aria-label="Rename"
          @click="$emit('rename', node)"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
            <path d="M8.5 1.8l1.7 1.7-6.1 6.1-2.1.4.4-2.1 6.1-6.1z" />
          </svg>
        </button>
        <button
          type="button"
          class="tree-action-btn is-danger"
          title="Delete"
          aria-label="Delete"
          @click="$emit('delete', node)"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
            <path d="M2.5 3.3h7M4.5 3.3V2.2h3v1.1M3.4 3.3l.4 6.6h4.4l.4-6.6" />
          </svg>
        </button>
      </span>
    </div>

    <ul v-if="node.type === 'folder' && isExpanded && node.children?.length" class="tree-children">
      <FileTreeNode
        v-for="child in node.children"
        :key="child.path"
        :node="child"
        :depth="depth + 1"
        :active-path="activePath"
        :expanded-folders="expandedFolders"
        @select-file="$emit('select-file', $event)"
        @toggle-folder="$emit('toggle-folder', $event)"
        @new-in-folder="$emit('new-in-folder', $event)"
        @upload-to-folder="$emit('upload-to-folder', $event)"
        @rename="$emit('rename', $event)"
        @delete="$emit('delete', $event)"
      />
    </ul>
  </li>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  node: { type: Object, required: true },
  depth: { type: Number, default: 0 },
  activePath: { type: String, default: '' },
  expandedFolders: { type: Object, required: true }
});

const emit = defineEmits(['select-file', 'toggle-folder', 'new-in-folder', 'upload-to-folder', 'rename', 'delete']);

const isExpanded = computed(() => props.expandedFolders.has(props.node.path));

const displayName = computed(() =>
  props.node.type === 'file' ? props.node.name.replace(/\.(md|markdown)$/i, '') : props.node.name
);

function handleClick() {
  if (props.node.type === 'folder') {
    emit('toggle-folder', props.node.path);
  } else {
    emit('select-file', props.node.path);
  }
}
</script>

<style scoped>
.tree-item {
  list-style: none;
}

.tree-children {
  margin: 0;
  padding: 0;
}

.tree-row {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 31px;
  padding-right: 8px;
  margin: 1px 0;
  border-radius: 10px;
  border: 1px solid transparent;
  color: var(--ink-secondary);
  font-size: 13px;
  cursor: pointer;
  user-select: none;
  transition: background 140ms ease, color 140ms ease, border-color 140ms ease;
}

.tree-row:hover {
  background: var(--glass-hover);
  color: var(--ink-primary);
}

.tree-row.is-active {
  background: linear-gradient(180deg, rgba(255, 251, 241, 0.92) 0%, rgba(238, 224, 192, 0.85) 100%);
  border-color: rgba(138, 101, 42, 0.34);
  box-shadow: 0 1px 5px rgba(68, 48, 20, 0.09), inset 0 1px 0 rgba(255, 253, 246, 0.9);
  color: var(--gold-700);
  font-weight: 600;
}

.tree-chevron {
  width: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-subtle);
  flex: 0 0 12px;
}

.tree-chevron svg {
  transition: transform 160ms var(--ease-fluid);
}

.tree-chevron svg.is-open {
  transform: rotate(90deg);
}

.tree-icon {
  display: inline-flex;
  align-items: center;
  color: var(--gold-500);
  opacity: 0.85;
  flex: 0 0 auto;
}

.tree-row.is-folder .tree-icon {
  color: var(--gold-400);
}

.tree-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree-actions {
  display: none;
  align-items: center;
  gap: 2px;
  flex: 0 0 auto;
}

.tree-row:hover .tree-actions,
.tree-row:focus-within .tree-actions {
  display: inline-flex;
}

.tree-action-btn {
  appearance: none;
  border: 0;
  background: transparent;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-muted);
  cursor: pointer;
}

.tree-action-btn:hover {
  background: rgba(176, 134, 52, 0.16);
  color: var(--gold-700);
}

.tree-action-btn.is-danger:hover {
  background: var(--status-danger-bg);
  color: var(--status-danger);
}
</style>
