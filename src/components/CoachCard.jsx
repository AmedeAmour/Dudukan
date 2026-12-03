import React, { useMemo } from 'react';
import { ChevronRight, Lock } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useAuth } from '../context/AuthContext';
import { analyze, briefing } from '../plus/coach';

// Home card: Plus users see today's analysis, others see what the coach would bring.
const CoachCard = ({ hasPlus, onOpen }) => {
  const finance = useFinance();
  const { user } = useAuth();
  const b = useMemo(() => (hasPlus ? briefing(analyze({
    allExpenses: finance.allExpenses, monthExpenses: finance.expenses, allIncome: finance.allIncome, categories: finance.categories, totalIncome: finance.totalIncome, totalExpenses: finance.totalExpenses,
    savings: finance.savings, debts: finance.debts, tontines: finance.tontines, loans: finance.loans, activityDays: finance.activityDays,
    formatCurrency: finance.formatCurrency, firstName: user?.user_metadata?.full_name?.split(' ')[0] || '',
  })) : null), [hasPlus, finance, user]);

  return (
    <button onClick={onOpen} className="card"
      style={{ width: '100%', textAlign: 'left', cursor: 'pointer', background: 'var(--plus-light)', border: '1.5px solid var(--plus)', marginBottom: '12px', display: 'block' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 700, color: 'var(--plus)' }}>
          {!hasPlus && <Lock size={14} />} Mon coach{hasPlus ? '' : ' · Dudukan Plus'}
        </span>
        <ChevronRight size={18} color="var(--plus)" />
      </div>
      {hasPlus ? (
        <>
          <p style={{ fontSize: '15px', fontWeight: 600, color: 'var(--navy)', lineHeight: 1.45 }}>{b.headline}</p>
          {b.lines[0] && <p style={{ fontSize: '13px', color: 'var(--text-main)', lineHeight: 1.5, marginTop: '6px' }}>{b.lines[0]}</p>}
        </>
      ) : (
        <p style={{ fontSize: '14px', color: 'var(--text-main)', lineHeight: 1.5 }}>
          « Puis-je acheter ceci ? », « Mon projet sera-t-il prêt à temps ? » : un coach qui analyse vos chiffres et vous répond chaque jour.
        </p>
      )}
    </button>
  );
};

export default CoachCard;
