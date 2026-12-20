const Product = require('../models/Product');
const SupplyChainEvent = require('../models/SupplyChainEvent');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { normalizeProduceId } = require('../utils/produceId');
const { withLock } = require('../utils/mutex');
const blockchainService = require('../services/blockchainService');
const verificationService = require('../services/verificationService');
const { findProduct } = require('../services/supplyChainService');
const { retryFailedEvent } = require('../services/eventService');
const { eventSummary } = require('../utils/serializers');
const { TX_STATUS } = require('../utils/constants');

const status = asyncHandler(async (req, res) => {
  const data = await blockchainService.getNetworkStatus({ fresh: req.query.fresh === '1' });
  res.json({ success: true, data });
});

const history = asyncHandler(async (req, res) => {
  const product = await findProduct(req.params.produceId);
  let events = [];
  let batch = null;
  let chainValid = false;
  let available = false;
  let error = null;

  try {
    events = await blockchainService.getHistory(product.produceId);
    batch = await blockchainService.getBatch(product.produceId);
    chainValid = await blockchainService.verifyChain(product.produceId);
    available = true;
  } catch (err) {
    error = err.message;
  }

  res.json({
    success: true,
    data: {
      produceId: product.produceId,
      contractAddress: (await blockchainService.getNetworkStatus()).contractAddress,
      available,
      chainValid,
      batch,
      events,
      count: events.length,
      error,
    },
  });
});

const verify = asyncHandler(async (req, res) => {
  const product = await findProduct(req.params.produceId);
  const verification = await verificationService.verifyProduct(product);
  res.json({
    success: true,
    data: {
      produceId: product.produceId,
      name: product.name,
      currentStage: product.currentStage,
      currentQuantity: product.currentQuantity,
      verification,
    },
  });
});

/** Farmer/admin retry of a failed initial registration. */
const retryRegistration = asyncHandler(async (req, res) => {
  const { produceId } = req.body;
  const product = await findProduct(produceId);

  if (req.user.role === 'farmer' && String(product.farmer) !== String(req.user._id)) {
    throw ApiError.forbidden('You can only retry registration for your own batches');
  }
  if (product.blockchain?.status === 'CONFIRMED') {
    throw ApiError.conflict('This batch is already confirmed on the blockchain', 'ALREADY_CONFIRMED');
  }

  const event = await SupplyChainEvent.findOne({
    product: product._id,
    eventType: 'REGISTERED',
    txStatus: TX_STATUS.FAILED,
  }).sort({ sequence: 1 });
  if (!event) {
    throw ApiError.notFound('No failed registration transaction found for this batch', 'NO_FAILED_EVENT');
  }

  const result = await withLock(product.produceId, () => retryFailedEvent(event, product));
  const fresh = await Product.findById(product._id);
  res.json({
    success: true,
    message: 'Blockchain registration confirmed',
    data: { product: fresh, event: eventSummary(result.event) },
  });
});

/** Admin retry of a failed stage transaction (only if it is still the latest event). */
const recordEventRetry = asyncHandler(async (req, res) => {
  const { produceId, eventId } = req.body;
  const product = await findProduct(produceId);

  const event = eventId
    ? await SupplyChainEvent.findById(eventId)
    : await SupplyChainEvent.findOne({
        product: product._id,
        txStatus: TX_STATUS.FAILED,
      }).sort({ sequence: -1 });

  if (!event) throw ApiError.notFound('Failed event not found', 'EVENT_NOT_FOUND');
  if (String(event.product) !== String(product._id)) {
    throw ApiError.badRequest('The event does not belong to this produce batch');
  }

  const result = await withLock(product.produceId, () => retryFailedEvent(event, product));
  res.json({
    success: true,
    message: 'Event anchored on the blockchain',
    data: { event: eventSummary(result.event), txHash: result.chain.txHash },
  });
});

module.exports = { status, history, verify, retryRegistration, recordEventRetry };
