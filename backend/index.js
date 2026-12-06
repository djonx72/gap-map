import './config/env.js';
import app from './app.js';

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
  const isProd = process.env.NODE_ENV === 'production';
  const baseUrl = isProd
    ? (process.env.BACKEND_URL || `http://localhost:${PORT}`)
    : `http://localhost:${PORT}`;

  console.log(`\n🚀  GapMap backend running on ${baseUrl}`);
  console.log(`📖  API docs:  ${baseUrl}/api-docs`);
  console.log(`📄  Raw spec:  ${baseUrl}/api-docs.json\n`);
});

// Guard against slow-loris header attacks while giving multi-question AI quiz
// submissions enough headroom to finish cleanly.
server.headersTimeout = 15000;
server.setTimeout(90000);

// Graceful shutdown — lets in-flight quiz submissions finish during deploys/restarts
function shutdown(signal) {
  console.log(`\n[Server] Received ${signal}. Closing HTTP server gracefully...`);
  server.close(() => {
    console.log('[Server] All in-flight requests completed. Exiting.');
    process.exit(0);
  });

  // Force exit if connections hang beyond 15 seconds
  setTimeout(() => {
    console.error('[Server] Forced shutdown after timeout.');
    process.exit(1);
  }, 15000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
