import { createSupabaseAdmin, getUserFromRequest } from '../_utils/supabaseAdmin.js';
import { enforceRateLimit, sendJson } from '../_utils/http.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Methode non autorisee.' });
  }

  if (!enforceRateLimit(req, res, {
    key: `activity:${req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown'}`,
    limit: 30,
    windowMs: 60_000,
  })) return;

  try {
    const supabase = createSupabaseAdmin();
    const { user, error: userError } = await getUserFromRequest(req, supabase);
    if (userError || !user) {
      return sendJson(res, 401, { error: 'Session requise.' });
    }

    const { error } = await supabase
      .from('user_activity_events')
      .insert({
        user_id: user.id,
        event_type: 'app_open',
      });

    if (error) throw error;

    return sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error('Activity logging error:', error);
    return sendJson(res, 500, { error: 'Erreur journal activite.' });
  }
}
