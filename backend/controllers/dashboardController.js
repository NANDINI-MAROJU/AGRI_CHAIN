const Product = require('../models/Product');
const SupplyChainEvent = require('../models/SupplyChainEvent');
const Transport = require('../models/Transport');
const Warehouse = require('../models/Warehouse');
const User = require('../models/User');
const Notification = require('../models/Notification');
const asyncHandler = require('../utils/asyncHandler');
const { roundKg } = require('../utils/helpers');
const { eventSummary } = require('../utils/serializers');
const { STAGES, TX_STATUS, ROLE_LABELS } = require('../utils/constants');
const blockchainService = require('../services/blockchainService');

const startOfToday = () => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
};

async function productStats(filter = {}) {
  const [total, quantity, stages] = await Promise.all([
    Product.countDocuments(filter),
    Product.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          initial: { $sum: '$initialQuantity' },
          current: { $sum: '$currentQuantity' },
        },
      },
    ]),
    Product.aggregate([{ $match: filter }, { $group: { _id: '$currentStage', count: { $sum: 1 } } }]),
  ]);

  const totals = quantity[0] || { initial: 0, current: 0 };
  return {
    total,
    totalInitialQuantity: roundKg(totals.initial),
    totalCurrentQuantity: roundKg(totals.current),
    totalDifference: roundKg(totals.initial - totals.current),
    stageCounts: stages.reduce((acc, item) => ({ ...acc, [item._id]: item.count }), {}),
  };
}

async function decorateEvents(events) {
  const ids = [...new Set(events.map((event) => String(event.product)))];
  const products = await Product.find({ _id: { $in: ids } }).select('name produceId').lean();
  const names = new Map(products.map((product) => [String(product._id), product]));
  return events.map((event) => {
    const product = names.get(String(event.product));
    return {
      ...eventSummary(event),
      productName: product ? product.name : '',
    };
  });
}

async function recentEvents(filter = {}, limit = 8, sort = { createdAt: -1 }) {
  const events = await SupplyChainEvent.find(filter).sort(sort).limit(limit).lean();
  return decorateEvents(events);
}

async function recentProducts(filter = {}, limit = 6) {
  const products = await Product.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  return products.map((product) => ({
    id: product._id,
    produceId: product.produceId,
    name: product.name,
    category: product.category,
    currentStage: product.currentStage,
    currentQuantity: product.currentQuantity,
    initialQuantity: product.initialQuantity,
    farmerName: product.farmerName,
    currentLocation: product.currentLocation,
    completed: product.completed,
    blockchainStatus: product.blockchain?.status || 'PENDING',
    createdAt: product.createdAt,
  }));
}

/* -------------------------------------------------------------------------- */
/* Admin                                                                      */
/* -------------------------------------------------------------------------- */

const adminDashboard = asyncHandler(async (_req, res) => {
  const [roleCountsRaw, stageCountsRaw, txCountsRaw, stats, transports, warehouses, recent, users, activity, network] =
    await Promise.all([
      User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
      Product.aggregate([{ $group: { _id: '$currentStage', count: { $sum: 1 } } }]),
      SupplyChainEvent.aggregate([{ $group: { _id: '$txStatus', count: { $sum: 1 } } }]),
      productStats({}),
      Transport.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            deliveredKg: {
              $sum: { $cond: [{ $eq: ['$status', 'DELIVERED'] }, { $ifNull: ['$quantityDelivered', 0] }, 0] },
            },
          },
        },
      ]),
      Warehouse.countDocuments({}),
      recentEvents({}, 10),
      User.find().sort({ createdAt: -1 }).limit(6).select('name email role status organization createdAt'),
      (async () => {
        const start = new Date();
        start.setUTCHours(0, 0, 0, 0);
        start.setUTCDate(start.getUTCDate() - 6);
        const rows = await SupplyChainEvent.aggregate([
          { $match: { createdAt: { $gte: start } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
              count: { $sum: 1 },
            },
          },
        ]);
        const map = new Map(rows.map((row) => [row._id, row.count]));
        const days = [];
        for (let i = 6; i >= 0; i -= 1) {
          const day = new Date();
          day.setUTCHours(0, 0, 0, 0);
          day.setUTCDate(day.getUTCDate() - i);
          const key = day.toISOString().slice(0, 10);
          days.push({ date: key, count: map.get(key) || 0 });
        }
        return days;
      })(),
      blockchainService.getNetworkStatus(),
    ]);

  const roleCounts = roleCountsRaw.reduce((acc, item) => ({ ...acc, [item._id]: item.count }), {});
  const stageCounts = stageCountsRaw.reduce((acc, item) => ({ ...acc, [item._id]: item.count }), {});
  const txCounts = txCountsRaw.reduce((acc, item) => ({ ...acc, [item._id]: item.count }), {});
  const transportStats = transports.reduce(
    (acc, item) => ({
      ...acc,
      [item._id]: { count: item.count, deliveredKg: roundKg(item.deliveredKg) },
    }),
    {}
  );

  res.json({
    success: true,
    data: {
      stats: {
        totalUsers: Object.values(roleCounts).reduce((sum, value) => sum + value, 0),
        totalFarmers: roleCounts.farmer || 0,
        totalBatches: stats.total,
        activeBatches: stats.total - (stageCounts.RETAILED || 0),
        inTransit: stageCounts.IN_TRANSIT || 0,
        inWarehouse: stageCounts.STORED || 0,
        completedDeliveries: stageCounts.RETAILED || 0,
        totalInitialQuantity: stats.totalInitialQuantity,
        totalCurrentQuantity: stats.totalCurrentQuantity,
        totalQuantityDifference: stats.totalDifference,
        totalEvents: Object.values(txCounts).reduce((sum, value) => sum + value, 0),
        confirmedEvents: txCounts.CONFIRMED || 0,
        failedEvents: txCounts.FAILED || 0,
        pendingEvents: txCounts.PENDING || 0,
        totalTransports: Object.values(transportStats).reduce((sum, item) => sum + item.count, 0),
        activeShipments: transportStats.IN_TRANSIT?.count || 0,
        completedTrips: transportStats.DELIVERED?.count || 0,
        deliveredQuantity: transportStats.DELIVERED?.deliveredKg || 0,
        warehouseRecords: warehouses,
      },
      roleCounts,
      roleLabels: ROLE_LABELS,
      stageCounts,
      txStatusCounts: txCounts,
      blockchain: network,
      recentEvents: recent,
      recentProducts: await recentProducts({}, 6),
      recentUsers: users,
      activity,
    },
  });
});

/* -------------------------------------------------------------------------- */
/* Farmer                                                                     */
/* -------------------------------------------------------------------------- */

const farmerDashboard = asyncHandler(async (req, res) => {
  const filter = { farmer: req.user._id };
  const [stats, notifications, unread, stageCountsRaw, transactions, failed] = await Promise.all([
    productStats(filter),
    Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(5).lean(),
    Notification.countDocuments({ user: req.user._id, read: false }),
    Product.aggregate([{ $match: filter }, { $group: { _id: '$currentStage', count: { $sum: 1 } } }]),
    (async () => {
      const ids = await Product.find(filter).select('_id').lean();
      return recentEvents({ product: { $in: ids.map((item) => item._id) } }, 8);
    })(),
    Product.countDocuments({ ...filter, 'blockchain.status': 'FAILED' }),
  ]);

  const stageCounts = stageCountsRaw.reduce((acc, item) => ({ ...acc, [item._id]: item.count }), {});

  res.json({
    success: true,
    data: {
      stats: {
        ...stats,
        activeBatches: stats.total - (stageCounts.RETAILED || 0),
        completed: stageCounts.RETAILED || 0,
        inTransit: stageCounts.IN_TRANSIT || 0,
        stored: stageCounts.STORED || 0,
        blockchainFailed: failed,
      },
      stageCounts,
      recentEvents: transactions,
      notifications,
      unreadNotifications: unread,
    },
  });
});

/* -------------------------------------------------------------------------- */
/* Collection center                                                          */
/* -------------------------------------------------------------------------- */

const collectionDashboard = asyncHandler(async (_req, res) => {
  const today = startOfToday();
  const [incoming, incomingCount, collectionAgg, todayCount, recent, stageCounts] = await Promise.all([
    recentProducts({ currentStage: STAGES.REGISTERED }, 8),
    Product.countDocuments({ currentStage: STAGES.REGISTERED }),
    SupplyChainEvent.aggregate([
      { $match: { eventType: 'COLLECTED', txStatus: TX_STATUS.CONFIRMED } },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          received: { $sum: '$updatedQuantity' },
          loss: { $sum: { $subtract: ['$previousQuantity', '$updatedQuantity'] } },
        },
      },
    ]),
    SupplyChainEvent.countDocuments({ eventType: 'COLLECTED', occurredAt: { $gte: today } }),
    recentEvents({ eventType: 'COLLECTED' }, 8, { occurredAt: -1 }),
    Product.aggregate([{ $group: { _id: '$currentStage', count: { $sum: 1 } } }]),
  ]);

  const agg = collectionAgg[0] || { count: 0, received: 0, loss: 0 };
  res.json({
    success: true,
    data: {
      stats: {
        incomingCount,
        totalCollections: agg.count,
        collectedToday: todayCount,
        totalReceived: roundKg(agg.received),
        totalWeightDifference: roundKg(agg.loss),
        averageDifference: agg.count ? roundKg(agg.loss / agg.count) : 0,
      },
      stageCounts: stageCounts.reduce((acc, item) => ({ ...acc, [item._id]: item.count }), {}),
      incoming,
      recentCollections: recent,
    },
  });
});

/* -------------------------------------------------------------------------- */
/* Transporter                                                                */
/* -------------------------------------------------------------------------- */

const transporterDashboard = asyncHandler(async (req, res) => {
  const [pendingPickups, pendingCount, shipments, shipmentAgg, recent, available] = await Promise.all([
    recentProducts({ currentStage: STAGES.COLLECTED }, 8),
    Product.countDocuments({ currentStage: STAGES.COLLECTED }),
    Transport.find({ transporter: req.user._id, status: 'IN_TRANSIT' })
      .populate('product', 'name produceId currentStage currentQuantity currentLocation')
      .sort({ createdAt: -1 })
      .limit(8),
    Transport.aggregate([
      { $match: { transporter: req.user._id } },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          delivered: { $sum: { $ifNull: ['$quantityDelivered', 0] } },
        },
      },
    ]),
    Transport.find({ transporter: req.user._id })
      .populate('product', 'name produceId currentStage currentQuantity')
      .sort({ createdAt: -1 })
      .limit(8),
    Product.countDocuments({ currentStage: STAGES.IN_TRANSIT }),
  ]);

  const agg = shipmentAgg.reduce(
    (acc, item) => ({
      ...acc,
      [item._id]: { count: item.count, delivered: roundKg(item.delivered) },
    }),
    {}
  );

  res.json({
    success: true,
    data: {
      stats: {
        pendingPickups: pendingCount,
        activeShipments: agg.IN_TRANSIT?.count || 0,
        completedTrips: agg.DELIVERED?.count || 0,
        totalDelivered: agg.DELIVERED?.delivered || 0,
        batchesInTransit: available,
      },
      pendingPickups,
      activeShipments: shipments,
      recentShipments: recent,
    },
  });
});

/* -------------------------------------------------------------------------- */
/* Warehouse                                                                  */
/* -------------------------------------------------------------------------- */

const warehouseDashboard = asyncHandler(async (_req, res) => {
  const [incoming, incomingCount, storage, records, storedCount, storedQuantity, avgConditions] =
    await Promise.all([
      recentProducts({ currentStage: STAGES.IN_TRANSIT }, 8),
      Product.countDocuments({ currentStage: STAGES.IN_TRANSIT }),
      recentProducts({ currentStage: STAGES.STORED }, 8),
      Warehouse.find()
        .populate('product', 'name produceId currentStage currentQuantity')
        .sort({ createdAt: -1 })
        .limit(8),
      Product.countDocuments({ currentStage: STAGES.STORED }),
      Product.aggregate([
        { $match: { currentStage: STAGES.STORED } },
        { $group: { _id: null, total: { $sum: '$currentQuantity' } } },
      ]),
      Warehouse.aggregate([
        { $match: { status: 'IN_STORAGE' } },
        {
          $group: {
            _id: null,
            avgTemp: { $avg: '$temperature' },
            avgHumidity: { $avg: '$humidity' },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

  const avg = avgConditions[0] || { avgTemp: null, avgHumidity: null, count: 0 };
  res.json({
    success: true,
    data: {
      stats: {
        incomingCount,
        storedBatches: storedCount,
        totalStoredQuantity: roundKg(storedQuantity[0]?.total || 0),
        averageTemperature: avg.avgTemp === null ? null : Math.round(avg.avgTemp * 10) / 10,
        averageHumidity: avg.avgHumidity === null ? null : Math.round(avg.avgHumidity),
        activeStorageRecords: avg.count,
      },
      incoming,
      storedBatches: storage,
      recentRecords: records,
    },
  });
});

/* -------------------------------------------------------------------------- */
/* Distributor                                                                */
/* -------------------------------------------------------------------------- */

const distributorDashboard = asyncHandler(async (_req, res) => {
  const [available, availableCount, distributed, stats, distributionAgg, recent] = await Promise.all([
    recentProducts({ currentStage: STAGES.STORED }, 8),
    Product.countDocuments({ currentStage: STAGES.STORED }),
    recentProducts({ currentStage: STAGES.DISTRIBUTED }, 8),
    productStats({}),
    SupplyChainEvent.aggregate([
      { $match: { eventType: 'DISTRIBUTED', txStatus: TX_STATUS.CONFIRMED } },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          quantity: { $sum: '$updatedQuantity' },
          retained: {
            $sum: {
              $ifNull: [
                '$details.retainedQuantity',
                { $subtract: ['$previousQuantity', '$updatedQuantity'] },
              ],
            },
          },
        },
      },
    ]),
    recentEvents({ eventType: 'DISTRIBUTED' }, 8, { occurredAt: -1 }),
  ]);

  const agg = distributionAgg[0] || { count: 0, quantity: 0, retained: 0 };
  res.json({
    success: true,
    data: {
      stats: {
        availableBatches: availableCount,
        distributedBatches: agg.count,
        totalDistributedQuantity: roundKg(agg.quantity),
        totalRetainedQuantity: roundKg(agg.retained),
        batchesInNetwork: stats.total,
      },
      available,
      distributed,
      recentDistributions: recent,
    },
  });
});

/* -------------------------------------------------------------------------- */
/* Retailer                                                                   */
/* -------------------------------------------------------------------------- */

const retailerDashboard = asyncHandler(async (_req, res) => {
  const [incoming, incomingCount, stock, stats, retailAgg, recent] = await Promise.all([
    recentProducts({ currentStage: STAGES.DISTRIBUTED }, 8),
    Product.countDocuments({ currentStage: STAGES.DISTRIBUTED }),
    recentProducts({ currentStage: STAGES.RETAILED }, 8),
    productStats({ currentStage: STAGES.RETAILED }),
    SupplyChainEvent.aggregate([
      { $match: { eventType: 'RETAILED', txStatus: TX_STATUS.CONFIRMED } },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          received: { $sum: '$updatedQuantity' },
        },
      },
    ]),
    recentEvents({ eventType: 'RETAILED' }, 8, { occurredAt: -1 }),
  ]);

  const agg = retailAgg[0] || { count: 0, received: 0 };
  res.json({
    success: true,
    data: {
      stats: {
        incomingCount,
        retailStock: stats.total,
        totalReceivedQuantity: roundKg(agg.received),
        totalRetailQuantity: stats.totalCurrentQuantity,
        completedBatches: agg.count,
      },
      incoming,
      stock,
      recentReceipts: recent,
    },
  });
});

module.exports = {
  adminDashboard,
  farmerDashboard,
  collectionDashboard,
  transporterDashboard,
  warehouseDashboard,
  distributorDashboard,
  retailerDashboard,
};
