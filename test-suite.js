import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Batch from './modules/batch/batch.model.js';
import Crop from './modules/crop/crop.model.js';
import Order from './modules/order/order.model.js';
import Payment from './modules/payment/payment.model.js';

import { changeStatus, edit } from './modules/batch/batch.service.js';
import { assist } from './modules/ai/ai.service.js';

process.env.NODE_ENV = 'test';
delete process.env.GEMINI_API_KEY;
process.env.SSLCOMMERZ_STORE_ID = 'test_store';
process.env.SSLCOMMERZ_STORE_PASSWD = 'test_pass';
const { create, addReview } = await import('./modules/order/order.service.js');
const payments = await import('./modules/payment/payment.service.js');
const buyer = { name: 'Ebnul Hasan Mahi', email: 'mahi@krishihaat.com' };
const batch = new Batch({
  cropId: new mongoose.Types.ObjectId(),
  cropName: 'Mango',
  title: 'Summer mango',
  category: 'Fruit',
  description: 'Fresh mango',
  image: 'mango.jpg',
  district: 'Rajshahi',
  harvestDate: new Date(Date.now() + 86400000),
  operatorEmail: 'barind@krishihaat.com',
  operatorName: 'Rafiq Ahmed',
  farmName: 'Barind Mango Growers',
  totalKg: 10,
  availableKg: 5,
  minOrderKg: 2,
  pricePerKg: 120,
  deliveryCharge: 50,
});
const body = {
  batchId: String(batch._id),
  buyerPhone: '01700000000',
  deliveryAddress: 'Road 4',
  deliveryDistrict: 'Dhaka',
  quantityKg: 3,
  totalAmount: 1,
};

test('checkout uses the batch price and validates quantity', async (t) => {
  t.mock.method(Batch, 'findById', async () => batch);
  t.mock.method(Order, 'create', async (data) => {
    const order = new Order(data);
    await order.validate();
    return order;
  });
  t.mock.method(global, 'fetch', async () => ({
    ok: true,
    json: async () => ({ GatewayPageURL: 'https://sandbox.sslcommerz.com/EasyCheckOut/test' }),
  }));
  for (const quantityKg of [1, 2.5, 6])
    await assert.rejects(create(buyer, { ...body, quantityKg }), /Invalid quantity/);
  const { order, gatewayUrl } = await create(buyer, body);
  assert.equal(order.totalAmount, 410);
  assert.equal(order.status, 'pending');
  assert.match(gatewayUrl, /sandbox\.sslcommerz\.com/);
});

test('validated payments deduct stock once and flag oversold orders', async (t) => {
  t.mock.method(mongoose.connection, 'transaction', (fn) => fn());
  const orders = ['a', 'b'].map((tranId) => ({
    ...body,
    totalAmount: 410,
    tranId,
    paymentStatus: 'unpaid',
    status: 'pending',
    save: async () => {},
  }));
  t.mock.method(Order, 'findOne', ({ tranId }) => orders.find((o) => o.tranId === tranId));
  let available = 5;
  t.mock.method(Batch, 'findOneAndUpdate', (filter, update) => {
    assert.equal(filter.status, 'open');
    if (available < filter.availableKg.$gte) return null;
    available += update.$inc.availableKg;
    return batch;
  });
  const records = t.mock.method(Payment, 'updateOne', (_, update) =>
    assert.equal(update.$set.status, 'VALID'),
  );
  t.mock.method(global, 'fetch', async (url) => {
    const tranId = url.includes('val_a') ? 'a' : 'b';
    const valId = tranId === 'a' ? 'val_a' : 'val_b';
    return {
      ok: true,
      json: async () => ({
        status: 'VALID',
        tran_id: tranId,
        val_id: valId,
        amount: '410',
        currency: 'BDT',
        card_type: 'BKASH',
      }),
    };
  });
  await payments.success({ tran_id: 'a', val_id: 'val_a' });
  await payments.success({ tran_id: 'a', val_id: 'val_a' });
  await payments.fail('a');
  assert.equal(orders[0].paymentStatus, 'paid');
  assert.match((await payments.success({ tran_id: 'b', val_id: 'val_b' })).redirect, /oversold=true/);
  assert.equal(orders[1].paymentStatus, 'refund_pending');
  assert.equal(available, 2);
  assert.equal(records.mock.callCount(), 2);
});

test('batch edits preserve sold stock and cancellation flags refunds', async (t) => {
  const copy = new Batch(batch.toObject());
  const emptyQuery = {
    select() {
      return this;
    },
    sort() {
      return this;
    },
    limit() {
      return this;
    },
    lean: () => [],
  };
  t.mock.method(Order, 'find', () => emptyQuery);
  t.mock.method(Batch, 'findById', () => copy);
  t.mock.method(Batch, 'findOneAndUpdate', (_, update) => update.$set);
  t.mock.method(mongoose.connection, 'transaction', (fn) => fn());
  t.mock.method(copy, 'save', async () => {});
  const update = t.mock.method(Order, 'updateMany', async () => {});
  const args = [copy.operatorEmail, body.batchId];
  await assert.rejects(edit(...args, { totalKg: 4 }), /sold/);
  assert.equal((await edit(...args, { totalKg: 12 })).batch.availableKg, 7);
  await assert.rejects(changeStatus(...args, 'delivered'), /Invalid/);
  await changeStatus(...args, 'cancelled');
  assert.deepEqual(update.mock.calls[0].arguments[1].$set, {
    status: 'cancelled',
    paymentStatus: 'refund_pending',
  });
});

test('AI fallback includes current batch prices', async (t) => {
  const query = {
    select() {
      return this;
    },
    sort() {
      return this;
    },
    limit() {
      return this;
    },
    lean: () => [batch],
  };
  t.mock.method(Crop, 'find', () => query);
  t.mock.method(Batch, 'find', () => query);
  const result = await assist({ message: 'Mango' });
  assert.equal(result.source, 'fallback');
  assert.match(result.reply, /120/);
});

test('reviews require delivered orders and update batch rating', async (t) => {
  const orderId = new mongoose.Types.ObjectId();
  const mockOrder = {
    _id: orderId,
    batchId: batch._id,
    buyerEmail: buyer.email,
    status: 'confirmed',
    save: async () => {},
  };
  t.mock.method(Order, 'findOne', async () => mockOrder);
  await assert.rejects(addReview(buyer.email, String(orderId), { rating: 5, review: 'Great!' }), /delivered/);

  mockOrder.status = 'delivered';
  t.mock.method(Order, 'aggregate', async () => [{ avg: 4.5, count: 2 }]);
  const batchUpdate = t.mock.method(Batch, 'findByIdAndUpdate', async () => batch);
  await addReview(buyer.email, String(orderId), { rating: 5, review: 'Fresh mangoes!' });
  assert.equal(mockOrder.rating, 5);
  assert.deepEqual(batchUpdate.mock.calls[0].arguments[1].$set, {
    averageRating: 4.5,
    reviewCount: 2,
  });
});

test('stripe checkout creates BDT session and validates signature + stock', async (t) => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_fake_key_for_unit_test';
  t.mock.method(Batch, 'findById', async () => batch);
  t.mock.method(Order, 'create', async (data) => {
    const order = new Order(data);
    await order.validate();
    return order;
  });

  let capturedSuccessUrl = '';
  t.mock.method(payments.stripeGateway, 'createSession', async (payload) => {
    assert.equal(payload.line_items[0].price_data.currency, 'bdt');
    assert.equal(payload.line_items[0].price_data.unit_amount, 41000);
    capturedSuccessUrl = payload.success_url;
    return { url: 'https://checkout.stripe.com/c/pay/cs_test_demo' };
  });

  const { order, gatewayUrl } = await create(buyer, { ...body, paymentMethod: 'stripe' });
  assert.match(gatewayUrl, /checkout\.stripe\.com/);
  const sig = new URL(capturedSuccessUrl).searchParams.get('sig');
  assert.equal(sig.length, 24);

  await assert.rejects(
    payments.stripeSuccess({ tranId: order.tranId, sig: '0'.repeat(24), session_id: 'cs_test_demo' }),
    /signature/,
  );

  t.mock.method(mongoose.connection, 'transaction', (fn) => fn());
  const mockOrder = {
    ...order.toObject(),
    paymentStatus: 'unpaid',
    status: 'pending',
    save: async () => {},
  };
  t.mock.method(Order, 'findOne', async () => mockOrder);
  t.mock.method(Batch, 'findOneAndUpdate', async () => batch);
  let savedCardType = '';
  t.mock.method(Payment, 'updateOne', async (_, update) => {
    savedCardType = update.$set.cardType;
  });
  t.mock.method(payments.stripeGateway, 'retrieveSession', async () => ({
    id: 'cs_test_demo',
    payment_status: 'paid',
    currency: 'bdt',
    amount_total: 41000,
    metadata: { tranId: order.tranId },
    payment_intent: { id: 'pi_test_123', payment_method: { card: { brand: 'visa' } } },
  }));

  const done = await payments.stripeSuccess({
    tranId: order.tranId,
    sig,
    session_id: 'cs_test_demo',
  });
  assert.match(done.redirect, new RegExp(`success\\?tranId=${order.tranId}`));
  assert.equal(mockOrder.paymentStatus, 'paid');
  assert.equal(savedCardType, 'Stripe (VISA)');
});
