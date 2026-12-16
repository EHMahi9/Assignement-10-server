import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import { getMongoClient, getNativeDb } from '../db.js';

let authInstance = null;

export function getAuth() {
  if (authInstance) return authInstance;

  const db = getNativeDb();
  const client = getMongoClient();

  const trustedOrigins = (
    process.env.BETTER_AUTH_TRUSTED_ORIGINS ||
    process.env.ALLOWED_ORIGINS ||
    process.env.CLIENT_URL ||
    'http://localhost:3000'
  )
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const googleId = process.env.GOOGLE_CLIENT_ID;
  const googleSecret = process.env.GOOGLE_CLIENT_SECRET;

  authInstance = betterAuth({
    database: mongodbAdapter(db, { client }),
    secret: process.env.BETTER_AUTH_SECRET || process.env.JWT_SECRET || 'dev_better_auth_secret_change_me',
    baseURL: process.env.BETTER_AUTH_URL || process.env.CLIENT_URL || 'http://localhost:3000',
    trustedOrigins,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 6,
    },
    ...(googleId && googleSecret
      ? {
          socialProviders: {
            google: {
              clientId: googleId,
              clientSecret: googleSecret,
            },
          },
        }
      : {}),
    user: {
      additionalFields: {
        role: { type: 'string', required: false, defaultValue: 'user', input: true },
        phone: { type: 'string', required: false, defaultValue: '', input: true },
        district: { type: 'string', required: false, defaultValue: '', input: true },
        address: { type: 'string', required: false, defaultValue: '', input: true },
        farmName: { type: 'string', required: false, defaultValue: '', input: true },
        isVerified: { type: 'boolean', required: false, defaultValue: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const safeRole = user.role === 'operator' ? 'operator' : 'user';
            return {
              data: {
                ...user,
                role: safeRole,
                isVerified: false,
              },
            };
          },
        },
      },
    },
  });

  return authInstance;
}
