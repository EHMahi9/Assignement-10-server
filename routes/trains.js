import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { getDB } from '../db.js';
import { verifyToken, requireRole } from '../middlewares/auth.js';
import { escapeRegex, isValidObjectId, parsePagination } from '../utils/queryHelpers.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const db = getDB();
    const { from, to, search } = req.query;
    const { page, limit, skip } = parsePagination(req.query, 10, 50);

    const filter = {};
    if (from) filter.from = { $regex: escapeRegex(from), $options: 'i' };
    if (to) filter.to = { $regex: escapeRegex(to), $options: 'i' };
    if (search) {
      const rx = { $regex: escapeRegex(search), $options: 'i' };
      filter.$or = [{ name: rx }, { trainNumber: rx }, { from: rx }, { to: rx }];
    }

    const [trains, total] = await Promise.all([
      db.collection('trains').find(filter).sort({ departureTime: 1 }).skip(skip).limit(limit).toArray(),
      db.collection('trains').countDocuments(filter),
    ]);

    return res.json({
      success: true,
      data: trains,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid train ID.' });
    }

    const db = getDB();
    const train = await db.collection('trains').findOne({ _id: new ObjectId(id) });
    if (!train) {
      return res.status(404).json({ success: false, message: 'Train not found.' });
    }

    const date = req.query.date;
    let bookedSeats = [];
    if (date) {
      const paidBookings = await db
        .collection('bookings')
        .find({ trainId: id, journeyDate: String(date), status: { $in: ['paid', 'pending'] } })
        .project({ seats: 1 })
        .toArray();
      bookedSeats = paidBookings.flatMap((b) => b.seats || []);
    }

    return res.json({ success: true, data: { ...train, bookedSeats } });
  } catch (err) {
    next(err);
  }
});

router.post('/', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const { name, trainNumber, from, to, departureTime, arrivalTime, duration, classes } = req.body || {};
    if (!name || !trainNumber || !from || !to || !departureTime || !Array.isArray(classes)) {
      return res.status(400).json({ success: false, message: 'Missing required train fields.' });
    }

    const db = getDB();
    const doc = {
      name: String(name).trim(),
      trainNumber: String(trainNumber).trim(),
      from: String(from).trim(),
      to: String(to).trim(),
      departureTime: String(departureTime).trim(),
      arrivalTime: String(arrivalTime || '').trim(),
      duration: String(duration || '').trim(),
      classes,
      createdAt: new Date(),
    };

    const result = await db.collection('trains').insertOne(doc);
    return res.status(201).json({ success: true, data: { _id: result.insertedId, ...doc } });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid train ID.' });
    }

    const db = getDB();
    const result = await db.collection('trains').deleteOne({ _id: new ObjectId(id) });
    if (result.deletedCount === 0) {
      return res.status(404).json({ success: false, message: 'Train not found.' });
    }

    return res.json({ success: true, message: 'Train deleted.' });
  } catch (err) {
    next(err);
  }
});

export default router;
