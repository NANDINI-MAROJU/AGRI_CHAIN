const { config, envFileCreated } = require('./config/env');
const { connectDB, disconnectDB, dbState } = require('./config/db');
const blockchainService = require('./services/blockchainService');
const app = require('./app');

let server;

/**
 * Avoid a confusing embedded-MongoDB lock error when a second backend is
 * started while the first one is still running (common after `npm run demo`).
 */
async function backendAlreadyRunning() {
  try {
    const response = await fetch(`http://127.0.0.1:${config.port}/api/health`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return false;
    const body = await response.json();
    return Boolean(body && body.success);
  } catch {
    return false;
  }
}

async function start() {
  if (await backendAlreadyRunning()) {
    console.log(
      `\n[server] A backend is already running on port ${config.port}. Nothing else to do — open http://localhost:${config.port}\n` +
        `Stop the existing process (Ctrl+C in its terminal) if you want to start a fresh one.\n`
    );
    process.exit(0);
  }

  if (envFileCreated) {
    console.log('[env] Created backend/.env with a freshly generated JWT secret.');
  }

  await connectDB();

  server = app.listen(config.port, () => {
    console.log('\n============================================================');
    console.log('  AgriChain - Blockchain Supply Chain Transparency');
    console.log('============================================================');
    console.log(`  App        : ${config.publicBaseUrl}`);
    console.log(`  API        : ${config.publicBaseUrl}/api`);
    console.log(`  Health     : ${config.publicBaseUrl}/api/health`);
    console.log(`  Database   : ${dbState()}`);
    console.log('============================================================\n');
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`\n[server] Port ${config.port} is already in use. Stop the other process or change PORT in backend/.env.\n`);
    } else {
      console.error('[server] HTTP server error:', error);
    }
    process.exit(1);
  });

  blockchainService
    .getNetworkStatus()
    .then((status) => {
      if (status.connected) {
        console.log(
          `[blockchain] Connected to chain ${status.chainId} at block ${status.blockNumber}. Contract: ${status.contractAddress}`
        );
        if (status.relayerAuthorised === false) {
          console.warn('[blockchain] Relayer is not authorised in the contract. Re-run the deploy script.');
        }
      } else {
        console.warn(`[blockchain] Not connected: ${status.error}`);
        console.warn('[blockchain] Start Hardhat (npm run chain) and deploy (npm run deploy) for on-chain writes.');
      }
    })
    .catch((error) => console.warn('[blockchain] Startup check failed:', error.message));
}

async function shutdown(signal) {
  console.log(`\n[server] ${signal} received, shutting down ...`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDB();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled promise rejection:', reason);
});
process.on('uncaughtException', (error) => {
  console.error('[server] Uncaught exception:', error);
});

start().catch((error) => {
  console.error('[server] Failed to start:', error);
  process.exit(1);
});
