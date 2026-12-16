import { Router } from 'express';
import crypto from 'node:crypto';
import { ObjectId } from 'mongodb';
import { getDB } from '../db.js';
import { verifyToken } from '../middlewares/auth.js';
import { isValidObjectId } from '../utils/queryHelpers.js';

const router = Router();

function getSslCommerzConfig() {
  const isLive = process.env.SSLCOMMERZ_IS_LIVE === 'true';
  return {
    storeId: process.env.SSLCOMMERZ_STORE_ID || '',
    storePasswd: process.env.SSLCOMMERZ_STORE_PASSWD || '',
    initUrl: isLive
      ? 'https://securepay.sslcommerz.com/gwprocess/v4/api.php'
      : 'https://sandbox.sslcommerz.com/gwprocess/v4/api.php',
    validateUrl: isLive
      ? 'https://securepay.sslcommerz.com/validator/api/validationserverAPI.php'
      : 'https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php',
    serverUrl: process.env.SERVER_URL || 'http://localhost:5000',
    clientUrl: process.env.CLIENT_URL || 'http://localhost:3000',
  };
}

router.post('/init', verifyToken, async (req, res, next) => {
  try {
    const { trainId, seatClass, seats, journeyDate, passengerName, passengerPhone } = req.body || {};

    if (!isValidObjectId(trainId) || !seatClass || !Array.isArray(seats) || seats.length === 0 || !journeyDate) {
      return res.status(400).json({
        success: false,
        message: 'trainId, seatClass, seats[], and journeyDate are required.',
      });
    }

    const db = getDB();
    const train = await db.collection('trains').findOne({ _id: new ObjectId(trainId) });
    if (!train) {
      return res.status(404).json({ success: false, message: 'Train not found.' });
    }

    const classInfo = (train.classes || []).find((c) => c.type === seatClass);
    if (!classInfo) {
      return res.status(400).json({ success: false, message: 'Invalid seat class.' });
    }

    const conflict = await db.collection('bookings').findOne({
      trainId,
      journeyDate: String(journeyDate),
      status: { $in: ['paid', 'pending'] },
      seats: { $in: seats },
    });

    if (conflict) {
      return res.status(409).json({
        success: false,
        message: 'One or more selected seats are already booked or pending payment.',
      });
    }

    const totalAmount = Number(classInfo.fare) * seats.length;
    const tranId = `RAIL-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const bookingDoc = {
      tranId,
      userId: req.user._id,
      trainId,
      trainName: train.name,
      trainNumber: train.trainNumber,
      from: train.from,
      to: train.to,
      departureTime: train.departureTime,
      journeyDate: String(journeyDate),
      seatClass,
      seats,
      totalAmount,
      passengerName: String(passengerName || req.user.name).trim(),
      passengerEmail: req.user.email,
      passengerPhone: String(passengerPhone || '01700000000').trim(),
      status: 'pending',
      createdAt: new Date(),
    };

    await db.collection('bookings').insertOne(bookingDoc);

    const cfg = getSslCommerzConfig();
    if (!cfg.storeId || !cfg.storePasswd) {
      await db.collection('bookings').updateOne(
        { tranId },
        { $set: { status: 'paid', paymentMethod: 'SANDBOX_MOCK', paidAt: new Date() } }
      );
      return res.json({
        success: true,
        mockMode: true,
        tranId,
        gatewayUrl: `${cfg.clientUrl}/payment/success?tranId=${tranId}&mock=true`,
      });
    }

    const formBody = new URLSearchParams({
      store_id: cfg.storeId,
      store_passwd: cfg.storePasswd,
      total_amount: String(totalAmount),
      currency: 'BDT',
      tran_id: tranId,
      success_url: `${cfg.serverUrl}/api/payments/success`,
      fail_url: `${cfg.serverUrl}/api/payments/fail`,
      cancel_url: `${cfg.serverUrl}/api/payments/cancel`,
      ipn_url: `${cfg.serverUrl}/api/payments/ipn`,
      shipping_method: 'NO',
      product_name: `${train.name} (${seatClass})`,
      product_category: 'Railway Ticket',
      product_profile: 'general',
      cus_name: bookingDoc.passengerName,
      cus_email: bookingDoc.passengerEmail,
      cus_add1: 'Dhaka',
      cus_city: 'Dhaka',
      cus_country: 'Bangladesh',
      cus_phone: bookingDoc.passengerPhone,
    });

    const sslRes = await fetch(cfg.initUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody.toString(),
    });
    const sslData = await sslRes.json();

    if (sslData?.status !== 'SUCCESS' || !sslData?.GatewayPageURL) {
      await db.collection('bookings').updateOne({ tranId }, { $set: { status: 'failed' } });
      return res.status(502).json({
        success: false,
        message: sslData?.failedreason || 'Failed to initialize SSLCommerz session.',
      });
    }

    return res.json({
      success: true,
      tranId,
      gatewayUrl: sslData.GatewayPageURL,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/success', async (req, res, next) => {
  try {
    const { tran_id: tranId, val_id: valId } = req.body || {};
    const cfg = getSslCommerzConfig();
    const db = getDB();

    if (!tranId) {
      return res.redirect(`${cfg.clientUrl}/payment/fail`);
    }

    if (cfg.storeId && cfg.storePasswd && valId) {
      const validateQuery = new URLSearchParams({
        val_id: valId,
        store_id: cfg.storeId,
        store_passwd: cfg.storePasswd,
        format: 'json',
      });
      const valRes = await fetch(`${cfg.validateUrl}?${validateQuery.toString()}`);
      const valData = await valRes.json();

      if (valData?.status !== 'VALID' && valData?.status !== 'VALIDATED') {
        await db.collection('bookings').updateOne({ tranId }, { $set: { status: 'failed' } });
        return res.redirect(`${cfg.clientUrl}/payment/fail?tranId=${encodeURIComponent(tranId)}`);
      }

      await db.collection('bookings').updateOne(
        { tranId },
        {
          $set: {
            status: 'paid',
            valId,
            paymentMethod: valData.card_type || 'SSLCommerz',
            paidAt: new Date(),
          },
        }
      );
    } else {
      await db.collection('bookings').updateOne(
        { tranId },
        { $set: { status: 'paid', paidAt: new Date() } }
      );
    }

    return res.redirect(`${cfg.clientUrl}/payment/success?tranId=${encodeURIComponent(tranId)}`);
  } catch (err) {
    next(err);
  }
});

router.post('/fail', async (req, res, next) => {
  try {
    const { tran_id: tranId } = req.body || {};
    const cfg = getSslCommerzConfig();
    if (tranId) {
      await getDB().collection('bookings').updateOne({ tranId }, { $set: { status: 'failed' } });
    }
    return res.redirect(`${cfg.clientUrl}/payment/fail?tranId=${encodeURIComponent(tranId || '')}`);
  } catch (err) {
    next(err);
  }
});

router.post('/cancel', async (req, res, next) => {
  try {
    const { tran_id: tranId } = req.body || {};
    const cfg = getSslCommerzConfig();
    if (tranId) {
      await getDB().collection('bookings').updateOne({ tranId }, { $set: { status: 'cancelled' } });
    }
    return res.redirect(`${cfg.clientUrl}/payment/cancel?tranId=${encodeURIComponent(tranId || '')}`);
  } catch (err) {
    next(err);
  }
});

router.post('/ipn', async (req, res, next) => {
  try {
    const { tran_id: tranId, status, val_id: valId } = req.body || {};
    if (tranId && status === 'VALID') {
      await getDB().collection('bookings').updateOne(
        { tranId },
        { $set: { status: 'paid', valId, paidAt: new Date() } }
      );
    }
    return res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
