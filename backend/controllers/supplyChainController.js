const Transport = require('../models/Transport');
const Warehouse = require('../models/Warehouse');
const Product = require('../models/Product');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, paginated, escapeRegex } = require('../utils/helpers');
const { normalizeProduceId } = require('../utils/produceId');
const supplyChainService = require('../services/supplyChainService');
const { eventSummary } = require('../utils/serializers');

function stageResponse(result, extra = {}) {
  return {
    success: true,
    message: 'Supply-chain event recorded on the blockchain',
    data: {
      product: result.product,
      event: eventSummary(result.event),
      blockchain: {
        status: result.event.txStatus,
        txHash: result.event.txHash,
        blockNumber: result.event.blockNumber,
        chainEventIndex: result.event.chainEventIndex,
        recordHash: result.event.recordHash,
      },
      ...extra,
    },
  };
}

const recordCollection = asyncHandler(async (req, res) => {
  const result = await supplyChainService.processCollection({
    produceId: req.body.produceId,
    payload: req.body,
    actor: req.user,
  });
  res.status(201).json(stageResponse(result, { quantityDelta: result.quantityDelta }));
});

const recordTransportDispatch = asyncHandler(async (req, res) => {
  const result = await supplyChainService.dispatchTransport({
    produceId: req.body.produceId,
    payload: req.body,
    actor: req.user,
  });
  res.status(201).json(stageResponse(result, { transport: result.transport }));
});

const recordTransportDelivery = asyncHandler(async (req, res) => {
  const result = await supplyChainService.deliverTransport({
    produceId: req.body.produceId,
    payload: req.body,
    actor: req.user,
  });
  res.status(201).json(stageResponse(result, { transport: result.transport }));
});

const recordWarehouse = asyncHandler(async (req, res) => {
  const result = await supplyChainService.processWarehouse({
    produceId: req.body.produceId,
    payload: req.body,
    actor: req.user,
  });
  res.status(201).json(stageResponse(result, { warehouse: result.warehouse }));
});

const recordDistribution = asyncHandler(async (req, res) => {
  const result = await supplyChainService.processDistribution({
    produceId: req.body.produceId,
    payload: req.body,
    actor: req.user,
  });
  res.status(201).json(
    stageResponse(result, {
      quantityDelta: result.quantityDelta,
      retainedQuantity: result.retainedQuantity,
    })
  );
});

const recordRetail = asyncHandler(async (req, res) => {
  const result = await supplyChainService.processRetail({
    produceId: req.body.produceId,
    payload: req.body,
    actor: req.user,
  });
  res.status(201).json(stageResponse(result));
});

const listTransports = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { limit: 20 });
  const filter = {};
  if (req.user.role === 'transporter') filter.transporter = req.user._id;
  if (req.query.produceId) filter.produceId = normalizeProduceId(req.query.produceId);
  if (req.query.status) filter.status = req.query.status;
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    filter.$or = [{ produceId: regex }, { vehicleNumber: regex }, { destination: regex }];
  }

  const [transports, total] = await Promise.all([
    Transport.find(filter)
      .populate('product', 'name produceId currentStage currentQuantity')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Transport.countDocuments(filter),
  ]);

  res.json({ success: true, data: paginated(transports, total, page, limit) });
});

const getTransport = asyncHandler(async (req, res) => {
  const transport = await Transport.findOne({ produceId: normalizeProduceId(req.params.produceId) })
    .populate('product', 'name produceId currentStage currentQuantity')
    .sort({ createdAt: -1 });
  if (!transport) throw ApiError.notFound('No transport record found for this batch');
  if (
    req.user.role === 'transporter' &&
    String(transport.transporter) !== String(req.user._id) &&
    req.user.role !== 'admin'
  ) {
    throw ApiError.forbidden('This shipment belongs to another transporter');
  }
  res.json({ success: true, data: transport });
});

const listWarehouseRecords = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { limit: 20 });
  const filter = {};
  if (req.query.produceId) filter.produceId = normalizeProduceId(req.query.produceId);
  if (req.query.status) filter.status = req.query.status;
  if (req.query.q) {
    const regex = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    filter.$or = [{ produceId: regex }, { warehouseName: regex }, { location: regex }];
  }

  const [records, total] = await Promise.all([
    Warehouse.find(filter)
      .populate('product', 'name produceId currentStage currentQuantity')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Warehouse.countDocuments(filter),
  ]);

  res.json({ success: true, data: paginated(records, total, page, limit) });
});

module.exports = {
  recordCollection,
  recordTransportDispatch,
  recordTransportDelivery,
  recordWarehouse,
  recordDistribution,
  recordRetail,
  listTransports,
  getTransport,
  listWarehouseRecords,
};
