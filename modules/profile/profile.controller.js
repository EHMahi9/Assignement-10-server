import * as service from './profile.service.js';
import { handler } from '../../utils/http.js';
export const session = handler((req) => service.session(req.headers));
export const update = handler((req) => service.update(req.user.email, req.body));
