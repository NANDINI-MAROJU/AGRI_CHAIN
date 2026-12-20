/**
 * Compares MongoDB supply-chain events against the smart-contract event log.
 *
 * For every confirmed database event we:
 *  1. recompute the keccak256 record hash from the stored business data,
 *  2. compare it with the hash stored in the database,
 *  3. compare it with the hash stored on-chain at the same chain index,
 *  4. verify that the prevHash links form an unbroken chain.
 *
 * The product document is checked as well (genesis quantity, current quantity
 * and current stage must match the anchored events). Any mismatch means the
 * record has been tampered with.
 */
const SupplyChainEvent = require('../models/SupplyChainEvent');
const blockchainService = require('./blockchainService');
const { recomputeEventHash } = require('./eventService');
const { TX_STATUS, ZERO_HASH, kgToGrams } = require('../utils/constants');

function resultBase() {
  return {
    status: 'UNAVAILABLE',
    verified: false,
    checkedAt: new Date().toISOString(),
    reason: null,
    chain: {
      connected: false,
      chainId: null,
      contractAddress: null,
      batchExists: false,
      chainValid: false,
      eventCount: 0,
      registeredAt: null,
      producer: null,
      currentOwner: null,
      eventRootHash: null,
    },
    counts: { databaseEvents: 0, confirmedEvents: 0, chainEvents: 0 },
    checks: [],
    productChecks: {
      genesisQuantityMatches: false,
      currentQuantityMatches: false,
      stageMatches: false,
      registrationTxMatches: false,
    },
  };
}

async function verifyProduct(product) {
  const result = resultBase();
  const events = await SupplyChainEvent.find({ product: product._id }).sort({ sequence: 1 }).lean();
  const confirmed = events.filter((event) => event.txStatus === TX_STATUS.CONFIRMED);

  result.counts.databaseEvents = events.length;
  result.counts.confirmedEvents = confirmed.length;

  const localChecks = [];
  let previousHash = ZERO_HASH;
  for (const event of confirmed) {
    const computedHash = recomputeEventHash(event);
    localChecks.push({
      sequence: event.sequence,
      eventType: event.eventType,
      stage: event.stage,
      quantityKg: event.updatedQuantity,
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      chainEventIndex: event.chainEventIndex,
      recordHash: event.recordHash,
      computedHash,
      hashMatches: computedHash === event.recordHash,
      prevHashMatches: event.prevHash === previousHash,
      chainMatches: false,
      quantityMatches: false,
      verified: false,
    });
    previousHash = event.recordHash;
  }
  result.checks = localChecks;

  if (confirmed.length === 0) {
    result.status = 'FAILED';
    result.reason =
      'No confirmed blockchain events exist for this batch yet. The registration transaction may have failed.';
    return result;
  }

  // Off-chain (database) checks don't need the blockchain node.
  const dbChainValid = localChecks.every((check) => check.hashMatches && check.prevHashMatches);
  const genesis = confirmed[0];
  const latest = confirmed[confirmed.length - 1];

  result.productChecks.genesisQuantityMatches =
    kgToGrams(genesis.updatedQuantity) === kgToGrams(product.initialQuantity);
  result.productChecks.currentQuantityMatches =
    kgToGrams(latest.updatedQuantity) === kgToGrams(product.currentQuantity);
  result.productChecks.stageMatches = latest.stage === product.currentStage;
  result.productChecks.registrationTxMatches = Boolean(
    product.blockchain &&
      product.blockchain.txHash &&
      genesis.txHash &&
      product.blockchain.txHash === genesis.txHash
  );

  let chainEvents = [];
  let chainValid = false;
  let batch = null;
  try {
    chainEvents = await blockchainService.getHistory(product.produceId);
    chainValid = await blockchainService.verifyChain(product.produceId);
    batch = await blockchainService.getBatch(product.produceId);
    result.chain.connected = true;
  } catch (error) {
    result.status = 'UNAVAILABLE';
    result.reason = `Blockchain node or contract unavailable: ${error.message}`;
    result.chain.batchExists = false;
    result.localChainValid = dbChainValid;
    return result;
  }

  result.counts.chainEvents = chainEvents.length;
  const network = await blockchainService.getNetworkStatus();
  result.chain.chainId = network.chainId;
  result.chain.contractAddress = network.contractAddress;
  result.chain.batchExists = Boolean(batch && batch.exists);
  result.chain.chainValid = chainValid;
  result.chain.eventCount = chainEvents.length;
  result.chain.registeredAt = batch ? batch.registeredAt : null;
  result.chain.producer = batch ? batch.producer : null;
  result.chain.currentOwner = batch ? batch.currentOwner : null;
  result.chain.eventRootHash = batch ? batch.lastHash : null;

  const chainByIndex = new Map();
  chainEvents.forEach((event, index) => chainByIndex.set(index, event));

  let allChainChecksPass = true;
  result.checks = localChecks.map((check) => {
    const chainEvent = chainByIndex.get(check.chainEventIndex);
    const quantityMatches = chainEvent
      ? chainEvent.quantityGrams === kgToGrams(check.quantityKg)
      : false;
    const chainMatches = Boolean(
      chainEvent &&
        chainEvent.recordHash === check.recordHash &&
        chainEvent.stage === check.stage &&
        chainEvent.eventType === check.eventType &&
        quantityMatches
    );
    const verified = check.hashMatches && check.prevHashMatches && chainMatches;
    if (!verified) allChainChecksPass = false;
    return { ...check, chainMatches, quantityMatches, verified };
  });

  const countsMatch = confirmed.length === chainEvents.length;
  const productChecksPass =
    result.productChecks.genesisQuantityMatches &&
    result.productChecks.currentQuantityMatches &&
    result.productChecks.stageMatches &&
    result.productChecks.registrationTxMatches;

  const verified =
    result.chain.connected &&
    result.chain.batchExists &&
    chainValid &&
    countsMatch &&
    allChainChecksPass &&
    productChecksPass;

  result.verified = verified;
  result.status = verified ? 'VERIFIED' : 'FAILED';

  if (!verified) {
    const problems = [];
    if (!result.chain.batchExists) problems.push('batch is not registered on chain');
    if (!chainValid) problems.push('on-chain hash chain is broken');
    if (!countsMatch)
      problems.push(
        `database has ${confirmed.length} confirmed events but chain has ${chainEvents.length}`
      );
    if (!allChainChecksPass) problems.push('one or more record hashes do not match the chain');
    if (!productChecksPass) problems.push('product summary does not match the anchored events');
    result.reason = `Verification failed: ${problems.join('; ')}.`;
  } else {
    result.reason = 'All supply-chain events match the immutable blockchain records.';
  }

  return result;
}

module.exports = { verifyProduct };
