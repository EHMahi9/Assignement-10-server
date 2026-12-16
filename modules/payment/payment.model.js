import mongoose from 'mongoose';
const str = { type: String, required: true, trim: true };
const num = { type: Number, required: true, min: 0.000001, validate: Number.isFinite };

const ref = (model) => ({ type: mongoose.Schema.Types.ObjectId, ref: model, required: true });
const schema = new mongoose.Schema(
  {
    orderId: ref('Order'),
    batchId: ref('Batch'),
    tranId: { ...str, unique: true },
    valId: String,
    amount: num,
    currency: { type: String, enum: ['BDT'], default: 'BDT' },
    status: { ...str, enum: ['VALID', 'FAILED', 'CANCELLED'] },
    cardType: String,
    buyerEmail: str,
    operatorEmail: str,
    cropName: str,
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
export default mongoose.model('Payment', schema, 'payments');
