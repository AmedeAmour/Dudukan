import { createSupabaseAdmin } from '../../api/_utils/supabaseAdmin.js';
import { requireAdmin, writeAdminAudit } from '../../api/_utils/adminAuth.js';
import { HttpError, readJsonBody, sendJson } from '../../api/_utils/http.js';
import { normalizePlusPlan } from '../../api/_utils/plusPlan.js';

export default async function handler(req, res) {
  try {
    const supabase = createSupabaseAdmin();
    const { user: adminUser, isAdmin } = await requireAdmin(req, res, supabase);
    if (!isAdmin) return;

    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('app_settings')
        .select('key,value,updated_at')
        .eq('key', 'plus_plan')
        .maybeSingle();

      if (error) throw error;
      const { data: android } = await supabase.from('app_settings').select('value').eq('key', 'android_payments').maybeSingle();
      return sendJson(res, 200, {
        plusPlan: normalizePlusPlan(data?.value || {}),
        updatedAt: data?.updated_at || null,
        // Paiement FedaPay dans l'app Android (Play Store) : interrupteur à distance.
        androidPayments: android?.value?.enabled !== false,
      });
    }

    if (req.method === 'POST') {
      const { body } = await readJsonBody(req, { maxBytes: 32 * 1024 });

      // Only the Android payment switch: never touch the price settings.
      if (typeof body.androidPayments === 'boolean' && !body.plusPlan) {
        const value = { enabled: body.androidPayments };
        const { error } = await supabase.from('app_settings').upsert({
          key: 'android_payments',
          value,
          description: 'Paiement FedaPay visible dans l’app Android (Play Store).',
          updated_by: adminUser.id,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'key' });
        if (error) throw error;
        await writeAdminAudit(supabase, adminUser, 'update_app_settings', null, { key: 'android_payments', value });
        return sendJson(res, 200, { ok: true, androidPayments: body.androidPayments });
      }

      const plusPlan = normalizePlusPlan(body.plusPlan || body);

      const { error } = await supabase
        .from('app_settings')
        .upsert({
          key: 'plus_plan',
          value: plusPlan,
          description: 'Configuration publique de l’offre Dudukan Plus.',
          updated_by: adminUser.id,
          updated_at: new Date().toISOString(),
        }, {
          onConflict: 'key',
        });

      if (error) throw error;

      await writeAdminAudit(supabase, adminUser, 'update_app_settings', null, {
        key: 'plus_plan',
        plusPlan,
      });

      return sendJson(res, 200, { ok: true, plusPlan });
    }

    return sendJson(res, 405, { error: 'Methode non autorisee.' });
  } catch (error) {
    console.error('Admin settings error:', error);
    if (error instanceof HttpError) {
      return sendJson(res, error.statusCode, { error: error.message, code: error.code });
    }
    return sendJson(res, 500, { error: 'Erreur parametres admin.' });
  }
}
