const { config } = require('../config/env');
const { STAGE_META, ROLE_LABELS } = require('./constants');

const PUBLIC_EVENT_DETAIL_KEYS = [
  'quality',
  'collectionCenter',
  'weightDifference',
  'vehicleNumber',
  'driverName',
  'source',
  'destination',
  'quantityLoaded',
  'quantityDelivered',
  'warehouseName',
  'storageConditions',
  'temperature',
  'humidity',
  'qualityStatus',
  'quantityReceived',
  'distributionQuantity',
  'retainedQuantity',
  'distributorName',
  'shopName',
  'availableForConsumers',
  'pricePerKg',
  'totalPrice',
  'orderNumber',
  'purchaseQuantity',
  'purchaseAmount',
  'remainingQuantity',
  'paymentMethod',
];

function pickPublicDetails(details = {}) {
  const output = {};
  for (const key of PUBLIC_EVENT_DETAIL_KEYS) {
    if (details[key] !== undefined && details[key] !== null) output[key] = details[key];
  }
  return output;
}

function publicProduct(product) {
  if (!product) return null;
  return {
    produceId: product.produceId,
    name: product.name,
    category: product.category,
    description: product.description,
    quality: product.quality,
    initialQuantity: product.initialQuantity,
    currentQuantity: product.currentQuantity,
    unit: product.unit,
    pricePerKg: Number(product.pricePerKg || 0),
    totalPrice: Number(product.totalPrice || 0),
    harvestDate: product.harvestDate,
    farmLocation: product.farmLocation,
    farmerName: product.farmerName,
    farmerOrganization: product.farmerOrganization,
    currentStage: product.currentStage,
    stageLabel: STAGE_META[product.currentStage]?.label || product.currentStage,
    currentLocation: product.currentLocation,
    latestQuality: product.latestQuality,
    completed: product.completed,
    availableForConsumers: product.availableForConsumers,
    qrCodeUrl: product.qrCodeUrl,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    currentOwner: product.currentOwner
      ? {
          name: product.currentOwner.organization || product.currentOwner.name,
          role: product.currentOwner.role,
          roleLabel: ROLE_LABELS[product.currentOwner.role] || product.currentOwner.role,
        }
      : null,
    currentCustodian: product.currentCustodian
      ? {
          name: product.currentCustodian.organization || product.currentCustodian.name,
          role: product.currentCustodian.role,
          roleLabel: ROLE_LABELS[product.currentCustodian.role] || product.currentCustodian.role,
        }
      : null,
    blockchain: {
      status: product.blockchain?.status || 'PENDING',
      txHash: product.blockchain?.txHash || null,
      blockNumber: product.blockchain?.blockNumber || null,
      registeredAt: product.blockchain?.registeredAt || null,
      chainEventIndex: product.blockchain?.chainEventIndex ?? null,
    },
  };
}

function publicEvent(event) {
  return {
    sequence: event.sequence,
    eventType: event.eventType,
    stage: event.stage,
    stageLabel: STAGE_META[event.stage]?.label || event.stage,
    previousQuantity: event.previousQuantity,
    updatedQuantity: event.updatedQuantity,
    pricePerKg: Number(event.pricePerKg || 0),
    totalPrice: Number(event.totalPrice || 0),
    quantityDelta:
      Math.round((Number(event.updatedQuantity) - Number(event.previousQuantity)) * 1000) / 1000,
    location: event.location,
    responsibleName: event.responsibleName,
    responsibleRole: event.responsibleRole,
    responsibleRoleLabel: ROLE_LABELS[event.responsibleRole] || event.responsibleRole,
    responsibleOrganization: event.responsibleOrganization,
    occurredAt: event.occurredAt,
    remarks: event.remarks,
    txStatus: event.txStatus,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    chainEventIndex: event.chainEventIndex,
    onChainTimestamp: event.onChainTimestamp,
    details: pickPublicDetails(event.details || {}),
  };
}

function eventSummary(event) {
  if (!event) return null;
  return {
    id: event._id,
    produceId: event.produceId,
    sequence: event.sequence,
    eventType: event.eventType,
    stage: event.stage,
    stageLabel: STAGE_META[event.stage]?.label || event.stage,
    previousQuantity: event.previousQuantity,
    updatedQuantity: event.updatedQuantity,
    pricePerKg: Number(event.pricePerKg || 0),
    totalPrice: Number(event.totalPrice || 0),
    quantityDelta:
      Math.round((Number(event.updatedQuantity) - Number(event.previousQuantity)) * 1000) / 1000,
    location: event.location,
    responsibleName: event.responsibleName,
    responsibleRole: event.responsibleRole,
    responsibleOrganization: event.responsibleOrganization,
    remarks: event.remarks,
    occurredAt: event.occurredAt,
    txStatus: event.txStatus,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    chainEventIndex: event.chainEventIndex,
    errorMessage: event.errorMessage,
    details: event.details || {},
    createdAt: event.createdAt,
  };
}

/** Internal (authenticated) event shape - still removes nothing sensitive. */
function authEvent(event) {
  return {
    ...eventSummary(event),
    product: event.product,
    responsibleUser: event.responsibleUser,
    actorAddress: event.actorAddress,
    recordHash: event.recordHash,
    prevHash: event.prevHash,
    onChainTimestamp: event.onChainTimestamp,
  };
}

/** Confirmation returned to the buyer. Buyer contact details are never included. */
function purchaseOrder(order) {
  if (!order) return null;
  return {
    orderNumber: order.orderNumber,
    produceId: order.produceId,
    productName: order.productName,
    quantityKg: Number(order.quantityKg),
    pricePerKg: Number(order.pricePerKg),
    totalAmount: Number(order.totalAmount),
    paymentMethod: order.paymentMethod,
    status: order.status,
    txHash: order.txHash,
    blockNumber: order.blockNumber,
    chainEventIndex: order.chainEventIndex,
    createdAt: order.createdAt,
  };
}

function trackingUrl(produceId) {
  return `${config.publicBaseUrl}/track/${produceId}`;
}

module.exports = {
  publicProduct,
  publicEvent,
  eventSummary,
  authEvent,
  purchaseOrder,
  trackingUrl,
  pickPublicDetails,
};
