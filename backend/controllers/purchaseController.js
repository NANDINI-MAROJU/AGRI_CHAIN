const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const purchaseService = require('../services/purchaseService');
const { eventSummary, publicProduct, purchaseOrder } = require('../utils/serializers');

const createPurchase = asyncHandler(async (req, res) => {
  const result = await purchaseService.purchaseProduct({
    produceId: req.body.produceId,
    payload: req.body,
  });

  res.status(201).json({
    success: true,
    message: 'Purchase confirmed and recorded on the blockchain',
    data: {
      order: purchaseOrder(result.order),
      product: publicProduct(result.product),
      event: eventSummary(result.event),
      blockchain: {
        status: result.event.txStatus,
        txHash: result.event.txHash,
        blockNumber: result.event.blockNumber,
        chainEventIndex: result.event.chainEventIndex,
        recordHash: result.event.recordHash,
      },
    },
  });
});

/** Optional confirmation lookup that never returns buyer contact details. */
const getPurchase = asyncHandler(async (req, res) => {
  const PurchaseOrder = require('../models/PurchaseOrder');
  const order = await PurchaseOrder.findOne({
    orderNumber: String(req.params.orderNumber).toUpperCase(),
    ...(req.query.produceId ? { produceId: String(req.query.produceId).toUpperCase() } : {}),
  });
  if (!order) throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');
  res.json({ success: true, data: purchaseOrder(order) });
});

module.exports = { createPurchase, getPurchase };
