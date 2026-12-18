import { check } from '../../utils/http.js';
import { createHmac, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';
import Stripe from 'stripe';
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

function hasSslCommerzConfig() {
  return Boolean(process.env.SSLCOMMERZ_STORE_ID?.trim() && process.env.SSLCOMMERZ_STORE_PASSWD?.trim());
}

function hasStripeConfig() {
  const key = process.env.STRIPE_SECRET_KEY?.trim() || '';
  return Boolean(key) && !key.includes('placeholder');
}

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

let cachedStripeKey = '';
let cachedStripe = null;
function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY?.trim() || '';
  check(hasStripeConfig(), 'Stripe secret key (STRIPE_SECRET_KEY) is required.', 503);
  if (!cachedStripe || cachedStripeKey !== key) {
    cachedStripe = new Stripe(key);
    cachedStripeKey = key;
  }
  return cachedStripe;
}

export const stripeGateway = {
  async createSession(payload) {
    return getStripe().checkout.sessions.create(payload);
  },
  async retrieveSession(sessionId) {
    return getStripe().checkout.sessions.retrieve(sessionId, {
      expand: ['payment_intent.payment_method'],
    });
  },
};

function signTranId(tranId) {
  const secret = process.env.JWT_SECRET || process.env.BETTER_AUTH_SECRET || 'krishihaat_stripe_sig';
  return createHmac('sha256', secret).update(String(tranId)).digest('hex').slice(0, 24);
}

function verifySig(tranId, sig) {
  if (typeof sig !== 'string' || sig.length !== 24) return false;
  const expected = signTranId(tranId);
  return timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}

async function request(url, options) {
  try {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
    if (response.ok) return await response.json();
  } catch {}
  check(false, 'Payment gateway unavailable', 502);
}

export function methods() {
  return { sslcommerz: hasSslCommerzConfig(), stripe: hasStripeConfig() };
}

async function sslCommerzGateway(order) {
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

async function stripeCheckoutGateway(order) {
  check(hasStripeConfig(), 'Stripe secret key (STRIPE_SECRET_KEY) is required.', 503);
  const server = serverBase();
  const sig = signTranId(order.tranId);
  const unitAmount = Math.round(Number(order.totalAmount) * 100);
  try {
    const session = await stripeGateway.createSession({
      mode: 'payment',
      customer_email: order.buyerEmail,
      client_reference_id: order.tranId,
      line_items: [
        {
          price_data: {
            currency: 'bdt',
            product_data: {
              name: order.batchTitle || order.cropName,
              description: `${order.quantityKg} kg harvest pre-order from ${order.farmName} (includes ৳${order.deliveryCharge} delivery)`,
            },
            unit_amount: unitAmount,
          },
          quantity: 1,
        },
      ],
      metadata: {
        tranId: order.tranId,
        orderId: String(order._id),
        buyerEmail: order.buyerEmail,
      },
      success_url: `${server}/stripe/success?tranId=${encodeURIComponent(order.tranId)}&sig=${sig}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${server}/stripe/cancel?tranId=${encodeURIComponent(order.tranId)}&sig=${sig}`,
    });
    check(session?.url, 'Stripe checkout URL unavailable', 502);
    return session.url;
  } catch (err) {
    if (err.status) throw err;
    check(false, err.message || 'Stripe checkout initialization failed', 502);
  }
}

export async function gateway(order, preferredMethod) {
  if (preferredMethod === 'stripe') return stripeCheckoutGateway(order);
  if (preferredMethod === 'sslcommerz') return sslCommerzGateway(order);
  if (hasSslCommerzConfig()) return sslCommerzGateway(order);
  if (hasStripeConfig()) return stripeCheckoutGateway(order);
  check(false, 'No payment gateway credentials configured (SSLCommerz or Stripe required).', 503);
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

export async function stripeSuccess({ tranId, sig, session_id }) {
  check(typeof tranId === 'string' && tranId && verifySig(tranId, sig), 'Invalid payment signature', 403);
  check(typeof session_id === 'string' && session_id, 'Stripe session ID required');
  const order = await lookup(tranId);
  const session = await stripeGateway.retrieveSession(session_id);
  const sessionTranId = session?.metadata?.tranId || session?.client_reference_id;
  check(
    session?.payment_status === 'paid' &&
      sessionTranId === order.tranId &&
      String(session?.currency || '').toLowerCase() === 'bdt' &&
      Number(session?.amount_total) === Math.round(order.totalAmount * 100),
    'Stripe payment validation failed',
  );
  const pi = session.payment_intent;
  const valId = typeof pi === 'string' ? pi : pi?.id || session.id;
  const brand = typeof pi === 'object' ? pi?.payment_method?.card?.brand : '';
  const cardType = brand ? `Stripe (${String(brand).toUpperCase()})` : 'Stripe (Card)';
  return finish(tranId, { val_id: valId, card_type: cardType });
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

export async function stripeCancel({ tranId, sig }) {
  check(typeof tranId === 'string' && tranId && verifySig(tranId, sig), 'Invalid payment signature', 403);
  return unsuccessful(tranId, 'cancel');
}

export const fail = (id) => unsuccessful(id, 'fail');
export const cancel = (id) => unsuccessful(id, 'cancel');
export async function mine(buyerEmail) {
  return { payments: await Payment.find({ buyerEmail }).sort({ createdAt: -1 }) };
}
