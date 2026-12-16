import { check } from '../../utils/http.js';
import mongoose from 'mongoose';
import Payment from './payment.model.js';
import Order from '../order/order.model.js';
import Batch from '../batch/batch.model.js';
const { SSLCOMMERZ_STORE_ID: store_id, SSLCOMMERZ_STORE_PASSWD: store_passwd } = process.env;
const local =
  !store_id && !store_passwd && ['development', 'test', undefined].includes(process.env.NODE_ENV);
const sandbox = 'https://sandbox.sslcommerz.com';
const server =
  (process.env.SERVER_URL || 'http://localhost:' + (process.env.PORT || 5000)) + '/api/payments';
const client = (process.env.CLIENT_URL || 'http://localhost:3000') + '/payment/';
async function request(url, options) {
  try {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
    if (response.ok) return await response.json();
  } catch {}
  check(false, 'Payment gateway unavailable', 502);
}
export async function gateway(order) {
  if (local) return server + '/mock-success?tranId=' + order.tranId;
  check(store_id && store_passwd, 'Payment gateway not configured', 503);
  const body = new URLSearchParams({
    store_id,
    store_passwd,
    tran_id: order.tranId,
    total_amount: order.totalAmount,
    currency: 'BDT',
    success_url: server + '/success',
    fail_url: server + '/fail',
    cancel_url: server + '/cancel',
    cus_name: order.buyerName,
    cus_email: order.buyerEmail,
    cus_phone: order.buyerPhone,
    cus_add1: order.deliveryAddress,
    cus_city: order.deliveryDistrict,
    cus_country: 'Bangladesh',
    shipping_method: 'NO',
    product_name: order.cropName,
    product_category: 'Agriculture',
    product_profile: 'general',
  });
  const result = await request(sandbox + '/gwprocess/v4/api.php', { method: 'POST', body });
  check(result.GatewayPageURL, 'Payment initialization failed', 502);
  return result.GatewayPageURL;
}
async function lookup(tranId) {
  check(typeof tranId === 'string' && tranId, 'Transaction ID required');
  const order = await Order.findOne({ tranId });
  check(order, 'Order not found', 404);
  return order;
}
async function record(order, status, proof = {}) {
  const { tranId, batchId, buyerEmail, operatorEmail, cropName } = order;
  await Payment.updateOne(
    { tranId },
    {
      $set: {
        orderId: order._id,
        batchId,
        tranId,
        amount: order.totalAmount,
        buyerEmail,
        operatorEmail,
        cropName,
        status,
        valId: proof.val_id,
        cardType: proof.card_type,
      },
    },
    { upsert: true, runValidators: true },
  );
}
function finish(tranId, proof) {
  return mongoose.connection.transaction(async () => {
    const order = await lookup(tranId);
    if (order.paymentStatus === 'unpaid') {
      const updated = await Batch.findOneAndUpdate(
        { _id: order.batchId, status: 'open', availableKg: { $gte: order.quantityKg } },
        { $inc: { availableKg: -order.quantityKg } },
        { new: true },
      );
      order.status = updated ? 'confirmed' : 'cancelled';
      order.paymentStatus = updated ? 'paid' : 'refund_pending';
      await order.save();
      await record(order, 'VALID', proof);
    }
    return {
      redirect:
        client +
        'success?tranId=' +
        tranId +
        (order.paymentStatus === 'refund_pending' ? '&oversold=true' : ''),
    };
  });
}
export async function success({ tran_id, val_id }) {
  check(
    store_id && store_passwd && typeof val_id === 'string' && val_id,
    'Validation ID and gateway credentials required',
  );
  const order = await lookup(tran_id);
  const params = new URLSearchParams({ store_id, store_passwd, val_id, format: 'json' });
  const proof = await request(sandbox + '/validator/api/validationserverAPI.php?' + params);
  check(
    ['VALID', 'VALIDATED'].includes(proof.status) &&
      proof.tran_id === tran_id &&
      proof.val_id === val_id &&
      Number(proof.amount) === order.totalAmount &&
      proof.currency === 'BDT',
    'Payment validation failed',
  );
  return finish(tran_id, proof);
}
export function mock(tranId) {
  check(local, 'Mock gateway disabled', 403);
  return finish(tranId, { val_id: 'mock-' + tranId, card_type: 'Mock' });
}
function unsuccessful(tranId, path) {
  return mongoose.connection.transaction(async () => {
    const order = await lookup(tranId);
    if (order.paymentStatus === 'unpaid' && order.status === 'pending') {
      order.status = path === 'cancel' ? 'cancelled' : 'failed';
      await order.save();
      await record(order, path === 'cancel' ? 'CANCELLED' : 'FAILED');
    }
    return { redirect: client + path + '?tranId=' + tranId };
  });
}
export const fail = (id) => unsuccessful(id, 'fail');
export const cancel = (id) => unsuccessful(id, 'cancel');
export async function mine(buyerEmail) {
  return { payments: await Payment.find({ buyerEmail }).sort({ createdAt: -1 }) };
}
