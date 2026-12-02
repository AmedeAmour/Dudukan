import { createSupabaseAdmin } from '../../api/_utils/supabaseAdmin.js';
import { requireAdmin, findUserByEmail, writeAdminAudit } from '../../api/_utils/adminAuth.js';
import { HttpError, readJsonBody, sendJson } from '../../api/_utils/http.js';

const missingRelationCodes = new Set(['42P01', 'PGRST200', 'PGRST202', 'PGRST205']);

const isMissingRelationError = (error) => {
  if (!error) return false;
  const message = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`.toLowerCase();
  return missingRelationCodes.has(error.code)
    || message.includes('could not find the table')
    || message.includes('could not find the function')
    || message.includes('relation')
    && message.includes('does not exist');
};

const deleteWhere = async (supabase, table, column, value) => {
  const { error } = await supabase.from(table).delete().eq(column, value);
  if (isMissingRelationError(error)) return;
  if (error) throw error;
};

const deletePublicUserRows = async (supabase, userId) => {
  const deletions = [
    ['user_activity_events', 'user_id'],
    ['project_contributions', 'user_id'],
    ['premium_transactions', 'user_id'],
    ['milestones', 'user_id'],
    ['projects', 'user_id'],
    ['premium_purchases', 'user_id'],
    ['transactions', 'user_id'],
    ['debts', 'user_id'],
    ['profiles', 'id'],
    ['user_data', 'id'],
    ['admin_users', 'id'],
  ];

  for (const [table, column] of deletions) {
    await deleteWhere(supabase, table, column, userId);
  }
};

export const hardDeleteWithRpc = async (supabase, userId) => {
  const { error } = await supabase.rpc('admin_delete_user_cascade', {
    target_user_id: userId,
  });

  if (isMissingRelationError(error)) return false;
  if (error) throw error;
  return true;
};

export const hardDeleteWithAuthApi = async (supabase, userId) => {
  await deletePublicUserRows(supabase, userId);
  const { error } = await supabase.auth.admin.deleteUser(userId, false);
  if (error) throw error;
};

const isUserStillListed = async (supabase, userId) => {
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;

    const users = data?.users || [];
    if (users.some((user) => user.id === userId)) return true;
    if (users.length < 1000) return false;
  }

  return false;
};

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

    if (!targetUser) {
      return sendJson(res, 404, { error: 'Utilisateur introuvable.' });
    }

    if (targetUser.id === adminUser.id) {
      return sendJson(res, 400, { error: 'Impossible de supprimer le compte admin connecte.' });
    }

    const rpcDeleted = await hardDeleteWithRpc(supabase, targetUser.id);
    if (!rpcDeleted) {
      await hardDeleteWithAuthApi(supabase, targetUser.id);
    }

    if (await isUserStillListed(supabase, targetUser.id)) {
      throw new Error('Le compte existe encore dans Supabase Auth apres la suppression.');
    }

    await writeAdminAudit(supabase, adminUser, 'delete_user', targetUser.id, {
      email: targetUser.email,
    });

    return sendJson(res, 200, {
      ok: true,
      userId: targetUser.id,
      email: targetUser.email,
    });
  } catch (error) {
    console.error('Admin delete user error:', error);
    if (error instanceof HttpError) {
      return sendJson(res, error.statusCode, { error: error.message, code: error.code });
    }
    return sendJson(res, 500, { error: 'Erreur suppression utilisateur.' });
  }
}
