import * as service from './ai.service.js';
import { handler } from '../../utils/http.js';
export const assist = handler((req) => service.assist(req.body));
