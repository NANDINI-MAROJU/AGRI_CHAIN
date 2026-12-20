const mongoose = require('mongoose');
const { EVENT_TYPES, STAGES, TX_STATUS } = require('../utils/constants');

const supplyChainEventSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    produceId: { type: String, required: true, uppercase: true, index: true },
    sequence: { type: Number, required: true, min: 0 },
    eventType: {
      type: String,
      enum: Object.values(EVENT_TYPES),
      required: true,
    },
    stage: {
      type: String,
      enum: Object.values(STAGES),
      required: true,
    },
    previousQuantity: { type: Number, required: true, min: 0 },
    updatedQuantity: { type: Number, required: true, min: 0 },
    pricePerKg: { type: Number, min: 0, default: 0 },
    totalPrice: { type: Number, min: 0, default: 0 },
    location: { type: String, required: true, trim: true, maxlength: 250 },
    responsibleUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    responsibleName: { type: String, default: '' },
    responsibleRole: { type: String, default: '' },
    responsibleOrganization: { type: String, default: '' },
    actorAddress: { type: String, lowercase: true, default: null },
    remarks: { type: String, trim: true, maxlength: 1000, default: '' },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    occurredAt: { type: Date, required: true },
    recordHash: { type: String, required: true },
    prevHash: { type: String, required: true },
    txStatus: {
      type: String,
      enum: Object.values(TX_STATUS),
      default: TX_STATUS.PENDING,
      index: true,
    },
    txHash: { type: String, default: null, index: true },
    blockNumber: { type: Number, default: null },
    chainEventIndex: { type: Number, default: null },
    onChainTimestamp: { type: Date, default: null },
    errorMessage: { type: String, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

supplyChainEventSchema.index({ produceId: 1, sequence: 1 }, { unique: true });
supplyChainEventSchema.index({ produceId: 1, txStatus: 1, sequence: 1 });
supplyChainEventSchema.index({ createdAt: -1 });

supplyChainEventSchema.virtual('quantityDelta').get(function quantityDelta() {
  return Math.round((this.updatedQuantity - this.previousQuantity) * 1000) / 1000;
});

/**
 * Supply-chain events are append-only. Only blockchain bookkeeping fields may
 * change after the event has been created; business data is immutable.
 */
supplyChainEventSchema.pre('save', function preventMutation(next) {
  if (this.isNew) return next();
  const mutable = new Set([
    'txStatus',
    'txHash',
    'blockNumber',
    'chainEventIndex',
    'onChainTimestamp',
    'errorMessage',
    'updatedAt',
  ]);
  const illegal = this.modifiedPaths().filter((path) => !mutable.has(path));
  if (illegal.length) {
    return next(
      new Error(`Supply-chain events are immutable. Blocked modifications: ${illegal.join(', ')}`)
    );
  }
  return next();
});

module.exports = mongoose.model('SupplyChainEvent', supplyChainEventSchema);
