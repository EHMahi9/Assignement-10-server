import * as service from './batch.service.js';
import { handler } from '../../utils/http.js';
export const list = handler((req) => service.list(req.query));
export const mine = handler((req) => service.mine(req.dbUser.email));
export const details = handler((req) => service.details(req.params.id));
export const create = handler((req) => service.create(req.dbUser, req.body), 201);
export const edit = handler((req) => service.edit(req.dbUser.email, req.params.id, req.body));
export const remove = handler((req) => service.remove(req.dbUser.email, req.params.id));
export const changeStatus = handler((req) =>
  service.changeStatus(req.dbUser.email, req.params.id, req.body.status),
);
export const orders = handler((req) => service.orders(req.dbUser.email, req.params.id));
