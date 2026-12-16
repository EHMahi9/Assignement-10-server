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
  try {
    return { order, tranId: order.tranId, gatewayUrl: await gateway(order) };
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
