import express from 'express';

export function createFilesRouter(fileService, { readLimiter, writeLimiter }) {
  const router = express.Router();

  router.get('/tree', readLimiter, async (_req, res) => {
    const data = await fileService.listTree();
    res.json(data);
  });

  router.get('/file', readLimiter, async (req, res) => {
    const doc = await fileService.readFile(req.query.path);
    res.json(doc);
  });

  router.get('/search', readLimiter, async (req, res) => {
    const results = await fileService.searchWorkspace(req.query.q ?? '');
    res.json(results);
  });

  router.post('/file', writeLimiter, async (req, res) => {
    const { path: filePath, content = '' } = req.body ?? {};
    const created = await fileService.createFile(filePath, content);
    res.status(201).json(created);
  });

  router.put('/file', writeLimiter, async (req, res) => {
    const { path: filePath, content } = req.body ?? {};
    const saved = await fileService.saveFile(filePath, content);
    res.json(saved);
  });

  router.post('/folder', writeLimiter, async (req, res) => {
    const { path: folderPath } = req.body ?? {};
    const created = await fileService.createFolder(folderPath);
    res.status(201).json(created);
  });

  router.patch('/rename', writeLimiter, async (req, res) => {
    const { oldPath, newPath } = req.body ?? {};
    const renamed = await fileService.renameEntry(oldPath, newPath);
    res.json(renamed);
  });

  router.delete('/entry', writeLimiter, async (req, res) => {
    const targetPath = req.query.path ?? req.body?.path;
    const result = await fileService.deleteEntry(targetPath);
    res.json(result);
  });

  return router;
}
