import * as service from './operator.service.js';
import { handler } from '../../utils/http.js';
export const stats = handler((req) => service.stats(req.dbUser.email));
