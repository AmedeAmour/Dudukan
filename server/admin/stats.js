import { createSupabaseAdmin } from '../../api/_utils/supabaseAdmin.js';
import { requireAdmin } from '../../api/_utils/adminAuth.js';
import { sendJson } from '../../api/_utils/http.js';

const PAGE_SIZE = 10;
const ACTIVE_WINDOW_DAYS = 30;

const listAllUsers = async (supabase) => {
  const users = [];
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const pageUsers = data?.users || [];
    users.push(...pageUsers);
    if (pageUsers.length < 1000) break;
  }
  return users;
};

const normalizePage = (value) => {
  const page = Number(value || 1);
  return Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
};

const getQuery = (req) => {
  const params = req.query || Object.fromEntries(new URL(req.url, 'http://localhost').searchParams.entries());
  return {
    view: String(params.view || 'users'),
    page: normalizePage(params.page),
  };
};

const getUpdatedAt = (purchase) => purchase?.updated_at || purchase?.created_at || null;

const sortByDateDesc = (left, right, field = 'created_at') => (
  new Date(right?.[field] || 0).getTime() - new Date(left?.[field] || 0).getTime()
);

const getLatestDate = (...values) => {
  const timestamps = values
    .map((value) => new Date(value || 0).getTime())
    .filter((value) => Number.isFinite(value) && value > 0);
  if (timestamps.length === 0) return null;
  return new Date(Math.max(...timestamps)).toISOString();
};

const getRecentActivity = (...groups) => {
  const values = groups.flat().filter(Boolean);
  const unique = [...new Set(values)];
  return unique
    .sort((left, right) => new Date(right || 0).getTime() - new Date(left || 0).getTime())
    .slice(0, 10);
};

const paginate = (items, page) => {
  const start = (page - 1) * PAGE_SIZE;
  return {
    page,
    pageSize: PAGE_SIZE,
    total: items.length,
    totalPages: Math.max(1, Math.ceil(items.length / PAGE_SIZE)),
    items: items.slice(start, start + PAGE_SIZE),
  };
};

const buildUserRows = (users, purchases, activityByUserId, activityEventsByUserId) => {
  const purchasesByUserId = new Map();
  purchases.forEach((purchase) => {
    if (!purchase?.user_id) return;
    const rows = purchasesByUserId.get(purchase.user_id) || [];
    rows.push(purchase);
    purchasesByUserId.set(purchase.user_id, rows);
  });

  return users
    .slice()
    .sort((left, right) => sortByDateDesc(left, right, 'created_at'))
    .map((user) => {
      const userPurchases = purchasesByUserId.get(user.id) || [];
      const activePurchase = userPurchases.find((purchase) => purchase.status === 'approved');
      const paidPurchase = userPurchases.find((purchase) => (
        purchase.provider === 'fedapay'
        && ['approved', 'revoked'].includes(purchase.status)
      ));
      const latestPurchase = userPurchases
        .slice()
        .sort((left, right) => new Date(getUpdatedAt(right) || 0) - new Date(getUpdatedAt(left) || 0))[0];
      const recentActivityAt = getRecentActivity(
        activityEventsByUserId.get(user.id) || [],
        [user.last_sign_in_at, activityByUserId.get(user.id)]
      );

      return {
        type: 'user',
        userId: user.id,
        email: user.email,
        createdAt: user.created_at,
        lastSignInAt: user.last_sign_in_at,
        lastActivityAt: getLatestDate(...recentActivityAt),
        recentActivityAt,
        isPremium: Boolean(activePurchase || user.user_metadata?.is_premium === true),
        hasPaid: Boolean(paidPurchase),
        lastPaymentStatus: latestPurchase?.status || 'none',
        latestPaymentAt: getUpdatedAt(latestPurchase),
      };
    });
};

const buildPaymentRows = (purchases, emailById) => purchases
  .filter((purchase) => purchase?.user_id)
  .slice()
  .sort((left, right) => new Date(getUpdatedAt(right) || 0) - new Date(getUpdatedAt(left) || 0))
  .map((purchase) => ({
    type: 'payment',
    id: purchase.id,
    userId: purchase.user_id,
    email: emailById.get(purchase.user_id) || '-',
    provider: purchase.provider,
    status: purchase.status,
    amount: purchase.amount,
    currency: purchase.currency,
    planCode: purchase.plan_code,
    approvedAt: purchase.approved_at,
    updatedAt: getUpdatedAt(purchase),
  }));

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Methode non autorisee.' });
  }

  try {
    const supabase = createSupabaseAdmin();
    const { isAdmin } = await requireAdmin(req, res, supabase);
    if (!isAdmin) return;

    const { view, page } = getQuery(req);
    const [users, purchasesResult, activityResult, activityEventsResult] = await Promise.all([
      listAllUsers(supabase),
      supabase
        .from('premium_purchases')
        .select('id, user_id, provider, status, amount, currency, plan_code, approved_at, created_at, updated_at')
        .order('updated_at', { ascending: false })
        .range(0, 9999),
      supabase
        .from('user_data')
        .select('id, updated_at')
        .range(0, 9999),
      supabase
        .from('user_activity_events')
        .select('user_id, occurred_at')
        .order('occurred_at', { ascending: false })
        .range(0, 9999),
    ]);

    if (purchasesResult.error) throw purchasesResult.error;
    if (activityResult.error) throw activityResult.error;
    const hasActivityEvents = !activityEventsResult.error;

    const purchases = purchasesResult.data || [];
    const emailById = new Map(users.map((user) => [user.id, user.email]));
    const activityByUserId = new Map((activityResult.data || []).map((row) => [row.id, row.updated_at]));
    const activityEventsByUserId = new Map();
    if (hasActivityEvents) {
      (activityEventsResult.data || []).forEach((row) => {
        if (!row?.user_id || !row?.occurred_at) return;
        const rows = activityEventsByUserId.get(row.user_id) || [];
        if (rows.length < 10) rows.push(row.occurred_at);
        activityEventsByUserId.set(row.user_id, rows);
      });
    }
    const activeSince = Date.now() - (ACTIVE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const userRows = buildUserRows(users, purchases, activityByUserId, activityEventsByUserId);
    const paymentRows = buildPaymentRows(purchases, emailById);
    const premiumRows = userRows.filter((user) => user.isPremium);
    const activeRows = userRows.filter((user) => new Date(user.lastActivityAt || 0).getTime() >= activeSince);
    const paidRows = paymentRows.filter((purchase) => (
      purchase.provider === 'fedapay'
      && ['approved', 'revoked'].includes(purchase.status)
    ));
    const issueRows = paymentRows.filter((purchase) => (
      purchase.provider === 'fedapay'
      && !['approved', 'revoked'].includes(purchase.status)
    ));

    const lists = {
      users: userRows,
      active: activeRows,
      premium: premiumRows,
      paid: paidRows,
      issues: issueRows,
    };

    const selectedView = lists[view] ? view : 'users';

    return sendJson(res, 200, {
      totals: {
        users: userRows.length,
        activeUsers: activeRows.length,
        activePremium: premiumRows.length,
        paidUsers: new Set(paidRows.map((purchase) => purchase.userId)).size,
        pendingOrProblemPayments: issueRows.length,
      },
      list: {
        view: selectedView,
        ...paginate(lists[selectedView], page),
      },
      recentPayments: paymentRows.slice(0, PAGE_SIZE),
    });
  } catch (error) {
    return sendJson(res, 500, { error: error.message || 'Erreur statistiques admin.' });
  }
}
