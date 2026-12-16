import { check, pick } from '../../utils/http.js';
import { fromNodeHeaders } from 'better-auth/node';
import { getAuth } from '../../lib/auth.js';
import { getNativeDb } from '../../db.js';
import { signToken } from '../../middlewares/auth.js';
const users = () => getNativeDb().collection('user');
export async function session(headers) {
  const session = await getAuth().api.getSession({ headers: fromNodeHeaders(headers) });
  check(session, 'Sign in required', 401);
  const user = await users().findOne({ email: session.user.email });
  check(user, 'User not found', 401);
  const { _id, email, name, role } = user;
  return { token: signToken({ _id: String(_id), email, name, role }), user };
}
export async function update(email, body) {
  const current = await users().findOne({ email });
  check(current, 'User not found', 404);
  const fields = ['name', 'image', 'phone', 'district', 'address'];
  if (current.role === 'operator') fields.push('farmName');
  const data = pick(body, fields);
  check(
    Object.values(data).every((v) => typeof v === 'string') &&
      (!('name' in data) || data.name.trim()),
    'Invalid profile',
  );
  const user = await users().findOneAndUpdate(
    { email },
    { $set: { ...data, updatedAt: new Date() } },
    { returnDocument: 'after' },
  );
  return { user };
}
