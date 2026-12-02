import { createSupabaseAdmin } from '../../api/_utils/supabaseAdmin.js';
import { requireAdmin, findUserByEmail, writeAdminAudit } from '../../api/_utils/adminAuth.js';
import { HttpError, readJsonBody, sendJson } from '../../api/_utils/http.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Methode non autorisee.' });
  }

  try {
    const supabase = createSupabaseAdmin();
    const { user: adminUser, isAdmin } = await requireAdmin(req, res, supabase);
    if (!isAdmin) return;

    const { body } = await readJsonBody(req, { maxBytes: 16 * 1024 });
    const targetLookup = body.userId
      ? await supabase.auth.admin.getUserById(body.userId)
      : { data: { user: await findUserByEmail(supabase, body.email) }, error: null };
    if (targetLookup.error) throw targetLookup.error;

    const targetUser = targetLookup.data?.user;
    if (!targetUser) return sendJson(res, 404, { error: 'Utilisateur introuvable.' });

    const now = new Date().toISOString();
    const { error: purchaseError } = await supabase
      .from('premium_purchases')
      .update({ status: 'revoked', updated_at: now })
      .eq('user_id', targetUser.id)
      .eq('status', 'approved');

    if (purchaseError) throw purchaseError;

    const nextMetadata = {
      ...(targetUser.user_metadata || {}),
      is_premium: false,
    };
    const { error: metadataError } = await supabase.auth.admin.updateUserById(targetUser.id, {
      user_metadata: nextMetadata,
    });
    if (metadataError) throw metadataError;

    const { count, error: verifyError } = await supabase
      .from('premium_purchases')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', targetUser.id)
      .eq('status', 'approved');
    if (verifyError) throw verifyError;
    if (count > 0) {
      throw new Error('Certains acces premium approuves sont encore actifs.');
    }

    await writeAdminAudit(supabase, adminUser, 'revoke_plus', targetUser.id, {
      email: targetUser.email,
    });

    return sendJson(res, 200, { ok: true, userId: targetUser.id, premiumActive: false });
  } catch (error) {
    console.error('Admin revoke plus error:', error);
    if (error instanceof HttpError) {
      return sendJson(res, error.statusCode, { error: error.message, code: error.code });
    }
    return sendJson(res, 500, { error: 'Erreur retrait Plus.' });
  }
}
