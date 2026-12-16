import * as service from './payment.service.js';
import { handler } from '../../utils/http.js';
export const success = handler((req) => service.success(req.body));
export const mock = handler((req) => service.mock(req.query.tranId));
export const fail = handler((req) => service.fail(req.body.tran_id));
export const cancel = handler((req) => service.cancel(req.body.tran_id));
export const mine = handler((req) => service.mine(req.dbUser.email));
