import { check, pick } from '../../utils/http.js';
import { randomUUID } from 'node:crypto';
import Order from './order.model.js';
import Batch from '../batch/batch.model.js';
import { gateway } from '../payment/payment.service.js';
import { isValidObjectId } from '../../utils/queryHelpers.js';
export async function create(user, body) {
  const { batchId, buyerPhone, deliveryDistrict, deliveryAddress } = body;
  check(isValidObjectId(batchId), 'Invalid batch ID');
  const batch = await Batch.findById(batchId);
  check(batch, 'Batch not found', 404);
  check(batch.status === 'open' && batch.harvestDate > new Date(), 'Batch closed for orders');
  const quantityKg = Number(body.quantityKg);
  check(
    ['string', 'number'].includes(typeof body.quantityKg) &&
      Number.isSafeInteger(quantityKg) &&
      quantityKg >= batch.minOrderKg &&
      quantityKg <= batch.availableKg,
    'Invalid quantity',
  );
  check(
    [buyerPhone, deliveryDistrict, deliveryAddress].every(
      (v) => typeof v === 'string' && v.trim(),
    ) &&
      /^\+?[\d -]{7,20}$/.test(buyerPhone.trim()) &&
      buyerPhone.replace(/\D/g, '').length >= 7,
    'Invalid phone or delivery details',
  );
  const order = await Order.create({
    ...pick(batch.toObject(), [
      'cropName',
      'image',
      'harvestDate',
      'operatorEmail',
      'farmName',
      'pricePerKg',
      'deliveryCharge',
    ]),
    batchId,
    batchTitle: batch.title,
    buyerName: user.name,
    buyerEmail: user.email,
    buyerPhone,
    deliveryDistrict,
    deliveryAddress,
    quantityKg,
    totalAmount: Number((quantityKg * batch.pricePerKg + batch.deliveryCharge).toFixed(2)),
    tranId: randomUUID().replaceAll('-', '').slice(0, 30),
  });
  const paymentMethod =
    body.paymentMethod === 'stripe' || body.paymentMethod === 'sslcommerz'
      ? body.paymentMethod
      : undefined;
  try {
    return { order, tranId: order.tranId, gatewayUrl: await gateway(order, paymentMethod) };
  } catch (error) {
    await Order.updateOne({ _id: order._id, status: 'pending' }, { $set: { status: 'failed' } });
    throw error;
  }
}
export async function mine(buyerEmail, { status }) {
  const filter = { buyerEmail };
  if (status) filter.status = String(status);
  return { orders: await Order.find(filter).sort({ createdAt: -1 }) };
}
export async function details(buyerEmail, tranId) {
  const order = await Order.findOne({ buyerEmail, tranId });
  check(order, 'Order not found', 404);
  return { order };
}
export async function addReview(buyerEmail, id, body = {}) {
  check(isValidObjectId(id), 'Invalid order ID');
  const order = await Order.findOne({ _id: id, buyerEmail });
  check(order, 'Order not found', 404);
  check(order.status === 'delivered', 'Only delivered orders can be reviewed');
  check(!order.rating, 'You already reviewed this order');
  const rating = Number(body.rating);
  const review = typeof body.review === 'string' ? body.review.trim() : '';
  check(Number.isSafeInteger(rating) && rating >= 1 && rating <= 5, 'Rating must be 1 to 5');
  check(review.length >= 3 && review.length <= 500, 'Review must be 3 to 500 characters');

  order.rating = rating;
  order.review = review;
  order.reviewedAt = new Date();
  await order.save();

  const [stats] = await Order.aggregate([
    { $match: { batchId: order.batchId, rating: { $gte: 1 } } },
    { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  await Batch.findByIdAndUpdate(order.batchId, {
    $set: {
      averageRating: stats ? Number(stats.avg.toFixed(1)) : rating,
      reviewCount: stats ? stats.count : 1,
    },
  });
  return { order };
}
