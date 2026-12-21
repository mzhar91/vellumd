import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js/lib/common';
import DOMPurify from 'dompurify';
import katex from 'katex';

const SAFE_URI_RE = /^(?:(?:https?|mailto):|#|\/(?!\/)|\.\.?\/)/i;

const CALLOUT_TYPES = {
  note: { label: 'Note', tone: 'info' },
  info: { label: 'Info', tone: 'info' },
  todo: { label: 'Todo', tone: 'info' },
  abstract: { label: 'Abstract', tone: 'teal' },
  summary: { label: 'Summary', tone: 'teal' },
  tldr: { label: 'TL;DR', tone: 'teal' },
  tip: { label: 'Tip', tone: 'teal' },
  hint: { label: 'Hint', tone: 'teal' },
  important: { label: 'Important', tone: 'gold' },
  success: { label: 'Success', tone: 'success' },
  check: { label: 'Check', tone: 'success' },
  done: { label: 'Done', tone: 'success' },
  question: { label: 'Question', tone: 'gold' },
  help: { label: 'Help', tone: 'gold' },
  faq: { label: 'FAQ', tone: 'gold' },
  warning: { label: 'Warning', tone: 'warning' },
  caution: { label: 'Caution', tone: 'warning' },
  attention: { label: 'Attention', tone: 'warning' },
  failure: { label: 'Failure', tone: 'danger' },
  fail: { label: 'Fail', tone: 'danger' },
  missing: { label: 'Missing', tone: 'danger' },
  danger: { label: 'Danger', tone: 'danger' },
  error: { label: 'Error', tone: 'danger' },
  bug: { label: 'Bug', tone: 'danger' },
  example: { label: 'Example', tone: 'purple' },
  quote: { label: 'Quote', tone: 'neutral' },
  cite: { label: 'Cite', tone: 'neutral' }
};

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function slugifyHeading(text) {
  const slug = String(text)
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  return slug || 'section';
}

function configureSanitizer() {
  if (typeof window === 'undefined') return null;

  DOMPurify.removeAllHooks();
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href)) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer nofollow');
      }
    }
  });
  return DOMPurify;
}

const SANITIZE_CONFIG = {
  ALLOWED_TAGS: [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'p', 'br', 'hr', 'blockquote',
    'ul', 'ol', 'li',
    'strong', 'em', 'del', 's', 'code', 'pre', 'kbd', 'sup', 'sub', 'mark',
    'a', 'img',
    'table', 'thead', 'tbody', 'tr', 'th', 'td',
    'div', 'span', 'button', 'details', 'summary',
    // Safe MathML tags (DOMPurify mathMl allowlist; <semantics>/<annotation> excluded)
    'math', 'menclose', 'merror', 'mfenced', 'mfrac', 'mi', 'mmultiscripts',
    'mn', 'mo', 'mover', 'mpadded', 'mphantom', 'mroot', 'mrow', 'ms',
    'mspace', 'msqrt', 'mstyle', 'msub', 'msup', 'msubsup', 'mtable',
    'mtd', 'mtext', 'mtr', 'munder', 'munderover', 'mprescripts'
  ],
  ALLOWED_ATTR: [
    'href', 'title', 'alt', 'src', 'id', 'class', 'target', 'rel', 'type', 'aria-label', 'open',
    // Safe MathML layout & notation attributes
    'xmlns', 'display', 'displaystyle', 'mathvariant', 'stretchy', 'fence', 'separator',
    'lspace', 'rspace', 'accent', 'accentunder', 'movablelimits', 'largeop', 'symmetric',
    'minsize', 'maxsize', 'linethickness', 'columnalign', 'rowalign', 'columnspacing',
    'rowspacing', 'columnlines', 'rowlines', 'columnspan', 'rowspan', 'notation', 'width', 'height', 'depth'
  ],
  ALLOW_DATA_ATTR: false,
  ALLOWED_URI_REGEXP: SAFE_URI_RE
};

function renderLatexMath(tex, displayMode = false) {
  try {
    const rendered = katex.renderToString(tex, {
      displayMode,
      output: 'mathml',
      throwOnError: false,
      strict: false,
      trust: false
    });
    // Strip <annotation> and unwrap <semantics> so DOMPurify preserves pure safe MathML
    // without leaking raw TeX source or exposing annotation-xml mXSS vectors.
    const cleanMathMl = rendered
      .replace(/<annotation\b[^>]*>[\s\S]*?<\/annotation>/gi, '')
      .replace(/<\/?semantics>/gi, '');
    const cls = displayMode ? 'md-math-block' : 'md-math-inline';
    const tag = displayMode ? 'div' : 'span';
    return `<${tag} class="${cls}">${cleanMathMl}</${tag}>`;
  } catch {
    return displayMode
      ? `<div class="md-math-block"><code>${escapeHtml(tex)}</code></div>`
      : `<code class="md-math-inline">${escapeHtml(tex)}</code>`;
  }
}

function cleanHeadingTextForToc(rawText) {
  if (!rawText || !rawText.includes('$')) return rawText;
  return rawText.replace(/\$\$([^\n$]+?)\$\$|\$([^\s$](?:[^\n$]*?[^\s$])?)\$/g, (full, blockTex, inlineTex) => {
    const tex = (blockTex ?? inlineTex ?? '').trim();
    if (!tex) return full;
    try {
      const rendered = katex
        .renderToString(tex, { output: 'mathml', throwOnError: false, strict: false, trust: false })
        .replace(/<annotation\b[^>]*>[\s\S]*?<\/annotation>/gi, '')
        .replace(/<[^>]+>/g, '');
      return rendered || tex;
    } catch {
      return tex;
    }
  });
}

function isEscaped(src, pos) {
  let backslashes = 0;
  let i = pos - 1;
  while (i >= 0 && src.charCodeAt(i) === 0x5c) {
    backslashes++;
    i--;
  }
  return backslashes % 2 === 1;
}

// LaTeX / Obsidian Math plugin ($...$ inline & $$...$$ display blocks)
function obsidianMathPlugin(md) {
  // Block math: $$ ... $$ (single-line or multi-line)
  md.block.ruler.after('blockquote', 'obsidian_math_block', (state, startLine, endLine, silent) => {
    const startPos = state.bMarks[startLine] + state.tShift[startLine];
    const maxPos = state.eMarks[startLine];
    if (startPos + 2 > maxPos) return false;
    if (state.src.slice(startPos, startPos + 2) !== '$$') return false;

    const firstLineRest = state.src.slice(startPos + 2, maxPos);

    // Single-line display math: $$ ... $$
    const sameLineClose = firstLineRest.trimEnd();
    if (sameLineClose.length >= 2 && sameLineClose.endsWith('$$')) {
      const inner = sameLineClose.slice(0, -2).trim();
      if (!inner) return false;
      if (silent) return true;
      state.line = startLine + 1;
      const token = state.push('obsidian_math_block', 'div', 0);
      token.block = true;
      token.content = inner;
      token.map = [startLine, state.line];
      return true;
    }

    // Multi-line display math
    let nextLine = startLine + 1;
    let found = false;
    let lastLineContent = '';
    for (; nextLine < endLine; nextLine++) {
      const lineStart = state.bMarks[nextLine] + state.tShift[nextLine];
      const lineEnd = state.eMarks[nextLine];
      const lineText = state.src.slice(lineStart, lineEnd);
      const closeIdx = lineText.indexOf('$$');
      if (closeIdx !== -1) {
        lastLineContent = lineText.slice(0, closeIdx);
        found = true;
        break;
      }
    }
    if (!found) return false;
    if (silent) return true;

    const bodyLines = [];
    if (firstLineRest.trim()) bodyLines.push(firstLineRest);
    if (nextLine > startLine + 1) {
      bodyLines.push(state.getLines(startLine + 1, nextLine, state.tShift[startLine], false).replace(/\n$/, ''));
    }
    if (lastLineContent.trim()) bodyLines.push(lastLineContent);

    state.line = nextLine + 1;
    const token = state.push('obsidian_math_block', 'div', 0);
    token.block = true;
    token.content = bodyLines.join('\n').trim();
    token.map = [startLine, state.line];
    return true;
  }, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });

  // Inline math: $$ ... $$ or $ ... $ (with currency safeguards so "$5 and $10" stays plain text)
  md.inline.ruler.after('backticks', 'obsidian_math_inline', (state, silent) => {
    const start = state.pos;
    const src = state.src;
    if (src.charCodeAt(start) !== 0x24) return false; // '$'
    if (isEscaped(src, start)) return false;

    const isDouble = src.charCodeAt(start + 1) === 0x24;
    const delimLen = isDouble ? 2 : 1;
    const contentStart = start + delimLen;
    if (contentStart >= state.posMax) return false;

    // Single-$ inline math cannot start with whitespace (protects "$ 5")
    if (!isDouble && /[\s]/.test(src.charAt(contentStart))) return false;

    let pos = contentStart;
    while (pos < state.posMax) {
      const ch = src.charCodeAt(pos);
      if (ch === 0x0a || (!isDouble && ch === 0x60)) return false; // Stay on one line & never cross code backticks
      if (ch === 0x24 && !isEscaped(src, pos)) {
        if (isDouble) {
          if (src.charCodeAt(pos + 1) !== 0x24) {
            pos++;
            continue;
          }
        } else {
          // If we encounter another currency-like "$10" or invalid closing "$", abort instead of
          // scanning past into later math expressions on the same line.
          const prevChar = src.charAt(pos - 1);
          const nextChar = src.charAt(pos + 1);
          if (/[\s]/.test(prevChar) || nextChar === '$' || /[0-9]/.test(nextChar)) {
            return false;
          }
        }

        const inner = src.slice(contentStart, pos).trim();
        if (!inner) return false;

        if (!silent) {
          const token = state.push(isDouble ? 'obsidian_math_block' : 'obsidian_math_inline', '', 0);
          token.content = inner;
        }
        state.pos = pos + delimLen;
        return true;
      }
      pos++;
    }

    return false;
  });

  md.renderer.rules.obsidian_math_inline = (tokens, idx) => renderLatexMath(tokens[idx].content, false);
  md.renderer.rules.obsidian_math_block = (tokens, idx) => renderLatexMath(tokens[idx].content, true);
}

// Extract leading Obsidian YAML frontmatter (---\n...\n---)
function extractFrontmatter(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
  if (!match) return { frontmatter: null, body: source };

  const rawYaml = match[1];
  const entries = [];
  const lines = rawYaml.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;

    const kv = /^([a-zA-Z0-9_.-]+)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;

    const key = kv[1];
    let val = kv[2].trim();

    // Support YAML block list items under a key
    if (!val) {
      const items = [];
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) {
        i++;
        items.push(lines[i].replace(/^\s*-\s+/, '').replace(/^["']|["']$/g, '').trim());
      }
      if (items.length) {
        entries.push({ key, values: items });
        continue;
      }
    }

    // Support single unquoted wikilink (e.g. compiled_from: [[My Note]]) without stripping its brackets
    if (/^\[\[[^[\]]+\]\]$/.test(val)) {
      entries.push({ key, values: [val] });
    } else if (val.startsWith('[') && val.endsWith(']')) {
      const items = val
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
      entries.push({ key, values: items });
    } else {
      entries.push({ key, values: [val.replace(/^["']|["']$/g, '')] });
    }
  }

  if (!entries.length) {
    return { frontmatter: null, body: source };
  }

  return {
    frontmatter: entries,
    body: source.slice(match[0].length)
  };
}

const LINK_PROPERTY_KEYS = new Set([
  'related',
  'compiled_from',
  'compiled-from',
  'source',
  'sources',
  'parent',
  'up',
  'prev',
  'next',
  'see_also',
  'see-also',
  'references',
  'links'
]);

function renderFrontmatterValue(key, rawValue) {
  const lowerKey = key.toLowerCase();
  const val = String(rawValue || '').trim();
  if (!val) return '';

  if (lowerKey === 'tags' || lowerKey === 'tag') {
    const label = val.startsWith('#') ? val : `#${val}`;
    return `<span class="md-tag">${escapeHtml(label)}</span>`;
  }

  // 1. Obsidian Wikilink: [[target]] or [[target|alias]] (optionally embedded ![[...]])
  const wikiMatch = /^!?\[\[([^\n[\]]+)\]\]$/.exec(val);
  if (wikiMatch) {
    const rawInner = wikiMatch[1].trim();
    const pipeIdx = rawInner.indexOf('|');
    const target = (pipeIdx === -1 ? rawInner : rawInner.slice(0, pipeIdx)).trim();
    const alias = (pipeIdx === -1 ? target : rawInner.slice(pipeIdx + 1)).trim() || target;
    return `<a class="md-wikilink" href="#wikilink:${encodeURIComponent(target)}" title="Open note: ${escapeHtml(target)}">${escapeHtml(alias)}</a>`;
  }

  // 2. Markdown link: [label](href)
  const mdLinkMatch = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(val);
  if (mdLinkMatch) {
    const label = mdLinkMatch[1].trim();
    const href = mdLinkMatch[2].trim();
    if (/^(?:https?|mailto):/i.test(href) && SAFE_URI_RE.test(href)) {
      return `<a class="md-prop-link" href="${escapeHtml(href)}" title="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
    }
    if (/\.(md|markdown)(?:#.*)?$/i.test(href) || !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href)) {
      return `<a class="md-wikilink" href="#wikilink:${encodeURIComponent(href)}" title="Open note: ${escapeHtml(href)}">${escapeHtml(label)}</a>`;
    }
  }

  // 3. Plain HTTP(S) or mailto URL
  if (/^(?:https?:\/\/|mailto:)\S+$/i.test(val) && SAFE_URI_RE.test(val)) {
    return `<a class="md-prop-link" href="${escapeHtml(val)}" title="${escapeHtml(val)}">${escapeHtml(val)}</a>`;
  }

  // 4. Relative Markdown file path or link-oriented frontmatter properties (e.g. related, compiled_from)
  const looksLikeMdPath = /\.(md|markdown)(?:#[^\s]+)?$/i.test(val) && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(val);
  if (looksLikeMdPath || (LINK_PROPERTY_KEYS.has(lowerKey) && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(val))) {
    const cleanDisplay = val.replace(/^\.?\//, '').replace(/\.(md|markdown)$/i, '');
    return `<a class="md-wikilink" href="#wikilink:${encodeURIComponent(val)}" title="Open note: ${escapeHtml(val)}">${escapeHtml(cleanDisplay)}</a>`;
  }

  return `<span class="md-prop-val">${escapeHtml(val)}</span>`;
}

function renderFrontmatterHtml(entries) {
  if (!entries || !entries.length) return '';
  const rows = entries
    .map(({ key, values }) => {
      const renderedValues = values
        .map((v) => renderFrontmatterValue(key, v))
        .filter(Boolean)
        .join(' ');
      return (
        `<div class="md-prop-row">` +
        `<span class="md-prop-key">${escapeHtml(key)}</span>` +
        `<span class="md-prop-values">${renderedValues}</span>` +
        `</div>`
      );
    })
    .join('');

  return (
    `<details class="md-frontmatter" open>` +
    `<summary class="md-frontmatter-head">Properties <span class="md-frontmatter-count">${entries.length}</span></summary>` +
    `<div class="md-frontmatter-body">${rows}</div>` +
    `</details>`
  );
}

// Strip Obsidian %% comments %% outside fenced code blocks and inline code
function stripObsidianComments(source) {
  const parts = source.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part; // Inside code fence or inline code
      return part.replace(/%%[\s\S]*?%%/g, '');
    })
    .join('');
}

// Inline Obsidian syntax plugin: ==highlight==, [[wikilinks]], ![[embeds]], #tags
function obsidianInlinePlugin(md) {
  // ==highlight==
  md.inline.ruler.before('emphasis', 'obsidian_highlight', (state, silent) => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x3d || state.src.charCodeAt(start + 1) !== 0x3d) {
      return false;
    }
    const end = state.src.indexOf('==', start + 2);
    if (end === -1 || end === start + 2) return false;
    const inner = state.src.slice(start + 2, end);
    if (inner.includes('\n')) return false;

    if (!silent) {
      const open = state.push('obsidian_mark_open', 'mark', 1);
      open.attrSet('class', 'md-highlight');
      const textTok = state.push('text', '', 0);
      textTok.content = inner;
      state.push('obsidian_mark_close', 'mark', -1);
    }
    state.pos = end + 2;
    return true;
  });

  // ![[embed]] and [[wikilink|alias]]
  md.inline.ruler.before('link', 'obsidian_wikilink', (state, silent) => {
    const start = state.pos;
    const isEmbed = state.src.charCodeAt(start) === 0x21; // '!'
    const bracketStart = isEmbed ? start + 1 : start;

    if (
      state.src.charCodeAt(bracketStart) !== 0x5b ||
      state.src.charCodeAt(bracketStart + 1) !== 0x5b
    ) {
      return false;
    }

    const closeIdx = state.src.indexOf(']]', bracketStart + 2);
    if (closeIdx === -1) return false;

    const rawInner = state.src.slice(bracketStart + 2, closeIdx).trim();
    if (!rawInner || rawInner.includes('\n')) return false;

    const pipeIdx = rawInner.indexOf('|');
    const target = (pipeIdx === -1 ? rawInner : rawInner.slice(0, pipeIdx)).trim();
    const alias = (pipeIdx === -1 ? target : rawInner.slice(pipeIdx + 1)).trim() || target;

    if (!silent) {
      const token = state.push('obsidian_wikilink', '', 0);
      token.meta = { target, alias, isEmbed };
    }

    state.pos = closeIdx + 2;
    return true;
  });

  md.renderer.rules.obsidian_wikilink = (tokens, idx) => {
    const { target, alias, isEmbed } = tokens[idx].meta;
    const encodedTarget = encodeURIComponent(target);
    if (isEmbed) {
      return `<a class="md-wikilink is-embed" href="#wikilink:${encodedTarget}" title="Open embedded note: ${escapeHtml(target)}">${escapeHtml(alias)}</a>`;
    }
    return `<a class="md-wikilink" href="#wikilink:${encodedTarget}" title="Open note: ${escapeHtml(target)}">${escapeHtml(alias)}</a>`;
  };

  // Obsidian inline #tag (only after whitespace/start of text, never inside URLs or hex colors)
  md.inline.ruler.after('text', 'obsidian_tag', (state, silent) => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x23) return false; // '#'
    if (start > 0 && !/[\s([{(]/.test(state.src.charAt(start - 1))) return false;

    const slice = state.src.slice(start);
    const match = /^#([a-zA-Z][a-zA-Z0-9_/-]{0,48})/.exec(slice);
    if (!match) return false;

    if (!silent) {
      const token = state.push('obsidian_tag', '', 0);
      token.content = match[0];
    }
    state.pos = start + match[0].length;
    return true;
  });

  md.renderer.rules.obsidian_tag = (tokens, idx) =>
    `<span class="md-tag">${escapeHtml(tokens[idx].content)}</span>`;
}

// Obsidian Callout blockquotes: > [!NOTE]+ Optional Title
function obsidianCalloutPlugin(md) {
  md.core.ruler.after('block', 'obsidian_callouts', (state) => {
    const tokens = state.tokens;

    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type !== 'blockquote_open') continue;

      // Find matching blockquote_close
      let depth = 0;
      let closeIdx = -1;
      for (let j = i; j < tokens.length; j++) {
        if (tokens[j].type === 'blockquote_open') depth++;
        else if (tokens[j].type === 'blockquote_close') {
          depth--;
          if (depth === 0) {
            closeIdx = j;
            break;
          }
        }
      }
      if (closeIdx === -1) continue;

      // Check first inline token inside the first paragraph
      const pOpen = tokens[i + 1];
      const firstInline = tokens[i + 2];
      if (!pOpen || pOpen.type !== 'paragraph_open' || !firstInline || firstInline.type !== 'inline') {
        continue;
      }

      const calloutMatch = /^\[!([a-zA-Z0-9_-]+)\]([+-])?(?:[ \t]+([^\n]*))?(?:\n([\s\S]*))?$/.exec(
        firstInline.content
      );
      if (!calloutMatch) continue;

      const rawType = calloutMatch[1].toLowerCase();
      const foldMarker = calloutMatch[2] || '';
      const info = CALLOUT_TYPES[rawType] || {
        label: rawType.charAt(0).toUpperCase() + rawType.slice(1),
        tone: 'gold'
      };
      const titleText = (calloutMatch[3] || '').trim() || info.label;
      const restText = (calloutMatch[4] || '').trim();

      const openTok = new state.Token('callout_open', '', 1);
      openTok.meta = {
        tone: info.tone,
        title: titleText,
        foldable: Boolean(foldMarker),
        openByDefault: foldMarker !== '-'
      };

      const closeTok = new state.Token('callout_close', '', -1);
      closeTok.meta = { foldable: Boolean(foldMarker) };

      tokens[i] = openTok;
      tokens[closeIdx] = closeTok;

      if (restText) {
        firstInline.content = restText;
      } else {
        // Remove empty header paragraph (paragraph_open, inline, paragraph_close)
        tokens.splice(i + 1, 3);
      }
    }
  });

  md.renderer.rules.callout_open = (tokens, idx) => {
    const { tone, title, foldable, openByDefault } = tokens[idx].meta;
    if (foldable) {
      const openAttr = openByDefault ? ' open' : '';
      return (
        `<details class="md-callout is-${escapeHtml(tone)}"${openAttr}>` +
        `<summary class="md-callout-title">${escapeHtml(title)}</summary>` +
        `<div class="md-callout-body">`
      );
    }
    return (
      `<div class="md-callout is-${escapeHtml(tone)}">` +
      `<div class="md-callout-title">${escapeHtml(title)}</div>` +
      `<div class="md-callout-body">`
    );
  };

  md.renderer.rules.callout_close = (tokens, idx) => {
    const { foldable } = tokens[idx].meta;
    return foldable ? `</div></details>` : `</div></div>`;
  };
}

function getTaskState(markerChar) {
  const ch = markerChar.toLowerCase();
  if (ch === 'x') return { state: 'checked', glyph: '✓', label: 'Completed task' };
  if (ch === '-') return { state: 'cancelled', glyph: '—', label: 'Cancelled task' };
  if (ch === '/') return { state: 'progress', glyph: '◐', label: 'In-progress task' };
  if (ch === '>') return { state: 'deferred', glyph: '›', label: 'Deferred task' };
  if (ch === '!') return { state: 'important', glyph: '!', label: 'Important task' };
  return { state: 'unchecked', glyph: '', label: 'Incomplete task' };
}

export function renderMarkdown(source) {
  const rawSource = typeof source === 'string' ? source : '';
  const { frontmatter, body } = extractFrontmatter(rawSource);
  const text = stripObsidianComments(body);

  const toc = [];
  const slugCounts = new Map();

  const md = new MarkdownIt({
    html: false,
    xhtmlOut: false,
    breaks: false,
    linkify: true,
    typographer: true
  });

  md.use(obsidianMathPlugin);
  md.use(obsidianCalloutPlugin);
  md.use(obsidianInlinePlugin);

  // Restrict linkify to safe protocols only
  md.validateLink = (url) => SAFE_URI_RE.test(url.trim());

  // Custom fenced code block renderer with Mermaid diagrams, highlight.js, and copy button
  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx];
    const info = token.info ? token.info.trim().split(/\s+/)[0] : '';
    const langLower = info.toLowerCase();

    if (langLower === 'mermaid') {
      const sourceText = token.content.trim();
      return (
        `<div class="md-mermaid-block">` +
        `<div class="md-code-header">` +
        `<span>mermaid</span>` +
        `<div class="md-mermaid-actions">` +
        `<div class="md-mermaid-zoom-group">` +
        `<button type="button" class="md-mermaid-btn md-mermaid-zoom-out" title="Zoom out" aria-label="Zoom out diagram">−</button>` +
        `<button type="button" class="md-mermaid-btn md-mermaid-zoom-reset" title="Actual size (100%)" aria-label="Reset diagram to 100%">100%</button>` +
        `<button type="button" class="md-mermaid-btn md-mermaid-zoom-in" title="Zoom in" aria-label="Zoom in diagram">+</button>` +
        `</div>` +
        `<button type="button" class="md-mermaid-btn md-mermaid-fit" title="Fit diagram to width" aria-label="Fit diagram to width">Fit</button>` +
        `<button type="button" class="md-mermaid-btn md-mermaid-expand" title="Open fullscreen zoom & pan" aria-label="Expand diagram fullscreen">Expand</button>` +
        `<button type="button" class="md-mermaid-btn md-mermaid-toggle" aria-label="Toggle Mermaid source">Source</button>` +
        `<button type="button" class="md-code-copy" aria-label="Copy Mermaid source">Copy</button>` +
        `</div>` +
        `</div>` +
        `<div class="md-mermaid-canvas" title="Double-click to expand · Ctrl/⌘ + scroll to zoom"><span class="md-mermaid-loading">Rendering diagram…</span></div>` +
        `<pre class="md-mermaid-source"><code>${escapeHtml(sourceText)}</code></pre>` +
        `</div>`
      );
    }

    const langLabel = info ? escapeHtml(info) : 'text';
    let highlighted;

    if (info && hljs.getLanguage(info)) {
      try {
        highlighted = hljs.highlight(token.content, { language: info, ignoreIllegals: true }).value;
      } catch {
        highlighted = escapeHtml(token.content);
      }
    } else {
      highlighted = escapeHtml(token.content);
    }

    return (
      `<div class="md-code-block">` +
      `<div class="md-code-header">` +
      `<span>${langLabel}</span>` +
      `<button type="button" class="md-code-copy" aria-label="Copy code">Copy</button>` +
      `</div>` +
      `<pre><code class="hljs">${highlighted}</code></pre>` +
      `</div>`
    );
  };

  // Responsive table wrapper
  md.renderer.rules.table_open = () => '<div class="md-table-wrap"><table>';
  md.renderer.rules.table_close = () => '</table></div>';

  // Heading IDs & TOC extraction
  md.renderer.rules.heading_open = (tokens, idx) => {
    const token = tokens[idx];
    const level = Number(token.tag.slice(1));
    const inlineToken = tokens[idx + 1];
    const headingText = inlineToken ? cleanHeadingTextForToc(inlineToken.content.trim()) : '';

    const baseSlug = slugifyHeading(headingText);
    const seen = slugCounts.get(baseSlug) || 0;
    slugCounts.set(baseSlug, seen + 1);
    const id = seen === 0 ? baseSlug : `${baseSlug}-${seen + 1}`;

    if (level >= 1 && level <= 4 && headingText) {
      toc.push({ id, text: headingText, level });
    }

    return `<${token.tag} id="${escapeHtml(id)}">`;
  };

  // Safe GFM + Obsidian task-list rendering (supports nested checklists & extended markers)
  md.core.ruler.after('inline', 'gfm-task-lists', (state) => {
    const tokens = state.tokens;
    for (let i = 2; i < tokens.length; i++) {
      if (
        tokens[i].type === 'inline' &&
        tokens[i - 1].type === 'paragraph_open' &&
        tokens[i - 2].type === 'list_item_open'
      ) {
        const match = /^\[([ xX\-\/>!])\]\s+/.exec(tokens[i].content);
        if (!match) continue;

        const taskInfo = getTaskState(match[1]);
        const prefixLen = match[0].length;
        tokens[i].content = tokens[i].content.slice(prefixLen);

        // Strip marker cleanly from the first text child token
        if (tokens[i].children && tokens[i].children.length > 0 && tokens[i].children[0].type === 'text') {
          tokens[i].children[0].content = tokens[i].children[0].content.replace(/^\[([ xX\-\/>!])\]\s+/, '');
        }

        // Mark list item with semantic state class (keeps normal block layout for nested lists!)
        tokens[i - 2].attrJoin('class', 'task-list-item');
        if (taskInfo.state === 'checked') {
          tokens[i - 2].attrJoin('class', 'is-checked');
        } else if (taskInfo.state === 'cancelled') {
          tokens[i - 2].attrJoin('class', 'is-cancelled');
        }

        // Mark parent bullet list once (avoid duplicate "task-list" classes)
        let listDepth = 0;
        for (let j = i - 3; j >= 0; j--) {
          if (tokens[j].type === 'bullet_list_close' || tokens[j].type === 'ordered_list_close') {
            listDepth++;
          } else if (tokens[j].type === 'bullet_list_open') {
            if (listDepth === 0) {
              const existingCls = tokens[j].attrGet('class') || '';
              if (!existingCls.split(/\s+/).includes('task-list')) {
                tokens[j].attrJoin('class', 'task-list');
              }
              break;
            }
            listDepth--;
          } else if (tokens[j].type === 'ordered_list_open') {
            if (listDepth === 0) break;
            listDepth--;
          }
        }

        const boxToken = new state.Token('task_checkbox', '', 0);
        boxToken.meta = taskInfo;

        const textOpen = new state.Token('task_text_open', 'span', 1);
        const lineCls =
          taskInfo.state === 'checked'
            ? 'task-line is-checked'
            : taskInfo.state === 'cancelled'
              ? 'task-line is-cancelled'
              : 'task-line';
        textOpen.attrSet('class', lineCls);
        const textClose = new state.Token('task_text_close', 'span', -1);

        tokens[i].children.unshift(boxToken, textOpen);
        tokens[i].children.push(textClose);
      }
    }
  });

  md.renderer.rules.task_checkbox = (tokens, idx) => {
    const { state, glyph, label } = tokens[idx].meta;
    return `<span class="task-checkbox is-${escapeHtml(state)}" aria-label="${escapeHtml(label)}">${escapeHtml(glyph)}</span>`;
  };

  const frontmatterHtml = renderFrontmatterHtml(frontmatter);
  const rawHtml = frontmatterHtml + md.render(text);
  const purifier = configureSanitizer();
  const safeHtml = purifier ? purifier.sanitize(rawHtml, SANITIZE_CONFIG) : rawHtml;

  return { html: safeHtml, toc };
}

export function computeReadingStats(source) {
  const text = typeof source === 'string' ? source : '';
  const stripped = text
    .replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/%%[\s\S]*?%%/g, ' ')
    .replace(/[#>*_`~[\]()-]/g, ' ')
    .trim();

  const words = stripped ? stripped.split(/\s+/).filter(Boolean).length : 0;
  const chars = text.length;
  const lines = text ? text.split(/\r?\n/).length : 1;
  const minutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 220));

  return { words, chars, lines, minutes };
}
