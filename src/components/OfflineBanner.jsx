import { WifiOff } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

// Shown while there is no network: the app keeps working on the phone's data.
const OfflineBanner = () => {
  const { offline } = useFinance();
  if (!offline) return null;
  return (
    <div role="status" style={{ position: 'sticky', top: 0, zIndex: 500, display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 14px', background: 'var(--navy)', color: 'white', fontSize: '12px', lineHeight: 1.4 }}>
      <WifiOff size={15} style={{ flexShrink: 0 }} />
      <span>Hors connexion. Vous pouvez continuer : vos ajouts restent sur ce téléphone et seront envoyés au retour du réseau.</span>
    </div>
  );
};

export default OfflineBanner;
