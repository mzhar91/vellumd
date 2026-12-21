import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { renderMarkdown } from '../client/src/services/markdown.js';

describe('Vellum MD Security & API Suite', () => {
  let tmpRoot;
  let outsideSecretFile;
  let server;
  let baseUrl;

  const csrfHeaders = {
    'X-Requested-With': 'Vellum-MD',
    'Content-Type': 'application/json'
  };

  before(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'vellum-sec-test-'));
    const workspaceDir = path.join(tmpRoot, 'docs');
    await fs.mkdir(workspaceDir, { recursive: true });
    await fs.writeFile(path.join(workspaceDir, 'hello.md'), '# Hello\n\nSafe markdown.\n', 'utf8');

    // Create a secret file outside DOCS_ROOT and a symlink pointing to it inside DOCS_ROOT
    outsideSecretFile = path.join(tmpRoot, 'secret.md');
    await fs.writeFile(outsideSecretFile, 'TOP SECRET OUTSIDE ROOT', 'utf8');
    await fs.symlink(outsideSecretFile, path.join(workspaceDir, 'escape-link.md'));

    const { app } = createApp({ docsRoot: workspaceDir, nodeEnv: 'production' });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('sets hardened security headers (CSP, X-Frame-Options, nosniff, Referrer-Policy)', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    const csp = res.headers.get('content-security-policy') || '';
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /frame-ancestors 'none'/);
  });

  it('blocks path traversal attempts with ../ and backslashes', async () => {
    const attacks = [
      '../secret.md',
      '../../etc/passwd',
      'sub/../../secret.md',
      '..\\secret.md',
      '/etc/passwd',
      '.env',
      'hidden/.secret.md'
    ];

    for (const attack of attacks) {
      const q = new URLSearchParams({ path: attack });
      const res = await fetch(`${baseUrl}/api/workspace/file?${q.toString()}`);
      assert.ok(res.status === 400 || res.status === 403, `Expected block for ${attack}, got ${res.status}`);
    }
  });

  it('blocks symbolic link escapes outside workspace root', async () => {
    const treeRes = await fetch(`${baseUrl}/api/workspace/tree`);
    const tree = await treeRes.json();
    const names = tree.entries.map((e) => e.name);
    assert.ok(!names.includes('escape-link.md'), 'Symlinks must never appear in workspace tree');

    const readRes = await fetch(`${baseUrl}/api/workspace/file?path=escape-link.md`);
    assert.equal(readRes.status, 403);
    const body = await readRes.json();
    assert.equal(body.code, 'SYMLINK_BLOCKED');
  });

  it('rejects non-markdown file extensions', async () => {
    const res = await fetch(`${baseUrl}/api/workspace/file`, {
      method: 'POST',
      headers: csrfHeaders,
      body: JSON.stringify({ path: 'evil.js', content: 'console.log(1)' })
    });
    assert.equal(res.status, 400);
  });

  it('blocks mutating requests missing the CSRF custom header', async () => {
    const res = await fetch(`${baseUrl}/api/workspace/file`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: 'csrf-test.md', content: '# Test' })
    });
    assert.equal(res.status, 403);
  });

  it('blocks requests from untrusted Origin or cross-site Sec-Fetch-Site', async () => {
    const resOrigin = await fetch(`${baseUrl}/api/workspace/tree`, {
      headers: { Origin: 'https://evil.example.com' }
    });
    assert.equal(resOrigin.status, 403);

    const resCross = await fetch(`${baseUrl}/api/workspace/tree`, {
      headers: { 'Sec-Fetch-Site': 'cross-site' }
    });
    assert.equal(resCross.status, 403);
  });

  it('rejects binary null-byte payloads on create', async () => {
    const res = await fetch(`${baseUrl}/api/workspace/file`, {
      method: 'POST',
      headers: csrfHeaders,
      body: JSON.stringify({ path: 'binary.md', content: 'hello\0world' })
    });
    assert.equal(res.status, 400);
  });

  it('supports safe CRUD lifecycle and search without leaking paths', async () => {
    // Create
    const createRes = await fetch(`${baseUrl}/api/workspace/file`, {
      method: 'POST',
      headers: csrfHeaders,
      body: JSON.stringify({ path: 'notes/plan.md', content: '# Release Plan\n\nGold liquid glass.\n' })
    });
    assert.equal(createRes.status, 201);

    // Prevent overwrite on duplicate create
    const dupRes = await fetch(`${baseUrl}/api/workspace/file`, {
      method: 'POST',
      headers: csrfHeaders,
      body: JSON.stringify({ path: 'notes/plan.md', content: 'overwrite' })
    });
    assert.equal(dupRes.status, 409);

    // Update
    const saveRes = await fetch(`${baseUrl}/api/workspace/file`, {
      method: 'PUT',
      headers: csrfHeaders,
      body: JSON.stringify({ path: 'notes/plan.md', content: '# Release Plan\n\nUpdated content.\n' })
    });
    assert.equal(saveRes.status, 200);

    // Search
    const searchRes = await fetch(`${baseUrl}/api/workspace/search?q=Updated`);
    assert.equal(searchRes.status, 200);
    const searchData = await searchRes.json();
    assert.equal(searchData.results.length, 1);
    assert.equal(searchData.results[0].path, 'notes/plan.md');

    // Rename
    const renameRes = await fetch(`${baseUrl}/api/workspace/rename`, {
      method: 'PATCH',
      headers: csrfHeaders,
      body: JSON.stringify({ oldPath: 'notes/plan.md', newPath: 'notes/final.md' })
    });
    assert.equal(renameRes.status, 200);

    // Delete
    const delRes = await fetch(`${baseUrl}/api/workspace/entry?path=notes/final.md`, {
      method: 'DELETE',
      headers: { 'X-Requested-With': 'Vellum-MD' }
    });
    assert.equal(delRes.status, 200);
  });

  it('neutralizes XSS payloads and javascript: URLs in Markdown renderer', () => {
    const malicious = [
      '# Title',
      '<script>alert(1)</script>',
      '<img src=x onerror=alert(2)>',
      '[click me](javascript:alert(3))',
      '[data link](data:text/html,<script>alert(4)</script>)'
    ].join('\n\n');

    const { html, toc } = renderMarkdown(malicious);
    assert.equal(toc.length, 1);
    assert.equal(toc[0].text, 'Title');
    assert.ok(!html.includes('<script>'), 'Raw <script> tags must be escaped');
    assert.ok(html.includes('&lt;script&gt;'), 'Raw <script> must be safely HTML-escaped');
    assert.ok(!/<img\b/i.test(html), 'Raw <img> tags with event handlers must be escaped, not parsed as HTML');
    assert.ok(!/href\s*=\s*["']\s*javascript:/i.test(html), 'javascript: URLs must never become clickable links');
    assert.ok(!/href\s*=\s*["']\s*data:/i.test(html), 'data: URLs must never become clickable links');
  });
});
