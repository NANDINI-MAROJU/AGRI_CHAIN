const mongoose = require('mongoose');
const Product = require('../models/Product');
const SupplyChainEvent = require('../models/SupplyChainEvent');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, paginated, escapeRegex, roundKg } = require('../utils/helpers');
const { normalizeProduceId } = require('../utils/produceId');
const supplyChainService = require('../services/supplyChainService');
const verificationService = require('../services/verificationService');
const { eventSummary, authEvent, publicProduct, publicEvent } = require('../utils/serializers');
const { ROLES, STAGES, STAGE_SEQUENCE, TX_STATUS } = require('../utils/constants');

const ROLE_STAGE_SCOPE = {
  [ROLES.COLLECTION]: [STAGES.REGISTERED],
  [ROLES.TRANSPORTER]: [STAGES.COLLECTED, STAGES.IN_TRANSIT],
  [ROLES.WAREHOUSE]: [STAGES.IN_TRANSIT, STAGES.STORED],
  [ROLES.DISTRIBUTOR]: [STAGES.STORED, STAGES.DISTRIBUTED],
  [ROLES.RETAILER]: [STAGES.DISTRIBUTED, STAGES.RETAILED],
};

async function findProductByIdOrProduceId(identifier) {
  const value = String(identifier || '').trim();
  let query;
  if (mongoose.isValidObjectId(value)) {
    query = { $or: [{ _id: value }, { produceId: value.toUpperCase() }] };
  } else {
    query = { produceId: value.toUpperCase() };
  }
  const product = await Product.findOne(query).populate('farmer', 'name email organization role phone');
  if (!product) throw ApiError.notFound('Produce batch not found', 'PRODUCT_NOT_FOUND');
  return product;
}

const createProduct = asyncHandler(async (req, res) => {
  const { name, category, description, quality, initialQuantity, pricePerKg, harvestDate, farmLocation, farmerName } =
    req.body;

  const harvest = new Date(harvestDate);
  if (Number.isNaN(harvest.getTime())) throw ApiError.badRequest('Harvest date is invalid');
  if (harvest.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
    throw ApiError.badRequest('Harvest date cannot be in the future');
  }

  const result = await supplyChainService.createProduct(
    {
      name,
      category,
      description,
      quality,
      initialQuantity,
      pricePerKg,
      harvestDate: harvest,
      farmLocation,
      farmerName: farmerName || req.user.name,
    },
    req.user
  );

  res.status(201).json({
    success: true,
    message: result.chain
      ? 'Produce batch registered and anchored on the blockchain'
      : 'Produce batch saved, but blockchain registration failed and can be retried',
    warning: result.warning,
    data: {
      product: result.product,
      event: eventSummary(result.event),
      blockchain: result.product.blockchain,
    },
  });
});

const listProducts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { limit: 20 });
  const filter = {};

  if (req.user.role === ROLES.FARMER) {
    filter.farmer = req.user._id;
  } else if (ROLE_STAGE_SCOPE[req.user.role]) {
    filter.currentStage = { $in: ROLE_STAGE_SCOPE[req.user.role] };
  }

  if (req.query.stage && Object.values(STAGES).includes(req.query.stage)) {
    if (filter.currentStage?.$in && !filter.currentStage.$in.includes(req.query.stage)) {
      return res.json({
        success: true,
        data: { ...paginated([], 0, page, limit), stageCounts: {} },
      });
    }
    filter.currentStage = req.query.stage;
  }
  if (req.query.category) filter.category = req.query.category;
  if (req.query.completed === 'true') filter.completed = true;
  if (req.query.completed === 'false') filter.completed = false;
  if (req.query.available === 'true') filter.availableForConsumers = true;
  if (req.query.produceId) filter.produceId = normalizeProduceId(req.query.produceId);
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    filter.$or = [
      { produceId: regex },
      { name: regex },
      { farmLocation: regex },
      { farmerName: regex },
      { currentLocation: regex },
    ];
  }

  const baseFilter = { ...filter };
  delete baseFilter.currentStage;

  const [products, total, stageCounts] = await Promise.all([
    Product.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Product.countDocuments(filter),
    Product.aggregate([
      { $match: baseFilter },
      { $group: { _id: '$currentStage', count: { $sum: 1 } } },
    ]),
  ]);

  res.json({
    success: true,
    data: {
      ...paginated(products, total, page, limit),
      stageCounts: stageCounts.reduce((acc, item) => ({ ...acc, [item._id]: item.count }), {}),
    },
  });
});

const getProduct = asyncHandler(async (req, res) => {
  const product = await findProductByIdOrProduceId(req.params.id);
  res.json({ success: true, data: product });
});

const trackProduct = asyncHandler(async (req, res) => {
  const produceId = normalizeProduceId(req.params.produceId);
  const product = await Product.findOne({ produceId });
  if (!product) {
    throw ApiError.notFound(
      `No produce batch was found for ${produceId}. Please check the id on the QR label.`,
      'PRODUCT_NOT_FOUND'
    );
  }

  const events = await SupplyChainEvent.find({
    product: product._id,
    txStatus: { $in: [TX_STATUS.CONFIRMED, TX_STATUS.PENDING] },
  })
    .sort({ sequence: 1 })
    .lean();

  const verification = await verificationService.verifyProduct(product);

  const timeline = events.map(publicEvent);
  const quantityTrail = timeline.map((event) => ({
    sequence: event.sequence,
    eventType: event.eventType,
    stage: event.stage,
    stageLabel: event.stageLabel,
    quantity: event.updatedQuantity,
    previousQuantity: event.previousQuantity,
    delta: event.quantityDelta,
    location: event.location,
    date: event.occurredAt,
    responsible: event.responsibleOrganization || event.responsibleName,
    txHash: event.txHash,
    txStatus: event.txStatus,
  }));

  const completedStages = timeline.map((event) => event.stage);
  const stageProgress = STAGE_SEQUENCE.map((stage) => ({
    stage,
    completed: completedStages.includes(stage) || product.currentStage === stage,
    current: product.currentStage === stage,
  }));

  res.json({
    success: true,
    data: {
      product: publicProduct(product),
      events: timeline,
      quantityTrail,
      quantitySummary: {
        initialQuantity: product.initialQuantity,
        currentQuantity: product.currentQuantity,
        totalDifference: roundKg(product.initialQuantity - product.currentQuantity),
        unit: product.unit,
      },
      stageProgress,
      verification,
    },
  });
});

const getHistory = asyncHandler(async (req, res) => {
  const product = await findProductByIdOrProduceId(req.params.id);
  const events = await SupplyChainEvent.find({ product: product._id }).sort({ sequence: 1 }).lean();

  res.json({
    success: true,
    data: {
      product,
      events: events.map(authEvent),
      counts: {
        total: events.length,
        confirmed: events.filter((event) => event.txStatus === TX_STATUS.CONFIRMED).length,
        failed: events.filter((event) => event.txStatus === TX_STATUS.FAILED).length,
        pending: events.filter((event) => event.txStatus === TX_STATUS.PENDING).length,
      },
    },
  });
});

const retryRegistration = asyncHandler(async (req, res) => {
  const { produceId } = req.body;
  const product = await supplyChainService.findProduct(produceId);

  if (req.user.role === ROLES.FARMER && String(product.farmer) !== String(req.user._id)) {
    throw ApiError.forbidden('You can only retry registration for your own batches');
  }
  if (product.blockchain?.status === 'CONFIRMED') {
    throw ApiError.conflict('This batch is already confirmed on the blockchain', 'ALREADY_CONFIRMED');
  }

  const { retryFailedEvent } = require('../services/eventService');
  const event = await SupplyChainEvent.findOne({
    product: product._id,
    eventType: 'REGISTERED',
    txStatus: TX_STATUS.FAILED,
  }).sort({ sequence: 1 });

  if (!event) {
    throw ApiError.notFound(
      'No failed registration transaction was found for this batch',
      'NO_FAILED_EVENT'
    );
  }

  const result = await retryFailedEvent(event, product);
  const fresh = await Product.findById(product._id);
  res.json({
    success: true,
    message: 'Blockchain registration confirmed',
    data: { product: fresh, event: eventSummary(result.event) },
  });
});

module.exports = {
  createProduct,
  listProducts,
  getProduct,
  trackProduct,
  getHistory,
  retryRegistration,
  findProductByIdOrProduceId,
  ROLE_STAGE_SCOPE,
};
