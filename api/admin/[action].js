import accountAccess from '../../server/admin/account-access.js';
import appSettings from '../../server/admin/app-settings.js';
import deleteUser from '../../server/admin/delete-user.js';
import diagnose from '../../server/admin/diagnose.js';
import grantPlus from '../../server/admin/grant-plus.js';
import repairSavingsCategory from '../../server/admin/repair-savings-category.js';
import revokePlus from '../../server/admin/revoke-plus.js';
import stats from '../../server/admin/stats.js';
import syncSavings from '../../server/admin/sync-savings.js';
import { enforceRateLimit, sendJson } from '../_utils/http.js';

const handlers = {
  'account-access': accountAccess,
  'app-settings': appSettings,
  'delete-user': deleteUser,
  diagnose,
  'grant-plus': grantPlus,
  'repair-savings-category': repairSavingsCategory,
  'revoke-plus': revokePlus,
  stats,
  'sync-savings': syncSavings,
};

export default async function handler(req, res) {
  const action = Array.isArray(req.query?.action) ? req.query.action[0] : req.query?.action;
  const routeHandler = handlers[action];

  if (!routeHandler) {
    return sendJson(res, 404, { error: 'Route admin introuvable.' });
  }

  if (!enforceRateLimit(req, res, {
    key: `admin:${req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown'}`,
    limit: 60,
    windowMs: 60_000,
  })) return;

  return routeHandler(req, res);
}
