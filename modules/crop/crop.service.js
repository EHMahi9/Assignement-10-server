import { check, pick } from '../../utils/http.js';
import Crop from './crop.model.js';
import Batch from '../batch/batch.model.js';
const fields = ['name', 'image', 'category', 'season', 'description', 'isActive'];
export async function list({ activeOnly }) {
  return {
    crops: await Crop.find(activeOnly === 'true' ? { isActive: true } : {}).sort({ name: 1 }),
  };
}
export async function create(body) {
  return { crop: await Crop.create(pick(body, fields)) };
}
export async function edit(id, body) {
  const crop = await Crop.findByIdAndUpdate(
    id,
    { $set: pick(body, fields) },
    { new: true, runValidators: true },
  );
  check(crop, 'Crop not found', 404);
  return { crop };
}
export async function remove(id) {
  check(
    !(await Batch.exists({ cropId: id })),
    'Cannot delete crop because it is used by existing batches. Deactivate it instead.',
  );
  check(await Crop.findByIdAndDelete(id), 'Crop not found', 404);
  return { message: 'Crop deleted' };
}
