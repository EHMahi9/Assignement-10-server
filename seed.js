import { hashPassword } from 'better-auth/crypto';
import { ObjectId } from 'mongodb';
import { connectDB, closeDB, getNativeDb } from './db.js';
import Crop from './modules/crop/crop.model.js';
import Batch from './modules/batch/batch.model.js';
import Order from './modules/order/order.model.js';
import Payment from './modules/payment/payment.model.js';

async function account(name, login, role, password, district, farmName = '', isVerified = false) {
  const db = getNativeDb();
  const email = login + '@krishihaat.com';
  const existing = await db.collection('user').findOne({ email });
  if (existing && !existing.seeded) throw new Error('Existing account uses ' + email);
  const now = new Date();
  const user = existing || {
    _id: new ObjectId(),
    name,
    email,
    role,
    district,
    farmName,
    isVerified,
    emailVerified: true,
    phone: '01700000000',
    address: 'House 12, Road 4',
    createdAt: now,
    updatedAt: now,
    seeded: true,
  };
  if (!existing) await db.collection('user').insertOne(user);
  const credential = { userId: user._id, providerId: 'credential' };
  await db
    .collection('account')
    .updateOne(
      credential,
      {
        $setOnInsert: {
          ...credential,
          accountId: String(user._id),
          password: await hashPassword(password),
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
  return user;
}
const crops = [
  ['Himsagar Mango', 'Fruit', 'Summer', 140, 'photo-1553279768-865429fa0078'],
  ['Tomato', 'Vegetable', 'Winter', 65, 'photo-1546094096-0df4bcaaa337'],
  ['Aromatic Rice', 'Rice & Grain', 'Autumn', 115, 'photo-1586201375761-83865001e31c'],
  ['Rohu Fish', 'Fish', 'Monsoon', 350, 'photo-1519708227418-c8fd9a32b7a2'],
  ['Mustard Honey', 'Honey & Dairy', 'Winter', 740, 'photo-1587049352846-4a222e784d38'],
  ['Green Chilli', 'Spice', 'Year round', 120, 'photo-1588252303782-cb80119abd6d'],
  ['Banana', 'Fruit', 'Year round', 90, 'photo-1571771894821-ce9b6c11b08e'],
  ['Carrot', 'Vegetable', 'Winter', 75, 'photo-1447175008436-054170c2e979'],
];
async function seed() {
  await connectDB();
  await account('KrishiHaat Admin', 'admin', 'admin', 'Admin123', 'Dhaka');
  const barind = await account(
    'Rafiq Ahmed',
    'barind',
    'operator',
    'Operator123',
    'Rajshahi',
    'Barind Mango Growers',
    true,
  );
  const haor = await account(
    'Nadia Islam',
    'sylhet',
    'operator',
    'Operator123',
    'Sylhet',
    'Sylhet Haor Farms',
    true,
  );
  await account('Amin Ali', 'pending', 'operator', 'Operator123', 'Bogura', 'Bogura Harvest');
  const buyer = await account('Ebnul Hasan Mahi', 'mahi', 'user', 'Buyer123', 'Dhaka');
  for (let i = 0; i < 12; i++) {
    const [name, category, season, pricePerKg, photo] = crops[i % 8];
    const image = 'https://images.unsplash.com/' + photo + '?w=900&q=80';
    const description = season + ' harvest of ' + name + ', sorted and packed at the farm.';
    const crop = await Crop.findOneAndUpdate(
      { name },
      { $setOnInsert: { name, category, season, image, description } },
      { upsert: true, new: true },
    );
    const operator = i % 2 ? haor : barind;
    const title = name + ' — ' + operator.district + ' harvest ' + (i < 8 ? 'A' : 'B');
    const status = i === 10 ? 'dispatched' : i === 11 ? 'delivered' : 'open';
    const quantityKg = i === 9 ? 20 : i >= 8 ? 5 : 0;
    const batch = await Batch.findOneAndUpdate(
      { title, operatorEmail: operator.email },
      {
        $setOnInsert: {
          title,
          operatorEmail: operator.email,
          cropId: crop._id,
          cropName: name,
          category,
          description,
          image,
          district: operator.district,
          harvestDate: new Date(Date.now() + 86400000 * (i < 10 ? 7 + i : 9 - i)),
          totalKg: 20,
          availableKg: 20 - quantityKg,
          pricePerKg,
          minOrderKg: 1,
          deliveryCharge: 60,
          status,
          operatorName: operator.name,
          farmName: operator.farmName,
        },
      },
      { upsert: true, new: true, runValidators: true },
    );
    if (!quantityKg) continue;
    const tranId = 'KH-SEED-' + i;
    const totalAmount = quantityKg * pricePerKg + 60;
    const shared = {
      batchId: batch._id,
      tranId,
      buyerEmail: buyer.email,
      operatorEmail: operator.email,
      cropName: name,
    };
    const order = await Order.findOneAndUpdate(
      { tranId },
      {
        $setOnInsert: {
          ...shared,
          batchTitle: title,
          image,
          harvestDate: batch.harvestDate,
          farmName: operator.farmName,
          buyerName: buyer.name,
          buyerPhone: buyer.phone,
          deliveryAddress: buyer.address,
          deliveryDistrict: buyer.district,
          quantityKg,
          pricePerKg,
          deliveryCharge: 60,
          totalAmount,
          status: status === 'open' ? 'confirmed' : status,
          paymentStatus: 'paid',
        },
      },
      { upsert: true, new: true, runValidators: true },
    );
    await Payment.updateOne(
      { tranId },
      {
        $setOnInsert: {
          ...shared,
          orderId: order._id,
          valId: 'VAL-' + tranId,
          amount: totalAmount,
          status: 'VALID',
          cardType: 'VISA',
        },
      },
      { upsert: true, runValidators: true },
    );
    if (status === 'delivered' && !order.rating) {
      await Order.updateOne(
        { _id: order._id },
        {
          $set: {
            rating: 5,
            review: 'Very fresh harvest delivered right on time in neat crates!',
            reviewedAt: new Date(),
          },
        },
      );
      await Batch.updateOne(
        { _id: batch._id },
        { $set: { averageRating: 5, reviewCount: 1 } },
      );
    }
  }
  console.log('KrishiHaat seed complete');
}
try {
  await seed();
} finally {
  await closeDB();
}
