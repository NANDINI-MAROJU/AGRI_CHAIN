/**
 * Ethers.js bridge between the Node backend and the deployed SupplyChain
 * contract. All write operations are serialised to avoid nonce races on the
 * local Hardhat node.
 */
const fs = require('fs');
const { ethers } = require('ethers');
const { config } = require('../config/env');
const ApiError = require('../utils/ApiError');
const { kgToGrams, gramsToKg, ZERO_HASH } = require('../utils/constants');

const state = {
  deployment: null,
  provider: null,
  reader: null,
  writer: null,
  writerError: null,
  loadedMtime: 0,
  lastStatus: null,
  lastStatusAt: 0,
};

let writeQueue = Promise.resolve();

function serialize(task) {
  const run = writeQueue.then(task, task);
  writeQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function loadDeployment(force = false) {
  const file = config.blockchain.contractFile;
  try {
    const stat = fs.statSync(file);
    if (!force && state.deployment && state.loadedMtime === stat.mtimeMs) {
      return state.deployment;
    }
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!json.address || !Array.isArray(json.abi)) {
      throw new Error('contract.json must contain address and abi');
    }
    state.deployment = json;
    state.loadedMtime = stat.mtimeMs;
    state.provider = null;
    state.reader = null;
    state.writer = null;
    return json;
  } catch (error) {
    state.deployment = null;
    throw new ApiError(
      503,
      'Smart contract deployment not found. Start Hardhat and run `npm run deploy` in blockchain/.',
      'BLOCKCHAIN_NOT_DEPLOYED',
      { cause: error.message }
    );
  }
}

function getProvider() {
  loadDeployment();
  if (!state.provider) {
    state.provider = new ethers.JsonRpcProvider(config.blockchain.rpcUrl, config.blockchain.chainId, {
      staticNetwork: true,
      batchMaxCount: 1,
    });
  }
  return state.provider;
}

function getReader() {
  const deployment = loadDeployment();
  if (!state.reader) {
    state.reader = new ethers.Contract(deployment.address, deployment.abi, getProvider());
  }
  return state.reader;
}

function getWriter() {
  const deployment = loadDeployment();
  if (!config.blockchain.relayerPrivateKey) {
    throw new ApiError(
      503,
      'RELAYER_PRIVATE_KEY is not configured, so blockchain writes are unavailable.',
      'BLOCKCHAIN_NO_RELAYER'
    );
  }
  if (!state.writer) {
    try {
      const baseWallet = new ethers.Wallet(config.blockchain.relayerPrivateKey, getProvider());
      // JsonRpcProvider can briefly report a stale nonce when several writes are
      // confirmed back-to-back. NonceManager keeps the sequence locally and is
      // reset on failure so the relayer never reuses a nonce.
      const wallet = new ethers.NonceManager(baseWallet);
      state.writer = {
        wallet,
        address: baseWallet.address,
        contract: new ethers.Contract(deployment.address, deployment.abi, wallet),
      };
      state.writerError = null;
    } catch (error) {
      state.writerError = error;
      throw new ApiError(503, `Could not initialise the relayer wallet: ${error.message}`, 'BLOCKCHAIN_NO_RELAYER');
    }
  }
  return state.writer;
}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`${label} timed out after ${ms}ms`));
      }, ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function explainError(error) {
  if (error instanceof ApiError) return error;
  const reason =
    error.shortMessage ||
    error.reason ||
    error.info?.error?.message ||
    error.error?.message ||
    error.message ||
    'Unknown blockchain error';
  return new ApiError(502, `Blockchain transaction failed: ${reason}`, 'BLOCKCHAIN_ERROR', {
    reason,
  });
}

function normalizeChainEvent(event) {
  return {
    produceId: event.produceId,
    stage: event.stage,
    eventType: event.eventType,
    quantityKg: gramsToKg(event.quantityGrams),
    quantityGrams: Number(event.quantityGrams),
    location: event.location,
    actor: event.actor,
    newOwner: event.newOwner,
    recordHash: event.recordHash,
    prevHash: event.prevHash,
    timestamp: new Date(Number(event.timestamp) * 1000).toISOString(),
    blockNumber: Number(event.blockNumber),
    index: Number(event.index ?? -1),
  };
}

async function ping() {
  const provider = getProvider();
  return withTimeout(provider.getBlockNumber(), 5000, 'Blockchain RPC');
}

async function isAvailable() {
  try {
    await ping();
    return true;
  } catch {
    return false;
  }
}

async function registerBatch({ produceId, quantityKg, location, actorAddress, initialOwner, recordHash }) {
  return serialize(async () => {
    const { wallet, contract, address: relayerAddress } = getWriter();
    try {
      if (await withTimeout(contract.isRegistered(produceId), 10000, 'isRegistered')) {
        throw new ApiError(409, `Batch ${produceId} is already registered on chain`, 'ALREADY_ON_CHAIN');
      }
      const actor = actorAddress || relayerAddress;
      const owner = initialOwner || actor;
      const tx = await contract.registerBatch(
        produceId,
        kgToGrams(quantityKg),
        location || '',
        actor,
        owner,
        recordHash
      );
      const receipt = await withTimeout(tx.wait(), config.blockchain.timeoutMs, 'registerBatch confirmation');
      const count = await contract.getEventCount(produceId);
      const index = Number(count) - 1;
      // `contract.getEvent` is a reserved helper on ethers' BaseContract, so the
      // Solidity getter must be looked up explicitly to avoid a name collision.
      const chainEvent = await contract.getFunction('getEvent')(produceId, index);
      return {
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        chainEventIndex: index,
        timestamp: new Date(Number(chainEvent.timestamp) * 1000),
        actor,
        recordHash,
      };
    } catch (error) {
      if (typeof wallet.reset === 'function') wallet.reset();
      throw explainError(error);
    }
  });
}

async function recordEvent({
  produceId,
  stage,
  eventType,
  quantityKg,
  location,
  actorAddress,
  newOwner,
  recordHash,
}) {
  return serialize(async () => {
    const { wallet, contract, address: relayerAddress } = getWriter();
    try {
      const actor = actorAddress || relayerAddress;
      const tx = await contract.recordEvent(
        produceId,
        stage,
        eventType,
        kgToGrams(quantityKg),
        location || '',
        actor,
        newOwner || ethers.ZeroAddress,
        recordHash
      );
      const receipt = await withTimeout(tx.wait(), config.blockchain.timeoutMs, 'recordEvent confirmation');
      const count = await contract.getEventCount(produceId);
      const index = Number(count) - 1;
      // See the note above: resolve the ABI function explicitly.
      const chainEvent = await contract.getFunction('getEvent')(produceId, index);
      return {
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        chainEventIndex: index,
        timestamp: new Date(Number(chainEvent.timestamp) * 1000),
        actor,
        recordHash,
        chainEvent: normalizeChainEvent({
          produceId: chainEvent.produceId,
          stage: chainEvent.stage,
          eventType: chainEvent.eventType,
          quantityGrams: chainEvent.quantityGrams,
          location: chainEvent.location,
          actor: chainEvent.actor,
          newOwner: chainEvent.newOwner,
          recordHash: chainEvent.recordHash,
          prevHash: chainEvent.prevHash,
          timestamp: chainEvent.timestamp,
          blockNumber: chainEvent.blockNumber,
          index,
        }),
      };
    } catch (error) {
      if (typeof wallet.reset === 'function') wallet.reset();
      throw explainError(error);
    }
  });
}

async function getHistory(produceId) {
  const contract = getReader();
  try {
    const history = await withTimeout(
      contract.getHistory(produceId),
      config.blockchain.timeoutMs,
      'getHistory'
    );
    return history.map((event, index) =>
      normalizeChainEvent({
        produceId: event.produceId,
        stage: event.stage,
        eventType: event.eventType,
        quantityGrams: event.quantityGrams,
        location: event.location,
        actor: event.actor,
        newOwner: event.newOwner,
        recordHash: event.recordHash,
        prevHash: event.prevHash,
        timestamp: event.timestamp,
        blockNumber: event.blockNumber,
        index,
      })
    );
  } catch (error) {
    throw explainError(error);
  }
}

async function getBatch(produceId) {
  try {
    const contract = getReader();
    const batch = await withTimeout(contract.getBatch(produceId), 10000, 'getBatch');
    return {
      produceId: batch.produceId,
      producer: batch.producer,
      currentOwner: batch.currentOwner,
      registeredAt: new Date(Number(batch.registeredAt) * 1000).toISOString(),
      eventCount: Number(batch.eventCount),
      lastHash: batch.lastHash,
      exists: batch.exists,
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw explainError(error);
  }
}

async function isRegistered(produceId) {
  try {
    return await withTimeout(getReader().isRegistered(produceId), 10000, 'isRegistered');
  } catch (error) {
    throw explainError(error);
  }
}

async function verifyChain(produceId) {
  try {
    return await withTimeout(getReader().verifyChain(produceId), 10000, 'verifyChain');
  } catch (error) {
    throw explainError(error);
  }
}

async function verifyRecord(produceId, index, hash) {
  try {
    return await withTimeout(getReader().verifyRecord(produceId, index, hash), 10000, 'verifyRecord');
  } catch (error) {
    throw explainError(error);
  }
}

async function getNetworkStatus({ fresh = false } = {}) {
  const now = Date.now();
  if (!fresh && state.lastStatus && now - state.lastStatusAt < 3000) {
    return state.lastStatus;
  }

  const status = {
    connected: false,
    chainId: config.blockchain.chainId,
    rpcUrl: config.blockchain.rpcUrl,
    contractAddress: null,
    deploymentTxHash: null,
    deployedAt: null,
    relayerAddress: null,
    relayerAuthorised: null,
    blockNumber: null,
    totalBatches: null,
    totalEvents: null,
    error: null,
  };

  try {
    const deployment = loadDeployment();
    status.contractAddress = deployment.address;
    status.deploymentTxHash = deployment.deploymentTxHash || null;
    status.deployedAt = deployment.deployedAt || null;
    status.chainId = deployment.chainId || config.blockchain.chainId;
    if (config.blockchain.relayerPrivateKey) {
      const wallet = new ethers.Wallet(config.blockchain.relayerPrivateKey);
      status.relayerAddress = wallet.address;
      const contract = getReader();
      status.relayerAuthorised = await withTimeout(contract.recorders(wallet.address), 5000, 'recorders');
    }
    status.blockNumber = await ping();
    const contract = getReader();
    const [totalBatches, totalEvents] = await Promise.all([
      withTimeout(contract.totalBatches(), 5000, 'totalBatches'),
      withTimeout(contract.totalEvents(), 5000, 'totalEvents'),
    ]);
    status.totalBatches = Number(totalBatches);
    status.totalEvents = Number(totalEvents);
    status.connected = true;
  } catch (error) {
    status.error =
      error.code === 'BLOCKCHAIN_NOT_DEPLOYED'
        ? error.message
        : error.message || 'Blockchain node unreachable';
  }

  state.lastStatus = status;
  state.lastStatusAt = now;
  return status;
}

let cachedRelayerAddress = null;
function getRelayerAddress() {
  if (cachedRelayerAddress) return cachedRelayerAddress;
  if (!config.blockchain.relayerPrivateKey) return null;
  try {
    cachedRelayerAddress = new ethers.Wallet(config.blockchain.relayerPrivateKey).address;
    return cachedRelayerAddress;
  } catch {
    return null;
  }
}

module.exports = {
  registerBatch,
  recordEvent,
  getHistory,
  getBatch,
  isRegistered,
  verifyChain,
  verifyRecord,
  getNetworkStatus,
  isAvailable,
  ping,
  normalizeChainEvent,
  explainError,
  getRelayerAddress,
  ZERO_HASH,
};
