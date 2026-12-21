<template>
  <header class="topbar-shell no-print">
    <div class="topbar-inner glass-bar">
      <!-- Left: Sidebar toggle + Brand + Breadcrumb -->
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
          <span class="brand-name">Vellum <span class="brand-md">MD</span></span>
        </div>

        <span class="topbar-sep" aria-hidden="true"></span>

        <div class="breadcrumb" :title="activePath || 'No file selected'">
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
          class="save-pill"
          :class="{ 'is-dirty': isDirty, 'is-saving': saving }"
          :title="saving ? 'Saving changes' : isDirty ? 'Unsaved changes' : 'All changes saved'"
        >
          <span class="save-dot"></span>
          <span class="save-label">{{ saving ? 'Saving' : isDirty ? 'Unsaved' : 'Saved' }}</span>
        </span>
      </div>

      <!-- Center: View Mode Liquid Glass Segmented Control -->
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

      <!-- Right: Search, Auto-Save, Save, Import, Export, Print, Outline -->
      <div class="topbar-right">
        <button
          type="button"
          class="glass-btn search-trigger"
          title="Search workspace (⌘K)"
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
          class="glass-btn autosave-toggle hide-md"
          :class="{ 'is-on': autoSave }"
          :title="autoSave ? 'Auto-save enabled (click to pause)' : 'Auto-save paused (click to enable)'"
          @click="$emit('toggle-autosave')"
        >
          <span class="auto-dot"></span>
          Auto
        </button>

        <button
          type="button"
          class="glass-btn"
          :class="{ 'glass-btn-gold': isDirty }"
          :disabled="!activePath || (!isDirty && !saving)"
          title="Save document (⌘S)"
          @click="$emit('save')"
        >
          Save
        </button>

        <button
          v-if="localRepoAvailable"
          type="button"
          class="glass-btn drive-trigger"
          :class="{ 'is-connected': localRepoConnected, 'is-syncing': localRepoSyncing }"
          :title="localRepoConnected ? 'Local repo linked (read-only) — click to pull latest' : 'Pull from local repository (read-only, localhost only)'"
          aria-label="Local repository read-only sync"
          @click="$emit('open-local-sync')"
        >
          <span v-if="localRepoConnected" class="drive-dot"></span>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
            <path d="M2 4.3A1.4 1.4 0 013.4 2.9h2.8l1.3 1.5h5.1A1.4 1.4 0 0114 5.8v6.2a1.4 1.4 0 01-1.4 1.4H3.4A1.4 1.4 0 012 12V4.3z" />
            <path d="M6.5 9.2L8 10.7l1.5-1.5" />
            <line x1="8" y1="7.2" x2="8" y2="10.7" />
          </svg>
          <span class="hide-md">{{ localRepoSyncing ? 'Pulling…' : 'Local' }}</span>
        </button>

        <button
          type="button"
          class="glass-btn drive-trigger"
          :class="{ 'is-connected': driveConnected, 'is-syncing': driveSyncing }"
          :title="driveConnected ? 'Google Drive connected — click to sync or manage' : 'Sync with Google Drive'"
          aria-label="Google Drive sync"
          @click="$emit('open-drive-sync')"
        >
          <span v-if="driveConnected" class="drive-dot"></span>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4.2 12.5h7.9a2.4 2.4 0 00.3-4.8A3.8 3.8 0 005 6.8a2.8 2.8 0 00-.8 5.7z" />
          </svg>
          <span class="hide-md">{{ driveSyncing ? 'Syncing…' : 'Drive' }}</span>
        </button>

        <span class="topbar-sep hide-sm" aria-hidden="true"></span>

        <button
          type="button"
          class="glass-btn"
          title="Upload .md file(s)"
          aria-label="Upload markdown file"
          @click="$emit('import-file')"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
            <path d="M8 10V2.5" />
            <path d="M5.2 5.3L8 2.5l2.8 2.8" />
            <path d="M2.5 11.5v1.3a1.2 1.2 0 001.2 1.2h8.6a1.2 1.2 0 001.2-1.2v-1.3" />
          </svg>
          <span class="hide-md">Upload</span>
        </button>

        <button
          type="button"
          class="glass-btn glass-btn-icon"
          :disabled="!activePath"
          title="Download .md file"
          aria-label="Download Markdown file"
          @click="$emit('export-md')"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
            <path d="M8 2.5v7.5" />
            <path d="M5.2 7.2L8 10l2.8-2.8" />
            <path d="M2.5 11.5v1.3a1.2 1.2 0 001.2 1.2h8.6a1.2 1.2 0 001.2-1.2v-1.3" />
          </svg>
        </button>

        <button
          type="button"
          class="glass-btn glass-btn-icon"
          :disabled="!activePath"
          title="Export as HTML"
          aria-label="Export document as HTML"
          @click="$emit('export-html')"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5.3 5L2.4 8l2.9 3" />
            <path d="M10.7 5l2.9 3-2.9 3" />
            <path d="M9.1 3.6L6.9 12.4" />
          </svg>
        </button>

        <button
          type="button"
          class="glass-btn glass-btn-icon"
          :disabled="!activePath"
          title="Print / Save as PDF"
          aria-label="Print or save as PDF"
          @click="$emit('print-doc')"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4.5 6V2.5h7V6" />
            <rect x="2.2" y="6" width="11.6" height="5.2" rx="1.4" />
            <path d="M4.5 9.5h7v4h-7z" fill="rgba(250,244,228,0.92)" />
          </svg>
        </button>

        <button
          type="button"
          class="glass-btn glass-btn-icon update-trigger"
          :class="{ 'has-update': appUpdateAvailable }"
          :title="appUpdateAvailable ? 'Update available — click to update Vellum MD' : 'Check for Vellum MD updates'"
          aria-label="Check for application updates"
          @click="$emit('open-updates')"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
            <path d="M13.3 8a5.3 5.3 0 11-1.3-3.5" />
            <path d="M13.3 2.5v2.7h-2.7" />
          </svg>
          <span v-if="appUpdateAvailable" class="update-badge-dot" aria-hidden="true"></span>
        </button>

        <button
          type="button"
          class="glass-btn glass-btn-icon"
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
      </div>
    </div>
  </header>
</template>

<script setup>
import { computed } from 'vue';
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
  localRepoAvailable: { type: Boolean, default: false },
  localRepoConnected: { type: Boolean, default: false },
  localRepoSyncing: { type: Boolean, default: false },
  appUpdateAvailable: { type: Boolean, default: false }
});

defineEmits([
  'update:mode',
  'toggle-sidebar',
  'toggle-toc',
  'toggle-autosave',
  'open-search',
  'open-local-sync',
  'open-drive-sync',
  'open-updates',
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

const pathSegments = computed(() => (props.activePath ? props.activePath.split('/') : []));
</script>

<style scoped>
.topbar-shell {
  padding: 12px 16px 8px;
  flex: 0 0 auto;
  z-index: 20;
}

.topbar-inner {
  height: 58px;
  padding: 0 14px;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 12px;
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
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  user-select: none;
  flex: 0 0 auto;
}

.brand-emblem {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #191917;
  border: 1.5px solid rgba(147, 106, 27, 0.58);
  box-shadow:
    0 2px 8px rgba(62, 43, 17, 0.24),
    0 0 0 2px rgba(255, 250, 236, 0.65);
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
  font-size: 18px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--ink-primary);
}

.brand-md {
  font-family: var(--font-sans);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--gold-700);
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(178, 135, 46, 0.16);
  border: 1px solid rgba(138, 101, 42, 0.28);
  vertical-align: middle;
  margin-left: 2px;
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
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  font-size: 11px;
  font-weight: 500;
  color: var(--status-saved);
  background: rgba(59, 106, 71, 0.1);
  border: 1px solid rgba(59, 106, 71, 0.24);
  flex: 0 0 auto;
}

.save-pill.is-dirty {
  color: var(--status-dirty);
  background: rgba(168, 107, 24, 0.12);
  border-color: rgba(168, 107, 24, 0.28);
}

.save-pill.is-saving {
  color: var(--gold-600);
  background: rgba(178, 135, 46, 0.14);
}

.save-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.kbd-hint {
  font-family: var(--font-sans);
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(138, 101, 42, 0.12);
  color: var(--ink-muted);
  border: 1px solid rgba(138, 101, 42, 0.22);
}

.autosave-toggle {
  font-size: 12px;
  padding: 0 10px;
  color: var(--ink-muted);
}

.autosave-toggle.is-on {
  color: var(--gold-700);
  border-color: rgba(176, 134, 52, 0.3);
}

.auto-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ink-subtle);
}

.autosave-toggle.is-on .auto-dot {
  background: var(--gold-400);
}

.drive-trigger.is-connected {
  border-color: rgba(59, 106, 71, 0.38);
  color: var(--gold-700);
}

.drive-trigger.is-syncing {
  border-color: rgba(147, 106, 27, 0.5);
  color: var(--gold-700);
}

.drive-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--status-saved);
  box-shadow: 0 0 5px rgba(59, 106, 71, 0.45);
}

.update-trigger {
  position: relative;
}

.update-trigger.has-update {
  color: var(--gold-700);
}

.update-badge-dot {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--status-dirty);
  border: 1.5px solid #f4ead3;
  box-shadow: 0 0 6px rgba(168, 107, 24, 0.6);
}

@media (max-width: 1080px) {
  .hide-md {
    display: none;
  }
}

@media (max-width: 820px) {
  .hide-sm,
  .breadcrumb,
  .save-pill {
    display: none;
  }
  .topbar-inner {
    grid-template-columns: auto 1fr auto;
  }
}
</style>
