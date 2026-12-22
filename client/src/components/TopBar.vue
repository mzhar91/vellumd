<template>
  <header class="topbar-shell no-print">
    <div class="topbar-inner glass-bar">
      <!-- Left: Sidebar toggle + Brand + Optional Breadcrumb -->
      <div class="topbar-left">
        <button
          type="button"
          class="glass-btn glass-btn-icon"
          :class="{ 'is-active': sidebarOpen }"
          :title="sidebarOpen ? 'Minimize workspace (⌘\\)' : 'Expand workspace (⌘\\)'"
          aria-label="Minimize or expand workspace sidebar"
          @click="$emit('toggle-sidebar')"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="2.5" width="12" height="11" rx="2.2" />
            <line x1="6" y1="2.5" x2="6" y2="13.5" />
          </svg>
        </button>

        <div class="brand-mark" aria-label="Vellum MD">
          <span class="brand-emblem" aria-hidden="true">
            <img :src="logoIcon" alt="" class="brand-logo-img" />
          </span>
          <span class="brand-name hide-xs">Vellum <span class="brand-md">MD</span></span>
        </div>

        <span class="topbar-sep hide-lg" aria-hidden="true"></span>

        <div class="breadcrumb hide-lg" :title="activePath || 'No file selected'">
          <template v-if="pathSegments.length">
            <span
              v-for="(seg, idx) in pathSegments"
              :key="idx"
              class="crumb-part"
              :class="{ 'is-file': idx === pathSegments.length - 1 }"
            >
              <span v-if="idx > 0" class="crumb-slash">/</span>
              {{ seg }}
            </span>
          </template>
          <span v-else class="crumb-empty">No document open</span>
        </div>

        <span
          v-if="activePath"
          class="save-pill hide-md"
          :class="{ 'is-dirty': isDirty, 'is-saving': saving }"
          :title="saving ? 'Saving changes' : isDirty ? 'Unsaved changes' : 'All changes saved'"
        >
          <span class="save-dot"></span>
          <span class="save-label">{{ saving ? 'Saving' : isDirty ? 'Unsaved' : 'Saved' }}</span>
        </span>
      </div>

      <!-- Center: View Mode Segmented Control (Write | Split | Read) -->
      <div class="topbar-center">
        <div class="glass-segmented" role="tablist" aria-label="Editor view mode">
          <button
            v-for="item in modes"
            :key="item.value"
            type="button"
            role="tab"
            class="glass-segmented-btn"
            :class="{ 'is-active': mode === item.value }"
            :aria-selected="mode === item.value"
            @click="$emit('update:mode', item.value)"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <!-- Right: Compact Primary Controls + Organized Vellum Actions Menu -->
      <div class="topbar-right">
        <button
          type="button"
          class="glass-btn search-trigger"
          title="Search workspace (⌘K)"
          aria-label="Search workspace"
          @click="$emit('open-search')"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
            <circle cx="7" cy="7" r="4.8" />
            <line x1="10.7" y1="10.7" x2="14" y2="14" />
          </svg>
          <span class="hide-sm">Search</span>
          <kbd class="kbd-hint hide-md">⌘K</kbd>
        </button>

        <button
          type="button"
          class="glass-btn save-btn"
          :class="{ 'glass-btn-gold': isDirty }"
          :disabled="!activePath || (!isDirty && !saving)"
          title="Save document (⌘S)"
          @click="$emit('save')"
        >
          Save
        </button>

        <button
          type="button"
          class="glass-btn glass-btn-icon hide-xxs"
          :class="{ 'is-active': tocOpen }"
          title="Toggle outline (TOC)"
          aria-label="Toggle table of contents"
          @click="$emit('toggle-toc')"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round">
            <line x1="2.5" y1="4" x2="13.5" y2="4" />
            <line x1="4.5" y1="8" x2="13.5" y2="8" />
            <line x1="4.5" y1="12" x2="11" y2="12" />
          </svg>
        </button>

        <!-- Overflow / Tools Menu -->
        <div ref="menuWrapRef" class="menu-anchor">
          <button
            type="button"
            class="glass-btn glass-btn-icon menu-trigger"
            :class="{ 'is-active': menuOpen }"
            :aria-expanded="menuOpen"
            aria-haspopup="menu"
            title="Sync, Import/Export & App Menu"
            aria-label="More actions menu"
            @click="menuOpen = !menuOpen"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <circle cx="3.5" cy="8" r="1.25" />
              <circle cx="8" cy="8" r="1.25" />
              <circle cx="12.5" cy="8" r="1.25" />
            </svg>
            <span
              v-if="appUpdateAvailable || githubConnected || localRepoConnected || driveConnected"
              class="menu-status-dot"
              :class="appUpdateAvailable ? 'is-update' : 'is-synced'"
              aria-hidden="true"
            ></span>
          </button>

          <Transition name="vellum-menu">
            <div v-if="menuOpen" class="vellum-dropdown" role="menu">
              <!-- Sync & Storage -->
              <div class="menu-group">
                <div class="menu-group-label">Sync &amp; Storage</div>

                <button
                  type="button"
                  role="menuitem"
                  class="menu-item"
                  @click="runAction('open-github-sync')"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                    <path fill-rule="evenodd" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
                  </svg>
                  <span class="menu-item-label">GitHub Repo Sync</span>
                  <span class="menu-pill" :class="{ 'is-green': githubConnected }">
                    {{ githubSyncing ? 'Pulling…' : githubConnected ? 'Linked' : 'Online' }}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  class="menu-item"
                  @click="runAction('open-drive-sync')"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M4.2 12.5h7.9a2.4 2.4 0 00.3-4.8A3.8 3.8 0 005 6.8a2.8 2.8 0 00-.8 5.7z" />
                  </svg>
                  <span class="menu-item-label">Google Drive Sync</span>
                  <span class="menu-pill" :class="{ 'is-green': driveConnected }">
                    {{ driveSyncing ? 'Syncing…' : driveConnected ? 'Connected' : 'Off' }}
                  </span>
                </button>

                <button
                  v-if="localRepoAvailable"
                  type="button"
                  role="menuitem"
                  class="menu-item"
                  @click="runAction('open-local-sync')"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M2 4.3A1.4 1.4 0 013.4 2.9h2.8l1.3 1.5h5.1A1.4 1.4 0 0114 5.8v6.2a1.4 1.4 0 01-1.4 1.4H3.4A1.4 1.4 0 012 12V4.3z" />
                    <path d="M6.5 9.2L8 10.7l1.5-1.5" />
                    <line x1="8" y1="7.2" x2="8" y2="10.7" />
                  </svg>
                  <span class="menu-item-label">Local Folder Sync</span>
                  <span class="menu-pill" :class="{ 'is-green': localRepoConnected }">
                    {{ localRepoSyncing ? 'Pulling…' : localRepoConnected ? 'Linked' : 'Off' }}
                  </span>
                </button>
              </div>

              <div class="menu-divider"></div>

              <!-- File & Export -->
              <div class="menu-group">
                <div class="menu-group-label">Document</div>

                <button
                  type="button"
                  role="menuitem"
                  class="menu-item"
                  @click="runAction('import-file')"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M8 10V2.5" />
                    <path d="M5.2 5.3L8 2.5l2.8 2.8" />
                    <path d="M2.5 11.5v1.3a1.2 1.2 0 001.2 1.2h8.6a1.2 1.2 0 001.2-1.2v-1.3" />
                  </svg>
                  <span class="menu-item-label">Upload .md file(s)</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  class="menu-item"
                  :disabled="!activePath"
                  @click="runAction('export-md')"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M8 2.5v7.5" />
                    <path d="M5.2 7.2L8 10l2.8-2.8" />
                    <path d="M2.5 11.5v1.3a1.2 1.2 0 001.2 1.2h8.6a1.2 1.2 0 001.2-1.2v-1.3" />
                  </svg>
                  <span class="menu-item-label">Download .md</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  class="menu-item"
                  :disabled="!activePath"
                  @click="runAction('export-html')"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M5.3 5L2.4 8l2.9 3" />
                    <path d="M10.7 5l2.9 3-2.9 3" />
                    <path d="M9.1 3.6L6.9 12.4" />
                  </svg>
                  <span class="menu-item-label">Export as HTML</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  class="menu-item"
                  :disabled="!activePath"
                  @click="runAction('print-doc')"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M4.5 6V2.5h7V6" />
                    <rect x="2.2" y="6" width="11.6" height="5.2" rx="1.4" />
                    <path d="M4.5 9.5h7v4h-7z" fill="rgba(250,244,228,0.92)" />
                  </svg>
                  <span class="menu-item-label">Print / Save as PDF</span>
                </button>
              </div>

              <div class="menu-divider"></div>

              <!-- Preferences & App -->
              <div class="menu-group">
                <div class="menu-group-label">Preferences &amp; App</div>

                <button
                  type="button"
                  role="menuitem"
                  class="menu-item show-xxs-only"
                  @click="runAction('toggle-toc')"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round">
                    <line x1="2.5" y1="4" x2="13.5" y2="4" />
                    <line x1="4.5" y1="8" x2="13.5" y2="8" />
                    <line x1="4.5" y1="12" x2="11" y2="12" />
                  </svg>
                  <span class="menu-item-label">Outline (TOC)</span>
                  <span class="menu-pill" :class="{ 'is-green': tocOpen }">
                    {{ tocOpen ? 'Open' : 'Hidden' }}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  class="menu-item"
                  @click="runAction('toggle-autosave', false)"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="8" cy="8" r="5.5" />
                    <path d="M5.6 8.2l1.6 1.6 3.2-3.4" />
                  </svg>
                  <span class="menu-item-label">Auto-Save</span>
                  <span class="menu-pill" :class="{ 'is-green': autoSave }">
                    {{ autoSave ? 'On' : 'Paused' }}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  class="menu-item"
                  @click="runAction('open-updates')"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M13.3 8a5.3 5.3 0 11-1.3-3.5" />
                    <path d="M13.3 2.5v2.7h-2.7" />
                  </svg>
                  <span class="menu-item-label">Check for Updates</span>
                  <span v-if="appUpdateAvailable" class="menu-pill is-amber">Update</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  class="menu-item is-danger"
                  @click="runAction('open-reset')"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M2.8 4.6h10.4" />
                    <path d="M5.8 4.6V3.4a.9.9 0 01.9-.9h2.6a.9.9 0 01.9.9v1.2" />
                    <path d="M4.3 4.6l.6 8a1.1 1.1 0 001.1 1h4a1.1 1.1 0 001.1-1l.6-8" />
                  </svg>
                  <span class="menu-item-label">Reset Workspace…</span>
                </button>
              </div>
            </div>
          </Transition>
        </div>
      </div>
    </div>
  </header>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import logoIcon from '@/assets/icon.webp';

const props = defineProps({
  activePath: { type: String, default: '' },
  mode: { type: String, default: 'split' },
  isDirty: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
  autoSave: { type: Boolean, default: true },
  sidebarOpen: { type: Boolean, default: true },
  tocOpen: { type: Boolean, default: true },
  driveConnected: { type: Boolean, default: false },
  driveSyncing: { type: Boolean, default: false },
  githubConnected: { type: Boolean, default: false },
  githubSyncing: { type: Boolean, default: false },
  localRepoAvailable: { type: Boolean, default: false },
  localRepoConnected: { type: Boolean, default: false },
  localRepoSyncing: { type: Boolean, default: false },
  appUpdateAvailable: { type: Boolean, default: false }
});

const emit = defineEmits([
  'update:mode',
  'toggle-sidebar',
  'toggle-toc',
  'toggle-autosave',
  'open-search',
  'open-github-sync',
  'open-local-sync',
  'open-drive-sync',
  'open-updates',
  'open-reset',
  'save',
  'import-file',
  'export-md',
  'export-html',
  'print-doc'
]);

const modes = [
  { value: 'write', label: 'Write' },
  { value: 'split', label: 'Split' },
  { value: 'read', label: 'Read' }
];

const menuOpen = ref(false);
const menuWrapRef = ref(null);

const pathSegments = computed(() => (props.activePath ? props.activePath.split('/') : []));

function runAction(eventName, closeAfter = true) {
  emit(eventName);
  if (closeAfter) {
    menuOpen.value = false;
  }
}

function onDocumentClick(event) {
  if (!menuOpen.value) return;
  if (menuWrapRef.value && !menuWrapRef.value.contains(event.target)) {
    menuOpen.value = false;
  }
}

function onDocumentKeydown(event) {
  if (menuOpen.value && event.key === 'Escape') {
    menuOpen.value = false;
  }
}

onMounted(() => {
  document.addEventListener('mousedown', onDocumentClick);
  document.addEventListener('keydown', onDocumentKeydown);
});

onUnmounted(() => {
  document.removeEventListener('mousedown', onDocumentClick);
  document.removeEventListener('keydown', onDocumentKeydown);
});
</script>

<style scoped>
.topbar-shell {
  padding: 10px 12px 6px;
  flex: 0 0 auto;
  z-index: 30;
}

.topbar-inner {
  height: 48px;
  padding: 0 10px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 10px;
}

.topbar-left,
.topbar-right {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.topbar-right {
  justify-content: flex-end;
}

.topbar-center {
  display: flex;
  justify-content: center;
  flex: 0 0 auto;
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  user-select: none;
  flex: 0 0 auto;
}

.brand-emblem {
  width: 30px;
  height: 30px;
  border-radius: 7px;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #191917;
  border: 1px solid rgba(140, 102, 32, 0.42);
}

.brand-logo-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.62);
  display: block;
}

.brand-name {
  font-family: var(--font-serif);
  font-size: 16.5px;
  font-weight: 600;
  letter-spacing: 0.005em;
  color: var(--ink-primary);
  white-space: nowrap;
}

.brand-md {
  font-family: var(--font-sans);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--vellum-recessed);
  border: 1px solid var(--glass-divider);
  vertical-align: middle;
  margin-left: 3px;
}

.topbar-sep {
  width: 1px;
  height: 18px;
  background: var(--glass-divider);
  flex: 0 0 auto;
}

.breadcrumb {
  display: flex;
  align-items: center;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  color: var(--ink-muted);
}

.crumb-part {
  display: inline-flex;
  align-items: center;
}

.crumb-slash {
  margin: 0 4px;
  opacity: 0.5;
}

.crumb-part.is-file {
  color: var(--ink-primary);
  font-weight: 500;
}

.crumb-empty {
  color: var(--ink-subtle);
  font-style: italic;
}

.save-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: var(--radius-xs);
  font-size: 11px;
  font-weight: 500;
  color: var(--ink-muted);
  background: transparent;
  border: 1px solid transparent;
  flex: 0 0 auto;
}

.save-pill.is-dirty {
  color: var(--status-dirty);
  background: rgba(159, 101, 23, 0.09);
  border-color: rgba(159, 101, 23, 0.22);
}

.save-pill.is-saving {
  color: var(--gold-600);
  background: rgba(140, 102, 32, 0.08);
}

.save-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--status-saved);
}

.save-pill.is-dirty .save-dot,
.save-pill.is-saving .save-dot {
  background: currentColor;
}

.kbd-hint {
  font-family: var(--font-sans);
  font-size: 10.5px;
  padding: 0 4px;
  border-radius: 4px;
  background: var(--vellum-recessed);
  color: var(--ink-muted);
  border: 1px solid var(--glass-divider);
}

/* Overflow Menu & Flat Editorial Dropdown */
.menu-anchor {
  position: relative;
  flex: 0 0 auto;
}

.menu-trigger {
  position: relative;
}

.menu-status-dot {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  border: 1.5px solid var(--glass-bg);
}

.menu-status-dot.is-synced {
  background: var(--status-saved);
}

.menu-status-dot.is-update {
  background: var(--status-dirty);
}

.vellum-dropdown {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  width: 244px;
  max-width: calc(100vw - 24px);
  padding: 6px;
  border-radius: 10px;
  background: var(--vellum-sheet);
  border: 1px solid var(--glass-border-gold);
  box-shadow:
    0 12px 32px rgba(34, 25, 14, 0.14),
    0 2px 6px rgba(34, 25, 14, 0.06);
  z-index: 50;
}

.menu-group {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.menu-group-label {
  padding: 4px 8px 3px;
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: var(--ink-muted);
}

.menu-divider {
  height: 1px;
  margin: 5px 4px;
  background: var(--glass-divider);
}

.menu-item {
  appearance: none;
  border: 0;
  background: transparent;
  width: 100%;
  padding: 7px 8px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--ink-primary);
  cursor: pointer;
  text-align: left;
  transition: background 110ms ease, color 110ms ease;
}

.menu-item svg {
  color: var(--ink-muted);
  flex: 0 0 auto;
}

.menu-item:hover:not(:disabled) {
  background: var(--vellum-recessed);
  color: var(--ink-primary);
}

.menu-item:hover:not(:disabled) svg {
  color: var(--ink-primary);
}

.menu-item.is-danger {
  color: var(--status-danger);
}

.menu-item.is-danger svg {
  color: var(--status-danger);
}

.menu-item.is-danger:hover:not(:disabled) {
  background: var(--status-danger-bg);
  color: var(--status-danger);
}

.menu-item.is-danger:hover:not(:disabled) svg {
  color: var(--status-danger);
}

.menu-item:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.menu-item-label {
  flex: 1 1 auto;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.menu-pill {
  font-size: 10.5px;
  font-weight: 500;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--vellum-recessed);
  color: var(--ink-muted);
  flex: 0 0 auto;
}

.menu-pill.is-green {
  background: rgba(52, 99, 66, 0.12);
  color: var(--status-saved);
}

.menu-pill.is-amber {
  background: rgba(159, 101, 23, 0.14);
  color: var(--status-dirty);
}

/* Dropdown transition */
.vellum-menu-enter-active,
.vellum-menu-leave-active {
  transition: opacity 150ms var(--ease-fluid), transform 150ms var(--ease-fluid);
  transform-origin: top right;
}

.vellum-menu-enter-from,
.vellum-menu-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.97);
}

/* Progressive Responsive Breakpoints — Zero Overlap at Any Screen Size */
@media (max-width: 1180px) {
  .hide-lg {
    display: none;
  }
}

@media (max-width: 960px) {
  .hide-md {
    display: none;
  }
}

@media (max-width: 760px) {
  .topbar-shell {
    padding: 8px 10px 6px;
  }
  .topbar-inner {
    height: 46px;
    padding: 0 8px;
    grid-template-columns: auto 1fr auto;
    gap: 6px;
  }
  .hide-sm {
    display: none;
  }
  .search-trigger {
    width: 30px;
    padding: 0;
  }
  .save-btn {
    padding: 0 10px;
  }
}

.show-xxs-only {
  display: none;
}

@media (max-width: 560px) {
  .hide-xs {
    display: none;
  }
  .brand-emblem {
    width: 30px;
    height: 30px;
  }
  .topbar-left,
  .topbar-right {
    gap: 4px;
  }
  .topbar-center :deep(.glass-segmented-btn) {
    padding: 4px 9px;
    font-size: 12px;
  }
}

@media (max-width: 480px) {
  .topbar-shell {
    padding: 8px 8px 6px;
  }
  .topbar-inner {
    padding: 0 8px;
    gap: 4px;
  }
  .hide-xxs {
    display: none;
  }
  .show-xxs-only {
    display: flex;
  }
  .topbar-center :deep(.glass-segmented-btn) {
    padding: 4px 8px;
    font-size: 11.5px;
  }
  .save-btn {
    padding: 0 8px;
    font-size: 12px;
  }
}
</style>
