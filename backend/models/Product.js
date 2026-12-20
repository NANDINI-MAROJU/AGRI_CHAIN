const mongoose = require('mongoose');
const { CATEGORIES, STAGES } = require('../utils/constants');

const participantSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    name: { type: String, default: '' },
    role: { type: String, default: '' },
    organization: { type: String, default: '' },
    walletAddress: { type: String, default: null },
    since: { type: Date, default: null },
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    produceId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Produce name is required'],
      trim: true,
      minlength: [2, 'Produce name is too short'],
      maxlength: [120, 'Produce name is too long'],
    },
    category: {
      type: String,
      enum: { values: CATEGORIES, message: 'Invalid category' },
      required: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    quality: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    initialQuantity: {
      type: Number,
      required: true,
      min: [0.001, 'Initial quantity must be greater than zero'],
      max: [10000000, 'Quantity is too large'],
      validate: {
        validator: Number.isFinite,
        message: 'Quantity must be a number',
      },
    },
    currentQuantity: {
      type: Number,
      required: true,
      min: [0, 'Quantity cannot be negative'],
    },
    unit: { type: String, default: 'kg', enum: ['kg'] },
    pricePerKg: {
      type: Number,
      min: [0, 'Price cannot be negative'],
      max: [100000000, 'Price is too large'],
      default: 0,
    },
    totalPrice: {
      type: Number,
      min: [0, 'Total price cannot be negative'],
      default: 0,
    },
    harvestDate: { type: Date, required: true },
    farmLocation: {
      type: String,
      required: [true, 'Farm location is required'],
      trim: true,
      maxlength: 200,
    },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    farmerName: { type: String, required: true },
    farmerOrganization: { type: String, default: '' },
    currentStage: {
      type: String,
      enum: Object.values(STAGES),
      default: STAGES.REGISTERED,
      index: true,
    },
    currentLocation: { type: String, default: '', trim: true },
    latestQuality: { type: String, default: '', trim: true },
    latestQualityAt: { type: Date, default: null },
    currentCustodian: { type: participantSchema, default: () => ({}) },
    currentOwner: { type: participantSchema, default: () => ({}) },
    ownershipTransferredAt: { type: Date, default: null },
    qrCodeUrl: { type: String, default: '' },
    completed: { type: Boolean, default: false, index: true },
    availableForConsumers: { type: Boolean, default: false },
    lastEventAt: { type: Date, default: null },
    blockchain: {
      status: {
        type: String,
        enum: ['PENDING', 'CONFIRMED', 'FAILED'],
        default: 'PENDING',
      },
      txHash: { type: String, default: null },
      blockNumber: { type: Number, default: null },
      recordHash: { type: String, default: null },
      registeredAt: { type: Date, default: null },
      chainEventIndex: { type: Number, default: 0 },
      error: { type: String, default: null },
    },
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

productSchema.index({ name: 'text', produceId: 'text', farmLocation: 'text' });
productSchema.index({ farmer: 1, createdAt: -1 });
productSchema.index({ currentStage: 1, createdAt: -1 });

productSchema.virtual('quantityLost').get(function quantityLost() {
  return Math.max(0, Math.round((this.initialQuantity - this.currentQuantity) * 1000) / 1000);
});

module.exports = mongoose.model('Product', productSchema);
