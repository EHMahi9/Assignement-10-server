import { check } from '../../utils/http.js';
import mongoose from 'mongoose';
import Payment from './payment.model.js';
import Order from '../order/order.model.js';
import Batch from '../batch/batch.model.js';

const getBase = () =>
  process.env.SSLCOMMERZ_IS_LIVE === 'true'
    ? 'https://securepay.sslcommerz.com'
    : 'https://sandbox.sslcommerz.com';

const serverBase = () =>
  (process.env.SERVER_URL || 'http://localhost:' + (process.env.PORT || 5000)) + '/api/payments';

const clientBase = () => (process.env.CLIENT_URL || 'http://localhost:3000') + '/payment/';

function getCredentials() {
  const store_id = process.env.SSLCOMMERZ_STORE_ID;
  const store_passwd = process.env.SSLCOMMERZ_STORE_PASSWD;
  check(
    store_id && store_passwd,
    'SSLCommerz credentials (SSLCOMMERZ_STORE_ID / SSLCOMMERZ_STORE_PASSWD) are required.',
    503,
  );
  return { store_id, store_passwd };
}

async function request(url, options) {
  try {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
    if (response.ok) return await response.json();
  } catch {}
  check(false, 'Payment gateway unavailable', 502);
}

export async function gateway(order) {
  const { store_id, store_passwd } = getCredentials();
  const server = serverBase();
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
  const result = await request(getBase() + '/gwprocess/v4/api.php', { method: 'POST', body });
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
        clientBase() +
        'success?tranId=' +
        tranId +
        (order.paymentStatus === 'refund_pending' ? '&oversold=true' : ''),
    };
  });
}

export async function success({ tran_id, val_id }) {
  const { store_id, store_passwd } = getCredentials();
  check(typeof val_id === 'string' && val_id, 'Validation ID required');
  const order = await lookup(tran_id);
  const params = new URLSearchParams({ store_id, store_passwd, val_id, format: 'json' });
  const proof = await request(getBase() + '/validator/api/validationserverAPI.php?' + params);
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

function unsuccessful(tranId, path) {
  return mongoose.connection.transaction(async () => {
    const order = await lookup(tranId);
    if (order.paymentStatus === 'unpaid' && order.status === 'pending') {
      order.status = path === 'cancel' ? 'cancelled' : 'failed';
      await order.save();
      await record(order, path === 'cancel' ? 'CANCELLED' : 'FAILED');
    }
    return { redirect: clientBase() + path + '?tranId=' + tranId };
  });
}

export const fail = (id) => unsuccessful(id, 'fail');
export const cancel = (id) => unsuccessful(id, 'cancel');
export async function mine(buyerEmail) {
  return { payments: await Payment.find({ buyerEmail }).sort({ createdAt: -1 }) };
}
