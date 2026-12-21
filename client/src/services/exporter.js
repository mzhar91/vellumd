import { escapeHtml, renderMarkdown } from './markdown.js';

export function exportDocumentAsHtml(fileName, markdownSource) {
  const cleanTitle = escapeHtml((fileName || 'Document').replace(/\.(md|markdown)$/i, ''));
  const { html } = renderMarkdown(markdownSource);

  // Strip interactive copy buttons from standalone export
  const docHtml = html.replace(/<button[^>]*class="md-code-copy"[^>]*>.*?<\/button>/g, '');

  const standalone = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https: data:;" />
  <title>${cleanTitle}</title>
  <style>
    body {
      margin: 0;
      padding: 48px 24px;
      background: #e4d7ba;
      color: #2b2116;
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif;
      line-height: 1.78;
    }
    article {
      max-width: 820px;
      margin: 0 auto;
      padding: 48px 54px;
      background: #f6eedb;
      border-radius: 18px;
      border: 1px solid rgba(138, 101, 42, 0.32);
      box-shadow: 0 16px 40px rgba(62, 43, 17, 0.14), inset 0 0 40px rgba(162, 124, 62, 0.1);
    }
    h1, h2, h3, h4 { font-family: 'Iowan Old Style', 'Palatino Linotype', Georgia, serif; color: #21180e; }
    h1 { border-bottom: 1.5px solid rgba(138, 101, 42, 0.34); padding-bottom: 10px; }
    a { color: #785311; }
    blockquote {
      margin: 1.2rem 0; padding: 0.75rem 1.1rem;
      border-left: 3px solid #936a1b; background: rgba(222, 203, 162, 0.42); color: #53422f;
    }
    code {
      font-family: 'SF Mono', ui-monospace, Menlo, monospace; font-size: 0.87em;
      background: rgba(147, 106, 27, 0.12); color: #6b460c; padding: 2px 6px; border-radius: 5px;
    }
    pre {
      background: #ede2c9; color: #2c2216; padding: 14px 16px; border-radius: 12px; overflow-x: auto;
      border: 1px solid rgba(138, 101, 42, 0.3);
    }
    pre code { background: transparent; color: inherit; padding: 0; }
    .md-code-header { font-size: 11px; color: #7a664d; text-transform: uppercase; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin: 1.2rem 0; }
    th, td { padding: 8px 12px; border-bottom: 1px solid rgba(138, 101, 42, 0.2); text-align: left; }
    th { background: rgba(224, 206, 168, 0.55); color: #573a08; }
    .task-list { list-style: none; padding-left: 0; }
    .task-list-item { position: relative; padding-left: 1.8rem; margin: 0.5rem 0; }
    .task-checkbox {
      position: absolute; left: 0; top: 0.28em;
      display: inline-flex; width: 17px; height: 17px; align-items: center; justify-content: center;
      border: 1.5px solid #8a652a; border-radius: 4px; font-size: 11px; background: #fffbf1;
    }
    .task-checkbox.is-checked { background: #92691a; color: #fffcf4; font-weight: 700; }
    .md-math-inline { display: inline-block; padding: 0 0.08em; }
    .md-math-block {
      display: block; margin: 1.2rem 0; padding: 14px 18px; overflow-x: auto; text-align: center;
      border-radius: 7px; background: #f4ede0; border: 1px solid #e1d6c2;
    }
    math { font-size: 1.04em; color: #261f17; }
    @media print {
      body { background: #fff; color: #111; padding: 0; }
      article { background: #fff; box-shadow: none; border: 0; padding: 0; }
      h1, h2, h3, h4 { color: #111; }
      pre, code, th { background: #f5f3ee; color: #1c1914; }
    }
  </style>
</head>
<body>
  <article>${docHtml}</article>
</body>
</html>`;

  const blob = new Blob([standalone], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeFile = (fileName || 'document').replace(/\.(md|markdown)$/i, '').replace(/[^a-zA-Z0-9._-]/g, '_');
  a.href = url;
  a.download = `${safeFile}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportDocumentAsMarkdown(fileName, markdownSource) {
  const blob = new Blob([markdownSource ?? ''], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const hasExt = /\.(md|markdown)$/i.test(fileName || '');
  const safeFile = (fileName || 'document.md').replace(/[^a-zA-Z0-9._ -]/g, '_');
  a.href = url;
  a.download = hasExt ? safeFile : `${safeFile}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
