/**
 * Creates supply-chain events in MongoDB and anchors their keccak256 hash on
 * the SupplyChain smart contract. A failed chain write is recorded as a FAILED
 * event (never silently ignored) and can be retried by the admin/farmer.
 */
const SupplyChainEvent = require('../models/SupplyChainEvent');
const Product = require('../models/Product');
const blockchainService = require('./blockchainService');
const ApiError = require('../utils/ApiError');
const {
  TX_STATUS,
  ZERO_HASH,
  EVENT_TYPES,
  buildRecordPayload,
  computeRecordHash,
  kgToGrams,
} = require('../utils/constants');

function actorFor(user) {
  return (
    (user && user.walletAddress) ||
    blockchainService.getRelayerAddress() ||
    null
  );
}

async function nextSequence(product) {
  const last = await SupplyChainEvent.findOne({ product: product._id })
    .sort({ sequence: -1 })
    .select('sequence')
    .lean();
  return last ? last.sequence + 1 : 0;
}

async function lastConfirmedEvent(product) {
  return SupplyChainEvent.findOne({ product: product._id, txStatus: TX_STATUS.CONFIRMED })
    .sort({ sequence: -1 })
    .lean();
}

/**
 * Persist an event and anchor it on chain.
 * @returns {{event: object, chain: object|null, error?: Error}}
 */
async function createAndAnchorEvent({
  product,
  eventType,
  stage,
  previousQuantity,
  updatedQuantity,
  pricePerKg = 0,
  location,
  responsibleUser,
  remarks = '',
  details = {},
  occurredAt = new Date(),
  newOwnerAddress = null,
  throwOnFailure = true,
  responsible = null,
}) {
  const isRegistration = eventType === EVENT_TYPES.REGISTERED;
  const previous = isRegistration ? null : await lastConfirmedEvent(product);
  const sequence = await nextSequence(product);
  const prevHash = previous ? previous.recordHash : ZERO_HASH;
  const actorAddress = actorFor(responsibleUser);
  const responsibleInfo = responsible || {};

  if (!actorAddress) {
    throw ApiError.blockchain(
      'No blockchain signer is available. Configure RELAYER_PRIVATE_KEY or link a wallet to your profile.'
    );
  }

  const occurred = occurredAt instanceof Date ? occurredAt : new Date(occurredAt);
  const normalizedPricePerKg = Number.isFinite(Number(pricePerKg)) ? Math.max(0, Number(pricePerKg)) : 0;
  const totalPrice = Math.round(normalizedPricePerKg * Number(updatedQuantity) * 100) / 100;
  const payload = buildRecordPayload({
    produceId: product.produceId,
    sequence,
    stage,
    eventType,
    previousQuantity,
    updatedQuantity,
    location,
    actorAddress,
    responsibleUserId: responsibleUser ? String(responsibleUser._id) : '',
    occurredAt: occurred,
    remarks,
    prevHash,
    pricePerKg: normalizedPricePerKg,
  });
  const recordHash = computeRecordHash(payload);

  const event = await SupplyChainEvent.create({
    product: product._id,
    produceId: product.produceId,
    sequence,
    eventType,
    stage,
    previousQuantity,
    updatedQuantity,
    pricePerKg: normalizedPricePerKg,
    totalPrice,
    location,
    responsibleUser: responsibleUser ? responsibleUser._id : null,
    responsibleName: responsibleInfo.name || (responsibleUser ? responsibleUser.name : ''),
    responsibleRole: responsibleInfo.role || (responsibleUser ? responsibleUser.role : ''),
    responsibleOrganization:
      responsibleInfo.organization || (responsibleUser ? responsibleUser.organization || responsibleUser.name : ''),
    actorAddress,
    remarks,
    details: { ...details, pricePerKg: normalizedPricePerKg, totalPrice },
    occurredAt: occurred,
    recordHash,
    prevHash,
    txStatus: TX_STATUS.PENDING,
  });

  try {
    let chain;
    if (isRegistration) {
      chain = await blockchainService.registerBatch({
        produceId: product.produceId,
        quantityKg: updatedQuantity,
        location,
        actorAddress,
        initialOwner: newOwnerAddress || actorAddress,
        recordHash,
      });
    } else {
      chain = await blockchainService.recordEvent({
        produceId: product.produceId,
        stage,
        eventType,
        quantityKg: updatedQuantity,
        location,
        actorAddress,
        newOwner: newOwnerAddress,
        recordHash,
      });
    }

    const confirmed = await SupplyChainEvent.findByIdAndUpdate(
      event._id,
      {
        $set: {
          txStatus: TX_STATUS.CONFIRMED,
          txHash: chain.txHash,
          blockNumber: chain.blockNumber,
          chainEventIndex: chain.chainEventIndex,
          onChainTimestamp: chain.timestamp,
          errorMessage: null,
        },
      },
      { new: true, runValidators: true }
    );

    return { event: confirmed, chain, error: null };
  } catch (error) {
    const failed = await SupplyChainEvent.findByIdAndUpdate(
      event._id,
      {
        $set: {
          txStatus: TX_STATUS.FAILED,
          errorMessage: error.message || 'Blockchain transaction failed',
        },
      },
      { new: true, runValidators: true }
    );

    if (throwOnFailure) {
      if (error instanceof ApiError) {
        error.details = { ...(error.details || {}), eventId: String(failed._id), produceId: product.produceId };
        error.event = failed;
        throw error;
      }
      throw ApiError.blockchain(error.message || 'Blockchain transaction failed', {
        eventId: String(failed._id),
        produceId: product.produceId,
      });
    }

    return { event: failed, chain: null, error };
  }
}

/** Recomputes the hash from the stored database row (used for verification). */
function recomputeEventHash(event) {
  const payload = buildRecordPayload({
    produceId: event.produceId,
    sequence: event.sequence,
    stage: event.stage,
    eventType: event.eventType,
    previousQuantity: event.previousQuantity,
    updatedQuantity: event.updatedQuantity,
    location: event.location,
    actorAddress: event.actorAddress,
    responsibleUserId: event.responsibleUser ? String(event.responsibleUser) : '',
    occurredAt: event.occurredAt,
    remarks: event.remarks,
    prevHash: event.prevHash,
    pricePerKg: event.pricePerKg ?? 0,
  });
  return computeRecordHash(payload);
}

/** Retries a FAILED event. Called by the blockchain retry endpoints. */
async function retryFailedEvent(event, product) {
  if (event.txStatus !== TX_STATUS.FAILED) {
    throw ApiError.conflict('Only failed transactions can be retried', 'NOT_RETRYABLE');
  }

  const isRegistration = event.eventType === EVENT_TYPES.REGISTERED;

  if (!isRegistration) {
    const laterConfirmed = await SupplyChainEvent.findOne({
      product: product._id,
      txStatus: TX_STATUS.CONFIRMED,
      sequence: { $gt: event.sequence },
    }).lean();
    if (laterConfirmed) {
      throw ApiError.conflict(
        'A later event was already confirmed on chain, so this older failed event cannot be appended.',
        'OUT_OF_ORDER'
      );
    }
    const previous = await lastConfirmedEvent(product);
    if ((previous ? previous.recordHash : ZERO_HASH) !== event.prevHash) {
      throw ApiError.conflict(
        'The on-chain hash chain has moved on. This event cannot be retried without re-anchoring.',
        'CHAIN_MOVED'
      );
    }
  } else {
    const confirmed = await SupplyChainEvent.countDocuments({
      product: product._id,
      txStatus: TX_STATUS.CONFIRMED,
    });
    if (confirmed > 0) {
      throw ApiError.conflict('This batch is already registered on chain', 'ALREADY_ON_CHAIN');
    }
  }

  const recomputed = recomputeEventHash(event);
  if (recomputed !== event.recordHash) {
    throw ApiError.conflict(
      'The stored event hash does not match its data. Refusing to retry a tampered event.',
      'INTEGRITY_ERROR'
    );
  }

  let chain;
  try {
    if (isRegistration) {
      chain = await blockchainService.registerBatch({
        produceId: product.produceId,
        quantityKg: event.updatedQuantity,
        location: event.location,
        actorAddress: event.actorAddress,
        initialOwner: product.currentOwner?.walletAddress || event.actorAddress,
        recordHash: event.recordHash,
      });
    } else {
      chain = await blockchainService.recordEvent({
        produceId: product.produceId,
        stage: event.stage,
        eventType: event.eventType,
        quantityKg: event.updatedQuantity,
        location: event.location,
        actorAddress: event.actorAddress,
        newOwner: event.details?.newOwnerAddress || null,
        recordHash: event.recordHash,
      });
    }
  } catch (error) {
    await SupplyChainEvent.findByIdAndUpdate(event._id, {
      $set: { errorMessage: error.message || 'Retry failed' },
    });
    throw error instanceof ApiError
      ? error
      : ApiError.blockchain(error.message || 'Retry failed');
  }

  const updated = await SupplyChainEvent.findByIdAndUpdate(
    event._id,
    {
      $set: {
        txStatus: TX_STATUS.CONFIRMED,
        txHash: chain.txHash,
        blockNumber: chain.blockNumber,
        chainEventIndex: chain.chainEventIndex,
        onChainTimestamp: chain.timestamp,
        errorMessage: null,
      },
    },
    { new: true }
  );

  if (isRegistration) {
    await Product.findByIdAndUpdate(product._id, {
      $set: {
        'blockchain.status': 'CONFIRMED',
        'blockchain.txHash': chain.txHash,
        'blockchain.blockNumber': chain.blockNumber,
        'blockchain.recordHash': updated.recordHash,
        'blockchain.registeredAt': chain.timestamp,
        'blockchain.chainEventIndex': chain.chainEventIndex,
        'blockchain.error': null,
      },
    });
  }

  return { event: updated, chain };
}

module.exports = {
  createAndAnchorEvent,
  retryFailedEvent,
  recomputeEventHash,
  lastConfirmedEvent,
  actorFor,
  kgToGrams,
};
