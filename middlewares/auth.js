import jwt from 'jsonwebtoken';
import { getNativeDb } from '../db.js';

const isProd = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET;

if (isProd && !JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET must be set in production.');
}

const SECRET = JWT_SECRET || 'dev_only_fallback_secret_change_me';

export function signToken(payload, expiresIn = '7d') {
  return jwt.sign(payload, SECRET, { expiresIn });
}

export function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Unauthorized: Missing token.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, SECRET);
    if (!decoded?.email) {
      return res.status(401).json({ success: false, message: 'Unauthorized: Invalid token payload.' });
    }
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ success: false, message: 'Unauthorized: Invalid or expired token.' });
  }
}

async function loadUserFromDb(email) {
  const db = getNativeDb();
  return db.collection('user').findOne({ email: String(email).toLowerCase() });
}

export async function verifyUser(req, res, next) {
  try {
    const dbUser = await loadUserFromDb(req.user.email);
    if (!dbUser || dbUser.role !== 'user') {
      return res.status(403).json({ success: false, message: 'Forbidden: Buyer account required.' });
    }
    req.dbUser = dbUser;
    next();
  } catch (err) {
    next(err);
  }
}

export async function verifyOperator(req, res, next) {
  try {
    const dbUser = await loadUserFromDb(req.user.email);
    if (!dbUser || dbUser.role !== 'operator') {
      return res.status(403).json({ success: false, message: 'Forbidden: Operator account required.' });
    }
    req.dbUser = dbUser;
    next();
  } catch (err) {
    next(err);
  }
}

export async function verifyVerifiedOperator(req, res, next) {
  try {
    const dbUser = await loadUserFromDb(req.user.email);
    if (!dbUser || dbUser.role !== 'operator') {
      return res.status(403).json({ success: false, message: 'Forbidden: Operator account required.' });
    }
    if (!dbUser.isVerified) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Your operator account is waiting for admin verification.',
      });
    }
    req.dbUser = dbUser;
    next();
  } catch (err) {
    next(err);
  }
}

export async function verifyAdmin(req, res, next) {
  try {
    const dbUser = await loadUserFromDb(req.user.email);
    if (!dbUser || dbUser.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Forbidden: Admin access required.' });
    }
    req.dbUser = dbUser;
    next();
  } catch (err) {
    next(err);
  }
}
