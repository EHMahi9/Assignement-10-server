import { check } from '../../utils/http.js';
import mongoose from 'mongoose';
import { getNativeDb } from '../../db.js';
import Batch from '../batch/batch.model.js';
import Order from '../order/order.model.js';
import Payment from '../payment/payment.model.js';
import { isValidObjectId } from '../../utils/queryHelpers.js';
const collection = () => getNativeDb().collection('user');
export async function stats() {
  const [counts, totalBatches, revenueByCategory] = await Promise.all([
    collection()
      .aggregate([
        {
          $group: {
            _id: null,
            totalUsers: { $sum: 1 },
            totalOperators: { $sum: { $cond: [{ $eq: ['$role', 'operator'] }, 1, 0] } },
            pendingOperators: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ['$role', 'operator'] }, { $eq: ['$isVerified', false] }] },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ])
      .toArray(),
    Batch.countDocuments(),
    Order.aggregate([
      { $match: { paymentStatus: 'paid' } },
      { $lookup: { from: 'batches', localField: 'batchId', foreignField: '_id', as: 'batch' } },
      {
        $group: {
          _id: { $ifNull: [{ $first: '$batch.category' }, 'Other'] },
          revenue: { $sum: '$totalAmount' },
        },
      },
      { $project: { _id: 0, category: '$_id', revenue: 1 } },
      { $sort: { revenue: -1 } },
    ]),
  ]);
  const { totalUsers = 0, totalOperators = 0, pendingOperators = 0 } = counts[0] || {};
  return {
    totalUsers,
    totalOperators,
    pendingOperators,
    totalBatches,
    totalRevenue: revenueByCategory.reduce((sum, row) => sum + row.revenue, 0),
    revenueByCategory,
  };
}
export async function users({ role }) {
  return {
    users: await collection()
      .find(role ? { role: String(role) } : {})
      .sort({ createdAt: -1 })
      .toArray(),
  };
}
export async function verify(id, { isVerified }) {
  check(
    isValidObjectId(id) && [true, false, undefined].includes(isVerified),
    'Invalid verification request',
  );
  const user = await collection().findOneAndUpdate(
    { _id: new mongoose.Types.ObjectId(id), role: 'operator' },
    [{ $set: { isVerified: isVerified ?? { $not: ['$isVerified'] }, updatedAt: '$$NOW' } }],
    { returnDocument: 'after' },
  );
  check(user, 'Operator not found', 404);
  return { user };
}
export async function batches({ status }) {
  return {
    batches: await Batch.find(status ? { status: String(status) } : {}).sort({ createdAt: -1 }),
  };
}
export async function payments({ status }) {
  const [payments, [valid]] = await Promise.all([
    Payment.find(status ? { status: String(status) } : {}).sort({ createdAt: -1 }),
    Payment.aggregate([
      { $match: { status: 'VALID' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
  ]);
  return { payments, totalValidRevenue: valid?.total || 0 };
}
