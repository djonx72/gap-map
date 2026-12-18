import './config/env.js';
import app from './app.js';
import { startAnalysisWorker, stopAnalysisWorker } from './workers/analysisWorker.js';
import { flushAiUsageLog } from './ai/providers/index.js';

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
  const isProd = process.env.NODE_ENV === 'production';
  const baseUrl = isProd
    ? (process.env.BACKEND_URL || `http://localhost:${PORT}`)
    : `http://localhost:${PORT}`;

  console.log(`\n🚀  GapMap backend running on ${baseUrl}`);
  console.log(`📖  API docs:  ${baseUrl}/api-docs`);
  console.log(`📄  Raw spec:  ${baseUrl}/api-docs.json\n`);

  // Start background AI analysis worker after HTTP server is listening
  // (never started from app.js so tests stay isolated).
  startAnalysisWorker();
});

// Guard against slow-loris header attacks while giving requests enough headroom.
server.headersTimeout = 15000;
server.setTimeout(90000);

// Graceful shutdown — closes HTTP server and waits up to 25s for in-flight analysis jobs
let isShuttingDown = false;
async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\n[Server] Received ${signal}. Shutting down gracefully...`);

  // Force exit if shutdown hangs beyond 30 seconds (25s worker drain + 5s buffer)
  const forceTimer = setTimeout(() => {
    console.error('[Server] Forced shutdown after timeout.');
    process.exit(1);
  }, 30000);
  forceTimer.unref();

  const httpClosed = new Promise((resolve) => {
    server.close(() => {
      console.log('[Server] HTTP server closed.');
      resolve();
    });
  });

  await Promise.allSettled([httpClosed, stopAnalysisWorker(25000)]);
  await flushAiUsageLog();
  console.log('[Server] Graceful shutdown complete. Exiting.');
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
