import * as service from './order.service.js';
import { handler } from '../../utils/http.js';
export const create = handler((req) => service.create(req.dbUser, req.body), 201);
export const mine = handler((req) => service.mine(req.dbUser.email, req.query));
export const details = handler((req) => service.details(req.user.email, req.params.tranId));
export const addReview = handler((req) => service.addReview(req.dbUser.email, req.params.id, req.body));
