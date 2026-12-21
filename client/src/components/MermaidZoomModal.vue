<template>
  <Teleport to="body">
    <Transition name="vellum-modal">
      <div v-if="open" class="vellum-modal-backdrop zoom-backdrop no-print">
        <div class="zoom-dialog vellum-modal-card" role="dialog" aria-modal="true" aria-label="Mermaid Diagram Viewer">
          <div class="vellum-modal-head zoom-head">
            <span class="vellum-modal-icon" aria-hidden="true">
              <svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="8" cy="8" r="5" />
                <line x1="12" y1="12" x2="15.5" y2="15.5" />
                <line x1="8" y1="5.8" x2="8" y2="10.2" />
                <line x1="5.8" y1="8" x2="10.2" y2="8" />
              </svg>
            </span>

            <div class="vellum-modal-heading">
              <span class="vellum-modal-eyebrow">Scroll to zoom · Drag to pan</span>
              <h3 class="vellum-modal-title">Mermaid Viewer</h3>
            </div>

            <div class="zoom-controls">
              <button
                type="button"
                class="glass-btn zoom-ctrl-btn"
                title="Zoom out (-)"
                aria-label="Zoom out"
                @click="zoomBy(-0.1)"
              >
                −
              </button>
              <button
                type="button"
                class="glass-btn zoom-pct-btn"
                title="Actual size (100%)"
                aria-label="Reset zoom to 100%"
                @click="setActualSize"
              >
                {{ Math.round(scale * 100) }}%
              </button>
              <button
                type="button"
                class="glass-btn zoom-ctrl-btn"
                title="Zoom in (+)"
                aria-label="Zoom in"
                @click="zoomBy(0.1)"
              >
                +
              </button>
              <button
                type="button"
                class="glass-btn"
                title="Fit to screen (0)"
                @click="fitToScreen"
              >
                Fit
              </button>
              <button
                type="button"
                class="glass-btn"
                title="Actual 100% size (1)"
                @click="setActualSize"
              >
                100%
              </button>
            </div>

            <button
              type="button"
              class="glass-btn glass-btn-gold zoom-close-btn"
              title="Close diagram viewer"
              aria-label="Close diagram viewer"
              @click="$emit('close')"
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
                <line x1="4" y1="4" x2="12" y2="12" />
                <line x1="12" y1="4" x2="4" y2="12" />
              </svg>
              <span>Close</span>
            </button>
          </div>

          <div
            ref="stageRef"
            class="zoom-stage"
            :class="{ 'is-dragging': dragging }"
            @wheel.prevent="onWheel"
            @mousedown="startPan"
          >
            <div v-if="renderError" class="zoom-error">{{ renderError }}</div>
            <div
              v-show="!renderError"
              ref="svgHostRef"
              class="zoom-content"
              :style="{
                transform: `translate(${panX}px, ${panY}px) scale(${scale})`
              }"
            ></div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, watch, nextTick, onUnmounted } from 'vue';
import { renderMermaidIntoElement } from '../services/mermaidRenderer.js';

const props = defineProps({
  open: { type: Boolean, default: false },
  code: { type: String, default: '' }
});

const emit = defineEmits(['close']);

const stageRef = ref(null);
const svgHostRef = ref(null);
const renderError = ref('');

const scale = ref(1);
const panX = ref(0);
const panY = ref(0);
const dragging = ref(false);

let diagramWidth = 600;
let diagramHeight = 360;
let startX = 0;
let startY = 0;
let originX = 0;
let originY = 0;
let renderSeq = 0;

function clampScale(val) {
  return Math.round(Math.min(6, Math.max(0.2, val)) * 100) / 100;
}

function zoomBy(delta) {
  scale.value = clampScale(scale.value + delta);
}

function setActualSize() {
  scale.value = 1;
  panX.value = 0;
  panY.value = 0;
}

function fitToScreen() {
  const stage = stageRef.value;
  if (!stage || !diagramWidth || !diagramHeight) {
    setActualSize();
    return;
  }
  const availW = Math.max(240, stage.clientWidth - 64);
  const availH = Math.max(180, stage.clientHeight - 64);
  const fit = Math.min(availW / diagramWidth, availH / diagramHeight);
  // Fit nicely without over-enlarging tiny diagrams or making huge ones invisible
  scale.value = clampScale(Math.min(1.8, Math.max(0.35, fit)));
  panX.value = 0;
  panY.value = 0;
}

function onWheel(event) {
  let dy = event.deltaY;
  if (event.deltaMode === 1) dy *= 16;
  else if (event.deltaMode === 2) dy *= 120;
  // Clamp per-event delta so trackpads & fast wheels zoom smoothly instead of jumping
  const clamped = Math.max(-50, Math.min(50, dy));
  const sensitivity = event.ctrlKey ? 0.004 : 0.002;
  const factor = Math.exp(-clamped * sensitivity);
  scale.value = clampScale(scale.value * factor);
}

function startPan(event) {
  if (event.button !== 0) return;
  dragging.value = true;
  startX = event.clientX;
  startY = event.clientY;
  originX = panX.value;
  originY = panY.value;

  window.addEventListener('mousemove', onPanMove);
  window.addEventListener('mouseup', onPanEnd);
}

function onPanMove(event) {
  if (!dragging.value) return;
  panX.value = originX + (event.clientX - startX);
  panY.value = originY + (event.clientY - startY);
}

function onPanEnd() {
  dragging.value = false;
  window.removeEventListener('mousemove', onPanMove);
  window.removeEventListener('mouseup', onPanEnd);
}

function onKeydown(event) {
  if (!props.open) return;
  if (event.key === '+' || event.key === '=') {
    event.preventDefault();
    zoomBy(0.1);
  } else if (event.key === '-' || event.key === '_') {
    event.preventDefault();
    zoomBy(-0.1);
  } else if (event.key === '0') {
    event.preventDefault();
    fitToScreen();
  } else if (event.key === '1') {
    event.preventDefault();
    setActualSize();
  }
}

async function renderDiagram() {
  const seq = ++renderSeq;
  renderError.value = '';
  await nextTick();
  if (seq !== renderSeq || !svgHostRef.value) return;

  try {
    const dims = await renderMermaidIntoElement(svgHostRef.value, props.code, 'vellum-mermaid-modal');
    if (seq !== renderSeq) return;
    diagramWidth = dims.width;
    diagramHeight = dims.height;

    // Wait a frame so modal transition dimensions are laid out, then pick best readable view
    requestAnimationFrame(() => {
      if (seq !== renderSeq) return;
      const stage = stageRef.value;
      if (!stage) {
        setActualSize();
        return;
      }
      const availW = Math.max(240, stage.clientWidth - 64);
      const availH = Math.max(180, stage.clientHeight - 64);
      const fit = Math.min(availW / diagramWidth, availH / diagramHeight);
      // If fitting would shrink below 0.7x (very big diagram), open at readable 0.9x so user can read & pan immediately
      if (fit < 0.7) {
        scale.value = 0.9;
      } else {
        scale.value = clampScale(Math.min(1.4, fit));
      }
      panX.value = 0;
      panY.value = 0;
    });
  } catch (err) {
    if (seq !== renderSeq) return;
    renderError.value = err?.message || 'Failed to render Mermaid diagram.';
  }
}

watch(
  () => [props.open, props.code],
  ([isOpen]) => {
    if (isOpen) {
      window.addEventListener('keydown', onKeydown);
      renderDiagram();
    } else {
      window.removeEventListener('keydown', onKeydown);
      onPanEnd();
      if (svgHostRef.value) {
        svgHostRef.value.innerHTML = '';
      }
    }
  }
);

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
  onPanEnd();
});
</script>

<style scoped>
.zoom-backdrop {
  padding: 0;
  background: var(--vellum-sheet);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}

.zoom-dialog {
  width: 100vw;
  height: 100vh;
  max-width: none;
  max-height: none;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  display: flex;
  flex-direction: column;
}

.zoom-head {
  flex-wrap: wrap;
  padding: 10px 16px;
  background: var(--glass-bg);
}

.zoom-controls {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-right: 4px;
}

.zoom-close-btn {
  padding: 0 12px;
}

.zoom-ctrl-btn {
  width: 30px;
  height: 30px;
  padding: 0;
  font-size: 16px;
  line-height: 1;
}

.zoom-pct-btn {
  min-width: 58px;
  height: 30px;
  padding: 0 9px;
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--ink-primary);
}

.zoom-stage {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
  user-select: none;
  background:
    radial-gradient(circle at 1px 1px, rgba(115, 82, 22, 0.14) 1px, transparent 0) 0 0 / 24px 24px,
    var(--vellum-sheet);
}

.zoom-stage.is-dragging {
  cursor: grabbing;
}

.zoom-content {
  flex: 0 0 auto;
  transform-origin: center center;
  transition: transform 60ms linear;
  padding: 24px;
}

.zoom-stage.is-dragging .zoom-content {
  transition: none;
}

.zoom-content :deep(svg) {
  display: block;
  flex-shrink: 0;
}

.zoom-error {
  padding: 14px 18px;
  border-radius: var(--radius-sm);
  background: var(--status-danger-bg);
  border: 1px solid rgba(228, 108, 96, 0.3);
  color: var(--status-danger);
  font-family: var(--font-mono);
  font-size: 13px;
}
</style>
