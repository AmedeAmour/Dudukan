import { useMemo } from 'react';
import { useFinance } from '../context/FinanceContext';

const dayKey = (date) => {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const MILESTONES = [3, 7, 14, 30, 90];

const milestoneLabel = (days) => {
  if (days === 7) return '1 semaine';
  if (days === 14) return '2 semaines';
  if (days === 30) return '1 mois';
  if (days === 90) return '3 mois';
  return `${days} jours`;
};

export const computeStreak = (daysSet, today = new Date()) => {
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // If nothing yet today, the streak is still alive from yesterday.
  if (!daysSet.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (daysSet.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
};

const TodayCard = ({ onAdd }) => {
  const { balance, daysRemaining, allTransactions, activityDays = [], markNoSpendToday, formatCurrency } = useFinance();

  const today = dayKey(new Date());

  const { spentToday, canSpendToday, dailyBudget, streak, loggedToday } = useMemo(() => {
    const spent = allTransactions
      .filter(tx => tx.type === 'expense' && tx.categoryId !== 'savings' && dayKey(tx.date) === today)
      .reduce((sum, tx) => sum + tx.amount, 0);
    // Budget for today = what was left this morning, shared over the remaining days.
    const budget = Math.max(0, Math.round((balance + spent) / Math.max(1, daysRemaining)));
    const days = new Set(activityDays);
    allTransactions.forEach(tx => days.add(dayKey(tx.date)));
    return {
      spentToday: spent,
      dailyBudget: budget,
      canSpendToday: budget - spent,
      streak: computeStreak(days),
      loggedToday: days.has(today),
    };
  }, [allTransactions, activityDays, balance, daysRemaining, today]);

  const ratio = dailyBudget > 0 ? spentToday / dailyBudget : (spentToday > 0 ? 2 : 0);
  const status = balance <= 0 || ratio > 1
    ? { color: 'var(--accent-red)', text: balance <= 0 ? "Il ne reste plus d'argent ce mois-ci." : "Limite du jour dépassée. Demain, dépensez un peu moins." }
    : ratio > 0.8
      ? { color: 'var(--accent-orange)', text: 'Vous êtes presque à votre limite du jour.' }
      : { color: 'var(--emerald)', text: 'Vous êtes dans votre budget du jour.' };

  const nextMilestone = MILESTONES.find(m => m > streak);
  const reached = MILESTONES.filter(m => m <= streak);
  const remaining = nextMilestone ? nextMilestone - streak : 0;

  return (
    <div className="card" style={{ background: 'var(--bg-main)', border: '1.5px solid #F3F4F6', marginBottom: '12px' }}>
      <p style={{ fontSize: '14px', color: 'var(--text-light)', marginBottom: '4px' }}>Aujourd'hui, je peux encore dépenser</p>
      <h2 className="free-money" style={{ fontSize: '30px', color: 'var(--navy)', lineHeight: 1.15 }}>
        {formatCurrency(Math.max(0, canSpendToday))}
      </h2>
      <p style={{ fontSize: '13px', color: 'var(--text-light)', marginTop: '4px' }}>
        Dépensé aujourd'hui : <strong style={{ color: 'var(--text-main)' }}>{formatCurrency(spentToday)}</strong> sur {formatCurrency(dailyBudget)}
      </p>
      <p style={{ fontSize: '13px', fontWeight: 600, color: status.color, marginTop: '8px' }}>{status.text}</p>

      <div style={{ height: '1px', background: '#F3F4F6', margin: '14px 0' }} />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <div>
          <p style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-main)' }}>
            {streak > 0 ? `${streak} jour${streak > 1 ? 's' : ''} de suite` : 'Notez vos dépenses chaque jour'}
          </p>
          <p style={{ fontSize: '12px', color: 'var(--text-light)', marginTop: '2px' }}>
            {nextMilestone
              ? `Encore ${remaining} jour${remaining > 1 ? 's' : ''} pour atteindre ${milestoneLabel(nextMilestone)}`
              : 'Tous les paliers sont atteints. Bravo !'}
          </p>
        </div>
        {reached.length > 0 && (
          <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--emerald)', background: 'var(--emerald-light)', padding: '2px 6px', borderRadius: '4px', whiteSpace: 'nowrap' }}>
            Palier {milestoneLabel(reached[reached.length - 1])}
          </span>
        )}
      </div>

      {!loggedToday && (
        <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
          <button type="button" className="btn-primary" onClick={onAdd} style={{ flex: 1, marginTop: 0 }}>
            J'ai dépensé
          </button>
          <button type="button" className="btn-secondary" onClick={markNoSpendToday} style={{ flex: 1 }}>
            Rien aujourd'hui
          </button>
        </div>
      )}
    </div>
  );
};

export default TodayCard;
