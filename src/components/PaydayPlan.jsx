import { useMemo, useState } from 'react';
import { CalendarCheck, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { analyze } from '../plus/coach';

const round100 = (v) => Math.floor(v / 100) * 100;
const TOP_FOR_MS = 24 * 60 * 60 * 1000;

// Payday plan: in the first days of a new month, splits the money that came in
// between what is already promised, savings, and day-to-day spending.
export const buildPaydayPlan = (finance) => {
  const f = analyze({
    allExpenses: finance.allExpenses, monthExpenses: finance.expenses, allIncome: finance.allIncome, categories: finance.categories,
    totalIncome: finance.totalIncome, totalExpenses: finance.totalExpenses, savings: finance.savings, debts: finance.debts,
    tontines: finance.tontines, loans: finance.loans, activityDays: finance.activityDays, projects: [], transactions: [],
    formatCurrency: finance.formatCurrency,
  });
  const income = Number(finance.totalIncome) || 0;
  if (income <= 0) return null;

  const savingsCat = (finance.categories || []).find((c) => c.id === 'savings');
  const rate = Math.max(0.05, Number(savingsCat?.limit) || 0.1);
  const savedAlready = (finance.expenses || []).filter((e) => e.categoryId === 'savings').reduce((a, e) => a + (Number(e.amount) || 0), 0);
  const fixed = f.recurring.filter((r) => !r.paidThisMonth);
  const promised = f.fixedStillToPay + f.obligations;

  // Save the planned share, but never so much that daily life is not covered.
  const target = round100(income * rate);
  const room = Math.max(0, f.balance - promised);
  const toSave = Math.max(0, Math.min(target - savedAlready, round100(room * 0.5)));
  const daily = Math.max(0, round100((f.balance - promised - toSave) / f.daysLeft));

  return {
    income, rate, target, savedAlready, toSave, daily, daysLeft: f.daysLeft, balance: f.balance,
    fixed, fixedTotal: f.fixedStillToPay, debtsDue: f.debtsDue, tontinesDue: f.tontinesDue, obligations: f.obligations,
    tight: f.balance - promised < f.daysLeft * 500,
  };
};

const Row = ({ label, value, strong, color }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: '12px', rowGap: '2px', padding: '9px 0', borderBottom: '1px solid #F3F4F6' }}>
    <span style={{ fontSize: '13px', color: 'var(--text-light)', minWidth: 0 }}>{label}</span>
    {/* Large amounts (even billions) wrap inside the card instead of overflowing. */}
    <span className="free-money" style={{ fontSize: '14px', fontWeight: strong ? 700 : 600, color: color || 'var(--navy)', marginLeft: 'auto', textAlign: 'right', overflowWrap: 'anywhere', minWidth: 0 }}>{value}</span>
  </div>
);

// place="top": shown at the top during the first 24 hours after the user first sees it.
// place="bottom": afterwards, it waits at the bottom of the dashboard until the month ends or the user closes it.
const PaydayPlan = ({ place = 'top' }) => {
  const finance = useFinance();
  const m = finance.formatCurrency;
  // New month = the user started one, or the calendar month changed.
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const periodStart = finance.periodStart ? new Date(finance.periodStart) : null;
  const start = periodStart && periodStart > monthStart ? periodStart : monthStart;
  const storeKey = `dudukan_payday_${start.getFullYear()}-${start.getMonth() + 1}-${start.getDate()}`;
  const [hidden, setHidden] = useState(() => localStorage.getItem(storeKey));
  const [seenAt] = useState(() => {
    const seen = Number(localStorage.getItem(`${storeKey}_seen`));
    if (seen) return seen;
    const t = Date.now();
    localStorage.setItem(`${storeKey}_seen`, String(t));
    return t;
  });
  const [notice, setNotice] = useState('');

  const plan = useMemo(() => buildPaydayPlan(finance), [finance]);
  const [now] = useState(() => Date.now());
  const where = now - seenAt < TOP_FOR_MS ? 'top' : 'bottom';
  if (!plan || hidden || where !== place) {
    return null;
  }

  const hide = (value) => { localStorage.setItem(storeKey, value); setHidden(value); };
  const saveNow = () => {
    finance.addToSavings(plan.toSave, 'Épargne du jour de paie');
    setNotice(`${m(plan.toSave)} mis de côté.`);
  };

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', marginBottom: '6px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--emerald-light)', color: 'var(--emerald)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <CalendarCheck size={19} />
          </div>
          <h3 style={{ fontSize: '17px' }}>Mon plan du mois</h3>
        </div>
        <button aria-label="Masquer le plan" onClick={() => hide('hidden')} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer', padding: 4 }}><X size={18} /></button>
      </div>
      {notice && <p style={{ fontSize: '13px', color: 'var(--emerald)', fontWeight: 600, marginBottom: '6px' }}>{notice}</p>}
      <p style={{ fontSize: '13px', color: 'var(--text-light)', lineHeight: 1.5, marginBottom: '8px' }}>
        Il vous reste {m(plan.balance)} pour ce mois. Voici comment le répartir pour tenir jusqu'au bout.
      </p>

      {plan.fixedTotal > 0 && <Row label={`Dépenses habituelles à payer (${plan.fixed.slice(0, 3).map((r) => r.label).join(', ')}${plan.fixed.length > 3 ? '…' : ''})`} value={m(plan.fixedTotal)} />}
      {plan.obligations > 0 && <Row label="Dettes et tontines du mois" value={m(plan.obligations)} />}
      <Row label={plan.savedAlready > 0 ? `Épargne (déjà ${m(plan.savedAlready)} mis de côté)` : `Épargne conseillée (${Math.round(plan.rate * 100)} %)`} value={m(plan.toSave)} color="var(--emerald)" />
      <Row label={`Pour vivre au quotidien, pendant ${plan.daysLeft} jours`} value={`${m(plan.daily)} / jour`} strong />

      {plan.tight && (
        <p style={{ fontSize: '12px', color: 'var(--accent-orange)', lineHeight: 1.5, marginTop: '10px' }}>
          Le mois sera serré : ce qui est déjà promis prend presque tout. Gardez les dépenses au strict nécessaire.
        </p>
      )}
      {plan.toSave >= 100 ? (
        <button className="btn-primary" onClick={saveNow} style={{ marginTop: '14px', background: 'var(--emerald)' }}>
          Mettre {m(plan.toSave)} de côté maintenant
        </button>
      ) : (
        <p style={{ fontSize: '12px', color: 'var(--text-light)', marginTop: '10px' }}>Votre épargne du mois est déjà faite.</p>
      )}
    </div>
  );
};

export default PaydayPlan;
