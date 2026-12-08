// Personalised advice engine. Pure function: takes the user's data, returns
// at most `max` concrete, figure-based tips, most important first.
// Each tip: { id, tone: 'danger' | 'warn' | 'good' | 'info', priority, text, action?: { label, tab } }

import { tontineStatus, goalPlan } from './plans.js';

const DAY = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const SEEN_KEY = 'dudukan_insights_seen';

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const roundTo = (value, step = 100) => Math.round(value / step) * step;
const sum = (list) => list.reduce((acc, x) => acc + (Number(x.amount) || 0), 0);

export function buildInsights({
  expenses = [], extraIncome = [], salary = 0, savings = 0, debts = [], categories = [], loans = [], tontines = [], goals = [],
  periodStart, totalIncome = 0, totalExpenses = 0, formatCurrency, now = new Date(), max = 3,
}) {
  const fmt = formatCurrency || ((v) => `${Math.round(v)} F`);
  const tips = [];
  const add = (tip) => tips.push(tip);

  const start = periodStart ? new Date(periodStart) : new Date(now.getFullYear(), now.getMonth(), 1);
  // Same rule as the dashboard: the month ends on the last calendar day.
  const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const prevStart = new Date(start.getFullYear(), start.getMonth() - 1, start.getDate());
  const daysElapsed = Math.max(1, Math.floor((startOfDay(now) - startOfDay(start)) / DAY) + 1);
  const daysLeft = Math.max(1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1);

  const inPeriod = (e, a, b) => { const d = new Date(e.date); return d >= a && d < b; };
  const current = expenses.filter(e => inPeriod(e, start, periodEnd));
  const previous = expenses.filter(e => inPeriod(e, prevStart, start));
  // Savings deposits and debt repayments are not "spending" for habit analysis.
  const isConsumption = (e) => e.categoryId !== 'savings' && e.categoryId !== 'debt';
  const currentSpend = current.filter(isConsumption);
  const catName = (id) => categories.find(c => c.id === id)?.name || 'Autres';

  if (totalIncome === 0 && totalExpenses === 0 && expenses.length === 0) {
    return [{ id: 'welcome', tone: 'info', priority: 100,
      text: 'Notez vos revenus (salaire ou rentrées) et vos premières dépenses : vos conseils seront calculés à partir de vos propres chiffres.',
      action: { label: 'Ajouter une opération', tab: 'expenses' } }];
  }

  const balance = totalIncome - totalExpenses;

  // 1. End-of-period projection based on the actual daily pace.
  const dailyPace = sum(currentSpend) / daysElapsed;
  if (totalIncome > 0 && daysElapsed >= 3 && dailyPace > 0) {
    const projected = balance - dailyPace * (daysLeft - 1);
    if (balance < 0) {
      add({ id: 'deficit', tone: 'danger', priority: 100,
        text: `Vous avez déjà dépensé ${fmt(-balance)} de plus que vos revenus ce mois-ci. Évitez toute dépense non indispensable jusqu'à la prochaine paie.`,
        action: { label: 'Voir mon budget', tab: 'budget' } });
    } else if (projected < 0) {
      const safeDaily = roundTo(balance / daysLeft);
      add({ id: 'projection-negative', tone: 'danger', priority: 95,
        text: `Au rythme actuel (${fmt(roundTo(dailyPace))} par jour), il vous manquera environ ${fmt(roundTo(-projected))} en fin de mois. Pour tenir, limitez-vous à ${fmt(safeDaily)} par jour.`,
        action: { label: 'Voir mon budget', tab: 'budget' } });
    } else if (projected < totalIncome * 0.05) {
      add({ id: 'projection-tight', tone: 'warn', priority: 70,
        text: `Au rythme actuel, il ne vous restera qu'environ ${fmt(roundTo(projected))} en fin de mois. Ralentir à ${fmt(roundTo(dailyPace * 0.85))} par jour vous laisserait ${fmt(roundTo(balance - dailyPace * 0.85 * (daysLeft - 1)))}.` });
    } else if (daysElapsed >= 7) {
      add({ id: 'projection-ok', tone: 'good', priority: 30,
        text: `Au rythme actuel, il vous restera environ ${fmt(roundTo(projected))} en fin de mois. Vous pourriez en mettre une partie de côté dès maintenant.`,
        action: { label: 'Mettre de côté', tab: 'savings' } });
    }
  }

  // 2. Category over budget, with the exact overrun.
  categories.forEach(cat => {
    if (cat.id === 'savings' || cat.id === 'debt' || !cat.limit || totalIncome <= 0) return;
    const budget = Math.round(totalIncome * cat.limit);
    const spent = sum(current.filter(e => e.categoryId === cat.id));
    if (budget > 0 && spent > budget) {
      add({ id: `over-${cat.id}`, tone: 'warn', priority: 80 + Math.min(10, Math.round(((spent - budget) / budget) * 10)),
        text: `${cat.name} : ${fmt(spent)} dépensés pour un budget de ${fmt(budget)}, soit ${fmt(spent - budget)} de trop.`,
        action: { label: 'Ajuster mon budget', tab: 'budget' } });
    } else if (budget > 0 && spent > budget * 0.85 && daysLeft > 7) {
      add({ id: `near-${cat.id}`, tone: 'warn', priority: 60,
        text: `${cat.name} : il ne reste que ${fmt(budget - spent)} sur ce budget et encore ${daysLeft} jours.` });
    }
  });

  // 3. Comparison with the same point of last month, per category.
  if (previous.length >= 3) {
    const prevSameDay = previous.filter(e => new Date(e.date) < new Date(prevStart.getTime() + daysElapsed * DAY));
    let best = null;
    categories.forEach(cat => {
      if (cat.id === 'savings' || cat.id === 'debt') return;
      if (tips.some(t => t.id === `over-${cat.id}` || t.id === `near-${cat.id}`)) return;
      const now_ = sum(currentSpend.filter(e => e.categoryId === cat.id));
      const before = sum(prevSameDay.filter(e => e.categoryId === cat.id));
      const diff = now_ - before;
      if (Math.abs(diff) >= 2000 && (!best || Math.abs(diff) > Math.abs(best.diff))) best = { cat, diff, now_, before };
    });
    if (best && best.diff > 0) {
      add({ id: `trend-up-${best.cat.id}`, tone: 'warn', priority: 55,
        text: `${best.cat.name} : ${fmt(best.now_)} depuis le début du mois, ${fmt(best.diff)} de plus qu'à la même date le mois dernier.` });
    } else if (best) {
      add({ id: `trend-down-${best.cat.id}`, tone: 'good', priority: 40,
        text: `${best.cat.name} : ${fmt(-best.diff)} de moins qu'à la même date le mois dernier. Continuez ainsi.` });
    }
  }

  // 4. Spending habit by weekday (needs a few weeks of data).
  const recent = expenses.filter(e => isConsumption(e) && new Date(e.date) >= new Date(now.getTime() - 42 * DAY));
  if (recent.length >= 10) {
    const byDay = Array(7).fill(0);
    recent.forEach(e => { byDay[new Date(e.date).getDay()] += e.amount; });
    const total = byDay.reduce((a, b) => a + b, 0);
    const top = byDay.indexOf(Math.max(...byDay));
    if (total > 0 && byDay[top] / total >= 0.3) {
      add({ id: `weekday-${top}`, tone: 'info', priority: 35,
        text: `Le ${WEEKDAYS[top]} est votre jour le plus dépensier : ${Math.round((byDay[top] / total) * 100)} % de vos dépenses des 6 dernières semaines. Prévoyez un montant avant de sortir ce jour-là.` });
    }
  }

  // 5. Biggest expense of the last 7 days.
  const week = currentSpend.filter(e => new Date(e.date) >= new Date(now.getTime() - 7 * DAY));
  if (week.length >= 3 && totalIncome > 0) {
    const big = week.reduce((a, b) => (b.amount > a.amount ? b : a));
    if (big.amount >= totalIncome * 0.1) {
      const label = big.note || big.description || catName(big.categoryId);
      add({ id: `big-${big.id}`, tone: 'info', priority: 45,
        text: `Votre plus grosse dépense de la semaine : ${fmt(big.amount)} (${label}), ${WEEKDAYS[new Date(big.date).getDay()]}. Elle représente ${Math.round((big.amount / totalIncome) * 100)} % de vos revenus du mois.` });
    }
  }

  // 6. Pay-day moment: save first.
  if (salary > 0 && daysElapsed <= 5) {
    const savedThisMonth = sum(current.filter(e => e.categoryId === 'savings'));
    if (savedThisMonth === 0) {
      const target = roundTo(salary * 0.1, 500);
      add({ id: 'payday-save', tone: 'info', priority: 75,
        text: `Début de mois : mettez ${fmt(target)} de côté maintenant (10 % du salaire), avant les autres dépenses. Ce qui n'est pas mis de côté au début est rarement épargné à la fin.`,
        action: { label: 'Mettre de côté', tab: 'savings' } });
    }
  }

  // 7. Emergency fund expressed in days of living.
  const monthlySpend = previous.length ? sum(previous.filter(isConsumption)) : dailyPace * 30;
  if (monthlySpend > 0 && daysElapsed > 5) {
    const days = Math.floor(savings / (monthlySpend / 30));
    if (savings <= 0) {
      add({ id: 'no-savings', tone: 'warn', priority: 50,
        text: `Vous n'avez aucune réserve. Même ${fmt(roundTo(monthlySpend * 0.05, 500))} par mois vous protégerait d'un imprévu (maladie, panne, cérémonie).`,
        action: { label: 'Commencer une réserve', tab: 'savings' } });
    } else if (days < 30) {
      add({ id: 'low-savings', tone: 'info', priority: 35,
        text: `Votre réserve de ${fmt(savings)} couvre environ ${days} jours de dépenses. L'objectif conseillé est d'au moins un mois.` });
    }
  }

  // 8. Debt payoff date at the observed repayment pace.
  const open = debts.filter(d => d.remaining > 0);
  if (open.length) {
    const totalDebt = sum(open.map(d => ({ amount: d.remaining })));
    const repaid = sum(expenses.filter(e => e.categoryId === 'debt' && new Date(e.date) >= new Date(now.getTime() - 90 * DAY)));
    const perMonth = repaid / 3;
    const due = open.filter(d => d.dueDate).map(d => ({ d, date: new Date(d.dueDate) }))
      .filter(x => !Number.isNaN(x.date.getTime())).sort((a, b) => a.date - b.date)[0];
    if (due && due.date - now < 10 * DAY && due.date >= startOfDay(now)) {
      add({ id: `due-${due.d.id}`, tone: 'danger', priority: 90,
        text: `Dette ${due.d.lender ? `envers ${due.d.lender}` : ''} : ${fmt(due.d.remaining)} à rembourser avant le ${due.date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}.`,
        action: { label: 'Voir mes dettes', tab: 'debts' } });
    } else if (perMonth > 0) {
      const months = Math.ceil(totalDebt / perMonth);
      const end = new Date(now.getFullYear(), now.getMonth() + months, 1);
      add({ id: 'debt-pace', tone: 'info', priority: 40,
        text: `À votre rythme de ${fmt(roundTo(perMonth))} par mois, vos dettes (${fmt(totalDebt)}) seront soldées vers ${end.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}.` });
    } else {
      add({ id: 'debt-none', tone: 'warn', priority: 50,
        text: `Il vous reste ${fmt(totalDebt)} de dettes et aucun remboursement noté depuis 3 mois. Même un petit montant régulier fait avancer.`,
        action: { label: 'Voir mes dettes', tab: 'debts' } });
    }
  }

  // 9. Tontine contribution soon or late.
  const todayLocal = startOfDay(now);
  tontines.forEach(t => {
    const s = tontineStatus(t, todayLocal);
    if (s.finished || s.daysToNext === null || s.daysToNext > 3) return;
    const when = s.late ? 'en retard' : s.daysToNext === 0 ? "à verser aujourd'hui" : s.daysToNext === 1 ? 'à verser demain' : `à verser dans ${s.daysToNext} jours`;
    add({ id: `tontine-${t.id}-${s.next}`, tone: s.late || s.daysToNext <= 1 ? 'danger' : 'warn', priority: s.late ? 88 : 85 - s.daysToNext,
      text: `Tontine « ${t.name} » : cotisation de ${fmt(t.amount)} ${when}.`,
      action: { label: 'Voir mes tontines', tab: 'savings' } });
  });

  // 10. Closest big expense: weekly amount to put aside.
  const nextGoal = goals.map(g => ({ g, p: goalPlan(g, todayLocal) }))
    .filter(x => !x.p.done && !x.p.passed && x.p.daysLeft !== null)
    .sort((a, b) => a.p.daysLeft - b.p.daysLeft)[0];
  if (nextGoal) {
    const { g, p } = nextGoal;
    const weeks = p.weeksLeft;
    add({ id: `goal-${g.id}`, tone: p.daysLeft <= 30 ? 'warn' : 'info', priority: p.daysLeft <= 30 ? 68 : 48,
      text: `${g.name} dans ${weeks} semaine${weeks > 1 ? 's' : ''} : il manque ${fmt(p.rest)}. Mettez ${fmt(p.perWeek)} de côté chaque semaine pour être prêt.`,
      action: { label: 'Voir mes objectifs', tab: 'savings' } });
  }

  // 11. Money lent and not returned on time.
  const lateLoan = loans.filter(l => (l.amount - (l.repaid || 0)) > 0 && l.dueDate && new Date(`${l.dueDate}T23:59:59`) < now)
    .sort((a, b) => (b.amount - (b.repaid || 0)) - (a.amount - (a.repaid || 0)))[0];
  if (lateLoan) {
    add({ id: `loan-${lateLoan.id}`, tone: 'info', priority: 52,
      text: `${lateLoan.person} devait vous rendre ${fmt(lateLoan.amount - (lateLoan.repaid || 0))} le ${new Date(`${lateLoan.dueDate}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}. Un petit rappel poli sur WhatsApp ?`,
      action: { label: 'Voir qui me doit', tab: 'debts' } });
  }

  // 12. Last 10 days: concrete daily envelope.
  if (daysLeft <= 10 && balance > 0 && !tips.some(t => t.id.startsWith('projection-negative'))) {
    add({ id: 'month-end', tone: 'info', priority: 65,
      text: `Il reste ${fmt(balance)} pour ${daysLeft} jour${daysLeft > 1 ? 's' : ''}, soit ${fmt(roundTo(balance / daysLeft))} par jour jusqu'à la fin du mois.` });
  }

  return pickWithMemory(tips, max, now);
}

// Avoids showing the same non-urgent tip every day: a tip shown recently loses
// priority for 3 days, unless it is urgent (danger).
function pickWithMemory(tips, max, now) {
  let seen = {};
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); } catch { seen = {}; }
  const today = startOfDay(now).getTime();
  const scored = tips.map(t => {
    const last = seen[t.id];
    const fresh = !last || today - last >= 3 * DAY || last === today;
    return { ...t, score: t.tone === 'danger' || fresh ? t.priority : t.priority - 40 };
  }).sort((a, b) => b.score - a.score).slice(0, max);
  scored.forEach(t => { if (!seen[t.id] || today - seen[t.id] >= 3 * DAY) seen[t.id] = today; });
  // Forget entries older than 30 days.
  Object.keys(seen).forEach(k => { if (today - seen[k] > 30 * DAY) delete seen[k]; });
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* storage unavailable */ }
  return scored;
}
