import { createApp } from './app.js';

const { app, config } = createApp();

const server = app.listen(config.port, config.host, () => {
  console.log(`Vellum MD server listening on http://${config.host}:${config.port}`);
  console.log(`Sandboxed documents root: ${config.docsRoot}`);
});

function shutdown(signal) {
  console.log(`\nReceived ${signal}, shutting down cleanly...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
