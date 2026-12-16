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
const CROP_CDN = 'https://krishihaatbangladesh.vercel.app/crops';

const crops = [
  ['Himsagar Mango', 'Fruit', 'Summer', 140, 'himsagar-mango.jpg'],
  ['Tomato', 'Vegetable', 'Winter', 65, 'fresh-tomato.jpg'],
  ['Aromatic Rice', 'Rice & Grain', 'Autumn', 115, 'aromatic-rice.jpg'],
  ['Rohu Fish', 'Fish', 'Monsoon', 350, 'rohu-fish.jpg'],
  ['Mustard Honey', 'Honey & Dairy', 'Winter', 740, 'mustard-honey.jpg'],
  ['Green Chilli', 'Spice', 'Year round', 120, 'green-chilli.jpg'],
  ['Banana', 'Fruit', 'Year round', 90, 'narsingdi-banana.jpg'],
  ['Carrot', 'Vegetable', 'Winter', 75, 'bogura-carrot.jpg'],
  ['Sundarbans Raw Honey', 'Honey & Dairy', 'Summer', 980, 'sundarban-honey.jpg', 'Satkhira', 'Wild multiflora honeycomb harvest from Satkhira beekeepers.'],
  ['Deshi Gawa Ghee', 'Honey & Dairy', 'Year round', 1450, 'gawa-ghee.jpg', 'Sirajganj', 'Slow-simmered traditional cow milk ghee from Sirajganj dairy pastures.'],
  ['Khejur Patali Gur', 'Honey & Dairy', 'Winter', 320, 'khejur-patali-gur.jpg', 'Jashore', 'Pure artisan date-palm patali jaggery from Jashore winter sap.'],
  ['Cold-Pressed Mustard Oil', 'Spice', 'Winter', 310, 'mustard-oil.jpg', 'Bogura', 'Kachi ghani cold-pressed deshi mustard oil from Bogura seeds.'],
  ['Dinajpur Bombai Lychee', 'Fruit', 'Summer', 260, 'dinajpur-lychee.jpg', 'Dinajpur', 'Juicy orchard-picked Bombai lychees from Dinajpur gardens.'],
  ['Khejur Dates', 'Fruit', 'Winter', 490, 'khejur-dates.jpg', 'Rajshahi', 'Sun-ripened soft dates graded and packed at origin orchards.'],
  ['Ripe Jackfruit', 'Fruit', 'Summer', 85, 'ripe-jackfruit.jpg', 'Gazipur', 'Sweet golden farm-ripened jackfruit directly from Gazipur growers.'],
  ['Padma Hilsa (Ilish)', 'Fish', 'Monsoon', 1350, 'padma-hilsa.jpg', 'Chandpur', 'Fresh silvery Chandpur Padma river Hilsa packed in crushed ice.'],
  ['Bagda Tiger Prawn', 'Fish', 'Monsoon', 890, 'bagda-prawn.jpg', 'Satkhira', 'Farm-fresh Satkhira giant tiger prawns packed for chilled dispatch.'],
  ['Khulna Deshi Turmeric', 'Spice', 'Winter', 240, 'turmeric-powder.jpg', 'Khulna', 'Sun-dried and stone-ground pure Khulna halud powder.'],
  ['Deshi Red Chilli Spice', 'Spice', 'Winter', 290, 'red-chilli-spice.jpg', 'Bogura', 'Aromatic Bogura laal morich dried naturally without artificial dye.'],
  ['Panchagarh Kalojira Seeds', 'Spice', 'Winter', 420, 'kalojira-seeds.jpg', 'Panchagarh', 'Clean-sieved whole black cumin seeds from northern Bangladesh.'],
  ['Munshiganj Deshi Potato', 'Vegetable', 'Winter', 55, 'deshi-potato.jpg', 'Munshiganj', 'Freshly dug sandy-soil red and gold potatoes from Munshiganj.'],
  ['Organic Chia Seeds', 'Rice & Grain', 'Winter', 560, 'chia-seeds.jpg', 'Rajshahi', 'Raw fiber-rich chia seeds grown cleanly by Barind smallholder farms.'],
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
  // Repair any legacy broken Unsplash images across existing crops/batches/orders
  const legacyFixes = [
    ['photo-1587049352846-4a222e784d38', CROP_CDN + '/mustard-honey.jpg'],
    ['photo-1519708227418-c8fd9a32b7a2', CROP_CDN + '/rohu-fish.jpg'],
    ['photo-1588252303782-cb80119abd6d', CROP_CDN + '/green-chilli.jpg'],
  ];
  for (const [oldId, fixedUrl] of legacyFixes) {
    const rx = new RegExp(oldId);
    await Crop.updateMany({ image: rx }, { $set: { image: fixedUrl } });
    await Batch.updateMany({ image: rx }, { $set: { image: fixedUrl } });
    await Order.updateMany({ image: rx }, { $set: { image: fixedUrl } });
  }

  const totalSeedBatches = crops.length + 4;
  for (let i = 0; i < totalSeedBatches; i++) {
    const cropIndex = i < 12 ? i % 8 : i - 4;
    const [name, category, season, pricePerKg, imageFile, originDistrict, customDesc] = crops[cropIndex];
    const image = CROP_CDN + '/' + imageFile;
    const description = customDesc || season + ' harvest of ' + name + ', sorted and packed at the farm.';
    const crop = await Crop.findOneAndUpdate(
      { name },
      {
        $set: { category, season, image, description },
        $setOnInsert: { name },
      },
      { upsert: true, new: true },
    );
    const operator = i % 2 ? haor : barind;
    const district = originDistrict || operator.district;
    const suffix = i < 8 ? 'A' : i < 12 ? 'B' : 'Direct';
    const title = name + ' — ' + district + ' harvest ' + suffix;
    const status = i === 10 ? 'dispatched' : i === 11 ? 'delivered' : 'open';
    const quantityKg = i === 9 ? 20 : i >= 8 && i < 12 ? 5 : 0;
    const totalKg = i >= 12 ? 30 : 20;
    const harvestOffset = i < 10 ? 7 + i : i < 12 ? 9 - i : 3 + (i - 12);
    const batch = await Batch.findOneAndUpdate(
      { title, operatorEmail: operator.email },
      {
        $set: { image, description, category },
        $setOnInsert: {
          title,
          operatorEmail: operator.email,
          cropId: crop._id,
          cropName: name,
          district,
          harvestDate: new Date(Date.now() + 86400000 * harvestOffset),
          totalKg,
          availableKg: totalKg - quantityKg,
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
        $set: { image },
        $setOnInsert: {
          ...shared,
          batchTitle: title,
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
