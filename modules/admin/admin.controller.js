import * as service from './admin.service.js';
import { handler } from '../../utils/http.js';
export const stats = handler(() => service.stats());
export const users = handler((req) => service.users(req.query));
export const verify = handler((req) => service.verify(req.params.id, req.body));
export const batches = handler((req) => service.batches(req.query));
export const payments = handler((req) => service.payments(req.query));
