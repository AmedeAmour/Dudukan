import { createSupabaseAdmin, getUserFromRequest } from '../_utils/supabaseAdmin.js';
import { enforceRateLimit, readJsonBody, sendJson, HttpError } from '../_utils/http.js';
import { hardDeleteWithRpc, hardDeleteWithAuthApi } from '../../server/admin/delete-user.js';

// Lets a signed-in user permanently delete their own account and all their data
// (required by Google Play). The user must type the word SUPPRIMER to confirm.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Methode non autorisee.' });
  }

  if (!enforceRateLimit(req, res, {
    key: `account-delete:${req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown'}`,
    limit: 5,
    windowMs: 60_000,
  })) return;

  try {
    const supabase = createSupabaseAdmin();
    const { user, error: userError } = await getUserFromRequest(req, supabase);
    if (userError || !user) return sendJson(res, 401, { error: 'Session requise.' });

    const { body } = await readJsonBody(req, { maxBytes: 4 * 1024 });
    if (String(body?.confirm || '').trim().toUpperCase() !== 'SUPPRIMER') {
      return sendJson(res, 400, { error: 'Confirmation manquante.' });
    }

    // Profile photos are stored as "<userId>-<timestamp>.<ext>" in the avatars bucket.
    try {
      const { data: files } = await supabase.storage.from('avatars').list('', { search: user.id, limit: 100 });
      const names = (files || []).map(f => f.name).filter(name => name.startsWith(`${user.id}-`));
      if (names.length > 0) await supabase.storage.from('avatars').remove(names);
    } catch (storageError) {
      console.warn('Avatar cleanup failed:', storageError?.message);
    }

    const rpcDeleted = await hardDeleteWithRpc(supabase, user.id);
    if (!rpcDeleted) {
      await hardDeleteWithAuthApi(supabase, user.id);
    }

    console.info('Account self-deleted', { userId: user.id });
    return sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error('Account delete error:', error);
    if (error instanceof HttpError) {
      return sendJson(res, error.statusCode, { error: error.message, code: error.code });
    }
    return sendJson(res, 500, { error: 'Erreur suppression du compte.' });
  }
}
