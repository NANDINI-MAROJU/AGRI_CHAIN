/**
 * One-command demo launcher.
 *
 * Starts the Hardhat node (if needed), deploys SupplyChain, rebuilds the demo
 * data and starts the Express backend — in the correct order, in one terminal.
 *
 * Usage:  npm run demo
 * Stop:   Ctrl+C
 */
const { spawn, spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const RPC_URL = process.env.HARDHAT_RPC_URL || 'http://127.0.0.1:8545';
const APP_URL = 'http://localhost:3000';
const children = [];

function run(program, args) {
  const result = spawnSync(program, args, { cwd: ROOT, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Command failed: ${program} ${args.join(' ')} (exit ${result.status})`);
  }
}

function start(program, args, options = {}) {
  const child = spawn(program, args, {
    cwd: ROOT,
    stdio: 'inherit',
    ...options,
  });
  children.push(child);
  return child;
}

async function rpcAlive(timeoutMs = 1500) {
  try {
    const response = await fetch(RPC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_chainId', params: [], id: 1 }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const json = await response.json();
    return json && json.result === '0x7a69';
  } catch {
    return false;
  }
}

async function waitForChain(timeoutMs = 45000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await rpcAlive()) return;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Hardhat node did not become ready at ${RPC_URL}`);
}

async function appAlive() {
  try {
    const response = await fetch(`${APP_URL}/api/health`, {
      signal: AbortSignal.timeout(1500),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function shutdown() {
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

(async () => {
  console.log('\n============================================================');
  console.log('  AgriChain - one-command demo');
  console.log('============================================================');

  if (await appAlive()) {
    console.error(
      '\nThe backend is already running on port 3000. Stop it (Ctrl+C in its terminal)' +
        '\nbefore running this launcher, then try again.\n'
    );
    process.exit(1);
  }

  if (await rpcAlive()) {
    console.log('[1/4] Hardhat node is already running.');
  } else {
    console.log('[1/4] Starting Hardhat node...');
    start('npm', ['--prefix', 'blockchain', 'run', 'node'], {
      env: { ...process.env, HARDHAT_TELEMETRY_ENABLED: 'false' },
    });
    await waitForChain();
    console.log('      Hardhat node ready at ' + RPC_URL);
  }

  console.log('[2/4] Deploying SupplyChain contract...');
  run('npm', ['run', 'deploy']);

  console.log('[3/4] Rebuilding demo data and on-chain events...');
  run('npm', ['run', 'seed:reset']);

  console.log('[4/4] Starting backend at ' + APP_URL + ' ...');
  const backend = start('npm', ['--prefix', 'backend', 'start']);
  backend.on('exit', (code) => {
    console.log(`\nBackend exited with code ${code}. Shutting down...`);
    shutdown();
  });

  const started = Date.now();
  while (Date.now() - started < 30000 && !(await appAlive())) {
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  if (!(await appAlive())) {
    throw new Error('Backend did not become ready at ' + APP_URL);
  }
  console.log('\nReady. Open ' + APP_URL + '\nPress Ctrl+C to stop.\n');
})().catch((error) => {
  console.error('\nLauncher failed:', error.message);
  shutdown();
});
