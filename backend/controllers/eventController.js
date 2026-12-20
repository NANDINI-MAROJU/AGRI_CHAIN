const Product = require('../models/Product');
const SupplyChainEvent = require('../models/SupplyChainEvent');
const Transport = require('../models/Transport');
const Warehouse = require('../models/Warehouse');
const User = require('../models/User');
const Notification = require('../models/Notification');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, paginated, escapeRegex } = require('../utils/helpers');
const { normalizeProduceId } = require('../utils/produceId');
const { eventSummary } = require('../utils/serializers');
const { EVENT_TYPES, TX_STATUS } = require('../utils/constants');
const blockchainService = require('../services/blockchainService');

/** Admin: every supply-chain transaction with blockchain status. */
const listEvents = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { limit: 25 });
  const filter = {};

  if (req.query.txStatus && Object.values(TX_STATUS).includes(req.query.txStatus)) {
    filter.txStatus = req.query.txStatus;
  }
  if (req.query.eventType && Object.values(EVENT_TYPES).includes(req.query.eventType)) {
    filter.eventType = req.query.eventType;
  }
  if (req.query.role) filter.responsibleRole = req.query.role;
  if (req.query.produceId) filter.produceId = normalizeProduceId(req.query.produceId);
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    filter.$or = [
      { produceId: regex },
      { responsibleName: regex },
      { responsibleOrganization: regex },
      { txHash: regex },
    ];
  }

  const [events, total] = await Promise.all([
    SupplyChainEvent.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    SupplyChainEvent.countDocuments(filter),
  ]);

  const productIds = [...new Set(events.map((event) => String(event.product)))];
  const products = await Product.find({ _id: { $in: productIds } }).select('name produceId').lean();
  const nameMap = new Map(products.map((product) => [String(product._id), product.name]));

  const items = events.map((event) => ({
    ...eventSummary(event),
    productName: nameMap.get(String(event.product)) || '',
  }));

  const statusCounts = await SupplyChainEvent.aggregate([
    { $group: { _id: '$txStatus', count: { $sum: 1 } } },
  ]);

  res.json({
    success: true,
    data: {
      ...paginated(items, total, page, limit),
      statusCounts: statusCounts.reduce((acc, item) => ({ ...acc, [item._id]: item.count }), {}),
    },
  });
});

const getEvent = asyncHandler(async (req, res) => {
  const event = await SupplyChainEvent.findById(req.params.id).lean();
  if (!event) return res.status(404).json({ success: false, message: 'Event not found' });
  return res.json({ success: true, data: eventSummary(event) });
});

const blockchainStatus = asyncHandler(async (req, res) => {
  const status = await blockchainService.getNetworkStatus({ fresh: req.query.fresh === '1' });
  res.json({ success: true, data: status });
});

module.exports = { listEvents, getEvent, blockchainStatus, Notification };
