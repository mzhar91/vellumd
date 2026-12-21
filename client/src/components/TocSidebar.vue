<template>
  <aside class="sidebar-right glass-panel no-print" aria-label="Table of contents">
    <div class="toc-head">
      <span class="toc-eyebrow">Outline</span>
      <span v-if="items.length" class="toc-count">{{ items.length }}</span>
    </div>

    <nav class="toc-scroll" aria-label="Document sections">
      <div v-if="!items.length" class="toc-empty">
        Add headings (<code>#</code>, <code>##</code>) to generate a live outline.
      </div>
      <ul v-else class="toc-list">
        <li
          v-for="item in items"
          :key="item.id"
          class="toc-item"
          :class="[`level-${item.level}`, { 'is-active': activeId === item.id }]"
        >
          <a
            :href="`#${item.id}`"
            class="toc-link"
            @click.prevent="$emit('jump', item.id)"
          >
            {{ item.text }}
          </a>
        </li>
      </ul>
    </nav>
  </aside>
</template>

<script setup>
defineProps({
  items: { type: Array, default: () => [] },
  activeId: { type: String, default: '' }
});

defineEmits(['jump']);
</script>

<style scoped>
.sidebar-right {
  width: 232px;
  flex: 0 0 232px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.toc-head {
  padding: 15px 15px 11px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--glass-divider);
}

.toc-eyebrow {
  font-size: 10.5px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--gold-600);
}

.toc-count {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  background: rgba(196, 154, 69, 0.14);
  color: var(--gold-700);
  font-weight: 500;
}

.toc-scroll {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 10px 10px 16px;
}

.toc-empty {
  padding: 20px 8px;
  font-size: 12.5px;
  color: var(--ink-muted);
  line-height: 1.55;
}

.toc-empty code {
  font-family: var(--font-mono);
  color: var(--gold-700);
}

.toc-list {
  margin: 0;
  padding: 0;
  list-style: none;
  border-left: 1px solid rgba(176, 134, 52, 0.18);
  margin-left: 4px;
}

.toc-item {
  position: relative;
}

.toc-link {
  display: block;
  padding: 5px 10px 5px 12px;
  font-size: 12.5px;
  line-height: 1.4;
  color: var(--ink-secondary);
  text-decoration: none;
  border-radius: 0 8px 8px 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 140ms ease, background 140ms ease;
}

.toc-link:hover {
  color: var(--ink-primary);
  background: var(--glass-hover);
}

.toc-item.level-2 .toc-link {
  padding-left: 16px;
}

.toc-item.level-3 .toc-link {
  padding-left: 26px;
  font-size: 12px;
  color: var(--ink-muted);
}

.toc-item.level-4 .toc-link {
  padding-left: 34px;
  font-size: 11.5px;
  color: var(--ink-muted);
}

.toc-item.is-active::before {
  content: '';
  position: absolute;
  left: -1.5px;
  top: 4px;
  bottom: 4px;
  width: 2.5px;
  border-radius: 99px;
  background: var(--gold-500);
}

.toc-item.is-active .toc-link {
  color: var(--gold-700);
  font-weight: 600;
  background: rgba(178, 135, 46, 0.14);
}
</style>
