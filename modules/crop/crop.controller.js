import * as service from './crop.service.js';
import { handler } from '../../utils/http.js';
export const list = handler((req) => service.list(req.query));
export const create = handler((req) => service.create(req.body), 201);
export const edit = handler((req) => service.edit(req.params.id, req.body));
export const remove = handler((req) => service.remove(req.params.id));
