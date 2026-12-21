<template>
  <section class="editor-pane" aria-label="Markdown editor">
    <div class="editor-toolbar no-print">
      <div class="toolbar-group">
        <button type="button" class="tool-btn" title="Heading 2" @click="prefixLine('## ')">H2</button>
        <button type="button" class="tool-btn" title="Heading 3" @click="prefixLine('### ')">H3</button>
        <span class="tool-divider"></span>
        <button type="button" class="tool-btn" title="Bold (⌘B)" @click="wrapSelection('**', '**', 'bold')">
          <strong>B</strong>
        </button>
        <button type="button" class="tool-btn" title="Italic (⌘I)" @click="wrapSelection('*', '*', 'italic')">
          <em>I</em>
        </button>
        <button type="button" class="tool-btn" title="Inline code" @click="wrapSelection('`', '`', 'code')">
          <code>&lt;/&gt;</code>
        </button>
        <span class="tool-divider"></span>
        <button type="button" class="tool-btn" title="Blockquote" @click="prefixLine('> ')">Quote</button>
        <button type="button" class="tool-btn" title="Checklist item" @click="prefixLine('- [ ] ')">Task</button>
        <button type="button" class="tool-btn" title="Link" @click="wrapSelection('[', '](https://example.com)', 'link text')">Link</button>
        <button type="button" class="tool-btn" title="Code block" @click="insertBlock('\n```js\n// code\n```\n')">Block</button>
        <button type="button" class="tool-btn" title="Mermaid diagram" @click="insertBlock('\n```mermaid\nflowchart LR\n  A[Start] --> B{Decision}\n  B -->|Yes| C[Done]\n  B -->|No| A\n```\n')">Mermaid</button>
        <button type="button" class="tool-btn" title="Insert table" @click="insertBlock('\n| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |\n')">Table</button>
      </div>
    </div>

    <div class="editor-body">
      <textarea
        ref="textareaRef"
        class="editor-textarea"
        :value="modelValue"
        :disabled="disabled"
        spellcheck="true"
        placeholder="Start writing in Markdown…"
        aria-label="Markdown source editor"
        @input="onInput"
        @click="reportCursor"
        @keyup="reportCursor"
        @keydown="onKeydown"
      ></textarea>
    </div>
  </section>
</template>

<script setup>
import { ref, nextTick } from 'vue';

const props = defineProps({
  modelValue: { type: String, default: '' },
  disabled: { type: Boolean, default: false }
});

const emit = defineEmits(['update:modelValue', 'cursor-change']);
const textareaRef = ref(null);

function onInput(event) {
  emit('update:modelValue', event.target.value);
  reportCursor();
}

function reportCursor() {
  const el = textareaRef.value;
  if (!el) return;
  const pos = el.selectionStart || 0;
  const before = el.value.slice(0, pos);
  const lines = before.split('\n');
  emit('cursor-change', { line: lines.length, col: lines[lines.length - 1].length + 1 });
}

function applyEdit(newValue, selStart, selEnd) {
  emit('update:modelValue', newValue);
  nextTick(() => {
    const el = textareaRef.value;
    if (!el) return;
    el.focus();
    el.setSelectionRange(selStart, selEnd);
    reportCursor();
  });
}

function wrapSelection(prefix, suffix, placeholder) {
  const el = textareaRef.value;
  if (!el || props.disabled) return;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const text = props.modelValue;
  const selected = text.slice(start, end) || placeholder;
  const next = text.slice(0, start) + prefix + selected + suffix + text.slice(end);
  applyEdit(next, start + prefix.length, start + prefix.length + selected.length);
}

function prefixLine(prefix) {
  const el = textareaRef.value;
  if (!el || props.disabled) return;
  const start = el.selectionStart;
  const text = props.modelValue;
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const next = text.slice(0, lineStart) + prefix + text.slice(lineStart);
  applyEdit(next, start + prefix.length, start + prefix.length);
}

function insertBlock(snippet) {
  const el = textareaRef.value;
  if (!el || props.disabled) return;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const text = props.modelValue;
  const next = text.slice(0, start) + snippet + text.slice(end);
  const pos = start + snippet.length;
  applyEdit(next, pos, pos);
}

function onKeydown(event) {
  if (event.key === 'Tab') {
    event.preventDefault();
    const el = textareaRef.value;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const text = props.modelValue;
    const next = `${text.slice(0, start)}  ${text.slice(end)}`;
    applyEdit(next, start + 2, start + 2);
    return;
  }

  if ((event.metaKey || event.ctrlKey) && !event.shiftKey) {
    const key = event.key.toLowerCase();
    if (key === 'b') {
      event.preventDefault();
      wrapSelection('**', '**', 'bold');
    } else if (key === 'i') {
      event.preventDefault();
      wrapSelection('*', '*', 'italic');
    }
  }
}

defineExpose({
  focus: () => textareaRef.value?.focus()
});
</script>

<style scoped>
.editor-pane {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  background: rgba(242, 233, 212, 0.72);
}

.editor-toolbar {
  flex: 0 0 auto;
  padding: 8px 14px;
  border-bottom: 1px solid var(--glass-divider);
  background: rgba(235, 224, 198, 0.82);
  overflow-x: auto;
}

.toolbar-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.tool-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  height: 26px;
  padding: 0 8px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-secondary);
  cursor: pointer;
  white-space: nowrap;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}

.tool-btn:hover {
  background: var(--glass-hover);
  border-color: rgba(176, 134, 52, 0.2);
  color: var(--gold-700);
}

.tool-btn code {
  font-family: var(--font-mono);
  font-size: 11px;
}

.tool-divider {
  width: 1px;
  height: 14px;
  background: var(--glass-divider);
  margin: 0 3px;
}

.editor-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
}

.editor-textarea {
  width: 100%;
  height: 100%;
  border: 0;
  resize: none;
  padding: 24px 28px 64px;
  background: transparent;
  font-family: var(--font-mono);
  font-size: 13.5px;
  line-height: 1.75;
  color: var(--ink-primary);
  tab-size: 2;
}

.editor-textarea:focus {
  outline: none;
}

.editor-textarea::placeholder {
  color: var(--ink-subtle);
}
</style>
