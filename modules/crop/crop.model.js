import mongoose from 'mongoose';
const str = { type: String, required: true, trim: true };
const num = { type: Number, required: true, min: 0.000001, validate: Number.isFinite };

const schema = new mongoose.Schema(
  {
    name: { ...str, unique: true },
    category: {
      ...str,
      enum: ['Fruit', 'Vegetable', 'Rice & Grain', 'Fish', 'Honey & Dairy', 'Spice'],
    },
    image: str,
    season: str,
    description: str,
    isActive: { type: Boolean, default: true, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
export default mongoose.model('Crop', schema, 'crops');
