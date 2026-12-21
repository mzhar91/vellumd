<template>
  <Teleport to="body">
    <div v-if="active" class="drop-overlay no-print">
      <div class="drop-card glass-modal">
        <div class="drop-icon" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 15V4" />
            <path d="M7.5 8.5L12 4l4.5 4.5" />
            <path d="M4 17v1.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V17" />
          </svg>
        </div>
        <h3>Drop Markdown file(s) to upload</h3>
        <p>Accepts UTF-8 <code>.md</code> or <code>.markdown</code> files up to 2 MB.</p>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
defineProps({
  active: { type: Boolean, default: false }
});
</script>

<style scoped>
.drop-overlay {
  position: fixed;
  inset: 0;
  z-index: 70;
  background: rgba(30, 23, 15, 0.42);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  pointer-events: none;
}

.drop-card {
  padding: 32px 40px;
  text-align: center;
  border: 1.5px dashed var(--glass-border-gold);
}

.drop-icon {
  width: 48px;
  height: 48px;
  margin: 0 auto 12px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--gold-600);
  background: var(--vellum-sheet-alt);
  border: 1px solid var(--glass-divider);
}

.drop-card h3 {
  font-family: var(--font-serif);
  font-size: 19px;
  font-weight: 600;
  margin: 0 0 6px;
  color: var(--ink-primary);
}

.drop-card p {
  margin: 0;
  font-size: 13px;
  color: var(--ink-secondary);
}

.drop-card code {
  font-family: var(--font-mono);
  color: var(--gold-700);
}
</style>
