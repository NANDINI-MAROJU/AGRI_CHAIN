const mongoose = require('mongoose');
const { PAYMENT_METHODS } = require('../utils/constants');

/**
 * Consumer orders are kept off-chain: the public tracking page never exposes
 * buyer names, phone numbers, emails or delivery addresses. The related
 * PURCHASED event is anchored on chain and carries the sale quantity and price
 * so the amount can be independently recomputed and verified.
 */
const purchaseOrderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    produceId: { type: String, required: true, uppercase: true, index: true },
    productName: { type: String, default: '' },
    quantityKg: { type: Number, required: true, min: [0.001, 'Purchase quantity must be greater than zero'] },
    pricePerKg: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: 'COD' },
    status: {
      type: String,
      enum: ['PENDING', 'CONFIRMED', 'FAILED'],
      default: 'PENDING',
      index: true,
    },
    buyer: {
      name: { type: String, required: true, trim: true, maxlength: 120 },
      phone: { type: String, default: '', trim: true, maxlength: 30 },
      email: { type: String, default: '', trim: true, lowercase: true, maxlength: 180 },
      deliveryAddress: { type: String, default: '', trim: true, maxlength: 300 },
    },
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'SupplyChainEvent', default: null },
    txHash: { type: String, default: null, index: true },
    blockNumber: { type: Number, default: null },
    chainEventIndex: { type: Number, default: null },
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

purchaseOrderSchema.index({ produceId: 1, createdAt: -1 });

module.exports = mongoose.model('PurchaseOrder', purchaseOrderSchema);
