<template>
  <section class="preview-pane" aria-label="Rendered Markdown preview">
    <div ref="scrollRef" class="preview-scroll" @scroll="handleScroll">
      <article
        v-if="hasDocument"
        ref="articleRef"
        class="preview-paper md-prose"
        :class="{ 'is-centered': centered }"
        v-html="sanitizedHtml"
        @click="handleArticleClick"
        @dblclick="handleArticleDblClick"
        @mousedown="handleCanvasMouseDown"
        @wheel="handleArticleWheel"
      ></article>

      <div v-else class="preview-empty">
        <h2>No document selected</h2>
        <p>Select a Markdown file from the workspace or drop a <code>.md</code> file anywhere in this window.</p>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, watch, nextTick, onMounted, onUnmounted } from 'vue';
import {
  renderMermaidDiagrams,
  adjustMermaidBlockZoom,
  setMermaidBlockZoom,
  fitMermaidBlockZoom
} from '../services/mermaidRenderer.js';

const props = defineProps({
  sanitizedHtml: { type: String, default: '' },
  hasDocument: { type: Boolean, default: false },
  centered: { type: Boolean, default: false }
});

const emit = defineEmits(['active-heading', 'copied', 'expand-mermaid', 'open-wikilink']);
const scrollRef = ref(null);
const articleRef = ref(null);
let mermaidRunId = 0;
let mermaidTimer = null;

function scheduleMermaidRender() {
  clearTimeout(mermaidTimer);
  const runId = ++mermaidRunId;
  mermaidTimer = setTimeout(() => {
    nextTick(() => {
      if (articleRef.value && props.hasDocument) {
        renderMermaidDiagrams(articleRef.value, () => runId !== mermaidRunId);
      }
    });
  }, 160);
}

function openMermaidLightbox(block) {
  const sourceEl = block?.querySelector('.md-mermaid-source code');
  const code = (sourceEl?.textContent || '').trim();
  if (!code) return;
  emit('expand-mermaid', code);
}

function handleCanvasMouseDown(event) {
  if (event.button !== 0) return;
  const canvas = event.target.closest('.md-mermaid-canvas');
  if (!canvas) return;
  const canScroll = canvas.scrollWidth > canvas.clientWidth || canvas.scrollHeight > canvas.clientHeight;
  if (!canScroll) return;

  const startX = event.clientX;
  const startY = event.clientY;
  const startScrollLeft = canvas.scrollLeft;
  const startScrollTop = canvas.scrollTop;
  canvas.classList.add('is-panning');

  function onMove(moveEvent) {
    canvas.scrollLeft = startScrollLeft - (moveEvent.clientX - startX);
    canvas.scrollTop = startScrollTop - (moveEvent.clientY - startY);
  }
  function onUp() {
    canvas.classList.remove('is-panning');
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  }
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
}

function handleArticleDblClick(event) {
  const canvas = event.target.closest('.md-mermaid-canvas');
  if (canvas) {
    const block = canvas.closest('.md-mermaid-block');
    openMermaidLightbox(block);
  }
}

function handleArticleWheel(event) {
  if (!event.ctrlKey && !event.metaKey) return;
  const canvas = event.target.closest('.md-mermaid-canvas');
  if (!canvas) return;
  const block = canvas.closest('.md-mermaid-block');
  if (!block || !block.classList.contains('is-rendered')) return;
  event.preventDefault();
  let dy = event.deltaY;
  if (event.deltaMode === 1) dy *= 16;
  const clamped = Math.max(-45, Math.min(45, dy));
  adjustMermaidBlockZoom(block, -clamped * 0.0022);
}

function handleArticleClick(event) {
  const zoomOutBtn = event.target.closest('.md-mermaid-zoom-out');
  if (zoomOutBtn) {
    adjustMermaidBlockZoom(zoomOutBtn.closest('.md-mermaid-block'), -0.1);
    return;
  }

  const zoomInBtn = event.target.closest('.md-mermaid-zoom-in');
  if (zoomInBtn) {
    adjustMermaidBlockZoom(zoomInBtn.closest('.md-mermaid-block'), 0.1);
    return;
  }

  const zoomResetBtn = event.target.closest('.md-mermaid-zoom-reset');
  if (zoomResetBtn) {
    setMermaidBlockZoom(zoomResetBtn.closest('.md-mermaid-block'), 1);
    return;
  }

  const fitBtn = event.target.closest('.md-mermaid-fit');
  if (fitBtn) {
    fitMermaidBlockZoom(fitBtn.closest('.md-mermaid-block'));
    return;
  }

  const expandBtn = event.target.closest('.md-mermaid-expand');
  if (expandBtn) {
    openMermaidLightbox(expandBtn.closest('.md-mermaid-block'));
    return;
  }

  const toggleBtn = event.target.closest('.md-mermaid-toggle');
  if (toggleBtn) {
    const block = toggleBtn.closest('.md-mermaid-block');
    if (block) {
      const showingSource = block.classList.toggle('show-source');
      toggleBtn.textContent = showingSource ? 'Diagram' : 'Source';
    }
    return;
  }

  const copyBtn = event.target.closest('.md-code-copy');
  if (copyBtn) {
    const block = copyBtn.closest('.md-code-block, .md-mermaid-block');
    const codeEl = block?.querySelector('pre code');
    if (codeEl && navigator.clipboard) {
      navigator.clipboard.writeText(codeEl.textContent || '').then(() => {
        const original = copyBtn.textContent;
        copyBtn.textContent = 'Copied';
        emit('copied');
        setTimeout(() => {
          copyBtn.textContent = original || 'Copy';
        }, 1400);
      });
    }
    return;
  }

  const anchor = event.target.closest('a[href^="#"]');
  if (anchor) {
    event.preventDefault();
    const href = anchor.getAttribute('href') || '';
    if (href.startsWith('#wikilink:')) {
      const target = decodeURIComponent(href.slice('#wikilink:'.length));
      emit('open-wikilink', target);
      return;
    }
    const id = href.slice(1);
    scrollToHeading(id);
  }
}

function handleScroll() {
  const container = scrollRef.value;
  const article = articleRef.value;
  if (!container || !article) return;

  const headings = article.querySelectorAll('h1[id], h2[id], h3[id], h4[id]');
  if (!headings.length) return;

  const containerTop = container.getBoundingClientRect().top;
  let currentId = headings[0].id;

  for (const heading of headings) {
    const offset = heading.getBoundingClientRect().top - containerTop;
    if (offset <= 90) {
      currentId = heading.id;
    } else {
      break;
    }
  }
  emit('active-heading', currentId);
}

function scrollToHeading(id) {
  const article = articleRef.value;
  if (!article || !id) return;
  const target = article.querySelector(`#${CSS.escape(id)}`);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    emit('active-heading', id);
  }
}

watch(
  () => [props.sanitizedHtml, props.hasDocument],
  () => {
    nextTick(() => handleScroll());
    scheduleMermaidRender();
  },
  { immediate: true }
);

onMounted(() => {
  scheduleMermaidRender();
});

onUnmounted(() => {
  clearTimeout(mermaidTimer);
  mermaidRunId++;
});

defineExpose({ scrollToHeading });
</script>

<style scoped>
.preview-pane {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  background: rgba(247, 240, 223, 0.84);
}

.preview-scroll {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 28px 34px 72px;
}

.preview-paper {
  max-width: 860px;
  margin: 0 auto;
}

.preview-paper.is-centered {
  max-width: 840px;
  padding: 12px 14px 28px;
}

.preview-empty {
  max-width: 420px;
  margin: 18vh auto 0;
  text-align: center;
  color: var(--ink-muted);
}

.preview-empty h2 {
  font-family: var(--font-serif);
  font-size: 20px;
  font-weight: 600;
  color: var(--ink-primary);
  margin: 0 0 8px;
}

.preview-empty p {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.6;
}

.preview-empty code {
  font-family: var(--font-mono);
  color: var(--gold-700);
}
</style>
