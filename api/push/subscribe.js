import webpush from 'web-push';
import { createSupabaseAdmin, getUserFromRequest } from '../_utils/supabaseAdmin.js';
import { enforceRateLimit, readJsonBody, sendJson } from '../_utils/http.js';

const isValidTimeZone = (tz) => {
  if (typeof tz !== 'string' || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
};

// POST: save the browser's push subscription for the signed-in user.
// DELETE: remove it (user turned reminders off).
export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return sendJson(res, 405, { error: 'Methode non autorisee.' });
  }

  if (!enforceRateLimit(req, res, {
    key: `push:${req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown'}`,
    limit: 20,
    windowMs: 60_000,
  })) return;

  try {
    const supabase = createSupabaseAdmin();
    const { user, error: userError } = await getUserFromRequest(req, supabase);
    if (userError || !user) return sendJson(res, 401, { error: 'Session requise.' });

    const { body } = await readJsonBody(req, { maxBytes: 8 * 1024 });
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : '';
    if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000) {
      return sendJson(res, 400, { error: 'Abonnement invalide.' });
    }

    if (req.method === 'DELETE') {
      await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint).eq('user_id', user.id);
      return sendJson(res, 200, { ok: true });
    }

    const p256dh = body?.keys?.p256dh;
    const auth = body?.keys?.auth;
    if (typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) {
      return sendJson(res, 400, { error: 'Abonnement invalide.' });
    }

    const { error } = await supabase.from('push_subscriptions').upsert({
      user_id: user.id,
      endpoint,
      p256dh,
      auth,
      user_agent: String(req.headers['user-agent'] || '').slice(0, 300),
      timezone: isValidTimeZone(body?.timezone) ? body.timezone : null,
    }, { onConflict: 'endpoint' });
    if (error) throw error;

    // "Recevoir un rappel test" in Réglages: send one notification to this device now.
    if (body?.test === true) {
      const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
      const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
      const subject = (process.env.VAPID_SUBJECT || '').trim();
      if (!publicKey || !privateKey || !subject) return sendJson(res, 503, { error: 'Rappels non configures sur le serveur.' });
      webpush.setVapidDetails(subject, publicKey, privateKey);
      await webpush.sendNotification(
        { endpoint, keys: { p256dh, auth } },
        JSON.stringify({ title: 'Rappels activés', body: 'Vous recevrez vos rappels Dudukan ici, même application fermée.', url: '/' }),
        { TTL: 600, urgency: 'high' },
      );
    }

    return sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error('Push subscribe error:', error);
    return sendJson(res, 500, { error: 'Erreur abonnement rappels.' });
  }
}
