import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  KeyRound,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  Users,
  UserX
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_PLUS_PLAN, MIN_PLUS_PLAN_AMOUNT, normalizePlusPlan } from '../config/plusPlan';
import { supabase } from '../supabaseClient';

const initialStats = {
  users: 0,
  activeUsers: 0,
  activePremium: 0,
  paidUsers: 0,
  pendingOrProblemPayments: 0,
};

const initialList = {
  view: 'users',
  page: 1,
  pageSize: 10,
  total: 0,
  totalPages: 1,
  items: [],
};

const listLabels = {
  users: {
    title: 'Utilisateurs',
    subtitle: 'Les 10 comptes les plus recents, avec leur statut premium.',
  },
  active: {
    title: 'Utilisateurs actifs',
    subtitle: 'Comptes ayant eu une connexion ou une synchronisation recente sur les 30 derniers jours.',
  },
  premium: {
    title: 'Premium actifs',
    subtitle: 'Les comptes qui ont actuellement acces a Dudukan Plus.',
  },
  paid: {
    title: 'Paiements faits',
    subtitle: 'Les paiements FedaPay confirmes ou deja traites.',
  },
  issues: {
    title: 'Paiements a verifier',
    subtitle: 'Les paiements encore en attente, expires, annules ou incomplets.',
  },
};

const formatNumber = (value) => new Intl.NumberFormat('fr-FR').format(Number(value || 0));

const formatMoney = (amount, currency) => {
  if (amount === null || amount === undefined || amount === '') return '-';
  return `${formatNumber(amount)} ${currency || ''}`.trim();
};

const formatDate = (value) => {
  if (!value) return '-';
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
};

const getStatusLabel = (status) => {
  const labels = {
    approved: 'Approuve',
    pending: 'En attente',
    revoked: 'Retire',
    canceled: 'Annule',
    cancelled: 'Annule',
    failed: 'Echec',
    expired: 'Expire',
    none: 'Aucun',
  };
  return labels[status] || status || '-';
};

const adminStyles = `
  .admin-shell {
    width: 100% !important;
    max-width: none !important;
    min-height: 100vh;
    background: var(--bg-main);
    padding: 28px;
  }

  .admin-page {
    width: min(100%, 1180px);
    margin: 0 auto;
  }

  .admin-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    margin-bottom: 22px;
  }

  .admin-header h1 {
    font-size: 34px;
    line-height: 1.05;
    font-weight: 900;
    margin: 10px 0 6px;
    color: var(--navy);
  }

  .admin-header p {
    max-width: 680px;
    color: var(--text-light);
    font-size: 14px;
    line-height: 1.5;
  }

  .admin-stats-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 14px;
    margin-bottom: 18px;
  }

  .admin-stat-panel {
    grid-column: 1 / -1;
    background: var(--white);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-soft);
    padding: 20px;
  }

  .admin-stat-button {
    width: 100%;
    min-height: 112px;
    text-align: left;
    border: 1.5px solid rgba(26, 43, 72, 0.08);
    background: var(--white);
    border-radius: var(--radius-md);
    padding: 16px;
    box-shadow: var(--shadow-soft);
    cursor: pointer;
    transition: transform 0.15s ease, border-color 0.15s ease;
  }

  .admin-stat-button:hover {
    transform: translateY(-1px);
    border-color: rgba(37, 99, 235, 0.24);
  }

  .admin-stat-button.is-active {
    border-color: var(--accent-blue);
  }

  .admin-stat-content {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .admin-stat-icon {
    width: 42px;
    height: 42px;
    border-radius: 50%;
    background: rgba(37, 99, 235, 0.09);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .admin-stat-label {
    display: block;
    color: var(--text-light);
    font-size: 12px;
    font-weight: 800;
    margin-bottom: 6px;
  }

  .admin-stat-value {
    display: block;
    font-size: 27px;
    line-height: 1;
    font-weight: 900;
  }

  .admin-tools-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px;
    align-items: start;
  }

  .admin-panel {
    background: var(--white);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-soft);
    padding: 20px;
  }

  .admin-panel + .admin-panel {
    margin-top: 18px;
  }

  .admin-section-title {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    margin-bottom: 16px;
  }

  .admin-section-icon {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: var(--accent-blue-light);
    color: var(--accent-blue);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .admin-section-title h2 {
    font-size: 19px;
    font-weight: 900;
    color: var(--navy);
    margin-bottom: 2px;
  }

  .admin-section-title p {
    color: var(--text-light);
    font-size: 12.5px;
    line-height: 1.45;
  }

  .admin-form-grid {
    display: grid;
    grid-template-columns: 1fr 52px;
    gap: 10px;
  }

  .admin-settings-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 12px;
  }

  .admin-list-header,
  .admin-list-row {
    display: grid;
    grid-template-columns: minmax(240px, 1.3fr) minmax(120px, 0.68fr) minmax(130px, 0.75fr) minmax(150px, 0.78fr) minmax(94px, 0.48fr);
    gap: 12px;
    align-items: center;
  }

  .admin-list-header {
    padding: 0 12px 10px;
    color: var(--text-light);
    font-size: 11px;
    font-weight: 900;
    text-transform: uppercase;
  }

  .admin-list-row {
    padding: 13px 12px;
    border-radius: var(--radius-sm);
    background: rgba(26, 43, 72, 0.04);
    margin-bottom: 9px;
  }

  .admin-list-row strong {
    color: var(--navy);
    font-size: 13.5px;
    overflow-wrap: anywhere;
  }

  .admin-list-row span,
  .admin-list-row p {
    color: var(--text-light);
    font-size: 12.5px;
  }

  .admin-status-pill {
    display: inline-flex;
    align-items: center;
    width: fit-content;
    min-height: 28px;
    border-radius: 999px;
    padding: 5px 10px;
    background: rgba(26, 43, 72, 0.07);
    color: var(--navy);
    font-size: 12px;
    font-weight: 800;
  }

  .admin-pagination {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 12px;
  }

  .admin-page-button {
    border: 1.5px solid rgba(26, 43, 72, 0.15);
    background: var(--white);
    color: var(--navy);
    border-radius: var(--radius-sm);
    min-height: 42px;
    padding: 0 12px;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 800;
    cursor: pointer;
  }

  .admin-page-button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .admin-danger-button {
    border: 1.5px solid rgba(239, 68, 68, 0.2);
    background: rgba(239, 68, 68, 0.08);
    color: var(--accent-red);
    border-radius: var(--radius-sm);
    min-height: 36px;
    padding: 0 10px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    font-size: 12px;
    font-weight: 900;
    cursor: pointer;
  }

  .admin-danger-button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .admin-warning-button {
    border: 1.5px solid rgba(245, 158, 11, 0.24);
    background: rgba(245, 158, 11, 0.1);
    color: var(--accent-orange);
    border-radius: var(--radius-sm);
    min-height: 36px;
    padding: 0 10px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    font-size: 12px;
    font-weight: 900;
    cursor: pointer;
  }

  .admin-activity-history {
    margin-top: 7px;
    color: var(--text-light);
    font-size: 11.5px;
    line-height: 1.45;
  }

  .admin-alert {
    border-radius: var(--radius-md);
    padding: 14px 16px;
    margin-bottom: 14px;
    font-size: 13px;
    font-weight: 800;
    display: flex;
    gap: 10px;
    align-items: center;
  }

  @media (max-width: 980px) {
    .admin-shell {
      padding: 22px 16px 34px;
    }

    .admin-stats-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .admin-tools-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 620px) {
    .admin-shell {
      padding: 18px 12px 30px;
    }

    .admin-header {
      align-items: flex-start;
    }

    .admin-header h1 {
      font-size: 28px;
    }

    .admin-stats-grid,
    .admin-settings-grid {
      grid-template-columns: 1fr;
    }

    .admin-stat-button {
      min-height: 92px;
    }

    .admin-list-header {
      display: none;
    }

    .admin-list-row {
      grid-template-columns: 1fr;
      gap: 7px;
    }

    .admin-pagination {
      flex-direction: column;
      align-items: stretch;
    }

    .admin-page-button {
      justify-content: center;
    }
  }
`;

const StatCard = ({ active, icon: Icon, label, value, tone = 'var(--navy)', onClick }) => (
  <button
    type="button"
    className={`admin-stat-button${active ? ' is-active' : ''}`}
    onClick={onClick}
  >
    <div className="admin-stat-content">
      <div className="admin-stat-icon" style={{ color: tone }}>
        <Icon size={20} />
      </div>
      <div>
        <span className="admin-stat-label">{label}</span>
        <strong className="font-outfit admin-stat-value" style={{ color: tone }}>
          {value}
        </strong>
      </div>
    </div>
  </button>
);

const SectionTitle = ({ icon: Icon, title, subtitle }) => (
  <div className="admin-section-title">
    <div className="admin-section-icon">
      <Icon size={18} />
    </div>
    <div>
      <h2 className="font-outfit">{title}</h2>
      {subtitle && <p>{subtitle}</p>}
    </div>
  </div>
);

const Admin = () => {
  const { session, signOut } = useAuth();
  const [email, setEmail] = useState('');
  const [stats, setStats] = useState(initialStats);
  const [list, setList] = useState(initialList);
  const [activeList, setActiveList] = useState('users');
  const [expandedList, setExpandedList] = useState(null);
  const [listPage, setListPage] = useState(1);
  const [account, setAccount] = useState(null);
  const [plusPlan, setPlusPlan] = useState(DEFAULT_PLUS_PLAN);
  const [androidPayments, setAndroidPayments] = useState(true);
  const [androidSaving, setAndroidSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [listLoading, setListLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionLoading, setActionLoading] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const sessionAccessToken = session?.access_token;

  const authHeaders = useMemo(() => ({
    Authorization: `Bearer ${sessionAccessToken}`,
    'Content-Type': 'application/json',
  }), [sessionAccessToken]);

  const requestJson = useCallback(async (url, options = {}) => {
    const { timeoutMs = 20000, ...fetchOptions } = options;
    const controller = timeoutMs ? new AbortController() : null;
    const timeoutId = controller
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : null;

    const { data: sessionResult } = await supabase.auth.getSession();
    const buildRequest = (accessToken) => ({
      ...fetchOptions,
      signal: controller?.signal,
      headers: {
        ...(fetchOptions.headers || {}),
        Authorization: `Bearer ${accessToken}`,
      },
    });

    try {
      let accessToken = sessionResult?.session?.access_token || sessionAccessToken;
      let response = await fetch(url, buildRequest(accessToken));

      if (response.status === 401) {
        const { data: refreshed } = await supabase.auth.refreshSession();
        accessToken = refreshed?.session?.access_token || accessToken;
        response = await fetch(url, buildRequest(accessToken));
      }

      const text = await response.text();
      let data;
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        throw new Error('Le serveur admin ne renvoie pas une reponse JSON valide.');
      }
      if (!response.ok) throw new Error(data?.error || 'Action impossible.');
      return data;
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error('Le serveur admin met trop de temps a repondre. Reessayez dans quelques secondes.', {
          cause: err,
        });
      }
      throw err;
    } finally {
      if (timeoutId) window.clearTimeout(timeoutId);
    }
  }, [sessionAccessToken]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const settingsData = await requestJson('/api/admin/app-settings');
      setPlusPlan(normalizePlusPlan(settingsData.plusPlan || {}));
      setAndroidPayments(settingsData.androidPayments !== false);
    } catch (err) {
      setError(err.message || 'Chargement admin impossible.');
    } finally {
      setLoading(false);
    }
  }, [requestJson]);

  const loadList = useCallback(async () => {
    setListLoading(true);
    setError('');
    try {
      const statsData = await requestJson(`/api/admin/stats?view=${activeList}&page=${listPage}`);
      setStats(statsData.totals || initialStats);
      setList(statsData.list || initialList);
    } catch (err) {
      setError(err.message || 'Chargement de la liste impossible.');
    } finally {
      setListLoading(false);
    }
  }, [activeList, listPage, requestJson]);

  useEffect(() => {
    if (session?.access_token) loadDashboard();
  }, [loadDashboard, session?.access_token]);

  useEffect(() => {
    if (session?.access_token) loadList();
  }, [loadList, session?.access_token]);

  const selectList = (view) => {
    if (expandedList === view) {
      setExpandedList(null);
      return;
    }

    setActiveList(view);
    setExpandedList(view);
    setListPage(1);
  };

  const searchAccount = useCallback(async (event) => {
    if (event) event.preventDefault();
    setSearching(true);
    setError('');
    setNotice('');
    setAccount(null);
    try {
      const data = await requestJson(`/api/admin/account-access?email=${encodeURIComponent(email.trim())}`);
      setAccount(data);
    } catch (err) {
      setError(err.message || 'Compte introuvable.');
    } finally {
      setSearching(false);
    }
  }, [email, requestJson]);

  const runAccessAction = async (action, label) => {
    const targetEmail = account?.user?.email || email.trim();
    const confirmed = window.confirm(`${label} pour ${targetEmail} ?`);
    if (!confirmed) return;

    setActionLoading(action);
    setError('');
    setNotice('');
    try {
      await requestJson(`/api/admin/${action}`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ email: targetEmail }),
      });
      setNotice(`${label} effectue.`);
      await searchAccount();
      await loadList();
    } catch (err) {
      setError(err.message || 'Action impossible.');
    } finally {
      setActionLoading('');
    }
  };

  const deleteUser = async (item) => {
    const confirmed = window.confirm(`Voulez-vous vraiment supprimer le compte ${item.email} ? Cette action supprime son acces a l'application.`);
    if (!confirmed) return;

    setActionLoading(`delete-${item.userId}`);
    setError('');
    setNotice('');
    try {
      await requestJson('/api/admin/delete-user', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ userId: item.userId, email: item.email }),
        timeoutMs: 30000,
      });
      setNotice(`Compte ${item.email} supprime.`);
      if (account?.user?.id === item.userId) setAccount(null);
      setList((current) => ({
        ...current,
        total: Math.max(0, (current.total || 0) - 1),
        items: (current.items || []).filter((row) => row.userId !== item.userId),
      }));
      setListPage(1);
      const statsData = await requestJson(`/api/admin/stats?view=${activeList}&page=1`);
      setStats(statsData.totals || initialStats);
      setList(statsData.list || initialList);
    } catch (err) {
      setError(err.message || 'Suppression impossible.');
    } finally {
      setActionLoading('');
    }
  };

  const revokePremium = async (item) => {
    const confirmed = window.confirm(`Voulez-vous vraiment retirer Dudukan Plus a ${item.email} ?`);
    if (!confirmed) return;

    setActionLoading(`revoke-${item.userId}`);
    setError('');
    setNotice('');
    try {
      await requestJson('/api/admin/revoke-plus', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ userId: item.userId, email: item.email }),
      });
      setNotice(`Acces Dudukan Plus retire pour ${item.email}.`);
      setListPage(1);
      const statsData = await requestJson(`/api/admin/stats?view=${activeList}&page=1`);
      setStats(statsData.totals || initialStats);
      setList(statsData.list || initialList);
    } catch (err) {
      setError(err.message || 'Retrait impossible.');
    } finally {
      setActionLoading('');
    }
  };

  const updatePlusPlanField = (field, value) => {
    setPlusPlan((current) => ({
      ...current,
      [field]: field === 'amount' || field === 'originalAmount' ? Number(value) : value,
    }));
  };

  // Remote switch: shows or hides the FedaPay payment inside the Play Store app, without a new app version.
  const toggleAndroidPayments = async () => {
    const next = !androidPayments;
    if (!window.confirm(next
      ? 'Réactiver le paiement dans l’app Android (Play Store) ?'
      : 'Couper le paiement dans l’app Android ? Le bouton de paiement et les prix disparaissent de l’app Play Store. Le site web ne change pas.')) return;
    setAndroidSaving(true); setError(''); setNotice('');
    try {
      const data = await requestJson('/api/admin/app-settings', { method: 'POST', headers: authHeaders, body: JSON.stringify({ androidPayments: next }) });
      setAndroidPayments(data.androidPayments !== false);
      setNotice(next ? 'Paiement réactivé dans l’app Android.' : 'Paiement coupé dans l’app Android.');
    } catch (err) {
      setError(err.message || 'Changement impossible.');
    } finally {
      setAndroidSaving(false);
    }
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const data = await requestJson('/api/admin/app-settings', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ plusPlan }),
      });
      setPlusPlan(normalizePlusPlan(data.plusPlan || plusPlan));
      setNotice('Parametres Dudukan Plus enregistres.');
    } catch (err) {
      setError(err.message || 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const renderListRow = (item) => {
    if (item.type === 'payment') {
      return (
        <div className="admin-list-row" key={item.id || `${item.userId}-${item.updatedAt}`}>
          <div>
            <strong>{item.email}</strong>
            <p>{item.provider || '-'}</p>
          </div>
          <span className="admin-status-pill">{getStatusLabel(item.status)}</span>
          <span>{formatMoney(item.amount, item.currency)}</span>
          <span>{formatDate(item.updatedAt)}</span>
          <span>-</span>
        </div>
      );
    }

    const isUsersList = activeList === 'users';
    const isActiveList = activeList === 'active';
    const isPremiumList = activeList === 'premium';

    return (
      <div className="admin-list-row" key={item.userId}>
        <div>
          <strong>{item.email}</strong>
          <p>Inscrit: {formatDate(item.createdAt)}</p>
          {isActiveList && (
            <div className="admin-activity-history">
              {(item.recentActivityAt || []).length > 0
                ? `Dernieres activites: ${(item.recentActivityAt || []).slice(0, 10).map(formatDate).join(' | ')}`
                : 'Historique detaille disponible apres les prochaines ouvertures de l app.'}
            </div>
          )}
        </div>
        <span className="admin-status-pill">{item.isPremium ? 'Premium actif' : 'Gratuit'}</span>
        <span>{item.hasPaid ? 'Paiement trouve' : 'Aucun paiement'}</span>
        <span>{formatDate(activeList === 'active' ? item.lastActivityAt : item.lastSignInAt)}</span>
        {isUsersList && (
          <button
            type="button"
            className="admin-danger-button"
            disabled={actionLoading === `delete-${item.userId}`}
            onClick={() => deleteUser(item)}
          >
            <Trash2 size={14} /> Supprimer
          </button>
        )}
        {isPremiumList && (
          <button
            type="button"
            className="admin-warning-button"
            disabled={actionLoading === `revoke-${item.userId}`}
            onClick={() => revokePremium(item)}
          >
            <UserX size={14} /> Retirer
          </button>
        )}
        {!isUsersList && !isPremiumList && <span>-</span>}
      </div>
    );
  };

  const renderExpandedPanel = (view) => {
    if (expandedList !== view) return null;
    const listCopy = listLabels[view] || listLabels.users;

    return (
      <section className="admin-stat-panel">
        <SectionTitle icon={view === 'active' ? Activity : Users} title={listCopy.title} subtitle={listCopy.subtitle} />
        <div className="admin-list-header">
          <span>E-mail</span>
          <span>Statut</span>
          <span>{view === 'users' || view === 'active' || view === 'premium' ? 'Paiement' : 'Montant'}</span>
          <span>{view === 'active' ? 'Derniere activite' : (view === 'users' || view === 'premium' ? 'Derniere connexion' : 'Date')}</span>
          <span>Action</span>
        </div>

        {listLoading && (
          <p style={{ color: 'var(--text-light)', fontSize: '13px' }}>Chargement...</p>
        )}

        {!listLoading && list.items.length === 0 && (
          <p style={{ color: 'var(--text-light)', fontSize: '13px' }}>Aucune donnee a afficher.</p>
        )}

        {!listLoading && list.items.map(renderListRow)}

        <div className="admin-pagination">
          <button
            type="button"
            className="admin-page-button"
            disabled={listLoading || list.page <= 1}
            onClick={() => setListPage((current) => Math.max(1, current - 1))}
          >
            <ChevronLeft size={17} /> Precedent
          </button>
          <span style={{ color: 'var(--text-light)', fontSize: '12px', fontWeight: 800, textAlign: 'center' }}>
            Page {list.page} / {list.totalPages} - {formatNumber(list.total)} element(s)
          </span>
          <button
            type="button"
            className="admin-page-button"
            disabled={listLoading || list.page >= list.totalPages}
            onClick={() => setListPage((current) => current + 1)}
          >
            Suivant <ChevronRight size={17} />
          </button>
        </div>
      </section>
    );
  };

  return (
    <div className="app-container admin-shell">
      <style>{adminStyles}</style>
      <div className="admin-page">
        <header className="admin-header">
          <div>
            <span className="badge badge-blue" style={{ fontWeight: 800 }}>ADMIN</span>
            <h1 className="font-outfit">Espace Admin</h1>
            <p>
              Pilotage des acces premium, paiements et utilisateurs sans consulter les donnees financieres des comptes.
            </p>
          </div>
          <button
            type="button"
            onClick={signOut}
            style={{
              border: 'none',
              background: 'var(--white)',
              color: 'var(--text-light)',
              borderRadius: '50%',
              width: '44px',
              height: '44px',
              boxShadow: 'var(--shadow-soft)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
            title="Se deconnecter"
          >
            <KeyRound size={18} />
          </button>
        </header>

        {error && (
          <div className="admin-alert" style={{ background: 'var(--accent-red-light)', color: 'var(--accent-red)' }}>
            <AlertCircle size={18} /> {error}
          </div>
        )}

        {notice && (
          <div className="admin-alert" style={{ background: 'var(--emerald-light)', color: 'var(--emerald)' }}>
            <CheckCircle size={18} /> {notice}
          </div>
        )}

        <section className="admin-stats-grid">
          <StatCard active={expandedList === 'users'} icon={Users} label="Utilisateurs" value={listLoading && activeList === 'users' ? '...' : formatNumber(stats.users)} onClick={() => selectList('users')} />
          {renderExpandedPanel('users')}
          <StatCard active={expandedList === 'active'} icon={Activity} label="Utilisateurs actifs" value={listLoading && activeList === 'active' ? '...' : formatNumber(stats.activeUsers)} tone="var(--accent-blue)" onClick={() => selectList('active')} />
          {renderExpandedPanel('active')}
          <StatCard active={expandedList === 'premium'} icon={ShieldCheck} label="Premium actifs" value={listLoading && activeList === 'premium' ? '...' : formatNumber(stats.activePremium)} tone="var(--emerald)" onClick={() => selectList('premium')} />
          {renderExpandedPanel('premium')}
          <StatCard active={expandedList === 'paid'} icon={CreditCard} label="Paiements faits" value={listLoading && activeList === 'paid' ? '...' : formatNumber(stats.paidUsers)} tone="var(--accent-blue)" onClick={() => selectList('paid')} />
          {renderExpandedPanel('paid')}
          <StatCard active={expandedList === 'issues'} icon={Clock} label="A verifier" value={listLoading && activeList === 'issues' ? '...' : formatNumber(stats.pendingOrProblemPayments)} tone="var(--accent-orange)" onClick={() => selectList('issues')} />
          {renderExpandedPanel('issues')}
        </section>

        <div className="admin-tools-grid">
          <aside>
            <section className="admin-panel">
              <SectionTitle icon={Search} title="Gestion d'un acces" subtitle="Rechercher par e-mail pour activer ou retirer Dudukan Plus." />
              <form onSubmit={searchAccount}>
                <label className="label">E-mail du compte</label>
                <div className="admin-form-grid">
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="client@email.com"
                    required
                  />
                  <button
                    type="submit"
                    disabled={searching}
                    style={{
                      border: 'none',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--navy)',
                      color: 'white',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: searching ? 'wait' : 'pointer',
                    }}
                    title="Rechercher"
                  >
                    {searching ? <RefreshCw size={19} className="spin" /> : <Search size={19} />}
                  </button>
                </div>
              </form>

              {account && (
                <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ padding: '12px', background: 'rgba(26,43,72,0.04)', borderRadius: 'var(--radius-sm)' }}>
                    <strong style={{ display: 'block', color: 'var(--navy)', fontSize: '13px', overflowWrap: 'anywhere' }}>{account.user.email}</strong>
                    <p style={{ color: 'var(--text-light)', fontSize: '12px', marginTop: '5px' }}>
                      Acces Plus: {account.access.isPremium ? 'actif' : 'inactif'} - Paiement: {account.access.hasPaid ? 'trouve' : 'non trouve'} - Dernier statut: {getStatusLabel(account.access.lastPaymentStatus)}
                    </p>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={!!actionLoading}
                      onClick={() => runAccessAction('grant-plus', 'Activation Dudukan Plus')}
                    >
                      <UserCheck size={18} /> Activer
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={!!actionLoading}
                      onClick={() => runAccessAction('revoke-plus', 'Retrait Dudukan Plus')}
                    >
                      <UserX size={18} /> Retirer
                    </button>
                  </div>

                  {account.purchases?.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {account.purchases.map((purchase) => (
                        <div key={`${purchase.provider}-${purchase.updatedAt}`} style={{ fontSize: '12px', color: 'var(--text-light)', display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                          <span>{purchase.provider} - {getStatusLabel(purchase.status)}</span>
                          <span>{formatDate(purchase.updatedAt)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="admin-panel">
              <SectionTitle icon={SlidersHorizontal} title="Paiement dans l'app Android" subtitle="Interrupteur à distance pour la version Play Store. Le site web garde toujours le paiement." />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                <p style={{ fontSize: '14px', lineHeight: 1.5 }}>
                  État actuel : <strong style={{ color: androidPayments ? 'var(--emerald)' : 'var(--accent-red)' }}>{androidPayments ? 'paiement visible dans l’app' : 'paiement coupé dans l’app'}</strong>.
                  {' '}En cas d’avertissement de Google, coupez-le ici : l’app ne montre plus ni prix ni bouton de paiement.
                </p>
                <button type="button" className={androidPayments ? 'btn-secondary' : 'btn-primary'} disabled={androidSaving} onClick={toggleAndroidPayments} style={{ width: 'auto', padding: '0 18px' }}>
                  {androidSaving ? 'Un instant…' : androidPayments ? 'Couper le paiement' : 'Réactiver le paiement'}
                </button>
              </div>
            </section>

            <section className="admin-panel">
              <SectionTitle icon={SlidersHorizontal} title="Parametres Plus" subtitle="Ces champs alimentent l'offre premium visible dans l'application." />
              <form onSubmit={saveSettings}>
                <div className="admin-settings-grid">
                  <div>
                    <label className="label">Prix a payer</label>
                    <input
                      type="number"
                      min={MIN_PLUS_PLAN_AMOUNT}
                      step="1"
                      value={plusPlan.amount}
                      onChange={(event) => updatePlusPlanField('amount', event.target.value)}
                    />
                    <p style={{ color: 'var(--text-light)', fontSize: '11px', lineHeight: 1.35, marginTop: '6px' }}>
                      Minimum test: {formatMoney(MIN_PLUS_PLAN_AMOUNT, plusPlan.currency)} pour eviter un refus du paiement.
                    </p>
                  </div>
                  <div>
                    <label className="label">Prix normal</label>
                    <input type="number" min="1" value={plusPlan.originalAmount} onChange={(event) => updatePlusPlanField('originalAmount', event.target.value)} />
                  </div>
                </div>

                <div className="admin-settings-grid">
                  <div>
                    <label className="label">Devise</label>
                    <input value={plusPlan.currency} onChange={(event) => updatePlusPlanField('currency', event.target.value)} />
                  </div>
                  <div>
                    <label className="label">Code offre</label>
                    <input value={plusPlan.code} onChange={(event) => updatePlusPlanField('code', event.target.value)} />
                  </div>
                </div>

                <label className="label">Titre</label>
                <input value={plusPlan.headline} onChange={(event) => updatePlusPlanField('headline', event.target.value)} style={{ marginBottom: '12px' }} />

                <label className="label">Sous-titre</label>
                <textarea
                  value={plusPlan.subtitle}
                  onChange={(event) => updatePlusPlanField('subtitle', event.target.value)}
                  rows={3}
                  style={{
                    width: '100%',
                    border: '1.5px solid rgba(26,43,72,0.12)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '12px 14px',
                    fontFamily: 'inherit',
                    marginBottom: '12px',
                    resize: 'vertical',
                  }}
                />

                <div className="admin-settings-grid">
                  <div>
                    <label className="label">Libelle offre</label>
                    <input value={plusPlan.offerLabel} onChange={(event) => updatePlusPlanField('offerLabel', event.target.value)} />
                  </div>
                  <div>
                    <label className="label">Note paiement</label>
                    <input value={plusPlan.paymentNote} onChange={(event) => updatePlusPlanField('paymentNote', event.target.value)} />
                  </div>
                </div>

                <button type="submit" className="btn-primary" disabled={loading || saving} style={{ width: '100%' }}>
                  {saving ? <RefreshCw size={18} className="spin" /> : <Save size={18} />}
                  Enregistrer
                </button>
              </form>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default Admin;
