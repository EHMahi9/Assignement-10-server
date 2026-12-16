import dotenv from 'dotenv';
import { connectDB, closeDB } from './db.js';

dotenv.config();

const sampleTrains = [
  {
    name: 'Suborno Express',
    trainNumber: '701',
    from: 'Dhaka',
    to: 'Chattogram',
    departureTime: '07:00',
    arrivalTime: '12:20',
    duration: '5h 20m',
    classes: [
      { type: 'SNIGDHA', fare: 855, totalSeats: 40 },
      { type: 'AC_S', fare: 1025, totalSeats: 24 },
      { type: 'S_CHAIR', fare: 450, totalSeats: 60 },
    ],
  },
  {
    name: 'Sonar Bangla Express',
    trainNumber: '788',
    from: 'Chattogram',
    to: 'Dhaka',
    departureTime: '16:45',
    arrivalTime: '22:00',
    duration: '5h 15m',
    classes: [
      { type: 'SNIGDHA', fare: 855, totalSeats: 40 },
      { type: 'AC_B', fare: 1490, totalSeats: 16 },
      { type: 'S_CHAIR', fare: 450, totalSeats: 60 },
    ],
  },
  {
    name: 'Parabat Express',
    trainNumber: '709',
    from: 'Dhaka',
    to: 'Sylhet',
    departureTime: '06:20',
    arrivalTime: '13:00',
    duration: '6h 40m',
    classes: [
      { type: 'SNIGDHA', fare: 720, totalSeats: 40 },
      { type: 'S_CHAIR', fare: 375, totalSeats: 60 },
    ],
  },
  {
    name: 'Silk City Express',
    trainNumber: '753',
    from: 'Dhaka',
    to: 'Rajshahi',
    departureTime: '14:30',
    arrivalTime: '20:35',
    duration: '6h 05m',
    classes: [
      { type: 'SNIGDHA', fare: 740, totalSeats: 40 },
      { type: 'AC_S', fare: 890, totalSeats: 24 },
      { type: 'S_CHAIR', fare: 385, totalSeats: 60 },
    ],
  },
];

async function runSeed() {
  const db = await connectDB();
  const count = await db.collection('trains').countDocuments();
  if (count === 0) {
    await db.collection('trains').insertMany(sampleTrains.map((t) => ({ ...t, createdAt: new Date() })));
    console.log(`Seeded ${sampleTrains.length} sample trains.`);
  } else {
    console.log(`Trains collection already has ${count} documents. Skipping seed.`);
  }
  await closeDB();
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
