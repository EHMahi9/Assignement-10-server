import mongoose from 'mongoose';
const str = { type: String, required: true, trim: true };
const num = { type: Number, required: true, min: 0.000001, validate: Number.isFinite };
const date = { type: Date, required: true };
const ref = (model) => ({ type: mongoose.Schema.Types.ObjectId, ref: model, required: true });
const schema = new mongoose.Schema(
  {
    batchId: ref('Batch'),
    batchTitle: str,
    cropName: str,
    image: str,
    harvestDate: date,
    operatorEmail: str,
    farmName: str,
    buyerName: str,
    buyerEmail: str,
    buyerPhone: str,
    deliveryAddress: str,
    deliveryDistrict: str,
    quantityKg: { ...num, validate: Number.isSafeInteger },
    pricePerKg: num,
    deliveryCharge: { ...num, min: 0 },
    totalAmount: num,
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'dispatched', 'delivered', 'failed', 'cancelled'],
      default: 'pending',
    },
    paymentStatus: { type: String, enum: ['unpaid', 'paid', 'refund_pending'], default: 'unpaid' },
    tranId: { ...str, unique: true },
    rating: { type: Number, min: 1, max: 5 },
    review: { type: String, trim: true, maxlength: 500 },
    reviewedAt: { type: Date },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
export default mongoose.model('Order', schema, 'orders');
