const Product = require('../models/Product');
const User = require('../models/User');
const SupplyChainEvent = require('../models/SupplyChainEvent');
const asyncHandler = require('../utils/asyncHandler');
const { dbState } = require('../config/db');
const blockchainService = require('../services/blockchainService');
const { STAGES, TX_STATUS } = require('../utils/constants');

const stats = asyncHandler(async (_req, res) => {
  const [farmers, batches, completed, events, stageRows, network] = await Promise.all([
    User.countDocuments({ role: 'farmer', status: 'active' }),
    Product.countDocuments({}),
    Product.countDocuments({ completed: true }),
    SupplyChainEvent.countDocuments({ txStatus: TX_STATUS.CONFIRMED }),
    Product.aggregate([{ $group: { _id: '$currentStage', count: { $sum: 1 } } }]),
    blockchainService.getNetworkStatus(),
  ]);

  res.json({
    success: true,
    data: {
      farmers,
      batches,
      completed,
      onChainEvents: events,
      stageCounts: stageRows.reduce((acc, item) => ({ ...acc, [item._id]: item.count }), {}),
      stages: Object.keys(STAGES).length,
      blockchain: {
        connected: network.connected,
        chainId: network.chainId,
        contractAddress: network.contractAddress,
        totalEvents: network.totalEvents,
        totalBatches: network.totalBatches,
        blockNumber: network.blockNumber,
        error: network.error,
      },
    },
  });
});

const featured = asyncHandler(async (_req, res) => {
  const product =
    (await Product.findOne({ completed: true, 'blockchain.status': 'CONFIRMED' }).sort({ updatedAt: -1 })) ||
    (await Product.findOne({ 'blockchain.status': 'CONFIRMED' }).sort({ createdAt: -1 }));

  if (!product) {
    return res.json({ success: true, data: null });
  }
  return res.json({
    success: true,
    data: {
      produceId: product.produceId,
      name: product.name,
      category: product.category,
      farmerName: product.farmerName,
      currentStage: product.currentStage,
      initialQuantity: product.initialQuantity,
      currentQuantity: product.currentQuantity,
      completed: product.completed,
      trackingUrl: product.qrCodeUrl,
    },
  });
});

const health = asyncHandler(async (_req, res) => {
  const network = await blockchainService.getNetworkStatus();
  res.json({
    success: true,
    data: {
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      database: dbState(),
      blockchain: {
        connected: network.connected,
        chainId: network.chainId,
        contractAddress: network.contractAddress,
        blockNumber: network.blockNumber,
        error: network.error,
      },
      time: new Date().toISOString(),
    },
  });
});

module.exports = { stats, featured, health };
