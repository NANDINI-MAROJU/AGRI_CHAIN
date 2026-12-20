const { ethers } = require('ethers');

const ROLES = Object.freeze({
  ADMIN: 'admin',
  FARMER: 'farmer',
  COLLECTION: 'collection',
  TRANSPORTER: 'transporter',
  WAREHOUSE: 'warehouse',
  DISTRIBUTOR: 'distributor',
  RETAILER: 'retailer',
});

const ALL_ROLES = Object.values(ROLES);
const SELF_REGISTER_ROLES = [
  ROLES.FARMER,
  ROLES.COLLECTION,
  ROLES.TRANSPORTER,
  ROLES.WAREHOUSE,
  ROLES.DISTRIBUTOR,
  ROLES.RETAILER,
];

const STAGES = Object.freeze({
  REGISTERED: 'REGISTERED',
  COLLECTED: 'COLLECTED',
  IN_TRANSIT: 'IN_TRANSIT',
  STORED: 'STORED',
  DISTRIBUTED: 'DISTRIBUTED',
  RETAILED: 'RETAILED',
});

const STAGE_SEQUENCE = [
  STAGES.REGISTERED,
  STAGES.COLLECTED,
  STAGES.IN_TRANSIT,
  STAGES.STORED,
  STAGES.DISTRIBUTED,
  STAGES.RETAILED,
];

const STAGE_META = {
  REGISTERED: { label: 'Registered', role: 'Farmer', icon: 'bi-flower1', color: 'green' },
  COLLECTED: { label: 'Collected', role: 'Collection Center', icon: 'bi-box-seam', color: 'teal' },
  IN_TRANSIT: { label: 'In Transit', role: 'Transporter', icon: 'bi-truck', color: 'amber' },
  STORED: { label: 'Stored', role: 'Warehouse', icon: 'bi-building', color: 'blue' },
  DISTRIBUTED: { label: 'Distributed', role: 'Distributor', icon: 'bi-diagram-3', color: 'purple' },
  RETAILED: { label: 'Retailed', role: 'Retailer', icon: 'bi-shop', color: 'green' },
};

const EVENT_TYPES = Object.freeze({
  REGISTERED: 'REGISTERED',
  COLLECTED: 'COLLECTED',
  DISPATCHED: 'DISPATCHED',
  DELIVERED: 'DELIVERED',
  STORED: 'STORED',
  DISTRIBUTED: 'DISTRIBUTED',
  RETAILED: 'RETAILED',
  PURCHASED: 'PURCHASED',
});

const EVENT_LABELS = {
  REGISTERED: 'Produce registered',
  COLLECTED: 'Collected at collection center',
  DISPATCHED: 'Dispatched for transport',
  DELIVERED: 'Delivery confirmed',
  STORED: 'Stored in warehouse',
  DISTRIBUTED: 'Distributed to retailer',
  RETAILED: 'Received by retailer',
  PURCHASED: 'Purchased by consumer',
};

const PAYMENT_METHODS = Object.freeze(['COD', 'UPI', 'CARD']);

const TX_STATUS = Object.freeze({
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  FAILED: 'FAILED',
});

const CATEGORIES = [
  'Grains',
  'Vegetables',
  'Fruits',
  'Pulses',
  'Spices',
  'Oilseeds',
  'Dairy',
  'Other',
];

const ZERO_HASH = '0x' + '0'.repeat(64);

const ROLE_LABELS = {
  admin: 'Administrator',
  farmer: 'Farmer',
  collection: 'Collection Center',
  transporter: 'Transporter',
  warehouse: 'Warehouse',
  distributor: 'Distributor',
  retailer: 'Retailer',
  consumer: 'Consumer',
};

const DASHBOARD_PAGE = {
  admin: '/admin',
  farmer: '/farmer',
  collection: '/collection',
  transporter: '/transporter',
  warehouse: '/warehouse',
  distributor: '/distributor',
  retailer: '/retailer',
};

/** Converts a kg value to an integer number of grams (no floating point on-chain). */
function kgToGrams(value) {
  return Math.round(Number(value) * 1000);
}

function gramsToKg(value) {
  return Number(value) / 1000;
}

function toPaise(value) {
  return Math.round(Number(value || 0) * 100);
}

function fromPaise(value) {
  return Number(value || 0) / 100;
}

/**
 * Builds the canonical, deterministic payload that is hashed and stored on
 * chain. Both event creation and verification use this exact function.
 */
function buildRecordPayload({
  produceId,
  sequence,
  stage,
  eventType,
  previousQuantity,
  updatedQuantity,
  location,
  actorAddress,
  responsibleUserId,
  occurredAt,
  remarks,
  prevHash,
  pricePerKg,
}) {
  return [
    String(produceId),
    Number(sequence),
    String(stage),
    String(eventType),
    kgToGrams(previousQuantity ?? 0),
    kgToGrams(updatedQuantity ?? 0),
    String(location || ''),
    String(actorAddress || '').toLowerCase(),
    String(responsibleUserId || ''),
    new Date(occurredAt).toISOString(),
    String(remarks || ''),
    String(prevHash || ZERO_HASH).toLowerCase(),
    toPaise(pricePerKg ?? 0),
  ];
}

function computeRecordHash(payload) {
  return ethers.keccak256(ethers.toUtf8Bytes(JSON.stringify(payload)));
}

function shortHash(hash, size = 10) {
  if (!hash) return '';
  return `${hash.slice(0, size + 2)}…${hash.slice(-6)}`;
}

module.exports = {
  ROLES,
  ALL_ROLES,
  SELF_REGISTER_ROLES,
  STAGES,
  STAGE_SEQUENCE,
  STAGE_META,
  EVENT_TYPES,
  EVENT_LABELS,
  PAYMENT_METHODS,
  TX_STATUS,
  CATEGORIES,
  ZERO_HASH,
  ROLE_LABELS,
  DASHBOARD_PAGE,
  kgToGrams,
  gramsToKg,
  toPaise,
  fromPaise,
  buildRecordPayload,
  computeRecordHash,
  shortHash,
};
