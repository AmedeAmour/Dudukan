import { ShoppingCart, ChevronRight } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

// Always-visible dashboard card for the shopping list.
const GroceriesShortcut = ({ onOpen }) => {
  const { groceries = [], formatCurrency: m } = useFinance();
  const left = groceries.filter((g) => !g.bought);
  const planned = left.reduce((a, g) => a + (Number(g.est) || 0), 0);
  const inProgress = groceries.some((g) => g.bought);
  const subtitle = groceries.length === 0
    ? 'Notez vos achats avant de sortir, cochez-les sur place'
    : inProgress
      ? `Courses en cours · ${left.length} article${left.length > 1 ? 's' : ''} restant${left.length > 1 ? 's' : ''}`
      : `${left.length} article${left.length > 1 ? 's' : ''}${planned > 0 ? ` · ~${m(planned)}` : ''}`;
  return (
    <button type="button" onClick={onOpen} className="card"
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '12px', textAlign: 'left', cursor: 'pointer', border: 'none' }}>
      <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--emerald-light)', color: 'var(--emerald)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <ShoppingCart size={19} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontWeight: 700, fontSize: '15px', color: 'var(--navy)' }}>Ma liste de courses</p>
        <p style={{ fontSize: '12px', color: 'var(--text-light)', overflowWrap: 'anywhere' }}>{subtitle}</p>
      </div>
      <ChevronRight size={20} color="#9CA3AF" />
    </button>
  );
};

export default GroceriesShortcut;
