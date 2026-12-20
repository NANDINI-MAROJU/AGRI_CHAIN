const mongoose = require('mongoose');

const warehouseSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    produceId: { type: String, required: true, uppercase: true, index: true },
    warehouseUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    warehouseName: { type: String, required: true, trim: true, maxlength: 120 },
    location: { type: String, required: true, trim: true, maxlength: 200 },
    storageDate: { type: Date, required: true },
    temperature: { type: Number, min: -50, max: 60, default: null },
    humidity: { type: Number, min: 0, max: 100, default: null },
    storageConditions: { type: String, trim: true, maxlength: 300, default: '' },
    qualityStatus: {
      type: String,
      enum: ['Excellent', 'Good', 'Fair', 'Damaged'],
      default: 'Good',
    },
    quantityReceived: { type: Number, required: true, min: 0 },
    quantityAvailable: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['IN_STORAGE', 'RELEASED'],
      default: 'IN_STORAGE',
      index: true,
    },
    remarks: { type: String, default: '', maxlength: 1000 },
    storageEvent: { type: mongoose.Schema.Types.ObjectId, ref: 'SupplyChainEvent' },
    txHash: { type: String, default: null },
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

warehouseSchema.index({ produceId: 1, createdAt: -1 });

module.exports = mongoose.model('Warehouse', warehouseSchema);
