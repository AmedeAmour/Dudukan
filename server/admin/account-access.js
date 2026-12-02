import { createSupabaseAdmin } from '../../api/_utils/supabaseAdmin.js';
import { requireAdmin, findUserByEmail } from '../../api/_utils/adminAuth.js';
import { sendJson } from '../../api/_utils/http.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Methode non autorisee.' });
  }

  try {
    const supabase = createSupabaseAdmin();
    const { isAdmin } = await requireAdmin(req, res, supabase);
    if (!isAdmin) return;

    const email = req.query?.email || new URL(req.url, 'http://localhost').searchParams.get('email');
    const targetUser = await findUserByEmail(supabase, email);
    if (!targetUser) {
      return sendJson(res, 404, { error: 'Utilisateur introuvable.' });
    }

    const { data: purchases, error } = await supabase
      .from('premium_purchases')
      .select('provider, status, plan_code, approved_at, created_at, updated_at')
      .eq('user_id', targetUser.id)
      .order('updated_at', { ascending: false });

    if (error) throw error;

    const rows = purchases || [];
    const activePurchase = rows.find((purchase) => purchase.status === 'approved');
    const paidPurchase = rows.find((purchase) => (
      purchase.provider === 'fedapay'
      && ['approved', 'revoked'].includes(purchase.status)
    ));

    return sendJson(res, 200, {
      user: {
        id: targetUser.id,
        email: targetUser.email,
        createdAt: targetUser.created_at,
        lastSignInAt: targetUser.last_sign_in_at,
      },
      access: {
        isPremium: Boolean(activePurchase || targetUser.user_metadata?.is_premium === true),
        hasPaid: Boolean(paidPurchase),
        activeSource: activePurchase?.provider || (targetUser.user_metadata?.is_premium === true ? 'metadata' : null),
        lastPaymentStatus: rows[0]?.status || 'none',
        approvedAt: activePurchase?.approved_at || null,
      },
      purchases: rows.slice(0, 8).map((purchase) => ({
        provider: purchase.provider,
        status: purchase.status,
        planCode: purchase.plan_code,
        approvedAt: purchase.approved_at,
        updatedAt: purchase.updated_at || purchase.created_at,
      })),
    });
  } catch (error) {
    console.error('Admin account access error:', error);
    return sendJson(res, 500, { error: 'Erreur acces admin.' });
  }
}
