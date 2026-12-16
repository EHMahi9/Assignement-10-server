import mongoose from 'mongoose';
const str = { type: String, required: true, trim: true };
const num = { type: Number, required: true, min: 0.000001, validate: Number.isFinite };
const date = { type: Date, required: true };
const ref = (model) => ({ type: mongoose.Schema.Types.ObjectId, ref: model, required: true });
const schema = new mongoose.Schema(
  {
    cropId: ref('Crop'),
    cropName: str,
    category: str,
    title: str,
    description: str,
    image: str,
    district: str,
    harvestDate: date,
    totalKg: num,
    availableKg: { ...num, min: 0 },
    pricePerKg: num,
    minOrderKg: num,
    deliveryCharge: { ...num, min: 0 },
    status: {
      type: String,
      enum: ['open', 'dispatched', 'delivered', 'cancelled'],
      default: 'open',
    },
    operatorName: str,
    operatorEmail: str,
    farmName: str,
    averageRating: { type: Number, default: 0 },
    reviewCount: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
export default mongoose.model('Batch', schema, 'batches');
