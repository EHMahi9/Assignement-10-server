import Batch from '../batch/batch.model.js';
import Order from '../order/order.model.js';
export async function stats(operatorEmail) {
  const [[batches], [sales]] = await Promise.all([
    Batch.aggregate([
      { $match: { operatorEmail } },
      {
        $group: {
          _id: null,
          totalBatches: { $sum: 1 },
          openBatches: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } },
        },
      },
    ]),
    Order.aggregate([
      { $match: { operatorEmail, paymentStatus: 'paid' } },
      {
        $group: {
          _id: null,
          totalKgSold: { $sum: '$quantityKg' },
          totalRevenue: { $sum: '$totalAmount' },
        },
      },
    ]),
  ]);
  return {
    totalBatches: batches?.totalBatches || 0,
    openBatches: batches?.openBatches || 0,
    totalKgSold: sales?.totalKgSold || 0,
    totalRevenue: sales?.totalRevenue || 0,
  };
}
