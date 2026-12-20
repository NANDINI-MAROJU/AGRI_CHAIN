/**
 * Core business logic for the agricultural supply chain. Both the REST
 * controllers and the demo seeder call these functions, so the demo data goes
 * through exactly the same validation and blockchain anchoring as real usage.
 */
const Product = require('../models/Product');
const Transport = require('../models/Transport');
const Warehouse = require('../models/Warehouse');
const Notification = require('../models/Notification');
const SupplyChainEvent = require('../models/SupplyChainEvent');
const ApiError = require('../utils/ApiError');
const { withLock } = require('../utils/mutex');
const { generateProduceId, normalizeProduceId } = require('../utils/produceId');
const { roundKg } = require('../utils/helpers');
const {
  ROLES,
  STAGES,
  EVENT_TYPES,
  TX_STATUS,
  ROLE_LABELS,
} = require('../utils/constants');
const { createAndAnchorEvent } = require('./eventService');
const blockchainService = require('./blockchainService');
const { config } = require('../config/env');

function participant(user, at = new Date()) {
  return {
    userId: user._id,
    name: user.name,
    role: user.role,
    organization: user.organization || user.name,
    walletAddress: user.walletAddress || null,
    since: at,
  };
}

function ownerParticipant(user, at = new Date()) {
  const base = participant(user, at);
  return { ...base, name: user.organization || user.name };
}

async function notify(userId, message, type = 'info', produceId = null) {
  if (!userId) return;
  try {
    await Notification.create({
      user: userId,
      message,
      type,
      produceId,
      link: produceId ? `/track/${produceId}` : '',
    });
  } catch (error) {
    console.warn('[notifications] could not create notification:', error.message);
  }
}

function assertQuantity(value, max, label = 'Quantity') {
  const qty = roundKg(value);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw ApiError.badRequest(`${label} must be greater than zero`);
  }
  if (max !== undefined && max !== null && qty > max + 1e-9) {
    throw ApiError.badRequest(
      `${label} (${qty} kg) cannot exceed the available quantity of ${roundKg(max)} kg`
    );
  }
  return qty;
}

function assertPrice(value, label = 'Price per kg') {
  const price = Number(value);
  if (!Number.isFinite(price) || price < 0) {
    throw ApiError.badRequest(`${label} must be zero or greater`);
  }
  if (price > 100000000) throw ApiError.badRequest(`${label} is too large`);
  return Math.round(price * 100) / 100;
}

async function findProduct(produceId) {
  const id = normalizeProduceId(produceId);
  const product = await Product.findOne({ produceId: id });
  if (!product) throw ApiError.notFound(`No produce batch found for ${id}`, 'PRODUCT_NOT_FOUND');
  return product;
}

async function generateUniqueProduceId() {
  for (let i = 0; i < 8; i += 1) {
    const candidate = generateProduceId();
    // eslint-disable-next-line no-await-in-loop
    const exists = await Product.exists({ produceId: candidate });
    if (!exists) return candidate;
  }
  throw ApiError.badRequest('Could not generate a unique produce id. Please try again.');
}

/* -------------------------------------------------------------------------- */
/* Create                                                                     */
/* -------------------------------------------------------------------------- */

async function createProduct(data, farmer, options = {}) {
  if (!farmer || farmer.role !== ROLES.FARMER) {
    throw ApiError.forbidden('Only farmers can register produce batches');
  }

  const produceId = options.produceId
    ? normalizeProduceId(options.produceId)
    : await generateUniqueProduceId();
  if (options.produceId) {
    const exists = await Product.exists({ produceId });
    if (exists) {
      throw ApiError.conflict(`Produce id ${produceId} already exists`, 'DUPLICATE_PRODUCE_ID');
    }
  }
  const occurredAt = options.occurredAt || new Date();
  const initialQuantity = assertQuantity(data.initialQuantity, null, 'Initial quantity');
  const pricePerKg = assertPrice(data.pricePerKg ?? 0, 'Price per kg');
  const totalPrice = Math.round(pricePerKg * initialQuantity * 100) / 100;
  const qrCodeUrl = `${config.publicBaseUrl}/track/${produceId}`;

  const product = await Product.create({
    produceId,
    name: data.name,
    category: data.category,
    description: data.description || '',
    quality: data.quality || '',
    initialQuantity,
    currentQuantity: initialQuantity,
    pricePerKg,
    totalPrice,
    harvestDate: data.harvestDate,
    farmLocation: data.farmLocation,
    farmer: farmer._id,
    farmerName: data.farmerName || farmer.name,
    farmerOrganization: farmer.organization || '',
    currentStage: STAGES.REGISTERED,
    currentLocation: data.farmLocation,
    currentCustodian: participant(farmer, occurredAt),
    currentOwner: ownerParticipant(farmer, occurredAt),
    latestQuality: data.quality || '',
    latestQualityAt: occurredAt,
    qrCodeUrl,
    lastEventAt: occurredAt,
    blockchain: { status: 'PENDING' },
  });

  const { event, chain, error } = await createAndAnchorEvent({
    product,
    eventType: EVENT_TYPES.REGISTERED,
    stage: STAGES.REGISTERED,
    previousQuantity: initialQuantity,
    updatedQuantity: initialQuantity,
    pricePerKg,
    location: data.farmLocation,
    responsibleUser: farmer,
    remarks: data.description || '',
    details: {
      quality: data.quality || '',
      category: data.category,
      harvestDate: data.harvestDate,
      qrCodeUrl,
      pricePerKg,
      totalPrice,
    },
    occurredAt,
    newOwnerAddress: ownerParticipant(farmer, occurredAt).walletAddress || undefined,
    throwOnFailure: false,
  });

  const update = chain
    ? {
        'blockchain.status': 'CONFIRMED',
        'blockchain.txHash': chain.txHash,
        'blockchain.blockNumber': chain.blockNumber,
        'blockchain.recordHash': chain.recordHash,
        'blockchain.registeredAt': chain.timestamp,
        'blockchain.chainEventIndex': chain.chainEventIndex,
        'blockchain.error': null,
      }
    : {
        'blockchain.status': 'FAILED',
        'blockchain.error': error ? error.message : 'Blockchain registration failed',
      };

  const updated = await Product.findByIdAndUpdate(product._id, { $set: update }, { new: true });

  return {
    product: updated,
    event,
    chain,
    warning: chain
      ? null
      : `The batch was saved but the blockchain transaction failed: ${
          error ? error.message : 'unknown error'
        }. You can retry the registration from the farmer dashboard.`,
  };
}

/* -------------------------------------------------------------------------- */
/* Collection center                                                          */
/* -------------------------------------------------------------------------- */

async function processCollection({ produceId, payload, actor }) {
  if (![ROLES.COLLECTION, ROLES.ADMIN].includes(actor.role)) {
    throw ApiError.forbidden('Only a collection center can record a collection');
  }

  return withLock(normalizeProduceId(produceId), async () => {
    const product = await findProduct(produceId);
    if (product.currentStage !== STAGES.REGISTERED) {
      throw ApiError.conflict(
        `Batch ${product.produceId} is already at stage ${product.currentStage} and cannot be collected again`,
        'INVALID_STAGE'
      );
    }

    const received = assertQuantity(payload.receivedQuantity, product.currentQuantity, 'Received quantity');
    const occurredAt = payload.collectionDate ? new Date(payload.collectionDate) : new Date();
    const location = payload.location || actor.organization || actor.name;
    const quality = payload.quality || product.quality;
    const pricePerKg = assertPrice(payload.pricePerKg ?? product.pricePerKg ?? 0, 'Price per kg');
    const totalPrice = Math.round(pricePerKg * received * 100) / 100;

    const { event, chain } = await createAndAnchorEvent({
      product,
      eventType: EVENT_TYPES.COLLECTED,
      stage: STAGES.COLLECTED,
      previousQuantity: product.currentQuantity,
      updatedQuantity: received,
      pricePerKg,
      location,
      responsibleUser: actor,
      remarks: payload.remarks || '',
      details: {
        quality,
        collectionCenter: actor.organization || actor.name,
        weightDifference: roundKg(product.currentQuantity - received),
        collectionDate: occurredAt.toISOString(),
        pricePerKg,
        totalPrice,
      },
      occurredAt,
    });

    const updated = await Product.findByIdAndUpdate(
      product._id,
      {
        $set: {
          currentQuantity: received,
          currentStage: STAGES.COLLECTED,
          currentLocation: location,
          currentCustodian: participant(actor, occurredAt),
          latestQuality: quality,
          latestQualityAt: occurredAt,
          lastEventAt: occurredAt,
          pricePerKg,
          totalPrice,
        },
      },
      { new: true }
    );

    await notify(
      product.farmer,
      `${product.name} (${product.produceId}) was collected: ${received} kg received (${roundKg(
        product.currentQuantity - received
      )} kg difference).`,
      'info',
      product.produceId
    );

    return { product: updated, event, chain, quantityDelta: roundKg(received - product.currentQuantity) };
  });
}

/* -------------------------------------------------------------------------- */
/* Transporter                                                                */
/* -------------------------------------------------------------------------- */

async function dispatchTransport({ produceId, payload, actor }) {
  if (![ROLES.TRANSPORTER, ROLES.ADMIN].includes(actor.role)) {
    throw ApiError.forbidden('Only a transporter can dispatch a shipment');
  }

  return withLock(normalizeProduceId(produceId), async () => {
    const product = await findProduct(produceId);
    if (product.currentStage !== STAGES.COLLECTED) {
      throw ApiError.conflict(
        `Batch ${product.produceId} is at stage ${product.currentStage}. Only collected batches can be dispatched.`,
        'INVALID_STAGE'
      );
    }

    const active = await Transport.findOne({ product: product._id, status: 'IN_TRANSIT' });
    if (active) {
      throw ApiError.conflict('An active shipment already exists for this batch', 'DUPLICATE_TRANSPORT');
    }

    const loaded = assertQuantity(
      payload.quantityLoaded ?? product.currentQuantity,
      product.currentQuantity,
      'Loaded quantity'
    );

    if (!payload.vehicleNumber) throw ApiError.badRequest('Vehicle number is required');
    if (!payload.destination) throw ApiError.badRequest('Destination is required');

    const dispatchAt = payload.dispatchDate ? new Date(payload.dispatchDate) : new Date();
    const source = payload.source || product.currentLocation;
    const currentLocation = payload.currentLocation || source;
    const occurredAt = payload.occurredAt ? new Date(payload.occurredAt) : dispatchAt;
    const pricePerKg = assertPrice(payload.pricePerKg ?? product.pricePerKg ?? 0, 'Price per kg');
    const totalPrice = Math.round(pricePerKg * loaded * 100) / 100;

    const { event, chain } = await createAndAnchorEvent({
      product,
      eventType: EVENT_TYPES.DISPATCHED,
      stage: STAGES.IN_TRANSIT,
      previousQuantity: product.currentQuantity,
      updatedQuantity: loaded,
      pricePerKg,
      location: currentLocation,
      responsibleUser: actor,
      remarks: payload.remarks || '',
      details: {
        vehicleNumber: payload.vehicleNumber,
        driverName: payload.driverName || '',
        source,
        destination: payload.destination,
        quantityLoaded: loaded,
        dispatchAt: dispatchAt.toISOString(),
        transporter: actor.organization || actor.name,
        pricePerKg,
        totalPrice,
      },
      occurredAt,
    });

    const transport = await Transport.create({
      product: product._id,
      produceId: product.produceId,
      transporter: actor._id,
      transporterName: actor.name,
      company: actor.organization || '',
      vehicleNumber: payload.vehicleNumber,
      driverName: payload.driverName || '',
      driverPhone: payload.driverPhone || '',
      source,
      destination: payload.destination,
      quantityLoaded: loaded,
      dispatchAt,
      expectedDeliveryAt: payload.expectedDeliveryDate ? new Date(payload.expectedDeliveryDate) : null,
      currentLocation,
      status: 'IN_TRANSIT',
      remarks: payload.remarks || '',
      dispatchTxHash: chain ? chain.txHash : null,
      dispatchEvent: event._id,
    });

    const updated = await Product.findByIdAndUpdate(
      product._id,
      {
        $set: {
          currentQuantity: loaded,
          currentStage: STAGES.IN_TRANSIT,
          currentLocation,
          currentCustodian: participant(actor, occurredAt),
          lastEventAt: occurredAt,
          pricePerKg,
          totalPrice,
        },
      },
      { new: true }
    );

    await notify(
      product.farmer,
      `${product.name} (${product.produceId}) was dispatched in vehicle ${payload.vehicleNumber} to ${payload.destination}.`,
      'info',
      product.produceId
    );

    return { product: updated, event, chain, transport };
  });
}

async function deliverTransport({ produceId, payload, actor }) {
  if (![ROLES.TRANSPORTER, ROLES.ADMIN].includes(actor.role)) {
    throw ApiError.forbidden('Only a transporter can confirm a delivery');
  }

  return withLock(normalizeProduceId(produceId), async () => {
    const product = await findProduct(produceId);
    const transport =
      (await Transport.findOne({ product: product._id, status: 'IN_TRANSIT' }).sort({ createdAt: -1 })) ||
      (await Transport.findOne({ product: product._id }).sort({ createdAt: -1 }));

    if (!transport) throw ApiError.notFound('No transport record exists for this batch');
    if (
      actor.role !== ROLES.ADMIN &&
      String(transport.transporter) !== String(actor._id)
    ) {
      throw ApiError.forbidden('Only the transporter assigned to this shipment can confirm delivery');
    }
    if (transport.status === 'DELIVERED') {
      throw ApiError.conflict('This shipment has already been marked as delivered', 'ALREADY_DELIVERED');
    }
    if (product.currentStage !== STAGES.IN_TRANSIT) {
      throw ApiError.conflict(
        `Batch ${product.produceId} is at stage ${product.currentStage} and is not in transit`,
        'INVALID_STAGE'
      );
    }

    const delivered = assertQuantity(
      payload.deliveredQuantity ?? product.currentQuantity,
      product.currentQuantity,
      'Delivered quantity'
    );
    const deliveredAt = payload.deliveredAt ? new Date(payload.deliveredAt) : new Date();
    const location = payload.location || transport.destination;
    const pricePerKg = assertPrice(payload.pricePerKg ?? product.pricePerKg ?? 0, 'Price per kg');
    const totalPrice = Math.round(pricePerKg * delivered * 100) / 100;

    const { event, chain } = await createAndAnchorEvent({
      product,
      eventType: EVENT_TYPES.DELIVERED,
      stage: STAGES.IN_TRANSIT,
      previousQuantity: product.currentQuantity,
      updatedQuantity: delivered,
      pricePerKg,
      location,
      responsibleUser: actor,
      remarks: payload.remarks || '',
      details: {
        vehicleNumber: transport.vehicleNumber,
        source: transport.source,
        destination: transport.destination,
        deliveredAt: deliveredAt.toISOString(),
        quantityDelivered: delivered,
        pricePerKg,
        totalPrice,
      },
      occurredAt: deliveredAt,
    });

    const updated = await Product.findByIdAndUpdate(
      product._id,
      {
        $set: {
          currentQuantity: delivered,
          currentLocation: location,
          lastEventAt: deliveredAt,
          pricePerKg,
          totalPrice,
        },
      },
      { new: true }
    );

    transport.status = 'DELIVERED';
    transport.deliveredAt = deliveredAt;
    transport.quantityDelivered = delivered;
    transport.currentLocation = location;
    transport.deliveryTxHash = chain ? chain.txHash : null;
    transport.deliveryEvent = event._id;
    if (payload.remarks) transport.remarks = payload.remarks;
    await transport.save();

    await notify(
      product.farmer,
      `Delivery of ${product.name} (${product.produceId}) was confirmed at ${location}: ${delivered} kg delivered.`,
      'success',
      product.produceId
    );

    return { product: updated, event, chain, transport };
  });
}

/* -------------------------------------------------------------------------- */
/* Warehouse                                                                  */
/* -------------------------------------------------------------------------- */

async function processWarehouse({ produceId, payload, actor }) {
  if (![ROLES.WAREHOUSE, ROLES.ADMIN].includes(actor.role)) {
    throw ApiError.forbidden('Only a warehouse can record storage');
  }

  return withLock(normalizeProduceId(produceId), async () => {
    const product = await findProduct(produceId);
    if (product.currentStage !== STAGES.IN_TRANSIT) {
      throw ApiError.conflict(
        `Batch ${product.produceId} is at stage ${product.currentStage}. Only batches in transit can be stored.`,
        'INVALID_STAGE'
      );
    }

    const transport = await Transport.findOne({ product: product._id }).sort({ createdAt: -1 });
    if (!transport) {
      throw ApiError.conflict('The batch has not been dispatched by a transporter yet', 'NO_TRANSPORT');
    }

    const received = assertQuantity(
      payload.receivedQuantity ?? product.currentQuantity,
      product.currentQuantity,
      'Received quantity'
    );
    const storageDate = payload.storageDate ? new Date(payload.storageDate) : new Date();
    const warehouseName = payload.warehouseName || actor.organization || actor.name;
    const location = payload.location || warehouseName;

    const temperature =
      payload.temperature === '' || payload.temperature === undefined || payload.temperature === null
        ? null
        : Number(payload.temperature);
    const humidity =
      payload.humidity === '' || payload.humidity === undefined || payload.humidity === null
        ? null
        : Number(payload.humidity);

    if (temperature !== null && (!Number.isFinite(temperature) || temperature < -50 || temperature > 60)) {
      throw ApiError.badRequest('Temperature must be between -50 and 60 °C');
    }
    if (humidity !== null && (!Number.isFinite(humidity) || humidity < 0 || humidity > 100)) {
      throw ApiError.badRequest('Humidity must be between 0 and 100 %');
    }

    const qualityStatus = payload.qualityStatus || 'Good';
    const pricePerKg = assertPrice(payload.pricePerKg ?? product.pricePerKg ?? 0, 'Price per kg');
    const totalPrice = Math.round(pricePerKg * received * 100) / 100;

    const { event, chain } = await createAndAnchorEvent({
      product,
      eventType: EVENT_TYPES.STORED,
      stage: STAGES.STORED,
      previousQuantity: product.currentQuantity,
      updatedQuantity: received,
      pricePerKg,
      location,
      responsibleUser: actor,
      remarks: payload.remarks || '',
      details: {
        warehouseName,
        storageDate: storageDate.toISOString(),
        temperature,
        humidity,
        storageConditions: payload.storageConditions || '',
        qualityStatus,
        quantityReceived: received,
        pricePerKg,
        totalPrice,
      },
      occurredAt: storageDate,
    });

    const warehouse = await Warehouse.create({
      product: product._id,
      produceId: product.produceId,
      warehouseUser: actor._id,
      warehouseName,
      location,
      storageDate,
      temperature,
      humidity,
      storageConditions: payload.storageConditions || '',
      qualityStatus,
      quantityReceived: received,
      quantityAvailable: received,
      status: 'IN_STORAGE',
      remarks: payload.remarks || '',
      storageEvent: event._id,
      txHash: chain ? chain.txHash : null,
    });

    const updated = await Product.findByIdAndUpdate(
      product._id,
      {
        $set: {
          currentQuantity: received,
          currentStage: STAGES.STORED,
          currentLocation: `${warehouseName}, ${location}`,
          currentCustodian: participant(actor, storageDate),
          latestQuality: qualityStatus,
          latestQualityAt: storageDate,
          lastEventAt: storageDate,
          pricePerKg,
          totalPrice,
        },
      },
      { new: true }
    );

    await notify(
      product.farmer,
      `${product.name} (${product.produceId}) is stored at ${warehouseName}: ${received} kg.`,
      'info',
      product.produceId
    );

    return { product: updated, event, chain, warehouse };
  });
}

/* -------------------------------------------------------------------------- */
/* Distributor                                                                */
/* -------------------------------------------------------------------------- */

async function processDistribution({ produceId, payload, actor }) {
  if (![ROLES.DISTRIBUTOR, ROLES.ADMIN].includes(actor.role)) {
    throw ApiError.forbidden('Only a distributor can distribute a batch');
  }

  return withLock(normalizeProduceId(produceId), async () => {
    const product = await findProduct(produceId);
    if (product.currentStage !== STAGES.STORED) {
      throw ApiError.conflict(
        `Batch ${product.produceId} is at stage ${product.currentStage}. Only stored batches can be distributed.`,
        'INVALID_STAGE'
      );
    }

    const received = assertQuantity(
      payload.receivedQuantity ?? product.currentQuantity,
      product.currentQuantity,
      'Received quantity'
    );
    const distributed = assertQuantity(
      payload.distributionQuantity ?? received,
      received,
      'Distribution quantity'
    );
    const dispatchDate = payload.dispatchDate ? new Date(payload.dispatchDate) : new Date();
    const destination = payload.destination || '';
    if (!destination) throw ApiError.badRequest('Destination is required');
    const pricePerKg = assertPrice(payload.pricePerKg ?? product.pricePerKg ?? 0, 'Price per kg');
    const totalPrice = Math.round(pricePerKg * distributed * 100) / 100;

    const newOwnerAddress = actor.walletAddress || blockchainService.getRelayerAddress();

    const { event, chain } = await createAndAnchorEvent({
      product,
      eventType: EVENT_TYPES.DISTRIBUTED,
      stage: STAGES.DISTRIBUTED,
      previousQuantity: product.currentQuantity,
      updatedQuantity: distributed,
      pricePerKg,
      location: destination,
      responsibleUser: actor,
      remarks: payload.remarks || '',
      details: {
        receivedQuantity: received,
        distributionQuantity: distributed,
        retainedQuantity: roundKg(received - distributed),
        destination,
        dispatchDate: dispatchDate.toISOString(),
        vehicleNumber: payload.vehicleNumber || '',
        distributorName: payload.distributorName || actor.organization || actor.name,
        newOwnerAddress,
        pricePerKg,
        totalPrice,
      },
      occurredAt: dispatchDate,
      newOwnerAddress,
    });

    const updated = await Product.findByIdAndUpdate(
      product._id,
      {
        $set: {
          currentQuantity: distributed,
          currentStage: STAGES.DISTRIBUTED,
          currentLocation: destination,
          currentOwner: ownerParticipant(actor, dispatchDate),
          currentCustodian: participant(actor, dispatchDate),
          ownershipTransferredAt: dispatchDate,
          lastEventAt: dispatchDate,
          pricePerKg,
          totalPrice,
        },
      },
      { new: true }
    );

    await Warehouse.updateMany(
      { product: product._id, status: 'IN_STORAGE' },
      { $set: { status: 'RELEASED', quantityAvailable: 0 } }
    );

    await notify(
      product.farmer,
      `${product.name} (${product.produceId}) was distributed to ${destination} by ${actor.organization || actor.name}.`,
      'success',
      product.produceId
    );

    return {
      product: updated,
      event,
      chain,
      quantityDelta: roundKg(distributed - product.currentQuantity),
      retainedQuantity: roundKg(received - distributed),
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Retailer                                                                   */
/* -------------------------------------------------------------------------- */

async function processRetail({ produceId, payload, actor }) {
  if (![ROLES.RETAILER, ROLES.ADMIN].includes(actor.role)) {
    throw ApiError.forbidden('Only a retailer can receive a batch');
  }

  return withLock(normalizeProduceId(produceId), async () => {
    const product = await findProduct(produceId);
    if (product.currentStage !== STAGES.DISTRIBUTED) {
      throw ApiError.conflict(
        `Batch ${product.produceId} is at stage ${product.currentStage}. Only distributed batches can be received by a retailer.`,
        'INVALID_STAGE'
      );
    }

    const received = assertQuantity(
      payload.receivedQuantity ?? product.currentQuantity,
      product.currentQuantity,
      'Received quantity'
    );
    const receivedDate = payload.receivedDate ? new Date(payload.receivedDate) : new Date();
    const shopName = payload.shopName || actor.organization || actor.name;
    const location = payload.location || shopName;
    const availableForConsumers = payload.availableForConsumers !== false;
    const pricePerKg = assertPrice(payload.pricePerKg ?? product.pricePerKg ?? 0, 'Price per kg');
    const totalPrice = Math.round(pricePerKg * received * 100) / 100;

    const newOwnerAddress = actor.walletAddress || blockchainService.getRelayerAddress();

    const { event, chain } = await createAndAnchorEvent({
      product,
      eventType: EVENT_TYPES.RETAILED,
      stage: STAGES.RETAILED,
      previousQuantity: product.currentQuantity,
      updatedQuantity: received,
      pricePerKg,
      location: `${shopName}, ${location}`,
      responsibleUser: actor,
      remarks: payload.remarks || '',
      details: {
        shopName,
        location,
        receivedDate: receivedDate.toISOString(),
        availableForConsumers,
        newOwnerAddress,
        pricePerKg,
        totalPrice,
      },
      occurredAt: receivedDate,
      newOwnerAddress,
    });

    const updated = await Product.findByIdAndUpdate(
      product._id,
      {
        $set: {
          currentQuantity: received,
          currentStage: STAGES.RETAILED,
          currentLocation: `${shopName}, ${location}`,
          currentOwner: ownerParticipant(actor, receivedDate),
          currentCustodian: participant(actor, receivedDate),
          ownershipTransferredAt: product.ownershipTransferredAt || receivedDate,
          completed: true,
          availableForConsumers,
          lastEventAt: receivedDate,
          pricePerKg,
          totalPrice,
        },
      },
      { new: true }
    );

    await notify(
      product.farmer,
      `${product.name} (${product.produceId}) reached retailer ${shopName}. Final quantity: ${received} kg.`,
      'success',
      product.produceId
    );

    return { product: updated, event, chain };
  });
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

async function getProductWithHistory(produceId, { includeFailed = false } = {}) {
  const product = await findProduct(produceId);
  const filter = { product: product._id };
  if (!includeFailed) filter.txStatus = { $in: [TX_STATUS.CONFIRMED, TX_STATUS.PENDING] };
  const events = await SupplyChainEvent.find(filter).sort({ sequence: 1 }).lean();
  return { product, events };
}

async function getMyProducts(farmerId) {
  return Product.find({ farmer: farmerId }).sort({ createdAt: -1 });
}

module.exports = {
  createProduct,
  processCollection,
  dispatchTransport,
  deliverTransport,
  processWarehouse,
  processDistribution,
  processRetail,
  findProduct,
  getProductWithHistory,
  getMyProducts,
  participant,
  ownerParticipant,
  notify,
  assertQuantity,
  assertPrice,
  generateUniqueProduceId,
  ROLE_LABELS,
};
