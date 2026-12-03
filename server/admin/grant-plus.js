import crypto from 'node:crypto';
import { createSupabaseAdmin } from '../../api/_utils/supabaseAdmin.js';
import { requireAdmin, findUserByEmail, writeAdminAudit } from '../../api/_utils/adminAuth.js';
import { HttpError, readJsonBody, sendJson } from '../../api/_utils/http.js';
import { getPlusPlan } from '../../api/_utils/plusPlan.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Methode non autorisee.' });
  }

  try {
    const supabase = createSupabaseAdmin();
    const plan = await getPlusPlan(supabase);
    const { user: adminUser, isAdmin } = await requireAdmin(req, res, supabase);
    if (!isAdmin) return;

    const { body } = await readJsonBody(req, { maxBytes: 16 * 1024 });
    const targetUser = await findUserByEmail(supabase, body.email);
    if (!targetUser) return sendJson(res, 404, { error: 'Utilisateur introuvable.' });

    // Admin grants are always lifetime, whatever the public price is.
    const transactionId = `admin-${targetUser.id}-lifetime`;
    const now = new Date().toISOString();
    const payload = {
      user_id: targetUser.id,
      provider: 'admin',
      provider_transaction_id: transactionId,
      provider_reference: `manual:${targetUser.email}`,
      amount: plan.amount,
      currency: plan.currency,
      status: 'approved',
      plan_code: 'lifetime_admin',
      approved_at: now,
      updated_at: now,
      raw_event: {
        action: 'grant',
        source: 'admin',
        admin_email: adminUser.email,
        target_email: targetUser.email,
        audit_id: crypto.randomUUID(),
      },
    };

    const { error: purchaseError } = await supabase
      .from('premium_purchases')
      .upsert(payload, { onConflict: 'provider_transaction_id' });
    if (purchaseError) throw purchaseError;

    const nextMetadata = {
      ...(targetUser.user_metadata || {}),
      is_premium: true,
    };
    const { error: metadataError } = await supabase.auth.admin.updateUserById(targetUser.id, {
      user_metadata: nextMetadata,
      app_metadata: { ...(targetUser.app_metadata || {}), is_premium: true },
    });
    if (metadataError) throw metadataError;

    await writeAdminAudit(supabase, adminUser, 'grant_plus', targetUser.id, {
      email: targetUser.email,
      providerTransactionId: transactionId,
    });

    return sendJson(res, 200, {
      ok: true,
      userId: targetUser.id,
      providerTransactionId: transactionId,
    });
  } catch (error) {
    console.error('Admin grant plus error:', error);
    if (error instanceof HttpError) {
      return sendJson(res, error.statusCode, { error: error.message, code: error.code });
    }
    return sendJson(res, 500, { error: 'Erreur activation Plus.' });
  }
}
