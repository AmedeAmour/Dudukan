import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { DEFAULT_PLUS_PLAN, normalizePlusPlan } from '../config/plusPlan';
import { useAndroidPaymentsAllowed } from '../platform';
import { ArrowLeft, Lock, ShieldCheck, CheckCircle2, MessageCircle, Wallet, Target, FileText } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const PAYMENT_ACCESS_POLL_INTERVAL_MS = 2000;
const PAYMENT_ACCESS_POLL_ATTEMPTS = 15;

const Payment = ({
  onBack,
  onUnlock,
  onRefreshAccess,
  canPreviewPlus = false,
  onPreviewPlus,
  paymentReturnInfo = null
}) => {
  const { session } = useAuth();
  const [paymentStep, setPaymentStep] = useState('selection');
  const [processingStatus, setProcessingStatus] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [plusPlan, setPlusPlan] = useState(DEFAULT_PLUS_PLAN);
  const [confirmationCheckActive, setConfirmationCheckActive] = useState(false);
  const [access, setAccess] = useState(null);
  const paymentsAllowed = useAndroidPaymentsAllowed();
  const [trialBusy, setTrialBusy] = useState(false);

  // Trial used? Subscription ended? Read from the server, never from the device.
  useEffect(() => {
    let cancelled = false;
    supabase.rpc('plus_access_status').then(({ data, error }) => { if (!cancelled && !error) setAccess(data || {}); });
    return () => { cancelled = true; };
  }, []);
  const trialAvailable = access && !access.trial_used && !access.access_until && !access.lifetime;
  const endedOn = access?.access_until && new Date(access.access_until) < new Date()
    ? new Date(access.access_until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : null;

  const startTrial = async () => {
    setTrialBusy(true); setPaymentError('');
    const { data, error } = await supabase.rpc('start_plus_trial');
    if (error || data !== true) {
      setPaymentError("L'essai gratuit n'a pas pu démarrer. Il n'est possible qu'une seule fois par compte.");
      setTrialBusy(false);
      return;
    }
    const ok = onRefreshAccess ? await onRefreshAccess() : true;
    setTrialBusy(false);
    if (ok && onUnlock) onUnlock();
  };

  useEffect(() => {
    let cancelled = false;

    const loadPlusPlan = async () => {
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'plus_plan')
        .maybeSingle();

      if (!cancelled && !error) {
        setPlusPlan(normalizePlusPlan(data?.value || {}));
      }
    };

    loadPlusPlan();
    return () => {
      cancelled = true;
    };
  }, []);

  const formatPlanAmount = (value) => `${new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: 0,
  }).format(Number(value || 0))} ${plusPlan.currency}`;

  const savingsAmount = useMemo(() => {
    return Math.max(0, Number(plusPlan.originalAmount || 0) - Number(plusPlan.amount || 0));
  }, [plusPlan]);

  const premiumFeatures = [
    { icon: MessageCircle, title: 'Un coach qui répond', desc: 'Posez vos questions : « Puis-je acheter ceci ? », « Comment finir le mois ? ». Il répond avec vos vrais chiffres.' },
    { icon: Target, title: 'Des projets suivis', desc: 'Moto, terrain, construction, loyer : combien mettre chaque mois, et une alerte si un projet prend du retard.' },
    { icon: Wallet, title: 'Le financement en un clic', desc: 'Votre épargne est répartie automatiquement selon l’urgence, ou comme vous le décidez.' },
    { icon: FileText, title: 'Une analyse chaque jour', desc: 'Ce que vous pouvez dépenser aujourd’hui, ce qui est à payer, et la dépense à surveiller.' },
  ];

  const returnStatus = paymentReturnInfo?.status;
  const returnNotice = returnStatus
    ? returnStatus === 'approved'
      ? 'Paiement reçu. Activation de Dudukan Plus en cours, ça peut prendre quelques secondes.'
      : returnStatus === 'canceled' || returnStatus === 'declined'
        ? "Le paiement n'a pas été terminé. Vous pouvez réessayer tranquillement."
        : 'Paiement lancé. Nous attendons la confirmation sécurisée.'
    : '';

  useEffect(() => {
    if (!returnStatus || !onRefreshAccess) return undefined;
    if (returnStatus === 'canceled' || returnStatus === 'declined') return undefined;

    let cancelled = false;
    let attempts = 0;
    let timeoutId;

    const confirmPaymentReturn = async () => {
      if (!session?.access_token) return false;

      const params = new URLSearchParams();
      if (paymentReturnInfo?.transactionId) {
        params.set('transaction_id', paymentReturnInfo.transactionId);
      }

      const response = await fetch(`/api/fedapay/confirm-return?${params.toString()}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.error || 'Confirmation du paiement indisponible.');
      }

      return data?.premiumActivated === true || data?.confirmed === true;
    };

    const pollPremiumAccess = async () => {
      if (cancelled) return;
      attempts += 1;
      setConfirmationCheckActive(true);

      if (attempts === 1) {
        try {
          const confirmed = await confirmPaymentReturn();
          if (cancelled) return;
          if (confirmed) {
            setPaymentError('');
            setConfirmationCheckActive(false);
            setPaymentStep('success');
            return;
          }
        } catch (error) {
          if (cancelled) return;
          setPaymentError(error.message || 'Confirmation du paiement indisponible.');
        }
      }

      const hasAccess = await onRefreshAccess();
      if (cancelled) return;

      if (hasAccess) {
        setPaymentError('');
        setConfirmationCheckActive(false);
        setPaymentStep('success');
        return;
      }

      if (attempts >= PAYMENT_ACCESS_POLL_ATTEMPTS) {
        setConfirmationCheckActive(false);
        return;
      }

      timeoutId = window.setTimeout(pollPremiumAccess, PAYMENT_ACCESS_POLL_INTERVAL_MS);
    };

    pollPremiumAccess();

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [onRefreshAccess, returnStatus, paymentReturnInfo?.transactionId, session?.access_token]);

  const getFreshAccessToken = async () => {
    const { data: sessionResult } = await supabase.auth.getSession();
    let accessToken = sessionResult?.session?.access_token || session?.access_token;

    if (!accessToken) {
      const { data: refreshResult } = await supabase.auth.refreshSession();
      accessToken = refreshResult?.session?.access_token || null;
    }

    return accessToken;
  };

  const requestCheckout = async (accessToken) => {
    const response = await fetch('/api/fedapay/create-checkout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    const data = await response.json();
    return { response, data };
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    const accessToken = await getFreshAccessToken();
    if (!accessToken) {
      setPaymentError('Votre session a expiré. Reconnectez-vous puis réessayez.');
      return;
    }

    setPaymentStep('processing');
    setPaymentError('');
    setProcessingStatus('Création de votre paiement sécurisé...');

    try {
      let { response, data } = await requestCheckout(accessToken);

      if (response.status === 401) {
        const { data: refreshResult } = await supabase.auth.refreshSession();
        const refreshedToken = refreshResult?.session?.access_token;
        if (refreshedToken) {
          ({ response, data } = await requestCheckout(refreshedToken));
        }
      }

      if (!response.ok) {
        throw new Error(data?.error || "Impossible d'initialiser le paiement.");
      }

      if (data.alreadyPremium) {
        setPaymentStep('success');
        return;
      }

      if (!data.checkoutUrl) {
        throw new Error('Lien de paiement introuvable.');
      }

      setProcessingStatus('Redirection vers la page de paiement sécurisée...');
      window.location.href = data.checkoutUrl;
    } catch (err) {
      setPaymentError(err.message || "Erreur lors de l'initialisation du paiement.");
      setPaymentStep('selection');
    }
  };

  const handleFinish = async () => {
    const hasAccess = onRefreshAccess ? await onRefreshAccess() : true;
    if (hasAccess && onUnlock) onUnlock();
    if (!hasAccess) {
      setPaymentError("Le paiement n'est pas encore confirmé. Réessayez dans quelques secondes.");
      setPaymentStep('selection');
    }
  };

  const BackButton = () => (
    <button type="button" aria-label="Retour" onClick={onBack}
      style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--white)', border: 'none', boxShadow: 'var(--shadow-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--navy)', flexShrink: 0 }}>
      <ArrowLeft size={20} />
    </button>
  );

  // Android app with payment switched off from the admin: no price, no payment button, no link.
  if (!paymentsAllowed) {
    return (
      <div className="app-container payment-screen free-screen" style={{ padding: '24px 20px 40px' }}>
        <header style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <BackButton />
          <div style={{ flex: 1 }}>
            <h1 style={{ fontSize: '24px' }}>Dudukan Plus</h1>
            <p style={{ color: 'var(--text-light)', fontSize: '14px' }}>Votre coach et vos projets</p>
          </div>
        </header>
        <div className="card" style={{ padding: '28px 22px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
          <p style={{ fontSize: '16px', color: 'var(--navy)', fontWeight: 700, lineHeight: 1.4, margin: 0 }}>Dudukan Plus est réservé aux abonnés.</p>
          <p style={{ fontSize: '14px', color: 'var(--text-light)', lineHeight: 1.6, margin: 0, maxWidth: '300px' }}>
            Si vous êtes déjà abonné, connectez-vous avec le même compte : votre accès s'affiche automatiquement.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container payment-screen free-screen" style={{ padding: '24px 20px 40px' }}>
      <AnimatePresence mode="wait">
        {paymentStep === 'selection' && (
          <motion.div key="selection" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <header style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <BackButton />
              <div style={{ flex: 1 }}>
                <h1 style={{ fontSize: '24px' }}>Dudukan Plus</h1>
                <p style={{ color: 'var(--text-light)', fontSize: '14px' }}>Votre coach et vos projets</p>
              </div>
            </header>

            <div className="card" style={{ background: 'var(--white)', border: '1.5px solid #F3F4F6' }}>
              <p style={{ fontSize: '14px', color: 'var(--text-light)', marginBottom: '4px' }}>{plusPlan.badge}</p>
              <h2 style={{ fontSize: '20px', color: 'var(--navy)', lineHeight: 1.3, marginBottom: '6px' }}>{plusPlan.headline}</h2>
              <p style={{ fontSize: '13px', color: 'var(--text-light)', lineHeight: 1.5 }}>{plusPlan.subtitle}</p>
              <div style={{ height: '1px', background: '#F3F4F6', margin: '14px 0' }} />
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
                <span className="free-money" style={{ fontSize: '30px', color: 'var(--navy)', fontWeight: 700, lineHeight: 1.15 }}>{formatPlanAmount(plusPlan.amount)}<span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-light)' }}> / mois</span></span>
                {savingsAmount > 0 && (
                  <span style={{ fontSize: '14px', color: 'var(--text-light)', textDecoration: 'line-through' }}>{formatPlanAmount(plusPlan.originalAmount)}</span>
                )}
              </div>
              <p style={{ fontSize: '13px', fontWeight: 600, color: 'var(--plus)', marginTop: '6px' }}>
                {endedOn ? `Votre accès s'est terminé le ${endedOn}. Vos projets sont gardés : renouvelez pour les retrouver.`
                  : trialAvailable ? '7 jours gratuits pour commencer, sans payer.'
                    : 'Sans engagement : vous payez seulement les mois où vous voulez continuer.'}
              </p>
            </div>

            <div className="card free-hero-card" style={{ background: 'var(--navy)', color: 'white', border: 'none', position: 'relative', overflow: 'hidden' }}>
              <div style={{ position: 'relative', zIndex: 1 }}>
                <span style={{ display: 'block', fontSize: '12px', opacity: 0.8, marginBottom: '12px' }}>Ce que vous obtenez</span>
                {premiumFeatures.map((feat, i) => {
                  const IconComponent = feat.icon;
                  return (
                    <div key={feat.title} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', marginBottom: i < premiumFeatures.length - 1 ? '16px' : 0 }}>
                      <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(255,255,255,0.1)', color: 'var(--plus-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <IconComponent size={18} />
                      </div>
                      <div>
                        <p style={{ fontWeight: 600, color: 'white', fontSize: '15px', marginBottom: '2px' }}>{feat.title}</p>
                        <p style={{ fontSize: '13px', lineHeight: 1.5, opacity: 0.85 }}>{feat.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div style={{ position: 'absolute', right: '-20px', bottom: '-20px', width: '120px', height: '120px', background: 'rgba(255,255,255,0.05)', borderRadius: '50%' }} />
            </div>

            {canPreviewPlus && (
              <div className="card" style={{ background: 'var(--plus-light)', border: '1.5px dashed var(--plus)' }}>
                <p style={{ fontSize: '13px', lineHeight: 1.5, marginBottom: '12px' }}>Aperçu local : voir Dudukan Plus sans payer, pendant les tests.</p>
                <button type="button" onClick={onPreviewPlus} className="btn-secondary">Voir Dudukan Plus maintenant</button>
              </div>
            )}

            <div className="card">
              <h3 style={{ fontSize: '17px', marginBottom: '4px' }}>Paiement</h3>
              <p style={{ color: 'var(--text-light)', fontSize: '13px', lineHeight: 1.5, marginBottom: '14px' }}>
                Vous choisirez votre moyen de paiement (Wave, Orange Money, MTN, Moov, carte) sur la page sécurisée de FedaPay.
              </p>

              {paymentError && (
                <p style={{ padding: '12px 14px', background: 'var(--accent-red-light)', color: 'var(--accent-red)', borderRadius: '12px', fontSize: '13px', fontWeight: 600, marginBottom: '14px' }}>{paymentError}</p>
              )}
              {returnNotice && !paymentError && (
                <p style={{ padding: '12px 14px', background: 'var(--plus-light)', color: 'var(--navy)', borderRadius: '12px', fontSize: '13px', lineHeight: 1.45, marginBottom: '14px' }}>
                  {confirmationCheckActive ? 'Nous vérifions automatiquement la confirmation du paiement…' : returnNotice}
                </p>
              )}

              {trialAvailable && (
                <>
                  <button type="button" className="btn-primary" disabled={trialBusy} onClick={startTrial} style={{ background: 'var(--plus)', marginBottom: '10px' }}>
                    {trialBusy ? 'Activation…' : 'Essayer gratuitement pendant 7 jours'}
                  </button>
                  <p style={{ fontSize: '12px', color: 'var(--text-light)', lineHeight: 1.5, textAlign: 'center', marginBottom: '16px' }}>
                    Rien à payer pour l'essai. Ensuite, {formatPlanAmount(plusPlan.amount)} par mois si vous voulez continuer.
                  </p>
                </>
              )}
              <form onSubmit={handlePaymentSubmit}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', marginBottom: '12px' }}>
                  <span style={{ fontSize: '14px', color: 'var(--text-light)' }}>Un mois d'accès</span>
                  <strong className="free-money" style={{ fontSize: '20px', color: 'var(--navy)' }}>{formatPlanAmount(plusPlan.amount)}</strong>
                </div>

                <button type="submit" className={trialAvailable ? 'btn-secondary' : 'btn-primary'} style={trialAvailable ? {} : { background: 'var(--plus)' }}>
                  <Lock size={17} /> Payer {formatPlanAmount(plusPlan.amount)} pour 1 mois
                </button>
              </form>

              <p style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', fontSize: '12px', color: 'var(--text-light)', lineHeight: 1.5, marginTop: '14px' }}>
                <ShieldCheck size={15} color="var(--emerald)" style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{plusPlan.paymentNote || 'Dudukan ne garde jamais vos informations de paiement. Votre accès s’active dès la confirmation.'}</span>
              </p>
            </div>
          </motion.div>
        )}

        {paymentStep === 'processing' && (
          <motion.div key="processing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', minHeight: '80vh' }}>
            <div style={{ position: 'relative', width: 80, height: 80, marginBottom: '24px' }}>
              <div style={{ position: 'absolute', inset: 0, border: '5px solid var(--plus-light)', borderRadius: '50%' }} />
              <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1.2, ease: 'linear' }}
                style={{ position: 'absolute', inset: 0, border: '5px solid transparent', borderTopColor: 'var(--plus)', borderRadius: '50%' }} />
            </div>
            <h2 style={{ fontSize: '20px', marginBottom: '8px' }}>Préparation du paiement</h2>
            <p style={{ color: 'var(--text-light)', fontSize: '14px', maxWidth: '300px', lineHeight: 1.55 }}>{processingStatus}</p>
          </motion.div>
        )}

        {paymentStep === 'success' && (
          <motion.div key="success" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', minHeight: '80vh' }}>
            <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'var(--emerald-light)', color: 'var(--emerald)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
              <CheckCircle2 size={40} />
            </div>
            <h1 style={{ fontSize: '24px', marginBottom: '10px' }}>Bienvenue sur Dudukan Plus</h1>
            <p style={{ color: 'var(--text-light)', fontSize: '14px', maxWidth: '320px', lineHeight: 1.55, marginBottom: '28px' }}>
              Votre accès est activé. Votre coach et vos projets vous attendent.
            </p>
            <button onClick={handleFinish} className="btn-primary" style={{ background: 'var(--plus)', maxWidth: '300px' }}>Ouvrir Dudukan Plus</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Payment;
