import { Router } from 'express';
import crypto from 'node:crypto';
import { getDB } from '../db.js';
import { signToken, verifyToken } from '../middlewares/auth.js';

const router = Router();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, key] = String(storedHash || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password || String(password).length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, and a password of at least 6 characters are required.',
      });
    }

    const db = getDB();
    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await db.collection('users').findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Email is already registered.' });
    }

    const newUser = {
      name: String(name).trim(),
      email: normalizedEmail,
      passwordHash: hashPassword(String(password)),
      role: 'passenger',
      createdAt: new Date(),
    };

    const result = await db.collection('users').insertOne(newUser);
    const userPayload = {
      _id: result.insertedId.toString(),
      name: newUser.name,
      email: newUser.email,
      role: newUser.role,
    };

    const token = signToken(userPayload);
    return res.status(201).json({ success: true, token, user: userPayload });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    const db = getDB();
    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await db.collection('users').findOne({ email: normalizedEmail });

    if (!user || !verifyPassword(String(password), user.passwordHash)) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const userPayload = {
      _id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    };

    const token = signToken(userPayload);
    return res.json({ success: true, token, user: userPayload });
  } catch (err) {
    next(err);
  }
});

router.get('/me', verifyToken, (req, res) => {
  return res.json({ success: true, user: req.user });
});

export default router;
