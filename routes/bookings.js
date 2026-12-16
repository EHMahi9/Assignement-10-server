import { Router } from 'express';
import { getDB } from '../db.js';
import { verifyToken, requireRole } from '../middlewares/auth.js';

const router = Router();

router.get('/stats', verifyToken, requireRole('admin'), async (_req, res, next) => {
  try {
    const db = getDB();
    const [summary] = await db
      .collection('bookings')
      .aggregate([
        { $match: { status: 'paid' } },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: '$totalAmount' },
            totalBookings: { $sum: 1 },
            totalSeats: { $sum: { $size: '$seats' } },
          },
        },
      ])
      .toArray();

    return res.json({
      success: true,
      data: summary || { totalRevenue: 0, totalBookings: 0, totalSeats: 0 },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/my', verifyToken, async (req, res, next) => {
  try {
    const db = getDB();
    const bookings = await db
      .collection('bookings')
      .find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .toArray();

    return res.json({ success: true, data: bookings });
  } catch (err) {
    next(err);
  }
});

router.get('/:tranId', verifyToken, async (req, res, next) => {
  try {
    const db = getDB();
    const booking = await db.collection('bookings').findOne({
      tranId: req.params.tranId,
      userId: req.user._id,
    });

    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    return res.json({ success: true, data: booking });
  } catch (err) {
    next(err);
  }
});

export default router;
