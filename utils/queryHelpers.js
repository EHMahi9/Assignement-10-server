import { ObjectId } from 'mongodb';

export function isValidObjectId(id) {
  return typeof id === 'string' && ObjectId.isValid(id) && new ObjectId(id).toString() === id;
}

export function escapeRegex(input = '') {
  return String(input).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parsePagination(query = {}, defaultLimit = 9, maxLimit = 50) {
  const rawPage = Number.parseInt(query.page, 10);
  const rawLimit = Number.parseInt(query.limit, 10);

  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  const skip = (page - 1) * limit;

  return { page, limit, skip };
}
