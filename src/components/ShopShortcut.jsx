import { useMemo } from 'react';
import { Store, ChevronRight } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { shopStats } from '../shop/shopStats';

// Small dashboard shortcut, only for users who already use Mon commerce.
const ShopShortcut = ({ onOpen }) => {
  const { shop = [], formatCurrency: m } = useFinance();
  const s = useMemo(() => shopStats(shop), [shop]);
  if (!shop.length) return null;
  return (
    <button type="button" onClick={onOpen} className="card"
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '12px', textAlign: 'left', cursor: 'pointer', border: 'none' }}>
      <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--emerald-light)', color: 'var(--emerald)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Store size={19} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontWeight: 700, fontSize: '15px', color: 'var(--navy)' }}>Mon commerce</p>
        <p style={{ fontSize: '12px', color: 'var(--text-light)', overflowWrap: 'anywhere' }}>Aujourd'hui : {m(s.todaySales)} vendus · Bénéfice du mois : {m(s.profit)}</p>
      </div>
      <ChevronRight size={20} color="#9CA3AF" />
    </button>
  );
};

export default ShopShortcut;
