import { check, pick } from '../../utils/http.js';
import mongoose from 'mongoose';
import Batch from './batch.model.js';
import Crop from '../crop/crop.model.js';
import Order from '../order/order.model.js';
import { escapeRegex, parsePagination, isValidObjectId } from '../../utils/queryHelpers.js';
const fields = [
  'title',
  'description',
  'image',
  'district',
  'harvestDate',
  'totalKg',
  'pricePerKg',
  'minOrderKg',
  'deliveryCharge',
];
const sold = ['confirmed', 'dispatched', 'delivered'];
export async function list(query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  for (const key of ['category', 'district', 'status'])
    if (query[key]) filter[key] = String(query[key]);
  if (query.availableOnly === 'true') {
    filter.availableKg = { $gt: 0 };
    filter.harvestDate = { $gt: new Date() };
  }
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = ['title', 'cropName', 'farmName', 'district'].map((key) => ({ [key]: regex }));
  }
  const sorts = {
    'price-asc': { pricePerKg: 1 },
    'price-desc': { pricePerKg: -1 },
    'harvest-asc': { harvestDate: 1 },
    newest: { createdAt: -1 },
  };
  const sort = Object.hasOwn(sorts, query.sort) ? sorts[query.sort] : sorts.newest;
  const [batches, total] = await Promise.all([
    Batch.find(filter)
      .sort({ ...sort, _id: -1 })
      .skip(skip)
      .limit(limit),
    Batch.countDocuments(filter),
  ]);
  return { batches, total, page, totalPages: Math.ceil(total / limit) };
}
export async function mine(operatorEmail) {
  const batches = await Batch.find({ operatorEmail }).sort({ createdAt: -1 }).lean();
  return { batches: batches.map((b) => ({ ...b, soldKg: b.totalKg - b.availableKg })) };
}
export async function details(id) {
  const batch = await Batch.findById(id);
  check(batch, 'Batch not found', 404);
  const reviews = await Order.find({ batchId: id, rating: { $gte: 1 } })
    .select('buyerName rating review reviewedAt -_id')
    .sort({ reviewedAt: -1 })
    .limit(10)
    .lean();
  return { batch, reviews };
}
async function owned(email, id) {
  const { batch } = await details(id);
  check(batch.operatorEmail === email, 'Only the batch owner can do this', 403);
  return batch;
}
async function prepare(body, batch) {
  const data = pick(body, fields);
  if (!batch || body.cropId !== undefined) {
    check(isValidObjectId(body.cropId), 'Invalid crop');
    const crop = await Crop.findOne({ _id: body.cropId, isActive: true });
    check(crop, 'Active crop required');
    Object.assign(data, { cropId: crop._id, cropName: crop.name, category: crop.category });
    if (!data.image) data.image = crop.image;
  }
  if (!batch || 'harvestDate' in data)
    check(new Date(data.harvestDate) > new Date(), 'Harvest date must be in the future');
  for (const k of ['totalKg', 'pricePerKg', 'minOrderKg', 'deliveryCharge']) {
    if (batch && !(k in data)) continue;
    const val = Number(data[k]);
    const validInt = !['totalKg', 'minOrderKg'].includes(k) || Number.isSafeInteger(val);
    check(
      ['number', 'string'].includes(typeof data[k]) &&
        String(data[k]).trim() &&
        Number.isFinite(val) &&
        validInt &&
        (k === 'deliveryCharge' ? val >= 0 : val > 0),
      'Invalid ' + k,
    );
    data[k] = val;
  }
  check(
    (data.minOrderKg ?? batch?.minOrderKg) <= (data.totalKg ?? batch?.totalKg),
    'Minimum exceeds total',
  );
  return data;
}
export async function create(user, body) {
  const data = await prepare(body);
  return {
    batch: await Batch.create({
      ...data,
      availableKg: data.totalKg,
      status: 'open',
      operatorName: user.name,
      operatorEmail: user.email,
      farmName: user.farmName,
    }),
  };
}
export async function edit(email, id, body) {
  const batch = await owned(email, id);
  check(batch.status === 'open', 'Only open batches can be edited');
  const data = await prepare(body, batch);
  const soldKg = batch.totalKg - batch.availableKg;
  if ('totalKg' in data) {
    check(data.totalKg >= soldKg, 'Total cannot be lower than sold kg');
    data.availableKg = data.totalKg - soldKg;
  }
  const updated = await Batch.findOneAndUpdate(
    { _id: id, status: 'open', totalKg: batch.totalKg, availableKg: batch.availableKg },
    { $set: data },
    { new: true, runValidators: true },
  );
  check(updated, 'Batch changed. Please retry.', 409);
  return { batch: updated };
}
export function remove(email, id) {
  return mongoose.connection.transaction(async () => {
    await owned(email, id);
    check(
      !(await Order.exists({ batchId: id, status: { $in: sold } })),
      'Batch has confirmed orders',
    );
    await Batch.findByIdAndDelete(id);
    return { message: 'Batch deleted' };
  });
}
export function changeStatus(email, id, status) {
  return mongoose.connection.transaction(async () => {
    const batch = await owned(email, id);
    const open = batch.status === 'open';
    check(
      open
        ? ['dispatched', 'cancelled'].includes(status)
        : batch.status === 'dispatched' && status === 'delivered',
      'Invalid status transition',
    );
    batch.status = status;
    await batch.save();
    const changes = { status };
    if (status === 'cancelled') changes.paymentStatus = 'refund_pending';
    await Order.updateMany(
      { batchId: id, status: open ? 'confirmed' : 'dispatched' },
      { $set: changes },
    );
    return { batch };
  });
}
export async function orders(email, id) {
  const batch = await owned(email, id);
  const orders = await Order.find({ batchId: id }).sort({ createdAt: -1 });
  const paid = orders.filter((o) => sold.includes(o.status));
  return {
    orders,
    summary: {
      totalOrders: orders.length,
      totalKgSold: paid.reduce((sum, o) => sum + o.quantityKg, 0),
      availableKg: batch.availableKg,
      revenue: paid.reduce((sum, o) => sum + o.totalAmount, 0),
    },
  };
}
