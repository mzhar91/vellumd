import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { loadConfig } from './config.js';
import {
  createHelmetMiddleware,
  permissionsPolicyMiddleware,
  createApiRateLimiters,
  createOriginAndCsrfGuard,
  apiErrorHandler
} from './middleware/security.js';
import { createFileService } from './services/fileService.js';
import { createFilesRouter } from './routes/files.js';

export function createApp(overrides = {}) {
  const config = loadConfig(overrides);
  const app = express();

  app.disable('x-powered-by');
  app.use(createHelmetMiddleware());
  app.use(permissionsPolicyMiddleware);

  // Strict JSON body limit (slightly above 2 MB to account for JSON envelope)
  app.use('/api', express.json({ limit: '2200kb', strict: true }));
  app.use('/api', createOriginAndCsrfGuard(config));

  const limiters = createApiRateLimiters();
  const fileService = createFileService(config);

  app.get('/api/health', limiters.readLimiter, (_req, res) => {
    res.json({ status: 'ok', version: '1.0.0' });
  });

  app.use('/api/workspace', createFilesRouter(fileService, limiters));

  // Unmatched API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve built Vue SPA in production (or whenever dist exists)
  if (fs.existsSync(config.distDir)) {
    app.use(
      express.static(config.distDir, {
        dotfiles: 'deny',
        index: 'index.html',
        maxAge: config.isProd ? '7d' : 0,
        setHeaders(res, filePath) {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-store');
          }
        }
      })
    );

    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(config.distDir, 'index.html'));
    });
  }

  app.use(apiErrorHandler);

  return { app, config, fileService };
}
