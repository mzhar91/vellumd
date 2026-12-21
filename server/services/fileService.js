import fs from 'node:fs/promises';
import path from 'node:path';

export class AppError extends Error {
  constructor(message, status = 400, code = 'BAD_REQUEST') {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.isOperational = true;
  }
}

const FOLDER_SEGMENT_RE = /^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,79}$/;
const FILE_SEGMENT_RE = /^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,119}\.(md|markdown)$/i;
const CONTROL_CHAR_RE = /[\x00-\x1F\x7F]/;

function assertWithinRoot(rootRealPath, candidatePath) {
  if (candidatePath !== rootRealPath && !candidatePath.startsWith(rootRealPath + path.sep)) {
    throw new AppError('Invalid path outside workspace.', 403, 'PATH_TRAVERSAL');
  }
}

function normalizeRelativePath(rawPath, { allowEmpty = false, expectFile = true } = {}) {
  if (typeof rawPath !== 'string') {
    throw new AppError('Path must be a string.', 400, 'INVALID_PATH');
  }
  if (CONTROL_CHAR_RE.test(rawPath) || rawPath.includes('\\')) {
    throw new AppError('Path contains disallowed characters.', 400, 'INVALID_PATH');
  }

  const trimmed = rawPath.trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) {
    if (allowEmpty) return { relPath: '', segments: [] };
    throw new AppError('Path cannot be empty.', 400, 'INVALID_PATH');
  }

  const segments = trimmed.split('/');
  if (segments.length > 10) {
    throw new AppError('Directory nesting limit exceeded.', 400, 'PATH_TOO_DEEP');
  }

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg || seg === '.' || seg === '..' || seg.startsWith('.')) {
      throw new AppError('Invalid or hidden path segment.', 400, 'INVALID_SEGMENT');
    }
    const isLast = i === segments.length - 1;
    if (isLast && expectFile) {
      if (!FILE_SEGMENT_RE.test(seg)) {
        throw new AppError(
          'Filename must use letters, numbers, spaces, hyphens, underscores, or dots and end with .md or .markdown.',
          400,
          'INVALID_FILENAME'
        );
      }
    } else if (!FOLDER_SEGMENT_RE.test(seg)) {
      throw new AppError(
        'Folder names must start with a letter or number and contain only letters, numbers, spaces, hyphens, or underscores.',
        400,
        'INVALID_FOLDERNAME'
      );
    }
  }

  return { relPath: segments.join('/'), segments };
}

function validateMarkdownContent(content, maxFileBytes) {
  if (typeof content !== 'string') {
    throw new AppError('Document content must be text.', 400, 'INVALID_CONTENT');
  }
  if (content.includes('\0')) {
    throw new AppError('Binary content is not allowed.', 400, 'BINARY_CONTENT');
  }
  const bytes = Buffer.byteLength(content, 'utf8');
  if (bytes > maxFileBytes) {
    throw new AppError('Document exceeds maximum allowed size (2 MB).', 413, 'FILE_TOO_LARGE');
  }
  return bytes;
}

export function createFileService(config) {
  const rootRealPath = config.docsRoot;

  async function verifyAncestorChainNoSymlinks(targetAbsPath) {
    assertWithinRoot(rootRealPath, targetAbsPath);
    const rel = path.relative(rootRealPath, targetAbsPath);
    if (!rel) return;

    const parts = rel.split(path.sep);
    let current = rootRealPath;
    for (const part of parts) {
      current = path.join(current, part);
      try {
        const st = await fs.lstat(current);
        if (st.isSymbolicLink()) {
          throw new AppError('Symbolic links are not permitted.', 403, 'SYMLINK_BLOCKED');
        }
      } catch (err) {
        if (err && err.code === 'ENOENT') {
          break;
        }
        throw err;
      }
    }
  }

  async function resolveExistingPath(rawPath, { expectFile = true, allowAnyType = false } = {}) {
    const normalized = allowAnyType
      ? normalizeAnyPath(rawPath)
      : normalizeRelativePath(rawPath, { expectFile });

    const candidate = path.resolve(rootRealPath, normalized.relPath);
    assertWithinRoot(rootRealPath, candidate);
    await verifyAncestorChainNoSymlinks(candidate);

    let lstat;
    try {
      lstat = await fs.lstat(candidate);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        throw new AppError('Requested item was not found.', 404, 'NOT_FOUND');
      }
      throw err;
    }

    if (lstat.isSymbolicLink()) {
      throw new AppError('Symbolic links are not permitted.', 403, 'SYMLINK_BLOCKED');
    }

    const real = await fs.realpath(candidate);
    assertWithinRoot(rootRealPath, real);

    if (!allowAnyType) {
      if (expectFile && !lstat.isFile()) {
        throw new AppError('Target is not a markdown file.', 400, 'NOT_A_FILE');
      }
      if (!expectFile && !lstat.isDirectory()) {
        throw new AppError('Target is not a directory.', 400, 'NOT_A_DIR');
      }
    }

    return { absPath: real, relPath: normalized.relPath, stat: lstat };
  }

  function normalizeAnyPath(rawPath) {
    try {
      return { ...normalizeRelativePath(rawPath, { expectFile: true }), kind: 'file' };
    } catch {
      return { ...normalizeRelativePath(rawPath, { expectFile: false }), kind: 'folder' };
    }
  }

  async function listTree() {
    let entryCount = 0;

    async function walk(dirAbs, dirRel, depth) {
      if (depth > config.maxTreeDepth) return [];
      const dirents = await fs.readdir(dirAbs, { withFileTypes: true });
      const folders = [];
      const files = [];

      for (const entry of dirents) {
        if (entryCount >= config.maxTreeEntries) break;
        if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;

        const childAbs = path.join(dirAbs, entry.name);
        const childRel = dirRel ? `${dirRel}/${entry.name}` : entry.name;

        if (entry.isDirectory()) {
          if (!FOLDER_SEGMENT_RE.test(entry.name)) continue;
          entryCount++;
          const children = await walk(childAbs, childRel, depth + 1);
          folders.push({
            type: 'folder',
            name: entry.name,
            path: childRel,
            children
          });
        } else if (entry.isFile() && FILE_SEGMENT_RE.test(entry.name)) {
          entryCount++;
          const st = await fs.lstat(childAbs);
          if (st.isSymbolicLink()) continue;
          files.push({
            type: 'file',
            name: entry.name,
            path: childRel,
            size: st.size,
            updatedAt: st.mtime.toISOString()
          });
        }
      }

      folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      return [...folders, ...files];
    }

    const tree = await walk(rootRealPath, '', 0);
    return {
      workspaceName: path.basename(rootRealPath),
      entries: tree,
      totalEntries: entryCount
    };
  }

  async function readFile(rawPath) {
    const { absPath, relPath, stat } = await resolveExistingPath(rawPath, { expectFile: true });
    if (stat.size > config.maxFileBytes) {
      throw new AppError('Document exceeds maximum readable size (2 MB).', 413, 'FILE_TOO_LARGE');
    }

    const content = await fs.readFile(absPath, 'utf8');
    if (content.includes('\0')) {
      throw new AppError('Binary file cannot be opened as Markdown.', 400, 'BINARY_CONTENT');
    }

    return {
      path: relPath,
      name: path.basename(relPath),
      content,
      size: stat.size,
      updatedAt: stat.mtime.toISOString()
    };
  }

  async function saveFile(rawPath, content) {
    validateMarkdownContent(content, config.maxFileBytes);
    const { absPath, relPath } = await resolveExistingPath(rawPath, { expectFile: true });

    await fs.writeFile(absPath, content, { encoding: 'utf8' });
    const st = await fs.lstat(absPath);

    return {
      path: relPath,
      name: path.basename(relPath),
      size: st.size,
      updatedAt: st.mtime.toISOString()
    };
  }

  async function createFile(rawPath, content = '') {
    validateMarkdownContent(content, config.maxFileBytes);
    const { relPath } = normalizeRelativePath(rawPath, { expectFile: true });
    const targetAbs = path.resolve(rootRealPath, relPath);
    assertWithinRoot(rootRealPath, targetAbs);
    await verifyAncestorChainNoSymlinks(targetAbs);

    const parentDir = path.dirname(targetAbs);
    await fs.mkdir(parentDir, { recursive: true });
    const parentReal = await fs.realpath(parentDir);
    assertWithinRoot(rootRealPath, parentReal);

    const finalAbs = path.join(parentReal, path.basename(targetAbs));
    assertWithinRoot(rootRealPath, finalAbs);

    try {
      await fs.writeFile(finalAbs, content, { encoding: 'utf8', flag: 'wx' });
    } catch (err) {
      if (err && err.code === 'EEXIST') {
        throw new AppError('A file with that name already exists.', 409, 'ALREADY_EXISTS');
      }
      throw err;
    }

    const st = await fs.lstat(finalAbs);
    return {
      path: relPath,
      name: path.basename(relPath),
      content,
      size: st.size,
      updatedAt: st.mtime.toISOString()
    };
  }

  async function createFolder(rawPath) {
    const { relPath } = normalizeRelativePath(rawPath, { expectFile: false });
    const targetAbs = path.resolve(rootRealPath, relPath);
    assertWithinRoot(rootRealPath, targetAbs);
    await verifyAncestorChainNoSymlinks(targetAbs);

    try {
      await fs.lstat(targetAbs);
      throw new AppError('A folder with that name already exists.', 409, 'ALREADY_EXISTS');
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (err && err.code !== 'ENOENT') throw err;
    }

    await fs.mkdir(targetAbs, { recursive: true });
    const real = await fs.realpath(targetAbs);
    assertWithinRoot(rootRealPath, real);

    return {
      type: 'folder',
      name: path.basename(relPath),
      path: relPath
    };
  }

  async function renameEntry(rawOldPath, rawNewPath) {
    const existing = await resolveExistingPath(rawOldPath, { allowAnyType: true });
    const isFile = existing.stat.isFile();
    const { relPath: newRel } = normalizeRelativePath(rawNewPath, { expectFile: isFile });

    if (existing.relPath === newRel) {
      return { oldPath: existing.relPath, newPath: newRel };
    }

    const newAbs = path.resolve(rootRealPath, newRel);
    assertWithinRoot(rootRealPath, newAbs);
    await verifyAncestorChainNoSymlinks(newAbs);

    if (!isFile && newAbs.startsWith(existing.absPath + path.sep)) {
      throw new AppError('Cannot move a folder inside itself.', 400, 'INVALID_MOVE');
    }

    try {
      await fs.lstat(newAbs);
      throw new AppError('Destination already exists.', 409, 'ALREADY_EXISTS');
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (err && err.code !== 'ENOENT') throw err;
    }

    const parentDir = path.dirname(newAbs);
    await fs.mkdir(parentDir, { recursive: true });
    const parentReal = await fs.realpath(parentDir);
    assertWithinRoot(rootRealPath, parentReal);

    const finalNewAbs = path.join(parentReal, path.basename(newAbs));
    assertWithinRoot(rootRealPath, finalNewAbs);

    await fs.rename(existing.absPath, finalNewAbs);
    return {
      oldPath: existing.relPath,
      newPath: newRel,
      name: path.basename(newRel),
      type: isFile ? 'file' : 'folder'
    };
  }

  async function deleteEntry(rawPath) {
    const existing = await resolveExistingPath(rawPath, { allowAnyType: true });
    if (existing.absPath === rootRealPath) {
      throw new AppError('Cannot delete workspace root.', 403, 'FORBIDDEN');
    }

    if (existing.stat.isFile()) {
      await fs.unlink(existing.absPath);
    } else if (existing.stat.isDirectory()) {
      await fs.rm(existing.absPath, { recursive: true, force: false });
    } else {
      throw new AppError('Unsupported filesystem entry.', 400, 'UNSUPPORTED_ENTRY');
    }

    return { deleted: existing.relPath };
  }

  async function searchWorkspace(rawQuery) {
    if (typeof rawQuery !== 'string') {
      throw new AppError('Search query must be a string.', 400, 'INVALID_QUERY');
    }
    const query = rawQuery.trim();
    if (!query || query.length > 120) {
      return { query, results: [] };
    }

    const needle = query.toLowerCase();
    const { entries } = await listTree();
    const allFiles = [];

    function collect(nodes) {
      for (const node of nodes) {
        if (node.type === 'file') allFiles.push(node);
        else if (node.children) collect(node.children);
      }
    }
    collect(entries);

    const results = [];
    for (const file of allFiles) {
      if (results.length >= 40) break;
      const nameMatch = file.path.toLowerCase().includes(needle);
      let matches = [];

      try {
        const doc = await readFile(file.path);
        const lines = doc.content.split(/\r?\n/);
        for (let idx = 0; idx < lines.length; idx++) {
          if (lines[idx].toLowerCase().includes(needle)) {
            matches.push({
              line: idx + 1,
              snippet: lines[idx].trim().slice(0, 140)
            });
            if (matches.length >= 3) break;
          }
        }
      } catch {
        continue;
      }

      if (nameMatch || matches.length > 0) {
        results.push({
          path: file.path,
          name: file.name,
          nameMatch,
          matches
        });
      }
    }

    return { query, results };
  }

  return {
    listTree,
    readFile,
    saveFile,
    createFile,
    createFolder,
    renameEntry,
    deleteEntry,
    searchWorkspace
  };
}
