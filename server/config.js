import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');

export function loadConfig(overrides = {}) {
  const isProd = (overrides.nodeEnv ?? process.env.NODE_ENV) === 'production';
  const host = overrides.host ?? process.env.HOST ?? '127.0.0.1';
  const port = Number(overrides.port ?? process.env.PORT ?? 3001);

  const rawDocsRoot = overrides.docsRoot ?? process.env.DOCS_ROOT ?? path.join(PROJECT_ROOT, 'documents');
  const resolvedDocsRoot = path.resolve(PROJECT_ROOT, rawDocsRoot);
  fs.mkdirSync(resolvedDocsRoot, { recursive: true });
  const docsRoot = fs.realpathSync(resolvedDocsRoot);

  const clientOrigin = overrides.clientOrigin ?? process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';
  const distDir = path.join(PROJECT_ROOT, 'dist');

  return {
    isProd,
    host,
    port,
    docsRoot,
    distDir,
    allowedDevOrigins: new Set([
      clientOrigin,
      'http://localhost:5173',
      'http://127.0.0.1:5173'
    ]),
    maxFileBytes: 2 * 1024 * 1024, // 2 MB max per markdown document
    maxTreeDepth: 10,
    maxTreeEntries: 1000
  };
}
