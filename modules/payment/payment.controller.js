import * as service from './payment.service.js';
import { handler } from '../../utils/http.js';
export const methods = handler(() => service.methods());
export const success = handler((req) => service.success(req.body));
export const fail = handler((req) => service.fail(req.body.tran_id));
export const cancel = handler((req) => service.cancel(req.body.tran_id));
export const stripeSuccess = handler((req) => service.stripeSuccess(req.query));
export const stripeCancel = handler((req) => service.stripeCancel(req.query));
export const mine = handler((req) => service.mine(req.dbUser.email));
