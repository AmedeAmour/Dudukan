import { useEffect, useState } from 'react';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

const isStandaloneApp = () => (
  window.matchMedia('(display-mode: standalone)').matches
  || window.navigator.standalone
  || document.referrer.includes('android-app://')
);

const getDeviceType = () => {
  const userAgent = window.navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(userAgent)) return 'ios';
  if (/android/.test(userAgent)) return 'android';
  return 'desktop';
};

const InstallPWA = ({ placement = 'auth' }) => {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [deviceType, setDeviceType] = useState('desktop');
  const [installed, setInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const isDashboard = placement === 'dashboard';

  useEffect(() => {
    setDeviceType(getDeviceType());
    setInstalled(isStandaloneApp());

    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
    };

    const handleInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setShowHelp(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) {
      setShowHelp(true);
      return;
    }

    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstalled(true);
      setDismissed(true);
      setShowHelp(false);
    } else {
      setShowHelp(true);
    }
    setDeferredPrompt(null);
  };

  if (installed || dismissed) return null;

  return (
    <div
      className={isDashboard ? 'card fade-in' : undefined}
      style={{
        marginTop: isDashboard ? '12px' : '18px',
        marginBottom: isDashboard ? '12px' : undefined,
        padding: isDashboard ? '10px 12px' : '9px 11px',
        borderRadius: isDashboard ? '16px' : '14px',
        background: 'rgba(255, 255, 255, 0.96)',
        border: '1px solid rgba(26, 43, 72, 0.1)',
        boxShadow: isDashboard ? 'var(--shadow-soft)' : '0 10px 28px rgba(26, 43, 72, 0.12)',
      }}
    >
      <div style={{
        display: 'grid',
        gridTemplateColumns: '34px minmax(0, 1fr) auto 28px',
        alignItems: 'center',
        gap: '10px',
      }}>
        <img
          src="/logo.png"
          alt="Dudukan"
          style={{
            width: '34px',
            height: '34px',
            objectFit: 'contain',
            display: 'block',
          }}
        />

        <div style={{ minWidth: 0 }}>
          <strong style={{
            display: 'block',
            color: 'var(--navy)',
            fontSize: '12px',
            fontWeight: 900,
            lineHeight: 1.15,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}>
            Installer Dudukan
          </strong>
          <span style={{
            display: 'block',
            color: 'var(--text-light)',
            fontSize: '10.5px',
            lineHeight: 1.2,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            marginTop: '2px',
          }}>
            Acces rapide sur cet appareil
          </span>
        </div>

        <button
          type="button"
          onClick={handleInstall}
          style={{
            minWidth: '70px',
            height: '34px',
            border: 'none',
            borderRadius: '999px',
            background: '#04764b',
            color: 'white',
            fontSize: '11px',
            fontWeight: 900,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '5px',
            cursor: 'pointer',
            padding: '0 10px',
          }}
        >
          <Download size={13} /> Installer
        </button>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Fermer le message d'installation"
          style={{
            width: '28px',
            height: '28px',
            border: 'none',
            borderRadius: '50%',
            background: 'transparent',
            color: 'var(--text-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            padding: 0,
          }}
        >
          <X size={15} />
        </button>
      </div>

      <AnimatePresence>
        {showHelp && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            style={{ overflow: 'hidden' }}
          >
            <div style={{
              marginTop: '10px',
              padding: '10px 12px',
              borderRadius: '12px',
              background: 'rgba(4, 118, 75, 0.08)',
              color: 'var(--navy)',
              fontSize: '12px',
              lineHeight: 1.45,
              position: 'relative',
            }}>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                aria-label="Fermer l'aide d'installation"
                style={{
                  position: 'absolute',
                  top: '7px',
                  right: '7px',
                  width: '24px',
                  height: '24px',
                  border: 'none',
                  borderRadius: '50%',
                  background: 'rgba(26, 43, 72, 0.08)',
                  color: 'var(--navy)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                <X size={13} />
              </button>

              {deviceType === 'ios' ? (
                <>
                  <strong style={{ display: 'block', marginRight: '28px', marginBottom: '7px' }}>
                    Sur iPhone ou iPad
                  </strong>
                  <div style={{ display: 'grid', gap: '6px' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                      <Share size={15} /> Touchez Partager dans Safari.
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                      <PlusSquare size={15} /> Choisissez Sur l'ecran d'accueil.
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <strong style={{ display: 'block', marginRight: '28px', marginBottom: '5px' }}>
                    Installation manuelle
                  </strong>
                  <p style={{ margin: 0 }}>
                    Si le bouton natif ne s'affiche pas, ouvrez le menu du navigateur puis choisissez Installer l'application ou Ajouter a l'ecran d'accueil.
                  </p>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default InstallPWA;
