import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const BRIDGE_PREFIX = '/__vellum_local_repo';
const UPDATER_PREFIX = '/__vellum_updater';
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_SCAN_DEPTH = 15;
const MAX_SCAN_FILES = 5000;
const INVALID_SEGMENT_CHARS_RE = /[<>:"/\\|?*\x00-\x1F\x7F]/;
const MARKDOWN_EXT_RE = /\.(md|markdown)$/i;
const IGNORED_DIRS = new Set(['.git', 'node_modules', 'dist', 'coverage', '__pycache__']);

function isValidFolderSegment(seg) {
  if (!seg || seg.length > 120) return false;
  if (seg === '.' || seg === '..' || seg.startsWith('.')) return false;
  return !INVALID_SEGMENT_CHARS_RE.test(seg);
}

function isValidFileSegment(seg) {
  if (!seg || seg.length > 160) return false;
  if (seg === '.' || seg === '..' || seg.startsWith('.')) return false;
  if (INVALID_SEGMENT_CHARS_RE.test(seg) || !MARKDOWN_EXT_RE.test(seg)) return false;
  return seg.replace(MARKDOWN_EXT_RE, '').trim().length > 0;
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function normalizeBridgeFilePath(rawPath) {
  if (typeof rawPath !== 'string' || /[\x00-\x1F\x7F]/.test(rawPath) || rawPath.includes('\\')) {
    throw new Error('Invalid path.');
  }
  const trimmed = rawPath.trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) throw new Error('Path cannot be empty.');
  const segments = trimmed.split('/');
  if (segments.length > MAX_SCAN_DEPTH) throw new Error('Path too deep.');

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg || seg === '.' || seg === '..' || seg.startsWith('.')) {
      throw new Error('Hidden or traversal segment blocked.');
    }
    const isLast = i === segments.length - 1;
    if (isLast && !isValidFileSegment(seg)) {
      throw new Error('Only valid .md or .markdown filenames are allowed.');
    }
    if (!isLast && (!isValidFolderSegment(seg) || IGNORED_DIRS.has(seg))) {
      throw new Error('Invalid or restricted folder segment.');
    }
  }
  return segments.join('/');
}

function assertInsideRoot(rootReal, candidate) {
  if (candidate !== rootReal && !candidate.startsWith(rootReal + path.sep)) {
    throw new Error('Path escapes local repository root.');
  }
}

async function ensureNoSymlinks(rootReal, targetAbs) {
  assertInsideRoot(rootReal, targetAbs);
  const rel = path.relative(rootReal, targetAbs);
  if (!rel) return;
  let current = rootReal;
  for (const part of rel.split(path.sep)) {
    current = path.join(current, part);
    try {
      const st = await fsp.lstat(current);
      if (st.isSymbolicLink()) throw new Error('Symbolic links are not permitted.');
    } catch (err) {
      if (err && err.code === 'ENOENT') break;
      throw err;
    }
  }
}

function resolveRequestedLocalDir(rawDir, defaultRootReal) {
  const homeReal = fs.realpathSync(os.homedir());
  if (!rawDir || !rawDir.trim()) return defaultRootReal;

  let expanded = rawDir.trim();
  if (expanded === '~') expanded = homeReal;
  else if (expanded.startsWith('~/') || expanded.startsWith('~\\')) {
    expanded = path.join(homeReal, expanded.slice(2));
  }

  const candidate = path.resolve(expanded);
  const st = fs.lstatSync(candidate);
  if (!st.isDirectory()) {
    throw new Error('Selected path is not a directory.');
  }
  const real = fs.realpathSync(candidate);
  const inHome = real === homeReal || real.startsWith(homeReal + path.sep);
  const inDefault = real === defaultRootReal || real.startsWith(defaultRootReal + path.sep);
  if (!inHome && !inDefault) {
    throw new Error('Selected folder must be inside your home directory.');
  }
  return real;
}

// Dev-only, strictly READ-ONLY Vite plugin for local repository sync
// (never modifies local repo files and never included in production dist/ build)
function localRepoReadOnlyDevBridgePlugin(localRepoRoot) {
  return {
    name: 'vellum-local-repo-readonly-dev-bridge',
    apply: 'serve',
    configureServer(server) {
      fs.mkdirSync(localRepoRoot, { recursive: true });
      const rootReal = fs.realpathSync(localRepoRoot);
      const homeReal = fs.realpathSync(os.homedir());

      server.middlewares.use(BRIDGE_PREFIX, async (req, res, next) => {
        if (!req.url) return next();

        if (req.method !== 'GET' && !(req.method === 'POST' && req.url.startsWith('/git-pull'))) {
          return sendJson(res, 405, { error: 'Local repo bridge only allows GET reads and POST /git-pull.' });
        }
        if (req.headers['x-requested-with'] !== 'Vellum-MD') {
          return sendJson(res, 403, { error: 'Missing required local security header.' });
        }
        const fetchSite = req.headers['sec-fetch-site'];
        if (fetchSite && fetchSite === 'cross-site') {
          return sendJson(res, 403, { error: 'Cross-site requests are blocked.' });
        }

        const parsedUrl = new URL(req.url, 'http://127.0.0.1');
        const route = parsedUrl.pathname;

        try {
          if (route === '/status') {
            return sendJson(res, 200, {
              available: true,
              readOnly: true,
              repoName: path.basename(rootReal),
              repoPath: rootReal,
              homeDir: homeReal
            });
          }

          if (route === '/browse') {
            const activeDir = resolveRequestedLocalDir(parsedUrl.searchParams.get('dir') || '', rootReal);
            const dirents = await fsp.readdir(activeDir, { withFileTypes: true });
            const directories = [];
            let mdCount = 0;

            for (const entry of dirents) {
              if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
              if (entry.isDirectory()) {
                if (entry.name === 'node_modules' || entry.name === 'Library') continue;
                directories.push({
                  name: entry.name,
                  path: path.join(activeDir, entry.name)
                });
              } else if (entry.isFile() && isValidFileSegment(entry.name)) {
                mdCount++;
              }
            }

            directories.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
            const parentCandidate = path.dirname(activeDir);
            const canGoUp =
              activeDir !== homeReal &&
              (parentCandidate === homeReal || parentCandidate.startsWith(homeReal + path.sep));

            return sendJson(res, 200, {
              currentDir: activeDir,
              currentName: path.basename(activeDir),
              parentDir: canGoUp ? parentCandidate : null,
              homeDir: homeReal,
              defaultDir: rootReal,
              mdCount,
              directories
            });
          }

          if (route === '/git-info') {
            const activeRoot = resolveRequestedLocalDir(parsedUrl.searchParams.get('dir') || '', rootReal);
            try {
              const check = await execFileAsync('git', ['-C', activeRoot, 'rev-parse', '--is-inside-work-tree'], {
                timeout: 5000,
                env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
              });
              if ((check.stdout || '').trim() !== 'true') {
                return sendJson(res, 200, { isGitRepo: false });
              }
              const [branchRes, headRes] = await Promise.all([
                execFileAsync('git', ['-C', activeRoot, 'rev-parse', '--abbrev-ref', 'HEAD'], {
                  timeout: 5000,
                  env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
                }),
                execFileAsync('git', ['-C', activeRoot, 'rev-parse', '--short', 'HEAD'], {
                  timeout: 5000,
                  env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
                })
              ]);
              return sendJson(res, 200, {
                isGitRepo: true,
                branch: (branchRes.stdout || '').trim(),
                commit: (headRes.stdout || '').trim()
              });
            } catch {
              return sendJson(res, 200, { isGitRepo: false });
            }
          }

          if (req.method === 'POST' && route === '/git-pull') {
            const activeRoot = resolveRequestedLocalDir(parsedUrl.searchParams.get('dir') || '', rootReal);
            const check = await execFileAsync('git', ['-C', activeRoot, 'rev-parse', '--is-inside-work-tree'], {
              timeout: 5000,
              env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
            });
            if ((check.stdout || '').trim() !== 'true') {
              return sendJson(res, 400, { error: 'Selected folder is not a Git repository.' });
            }
            const pullRes = await execFileAsync('git', ['-C', activeRoot, 'pull', '--ff-only'], {
              timeout: 30_000,
              maxBuffer: 1024 * 1024,
              env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
            });
            const [branchRes, headRes] = await Promise.all([
              execFileAsync('git', ['-C', activeRoot, 'rev-parse', '--abbrev-ref', 'HEAD'], {
                timeout: 5000,
                env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
              }),
              execFileAsync('git', ['-C', activeRoot, 'rev-parse', '--short', 'HEAD'], {
                timeout: 5000,
                env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
              })
            ]);
            return sendJson(res, 200, {
              ok: true,
              branch: (branchRes.stdout || '').trim(),
              commit: (headRes.stdout || '').trim(),
              output: (pullRes.stdout || pullRes.stderr || '').trim()
            });
          }

          if (route === '/list') {
            const activeRoot = resolveRequestedLocalDir(parsedUrl.searchParams.get('dir') || '', rootReal);
            const files = [];
            const folders = [];
            const skipped = [];
            const noteSkipped = (rel, reason) => {
              if (skipped.length < 50) skipped.push({ path: rel, reason });
            };
            async function walk(dirAbs, prefix, depth) {
              if (depth > MAX_SCAN_DEPTH || files.length >= MAX_SCAN_FILES) return;
              let dirents;
              try {
                dirents = await fsp.readdir(dirAbs, { withFileTypes: true });
              } catch {
                noteSkipped(prefix || '.', 'unreadable');
                return;
              }
              for (const entry of dirents) {
                if (files.length >= MAX_SCAN_FILES) break;
                const childAbs = path.join(dirAbs, entry.name);
                const childRel = prefix ? `${prefix}/${entry.name}` : entry.name;
                if (entry.name === '.git' || entry.name === '.DS_Store') continue;
                if (entry.isSymbolicLink()) {
                  noteSkipped(childRel, 'symlink');
                  continue;
                }
                if (entry.name.startsWith('.')) {
                  if (entry.isDirectory()) noteSkipped(childRel, 'hidden-folder');
                  continue;
                }
                if (entry.isDirectory()) {
                  if (IGNORED_DIRS.has(entry.name)) {
                    noteSkipped(childRel, 'ignored-folder');
                    continue;
                  }
                  if (!isValidFolderSegment(entry.name)) {
                    noteSkipped(childRel, 'invalid-folder-name');
                    continue;
                  }
                  folders.push(childRel);
                  await walk(childAbs, childRel, depth + 1);
                } else if (entry.isFile() && isValidFileSegment(entry.name)) {
                  try {
                    const st = await fsp.lstat(childAbs);
                    if (st.isSymbolicLink()) {
                      noteSkipped(childRel, 'symlink');
                      continue;
                    }
                    if (st.size > MAX_FILE_BYTES) {
                      noteSkipped(childRel, 'too-large');
                      continue;
                    }
                    files.push({
                      path: childRel,
                      name: entry.name,
                      size: st.size,
                      updatedAt: st.mtime.toISOString()
                    });
                  } catch {
                    noteSkipped(childRel, 'unreadable');
                  }
                }
              }
            }
            await walk(activeRoot, '', 0);
            return sendJson(res, 200, {
              repoName: path.basename(activeRoot),
              repoPath: activeRoot,
              folders,
              files,
              skipped
            });
          }

          if (route === '/file') {
            const activeRoot = resolveRequestedLocalDir(parsedUrl.searchParams.get('dir') || '', rootReal);
            const relPath = normalizeBridgeFilePath(parsedUrl.searchParams.get('path') || '');
            const targetAbs = path.resolve(activeRoot, relPath);
            await ensureNoSymlinks(activeRoot, targetAbs);
            const st = await fsp.lstat(targetAbs);
            if (!st.isFile() || st.size > MAX_FILE_BYTES) {
              return sendJson(res, 400, { error: 'Invalid or oversized markdown file.' });
            }
            const content = await fsp.readFile(targetAbs, 'utf8');
            if (content.includes('\0')) {
              return sendJson(res, 400, { error: 'Binary files are not allowed.' });
            }
            return sendJson(res, 200, {
              path: relPath,
              content,
              updatedAt: st.mtime.toISOString()
            });
          }

          return sendJson(res, 404, { error: 'Local bridge endpoint not found.' });
        } catch (err) {
          return sendJson(res, 400, { error: err?.message || 'Local repo read failed.' });
        }
      });
    }
  };
}

function readAppVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8'));
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

async function runSafeCommand(bin, args, timeoutMs = 20_000) {
  const { stdout, stderr } = await execFileAsync(bin, args, {
    cwd: PROJECT_ROOT,
    timeout: timeoutMs,
    maxBuffer: 1024 * 1024,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0'
    }
  });
  return { stdout: (stdout || '').trim(), stderr: (stderr || '').trim() };
}

// Dev-only Vite plugin for checking and applying Git source updates from the UI
// (strictly localhost dev mode; never included in production dist/ builds)
function appUpdaterDevPlugin() {
  return {
    name: 'vellum-local-app-updater',
    apply: 'serve',
    configureServer(server) {
      let updateInProgress = false;

      server.middlewares.use(UPDATER_PREFIX, async (req, res, next) => {
        if (!req.url) return next();

        if (req.headers['x-requested-with'] !== 'Vellum-MD') {
          return sendJson(res, 403, { error: 'Missing required local security header.' });
        }
        const fetchSite = req.headers['sec-fetch-site'];
        if (fetchSite && fetchSite === 'cross-site') {
          return sendJson(res, 403, { error: 'Cross-site requests are blocked.' });
        }

        const parsedUrl = new URL(req.url, 'http://127.0.0.1');
        const route = parsedUrl.pathname;

        try {
          if (req.method === 'GET' && route === '/check') {
            const version = readAppVersion();
            let isGitRepo = false;
            try {
              const checkGit = await runSafeCommand('git', ['rev-parse', '--is-inside-work-tree'], 5000);
              isGitRepo = checkGit.stdout === 'true';
            } catch {
              isGitRepo = false;
            }

            if (!isGitRepo) {
              return sendJson(res, 200, {
                available: true,
                mode: 'local-git',
                isGitRepo: false,
                hasRemote: false,
                version,
                updateAvailable: false,
                message: 'This folder is not a Git repository yet. Initialize git & push to a remote to enable 1-click source updates.'
              });
            }

            const [branchRes, headRes, dateRes, statusRes] = await Promise.all([
              runSafeCommand('git', ['rev-parse', '--abbrev-ref', 'HEAD'], 5000),
              runSafeCommand('git', ['rev-parse', '--short', 'HEAD'], 5000),
              runSafeCommand('git', ['log', '-1', '--format=%cI'], 5000).catch(() => ({ stdout: '' })),
              runSafeCommand('git', ['status', '--porcelain'], 5000)
            ]);

            const branch = branchRes.stdout || 'main';
            const currentCommit = headRes.stdout;
            const currentDate = dateRes.stdout;
            const dirtyWorkingTree = statusRes.stdout.length > 0;

            let remoteUrl = '';
            try {
              const rem = await runSafeCommand('git', ['remote', 'get-url', 'origin'], 5000);
              remoteUrl = rem.stdout;
            } catch {
              remoteUrl = '';
            }

            if (!remoteUrl) {
              return sendJson(res, 200, {
                available: true,
                mode: 'local-git',
                isGitRepo: true,
                hasRemote: false,
                version,
                branch,
                currentCommit,
                currentDate,
                dirtyWorkingTree,
                updateAvailable: false,
                message: 'No Git remote "origin" configured.'
              });
            }

            // Fetch latest branch head from origin (non-destructive, fast)
            try {
              await runSafeCommand('git', ['fetch', '--depth', '1', 'origin', branch], 20_000);
            } catch (fetchErr) {
              return sendJson(res, 200, {
                available: true,
                mode: 'local-git',
                isGitRepo: true,
                hasRemote: true,
                version,
                branch,
                currentCommit,
                currentDate,
                dirtyWorkingTree,
                updateAvailable: false,
                fetchError: fetchErr?.stderr || fetchErr?.message || 'Could not reach origin remote.'
              });
            }

            const remoteCommitRes = await runSafeCommand(
              'git',
              ['rev-parse', '--short', `origin/${branch}`],
              5000
            );
            const countRes = await runSafeCommand(
              'git',
              ['rev-list', '--count', `HEAD..origin/${branch}`],
              5000
            );
            const behindCount = Number.parseInt(countRes.stdout || '0', 10) || 0;

            let commits = [];
            if (behindCount > 0) {
              const logRes = await runSafeCommand(
                'git',
                ['log', '--format=%h\t%s\t%cr', '-n', '10', `HEAD..origin/${branch}`],
                5000
              );
              commits = logRes.stdout
                .split('\n')
                .filter(Boolean)
                .map((line) => {
                  const [hash, subject, relTime] = line.split('\t');
                  return { hash, subject, relTime };
                });
            }

            return sendJson(res, 200, {
              available: true,
              mode: 'local-git',
              isGitRepo: true,
              hasRemote: true,
              version,
              branch,
              currentCommit,
              currentDate,
              remoteCommit: remoteCommitRes.stdout,
              behindCount,
              commits,
              dirtyWorkingTree,
              updateAvailable: behindCount > 0
            });
          }

          if (req.method === 'POST' && route === '/apply') {
            if (updateInProgress) {
              return sendJson(res, 409, { error: 'An update is already running.' });
            }
            updateInProgress = true;

            try {
              const statusRes = await runSafeCommand('git', ['status', '--porcelain'], 5000);
              if (statusRes.stdout.length > 0) {
                return sendJson(res, 409, {
                  error:
                    'Local uncommitted code changes detected. Commit or stash your local changes before updating from the UI.'
                });
              }

              const branchRes = await runSafeCommand('git', ['rev-parse', '--abbrev-ref', 'HEAD'], 5000);
              const branch = branchRes.stdout || 'main';
              const beforeHash = (await runSafeCommand('git', ['rev-parse', '--short', 'HEAD'], 5000)).stdout;
              const beforeFull = (await runSafeCommand('git', ['rev-parse', 'HEAD'], 5000)).stdout;

              await runSafeCommand('git', ['fetch', '--depth', '1', 'origin', branch], 25_000);
              await runSafeCommand('git', ['pull', '--ff-only', 'origin', branch], 30_000);

              const afterHash = (await runSafeCommand('git', ['rev-parse', '--short', 'HEAD'], 5000)).stdout;
              const afterFull = (await runSafeCommand('git', ['rev-parse', 'HEAD'], 5000)).stdout;

              let depsUpdated = false;
              if (beforeFull !== afterFull) {
                const diffRes = await runSafeCommand(
                  'git',
                  ['diff', '--name-only', `${beforeFull}..${afterFull}`],
                  5000
                );
                const changedFiles = diffRes.stdout.split('\n').filter(Boolean);
                const needsNpmInstall = changedFiles.some(
                  (f) => f === 'package.json' || f === 'package-lock.json'
                );

                if (needsNpmInstall) {
                  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
                  const hasLock = fs.existsSync(path.join(PROJECT_ROOT, 'package-lock.json'));
                  await runSafeCommand(
                    npmCmd,
                    hasLock ? ['ci', '--no-audit', '--no-fund'] : ['install', '--no-audit', '--no-fund'],
                    120_000
                  );
                  depsUpdated = true;
                }
              }

              return sendJson(res, 200, {
                updated: beforeFull !== afterFull,
                previousCommit: beforeHash,
                newCommit: afterHash,
                version: readAppVersion(),
                depsUpdated
              });
            } finally {
              updateInProgress = false;
            }
          }

          return sendJson(res, 404, { error: 'Updater endpoint not found.' });
        } catch (err) {
          return sendJson(res, 500, {
            error: err?.stderr || err?.message || 'Update operation failed.'
          });
        }
      });
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, PROJECT_ROOT, '');
  const rawLocalRepo = env.LOCAL_REPO_PATH || path.join(PROJECT_ROOT, 'documents');
  const resolvedLocalRepo = path.resolve(PROJECT_ROOT, rawLocalRepo);
  const appVersion = readAppVersion();

  return {
    root: __dirname,
    envDir: PROJECT_ROOT,
    define: {
      __APP_VERSION__: JSON.stringify(appVersion)
    },
    plugins: [vue(), localRepoReadOnlyDevBridgePlugin(resolvedLocalRepo), appUpdaterDevPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src')
      }
    },
    server: {
      host: '127.0.0.1',
      port: 1710,
      strictPort: true
    },
    preview: {
      host: '127.0.0.1',
      port: 1710,
      strictPort: true
    },
    build: {
      outDir: path.resolve(__dirname, '../dist'),
      emptyOutDir: true,
      sourcemap: false
    }
  };
});
