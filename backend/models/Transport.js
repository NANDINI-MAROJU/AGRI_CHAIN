const mongoose = require('mongoose');

const transportSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    produceId: { type: String, required: true, uppercase: true, index: true },
    transporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    transporterName: { type: String, default: '' },
    company: { type: String, default: '' },
    vehicleNumber: {
      type: String,
      required: [true, 'Vehicle number is required'],
      uppercase: true,
      trim: true,
      maxlength: 30,
    },
    driverName: { type: String, trim: true, maxlength: 80, default: '' },
    driverPhone: { type: String, trim: true, maxlength: 20, default: '' },
    source: { type: String, required: true, trim: true, maxlength: 200 },
    destination: { type: String, required: true, trim: true, maxlength: 200 },
    quantityLoaded: { type: Number, required: true, min: 0 },
    quantityDelivered: { type: Number, default: null, min: 0 },
    dispatchAt: { type: Date, required: true },
    expectedDeliveryAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    currentLocation: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['IN_TRANSIT', 'DELIVERED'],
      default: 'IN_TRANSIT',
      index: true,
    },
    remarks: { type: String, default: '', maxlength: 1000 },
    dispatchTxHash: { type: String, default: null },
    deliveryTxHash: { type: String, default: null },
    dispatchEvent: { type: mongoose.Schema.Types.ObjectId, ref: 'SupplyChainEvent' },
    deliveryEvent: { type: mongoose.Schema.Types.ObjectId, ref: 'SupplyChainEvent' },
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

transportSchema.index({ produceId: 1, createdAt: -1 });

module.exports = mongoose.model('Transport', transportSchema);
