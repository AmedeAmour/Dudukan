import { useState, useCallback, useEffect, lazy, Suspense } from 'react';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import Dashboard from './screens/Dashboard';
import Plus from './screens/Plus';
import Budget from './screens/Budget';
import Expenses from './screens/Expenses';
import Debts from './screens/Debts';
import Savings from './screens/Savings';
import Shop from './screens/Shop';
import Family from './screens/Family';
import Onboarding from './screens/Onboarding';
import Groceries from './screens/Groceries';
import Settings from './screens/Settings';
import Auth from './screens/Auth';
const Admin = lazy(() => import('./screens/Admin'));
import BottomNav from './components/BottomNav';
import NotificationObserver from './components/NotificationObserver';
import AppLoader from './components/AppLoader';
import AppLock from './components/AppLock';
import OfflineBanner from './components/OfflineBanner';
const Payment = lazy(() => import('./screens/Payment'));
import { supabase, withTimeout } from './supabaseClient';
import { subscribeToPush } from './NotificationService';

const DEFAULT_ADMIN_EMAILS = ['growpeak.agence@gmail.com'];

const getAllowedAdminEmails = () => {
  const configured = (import.meta.env.VITE_ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  return new Set([...DEFAULT_ADMIN_EMAILS, ...configured]);
};

const isAdminUser = (user) => {
  const email = (user?.email || '').toLowerCase();
  // user_metadata is editable by the user themself: only trust app_metadata (server-only).
  const appMetadata = user?.app_metadata || {};

  return getAllowedAdminEmails().has(email) || appMetadata.role === 'admin';
};

const AdminAccessDenied = ({ user, onSignOut }) => (
  <div className="app-container" style={{ minHeight: '100vh', padding: '32px 20px', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
    <div className="card" style={{ width: '100%', maxWidth: '460px', textAlign: 'center' }}>
      <span className="badge" style={{ color: 'var(--danger)', background: 'rgba(239, 68, 68, 0.1)' }}>ADMIN</span>
      <h1 style={{ margin: '16px 0 8px', color: 'var(--navy)', fontSize: '1.7rem' }}>Acces admin refuse</h1>
      <p style={{ margin: 0, color: 'var(--text-muted)', lineHeight: 1.6 }}>
        Le compte connecte n'est pas autorise a ouvrir l'espace administrateur.
      </p>
      <p style={{ margin: '14px 0 0', color: 'var(--navy)', fontWeight: 700 }}>{user?.email}</p>
      <button type="button" className="btn-secondary" onClick={onSignOut} style={{ marginTop: '22px', width: '100%' }}>
        Se connecter avec le compte admin
      </button>
    </div>
  </div>
);

const MainAppContent = () => {
  const { onboarded, isInitialized, profile, dataLoadError } = useFinance();
  const { session, loading, user } = useAuth();
  const [activeTab, setActiveTab] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'add') return 'expenses';
    const tab = params.get('tab');
    if (['budget', 'expenses', 'debts', 'savings', 'plus', 'shop', 'family', 'groceries'].includes(tab)) return tab;
    // Stay on Plus after a reload: only the user leaves it.
    return localStorage.getItem('dudukan_active_tab') === 'plus' ? 'plus' : 'dashboard';
  });
  const [appMode, setAppMode] = useState('free');
  const [hasPremiumAccess, setHasPremiumAccess] = useState(false);
  const [premiumAccessLoading, setPremiumAccessLoading] = useState(false);
  const [paymentReturnInfo, setPaymentReturnInfo] = useState(null);
  const [renewing, setRenewing] = useState(false);

  const refreshPremiumAccess = useCallback(async () => {
    if (!user?.id) {
      setHasPremiumAccess(false);
      return false;
    }

    // Both checks run at the same time so a bad network costs one wait, not two.
    const accessRequest = navigator.onLine === false
      ? Promise.reject(new TypeError('Failed to fetch (offline)'))
      : withTimeout(supabase.rpc('has_premium_access', { target_user_id: user.id }), 3000);
    accessRequest.catch(() => {});
    let freshUser = user;
    try {
      if (navigator.onLine === false) throw new TypeError('offline');
      const { data: userResult } = await withTimeout(supabase.auth.getUser(), 3000);
      if (userResult?.user?.id === user.id) {
        freshUser = userResult.user;
      }
    } catch {
      freshUser = user;
    }

    // Never trust user_metadata: users can edit it via supabase.auth.updateUser.
    // app_metadata is only writable with the service role key.
    const hasLegacyAccess = freshUser?.app_metadata?.is_premium === true;
    // Offline: reuse the last answer from the server (kept 7 days) so subscribers are not sent to the payment page.
    const cacheKey = `dudukan_plus_access_${user.id}`;
    const cached = () => {
      try { const c = JSON.parse(localStorage.getItem(cacheKey) || 'null'); return Boolean(c?.access && Date.now() - c.at < 7 * 864e5); } catch { return false; }
    };
    try {
      const { data, error } = await accessRequest;
      if (error && /fetch|network/i.test(error.message || '')) {
        const hasAccess = cached() || hasLegacyAccess;
        setHasPremiumAccess(hasAccess);
        return hasAccess;
      }
      const hasAccess = (!error && data === true) || hasLegacyAccess;
      if (!error) localStorage.setItem(cacheKey, JSON.stringify({ access: hasAccess, at: Date.now() }));
      setHasPremiumAccess(hasAccess);
      return hasAccess;
    } catch {
      const hasAccess = cached() || hasLegacyAccess;
      setHasPremiumAccess(hasAccess);
      return hasAccess;
    }
  }, [user]);

  useEffect(() => {
    // Users who last used the old Plus app land directly on the Plus tab.
    if (profile?.app_mode === 'premium') setActiveTab('plus');
  }, [profile]);

  useEffect(() => {
    let cancelled = false;

    const checkAccess = async () => {
      if (!user?.id) {
        setHasPremiumAccess(false);
        return;
      }

      setPremiumAccessLoading(true);
      const hasAccess = await refreshPremiumAccess();
      if (!cancelled) {
        setHasPremiumAccess(hasAccess);
        setPremiumAccessLoading(false);
      }
    };

    checkAccess();
    return () => {
      cancelled = true;
    };
  }, [refreshPremiumAccess, user]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentStatus = params.get('payment') || params.get('status');
    const transactionId = params.get('transaction_id') || params.get('id');

    if (!paymentStatus) return;

    setPaymentReturnInfo({ status: paymentStatus, transactionId });
    setActiveTab('plus');
    refreshPremiumAccess();
  }, [refreshPremiumAccess]);

  useEffect(() => {
    localStorage.setItem('dudukan_active_tab', activeTab === 'plus' ? 'plus' : 'dashboard');
  }, [activeTab]);

  // Scroll to top when the active view changes
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeTab]);

  if (dataLoadError) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg-main)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
        <div className="card" style={{ width: '100%', maxWidth: '430px', padding: '22px', textAlign: 'center' }}>
          <h1 className="font-outfit" style={{ margin: '0 0 10px', color: 'var(--navy)', fontSize: '22px' }}>Synchronisation indisponible</h1>
          <p style={{ margin: '0 0 18px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Vos données n'ont pas été modifiées. Vérifiez votre connexion puis rechargez l'application.
          </p>
          <button type="button" className="btn-primary" onClick={() => window.location.reload()} style={{ width: '100%' }}>
            Recharger mes données
          </button>
        </div>
      </div>
    );
  }

  if (loading || !isInitialized || premiumAccessLoading) {
    return <AppLoader />;
  }

  if (!session) {
    return <Auth />;
  }

  if (!onboarded) {
    return <Onboarding />;
  }

  const params = new URLSearchParams(window.location.search);
  const isLocalPaymentPreview = import.meta.env.DEV && params.get('previewPayment') === '1';

  if (isLocalPaymentPreview) {
    return (
      <Payment
        onBack={() => {
          window.history.replaceState({}, '', window.location.pathname);
          setAppMode('free');
        }}
        onUnlock={() => { window.history.replaceState({}, '', window.location.pathname); setAppMode('free'); setActiveTab('plus'); }}
        onRefreshAccess={refreshPremiumAccess}
        canPreviewPlus
        onPreviewPlus={() => { window.history.replaceState({}, '', window.location.pathname + '?previewPlus=1'); setAppMode('free'); setActiveTab('plus'); }}
        paymentReturnInfo={paymentReturnInfo}
      />
    );
  }

  // The old separate Plus app is gone: Plus lives in the main app's "plus" tab.
  if (appMode === 'premium') {
    if (!hasPremiumAccess) {
      return (
        <Payment
          onBack={() => setAppMode('free')}
          onUnlock={() => { setAppMode('free'); setActiveTab('plus'); }}
          onRefreshAccess={refreshPremiumAccess}
          paymentReturnInfo={paymentReturnInfo}
        />
      );
    }
  }

  // Local development only: preview the Plus screens without a paid account.
  const plusAccess = hasPremiumAccess || (import.meta.env.DEV && new URLSearchParams(window.location.search).get('previewPlus') === '1');

  const renderScreen = () => {
    switch (activeTab) {
      case 'dashboard': return <Dashboard setActiveTab={setActiveTab} hasPlus={plusAccess} />;
      case 'plus': return plusAccess && !renewing
        ? <Plus setActiveTab={setActiveTab} onRenew={() => setRenewing(true)} />
        : <Payment onBack={() => { if (renewing) setRenewing(false); else setActiveTab('dashboard'); }} onUnlock={() => { setRenewing(false); setActiveTab('plus'); }} onRefreshAccess={refreshPremiumAccess} paymentReturnInfo={paymentReturnInfo} />;
      case 'budget': return <Budget />;
      case 'expenses': return <Expenses />;
      case 'debts': return <Debts />;
      case 'savings': return <Savings />;
      case 'shop': return <Shop onBack={() => setActiveTab('dashboard')} />;
      case 'groceries': return <Groceries onBack={() => setActiveTab('dashboard')} />;
      case 'family': return <Family onBack={() => setActiveTab('dashboard')} />;
      case 'settings': return <Settings onSwitchToPremium={() => setActiveTab('plus')} onOpenShop={() => setActiveTab('shop')} onOpenFamily={() => setActiveTab('family')} />;
      default: return <Dashboard setActiveTab={setActiveTab} hasPlus={plusAccess} />;
    }
  };

  return (
    <div className="app-container">
      <OfflineBanner />
      <NotificationObserver />
      {renderScreen()}
      {!(activeTab === 'plus' && plusAccess && !renewing) && <BottomNav activeTab={activeTab} setActiveTab={setActiveTab} />}
    </div>
  );
};

const AppContent = () => {
  const { session, loading, user, signOut } = useAuth();
  const isAdminRoute = window.location.pathname.startsWith('/admin');

  useEffect(() => {
    if (!session?.access_token || !user?.id || isAdminRoute) return;

    const storageKey = `dudukan_activity_open_${user.id}`;
    if (sessionStorage.getItem(storageKey) === '1') return;
    sessionStorage.setItem(storageKey, '1');

    fetch('/api/activity/open', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
    }).catch(() => {});

    subscribeToPush(session.access_token);
  }, [isAdminRoute, session, user]);

  if (loading) {
    return <AppLoader />;
  }

  if (!session) {
    return <Auth />;
  }

  if (isAdminRoute) {
    if (!isAdminUser(user)) {
      return <AdminAccessDenied user={user} onSignOut={signOut} />;
    }

    return <Admin />;
  }

  return (
    <AppLock user={user} onSignOut={signOut}>
      <FinanceProvider>
        <MainAppContent />
      </FinanceProvider>
    </AppLock>
  );
};

function App() {
  return (
    <AuthProvider>
      <Suspense fallback={<AppLoader />}>
      <AppContent />
      </Suspense>
    </AuthProvider>
  );
}

export default App;
