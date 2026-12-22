import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRelativePath, validateMarkdownContent } from '../client/src/services/browserStorage.js';
import { isLocalRuntime } from '../client/src/services/localRepoSync.js';
import { parseGitHubRepoInput, decodeBase64Utf8 } from '../client/src/services/githubRepoSync.js';
import { renderMarkdown } from '../client/src/services/markdown.js';

describe('Browser Storage Validation Suite', () => {
  it('detects localhost runtime strictly for local-only features', () => {
    const prevWindow = globalThis.window;
    try {
      globalThis.window = { location: { hostname: 'localhost' } };
      assert.equal(isLocalRuntime(), true);
      globalThis.window = { location: { hostname: '127.0.0.1' } };
      assert.equal(isLocalRuntime(), true);
      globalThis.window = { location: { hostname: '[::1]' } };
      assert.equal(isLocalRuntime(), true);
      globalThis.window = { location: { hostname: 'vellum.pages.dev' } };
      assert.equal(isLocalRuntime(), false);
      globalThis.window = { location: { hostname: 'docs.example.com' } };
      assert.equal(isLocalRuntime(), false);
    } finally {
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
    }
  });
  it('accepts valid markdown file and folder paths including nested real-world folder names', () => {
    const file = normalizeRelativePath('guides/Markdown-Guide.md', { expectFile: true });
    assert.equal(file.relPath, 'guides/Markdown-Guide.md');
    assert.deepEqual(file.segments, ['guides', 'Markdown-Guide.md']);

    const folder = normalizeRelativePath('notes/2026-drafts', { expectFile: false });
    assert.equal(folder.relPath, 'notes/2026-drafts');

    const realWorldSubfolder = normalizeRelativePath('LSI/_archive/v1.2/Phase 1 (Auth)/_overview.md', {
      expectFile: true
    });
    assert.equal(realWorldSubfolder.relPath, 'LSI/_archive/v1.2/Phase 1 (Auth)/_overview.md');

    const dottedSubfolder = normalizeRelativePath('01. Architecture/R&D/build', { expectFile: false });
    assert.equal(dottedSubfolder.relPath, '01. Architecture/R&D/build');
  });

  it('rejects path traversal, hidden files, backslashes, and non-markdown extensions', () => {
    const invalidFiles = [
      '../secret.md',
      'a/../../b.md',
      '.hidden.md',
      'folder/.env.md',
      'sub\\file.md',
      'script.js',
      'index.html',
      ''
    ];

    for (const bad of invalidFiles) {
      assert.throws(() => normalizeRelativePath(bad, { expectFile: true }), { name: 'StorageError' });
    }
  });

  it('rejects binary null bytes and oversized content (> 2 MB)', () => {
    assert.equal(validateMarkdownContent('# Hello\n'), 8);
    assert.throws(() => validateMarkdownContent('hello\0world'), { code: 'BINARY_CONTENT' });

    const oversized = 'a'.repeat(2 * 1024 * 1024 + 1);
    assert.throws(() => validateMarkdownContent(oversized), { code: 'FILE_TOO_LARGE' });
  });

  it('renders mermaid fenced blocks cleanly while escaping HTML payloads', () => {
    const md = '```mermaid\nflowchart LR\n  A[<script>alert(1)</script>] --> B[Safe]\n```';
    const { html } = renderMarkdown(md);
    assert.match(html, /class="md-mermaid-block"/);
    assert.match(html, /class="md-mermaid-canvas"/);
    assert.match(html, /class="md-mermaid-source"/);
    assert.ok(!html.includes('<script>'), 'Raw <script> inside mermaid source must be escaped');
    assert.ok(html.includes('&lt;script&gt;'));
  });

  it('renders nested checklists and Obsidian syntax (frontmatter, callouts, highlights, wikilinks, tags, comments)', () => {
    const obsidianDoc = [
      '---',
      'status: draft',
      'tags: [backend, security]',
      '---',
      '',
      '## 7. Definition of Done & Test Checklist',
      '',
      '> [!WARNING]+ Important Check',
      '> Always verify ==zero partial mutations== via [[Auth Spec|Auth Specification]] #phase-1 %% hidden note %%.',
      '',
      '- [ ] Parent task with `GET /api/v1/user/bo/roles`',
      '- [x] Unit & integration test lulus (`go test -race ./...`):',
      '  - [ ] Nested unchecked child',
      '  - [/] Nested in-progress child',
      '  - [-] Nested cancelled child',
      '- [ ] Final top-level task'
    ].join('\n');

    const { html } = renderMarkdown(obsidianDoc);
    assert.match(html, /class="md-frontmatter"/);
    assert.match(html, /class="md-callout is-warning"/);
    assert.match(html, /<mark class="md-highlight">zero partial mutations<\/mark>/);
    assert.match(html, /class="md-wikilink" href="#wikilink:Auth%20Spec"/);
    assert.match(html, /<span class="md-tag">#phase-1<\/span>/);
    assert.ok(!html.includes('hidden note'), 'Obsidian %% comments %% must be stripped');

    // Verify both outer and nested lists get task-list class & extended task states render
    const taskListMatches = html.match(/class="task-list"/g) || [];
    assert.equal(taskListMatches.length, 2, 'Both outer and nested checklists must have class="task-list"');
    assert.match(html, /class="task-checkbox is-checked"/);
    assert.match(html, /class="task-checkbox is-progress"/);
    assert.match(html, /class="task-checkbox is-cancelled"/);
  });

  it('renders frontmatter related and compiled_from values as clickable hyperlinks', () => {
    const doc = [
      '---',
      'related:',
      '  - "[[guides/Markdown-Guide|Markdown Guide]]"',
      '  - https://obsidian.md',
      'compiled_from:',
      '  - "[[Welcome]]"',
      '  - LSI/PLAN-admin-support-user-register-phase1-2.md',
      'single_wiki: [[Security-Architecture]]',
      '---',
      '',
      '# Spec'
    ].join('\n');

    const { html } = renderMarkdown(doc);
    assert.match(html, /class="md-wikilink" href="#wikilink:guides%2FMarkdown-Guide"[^>]*>Markdown Guide<\/a>/);
    assert.match(html, /class="md-prop-link" href="https:\/\/obsidian\.md"/);
    assert.match(html, /class="md-wikilink" href="#wikilink:Welcome"[^>]*>Welcome<\/a>/);
    assert.match(
      html,
      /class="md-wikilink" href="#wikilink:LSI%2FPLAN-admin-support-user-register-phase1-2\.md"/
    );
    assert.match(html, /class="md-wikilink" href="#wikilink:Security-Architecture"[^>]*>Security-Architecture<\/a>/);
  });

  it('renders LaTeX/Obsidian inline and block math while keeping currency and code spans intact', () => {
    const md = [
      '## Flow A $\\rightarrow$ B',
      '',
      'Step 1 $\\rightarrow$ Step 2 $\\Rightarrow$ Done, with $O(n \\log n)$ and $\\le 10$.',
      '',
      'Price is $5 and $10, then X $\\leftarrow$ Y, and literal code `$\\rightarrow$` stays raw.',
      '',
      '$$',
      '\\frac{a + b}{c^2} \\ge 1',
      '$$'
    ].join('\n');

    const { html, toc } = renderMarkdown(md);
    assert.match(html, /class="md-math-inline"/);
    assert.match(html, /<mo>→<\/mo>/);
    assert.match(html, /<mo>⇒<\/mo>/);
    assert.match(html, /<mo>≤<\/mo>/);
    assert.match(html, /class="md-math-block"/);
    assert.match(html, /<mfrac>/);
    assert.ok(!html.includes('<annotation'), 'Raw TeX <annotation> must be stripped to avoid leaking text');
    assert.ok(html.includes('Price is $5 and $10'), 'Currency amounts must not be parsed as math');
    assert.match(html, /<mo>←<\/mo>/);
    assert.ok(html.includes('<code>$\\rightarrow$</code>'), 'Inline code math must stay literal');
    assert.equal(toc[0]?.text, 'Flow A → B');
  });

  it('parses GitHub repository URLs, subfolder tree links, SSH URLs, and UTF-8 base64 payloads', () => {
    assert.deepEqual(parseGitHubRepoInput('mzhar91/vellumd'), {
      owner: 'mzhar91',
      repo: 'vellumd',
      branch: '',
      subpath: ''
    });

    assert.deepEqual(parseGitHubRepoInput('git@github.com:mzhar91/vellumd.git'), {
      owner: 'mzhar91',
      repo: 'vellumd',
      branch: '',
      subpath: ''
    });

    assert.deepEqual(
      parseGitHubRepoInput('https://github.com/my-org/docs-repo/tree/develop/07-Dev-Handoff/sprint'),
      {
        owner: 'my-org',
        repo: 'docs-repo',
        branch: 'develop',
        subpath: '07-Dev-Handoff/sprint'
      }
    );

    assert.throws(() => parseGitHubRepoInput('https://evil.example.com/a/b'));

    const encoded = Buffer.from('# Sprint → Catatan — ✓', 'utf8').toString('base64');
    assert.equal(decodeBase64Utf8(encoded), '# Sprint → Catatan — ✓');
  });
});
