import { useEffect, useState } from 'react';
import { Users, ChevronRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { loadFamily, familyMonth } from '../family/familyApi';

// Small dashboard shortcut, only for members of a family budget.
const FamilyShortcut = ({ onOpen }) => {
  const { user } = useAuth();
  const { formatCurrency: m } = useFinance();
  const [f, setF] = useState(null);
  useEffect(() => {
    if (!user?.id) return;
    loadFamily(user.id).then((d) => setF(d ? { name: d.family.name, ...familyMonth(d) } : null)).catch(() => setF(null));
  }, [user]);
  if (!f) return null;
  return (
    <button type="button" onClick={onOpen} className="card"
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '12px', textAlign: 'left', cursor: 'pointer', border: 'none' }}>
      <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--emerald-light)', color: 'var(--emerald)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Users size={19} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontWeight: 700, fontSize: '15px', color: 'var(--navy)' }}>{f.name}</p>
        <p style={{ fontSize: '12px', color: f.left < 0 ? 'var(--accent-red)' : 'var(--text-light)', overflowWrap: 'anywhere' }}>
          {f.left < 0 ? `Budget familial dépassé de ${m(-f.left)}` : `Il reste ${m(f.left)} pour la famille ce mois-ci`}
        </p>
      </div>
      <ChevronRight size={20} color="#9CA3AF" />
    </button>
  );
};

export default FamilyShortcut;
