import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { toNodeHandler } from 'better-auth/node';
import { connectDB } from './db.js';
import { getAuth } from './lib/auth.js';
import profileRoutes from './modules/profile/profile.route.js';
import cropRoutes from './modules/crop/crop.route.js';
import batchRoutes from './modules/batch/batch.route.js';
import orderRoutes from './modules/order/order.route.js';
import paymentRoutes from './modules/payment/payment.route.js';
import aiRoutes from './modules/ai/ai.route.js';
import operatorRoutes from './modules/operator/operator.route.js';
import adminRoutes from './modules/admin/admin.route.js';

mongoose.set('transactionAsyncLocalStorage', true);
await connectDB();
const app = express();
const origins = (process.env.ALLOWED_ORIGINS || process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',')
  .map((s) => s.trim());
app.use(cors({ origin: origins, credentials: true }));
// BetterAuth accepts role as input. Keep account updates on our allowlisted profile route.
app.all(/^\/api\/auth\/update-user\/*$/i, (_req, res) =>
  res.status(403).json({ success: false, message: 'Use /api/profile' }),
);
app.all('/api/auth/*', toNodeHandler(getAuth()));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.get('/api/health', (_req, res) =>
  res.json({ success: true, status: 'ok', timestamp: new Date() }),
);
app.use('/api', profileRoutes);
app.use('/api', cropRoutes);
app.use('/api', batchRoutes);
app.use('/api', orderRoutes);
app.use('/api', paymentRoutes);
app.use('/api', aiRoutes);
app.use('/api', operatorRoutes);
app.use('/api', adminRoutes);

app.use((_req, res) => res.status(404).json({ success: false, message: 'Route not found' }));
app.use((err, _req, res, _next) => {
  const duplicate = err.code === 11000;
  const status = duplicate
    ? 409
    : ['ValidationError', 'CastError', 'BSONError'].includes(err.name)
      ? 400
      : err.status || 500;
  if (status >= 500) console.error(err.message);
  res
    .status(status)
    .json({
      success: false,
      message: duplicate
        ? 'Record already exists'
        : status === 500
          ? 'Internal server error'
          : err.message,
    });
});
const port = process.env.PORT || 5000;
app.listen(port, () => console.log('Server listening on port ' + port));
