let mermaidPromise = null;
let renderCounter = 0;

const MIN_INLINE_ZOOM = 0.25;
const MAX_INLINE_ZOOM = 4.0;

async function getMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then((mod) => {
      const mermaid = mod.default || mod;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        suppressErrorRendering: true,
        flowchart: { useMaxWidth: false, htmlLabels: true },
        sequence: { useMaxWidth: false },
        gantt: { useMaxWidth: false },
        er: { useMaxWidth: false },
        class: { useMaxWidth: false },
        state: { useMaxWidth: false },
        journey: { useMaxWidth: false },
        pie: { useMaxWidth: false },
        theme: 'default',
        themeVariables: {
          darkMode: false,
          background: '#f5ecd7',
          fontFamily:
            "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          fontSize: '14px',
          primaryColor: '#efe2c4',
          primaryTextColor: '#2b2116',
          primaryBorderColor: '#8d6621',
          secondaryColor: '#e8d8b5',
          secondaryTextColor: '#3b2c1a',
          secondaryBorderColor: '#9e752c',
          tertiaryColor: '#f7efdc',
          tertiaryTextColor: '#4b3822',
          tertiaryBorderColor: '#a6823c',
          lineColor: '#7b5514',
          arrowheadColor: '#6b470e',
          textColor: '#2b2116',
          mainBkg: '#f2e6cb',
          nodeBorder: '#8d6621',
          nodeTextColor: '#2b2116',
          clusterBkg: 'rgba(178, 135, 46, 0.12)',
          clusterBorder: 'rgba(138, 101, 42, 0.48)',
          edgeLabelBackground: '#f7efdc',
          actorBkg: '#efe2c4',
          actorBorder: '#8d6621',
          actorTextColor: '#2b2116',
          actorLineColor: 'rgba(123, 85, 20, 0.5)',
          signalColor: '#6b470e',
          signalTextColor: '#2b2116',
          labelBoxBkgColor: '#f5ecd7',
          labelBoxBorderColor: 'rgba(138, 101, 42, 0.45)',
          labelTextColor: '#4a3312',
          loopTextColor: '#573a08',
          noteBkgColor: '#f9f1dd',
          noteBorderColor: '#a67b26',
          noteTextColor: '#3b2b18',
          activationBorderColor: '#8d6621',
          activationBkgColor: 'rgba(178, 135, 46, 0.22)',
          pie1: '#b88a2e',
          pie2: '#8b3326',
          pie3: '#3b6a47',
          pie4: '#416688',
          pie5: '#9b5a1e',
          pie6: '#6b4e8f',
          pieStrokeColor: '#f5ecd7',
          pieTitleTextColor: '#2b2116',
          pieSectionTextColor: '#fffbf0',
          pieLegendTextColor: '#3b2c1a'
        }
      });
      return mermaid;
    });
  }
  return mermaidPromise;
}

function extractSvgDimensions(svgEl) {
  let width = 0;
  let height = 0;

  const vbAttr = svgEl.getAttribute('viewBox');
  if (vbAttr) {
    const parts = vbAttr
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3]) && parts[2] > 0 && parts[3] > 0) {
      width = parts[2];
      height = parts[3];
    }
  }

  if (!width || !height) {
    const attrW = parseFloat(svgEl.getAttribute('width') || '');
    const attrH = parseFloat(svgEl.getAttribute('height') || '');
    if (Number.isFinite(attrW) && attrW > 0) width = attrW;
    if (Number.isFinite(attrH) && attrH > 0) height = attrH;
  }

  if (!width || !height) {
    const rect = svgEl.getBoundingClientRect();
    if (rect.width > 0) width = rect.width;
    if (rect.height > 0) height = rect.height;
  }

  return {
    width: Math.max(120, Math.round(width || 600)),
    height: Math.max(80, Math.round(height || 360))
  };
}

function normalizeSvgElement(svgEl) {
  const { width, height } = extractSvgDimensions(svgEl);
  svgEl.__vellumBaseWidth = width;
  svgEl.__vellumBaseHeight = height;

  // Preserve Mermaid 13 inline CSS custom properties (--_ff, --_mb, --_nb, --_nt, --_l, etc.)!
  // Only override sizing so large diagrams stay sharp and zoomable.
  if (!svgEl.getAttribute('viewBox')) {
    svgEl.setAttribute('viewBox', `0 0 ${width} ${height}`);
  }
  svgEl.setAttribute('width', String(width));
  svgEl.setAttribute('height', String(height));
  svgEl.style.maxWidth = 'none';
  svgEl.style.flexShrink = '0';

  return { width, height };
}

export async function renderMermaidIntoElement(targetEl, code, idPrefix = 'vellum-mermaid-modal') {
  if (!targetEl) return { width: 0, height: 0 };
  const trimmed = String(code || '').trim();
  if (!trimmed) {
    throw new Error('Empty Mermaid diagram.');
  }

  const mermaid = await getMermaid();
  const diagramId = `${idPrefix}-${++renderCounter}`;
  const { svg, bindFunctions } = await mermaid.render(diagramId, trimmed);

  targetEl.innerHTML = svg;
  if (typeof bindFunctions === 'function') {
    bindFunctions(targetEl);
  }

  const svgEl = targetEl.querySelector('svg');
  if (!svgEl) {
    throw new Error('Mermaid did not produce an SVG element.');
  }
  return normalizeSvgElement(svgEl);
}

export function setMermaidBlockZoom(blockEl, nextZoom) {
  if (!blockEl) return 1;
  const clamped = Math.round(Math.min(MAX_INLINE_ZOOM, Math.max(MIN_INLINE_ZOOM, nextZoom)) * 100) / 100;
  blockEl.__vellumZoom = clamped;

  const canvasEl = blockEl.querySelector('.md-mermaid-canvas');
  const svg = canvasEl?.querySelector('svg');
  const labelBtn = blockEl.querySelector('.md-mermaid-zoom-reset');

  if (labelBtn) {
    labelBtn.textContent = `${Math.round(clamped * 100)}%`;
  }

  if (svg && canvasEl) {
    const baseW = svg.__vellumBaseWidth || extractSvgDimensions(svg).width;
    const baseH = svg.__vellumBaseHeight || extractSvgDimensions(svg).height;
    const scaledW = Math.round(baseW * clamped);
    const scaledH = Math.round(baseH * clamped);

    svg.style.maxWidth = 'none';
    svg.style.width = `${scaledW}px`;
    svg.style.height = `${scaledH}px`;

    const availW = Math.max(200, canvasEl.clientWidth - 36);
    const availH = Math.max(120, canvasEl.clientHeight - 36);
    const overflowsX = scaledW > availW;
    const overflowsY = scaledH > availH;
    canvasEl.classList.toggle('is-overflow-x', overflowsX);
    canvasEl.classList.toggle('is-overflow-y', overflowsY);
  }

  return clamped;
}

export function fitMermaidBlockZoom(blockEl) {
  if (!blockEl) return 1;
  const canvasEl = blockEl.querySelector('.md-mermaid-canvas');
  const svg = canvasEl?.querySelector('svg');
  if (!canvasEl || !svg) return 1;

  const baseW = svg.__vellumBaseWidth || extractSvgDimensions(svg).width;
  const availW = Math.max(240, canvasEl.clientWidth - 36);
  const fitRatio = Math.min(1, availW / baseW);
  return setMermaidBlockZoom(blockEl, fitRatio);
}

export function adjustMermaidBlockZoom(blockEl, delta) {
  const current = typeof blockEl?.__vellumZoom === 'number' ? blockEl.__vellumZoom : 1;
  return setMermaidBlockZoom(blockEl, current + delta);
}

export async function renderMermaidDiagrams(containerEl, isStale = () => false) {
  if (!containerEl) return;
  const blocks = Array.from(containerEl.querySelectorAll('.md-mermaid-block'));
  if (!blocks.length) return;

  let mermaid;
  try {
    mermaid = await getMermaid();
  } catch (err) {
    if (isStale()) return;
    for (const block of blocks) {
      const canvas = block.querySelector('.md-mermaid-canvas');
      if (canvas) {
        canvas.textContent = '';
        const errorBox = document.createElement('div');
        errorBox.className = 'md-mermaid-error';
        errorBox.textContent = err?.message || 'Failed to load Mermaid renderer.';
        canvas.appendChild(errorBox);
      }
    }
    return;
  }

  for (const block of blocks) {
    if (isStale()) return;
    const sourceEl = block.querySelector('.md-mermaid-source code');
    const canvasEl = block.querySelector('.md-mermaid-canvas');
    if (!sourceEl || !canvasEl) continue;

    const code = (sourceEl.textContent || '').trim();
    if (!code) {
      canvasEl.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'md-mermaid-error';
      empty.textContent = 'Empty Mermaid diagram block.';
      canvasEl.appendChild(empty);
      continue;
    }

    const diagramId = `vellum-mermaid-${++renderCounter}`;
    try {
      const { svg, bindFunctions } = await mermaid.render(diagramId, code);
      if (isStale()) return;
      canvasEl.innerHTML = svg;
      if (typeof bindFunctions === 'function') {
        bindFunctions(canvasEl);
      }
      const renderedSvg = canvasEl.querySelector('svg');
      if (renderedSvg) {
        const { width: baseW } = normalizeSvgElement(renderedSvg);
        const availW = Math.max(280, canvasEl.clientWidth - 36);

        // Keep large diagrams readable instead of shrinking text down to microscopic size:
        // - Small/medium diagrams fit cleanly within container
        // - Wide/large diagrams keep at least 0.85x–1.0x natural scale and scroll/pan smoothly
        let initialZoom = 1;
        if (baseW > availW && baseW <= availW * 1.25) {
          initialZoom = availW / baseW;
        } else if (baseW > availW * 1.25) {
          initialZoom = 1;
        }
        setMermaidBlockZoom(block, initialZoom);
      }
      block.classList.add('is-rendered');
    } catch (err) {
      if (isStale()) return;
      canvasEl.textContent = '';
      const errorBox = document.createElement('div');
      errorBox.className = 'md-mermaid-error';
      const msg = err?.message || 'Invalid Mermaid syntax.';
      errorBox.textContent = `Mermaid syntax error: ${msg}`;
      canvasEl.appendChild(errorBox);
      block.classList.add('is-error');
    }
  }
}
