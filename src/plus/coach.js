// Dudukan Plus coach: a deterministic analysis engine that reads all of the user's
// figures (month, history, savings, projects, debts, tontines) and answers in plain French.
// Pure functions only: no network, no randomness except a date-seeded phrase choice.
import { tontineStatus } from '../insights/plans.js';
import { fundingPlan } from './funding.js';

const DAY = 86400000;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const sum = (list, f = (x) => x.amount) => list.reduce((a, x) => a + num(f(x)), 0);
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const round100 = (v) => Math.round(v / 100) * 100;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const pick = (list, seed) => list[Math.abs(seed) % list.length];

export const PRIORITY_LABEL = (p) => (num(p) <= 2 ? 'Urgent' : num(p) <= 3 ? 'Important' : 'Peut attendre');
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

// ---------------------------------------------------------------- analysis

export const analyze = (input) => {
  const now = input.now ? new Date(input.now) : new Date();
  const today = startOfDay(now);
  const all = (input.allExpenses || []).filter((e) => e && e.categoryId !== 'savings');
  const allIncome = input.allIncome || [];
  const categories = input.categories || [];
  const catName = (id) => categories.find((c) => c.id === id)?.name || 'Autres';

  const monthStart = input.periodStart ? startOfDay(input.periodStart) : new Date(today.getFullYear(), today.getMonth(), 1);
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const daysInMonth = monthEnd.getDate();
  const dayOfMonth = today.getDate();
  const daysLeft = Math.max(1, daysInMonth - dayOfMonth + 1);
  const elapsed = Math.max(1, Math.round((today - monthStart) / DAY) + 1);

  const inMonth = (tx) => tx.date && new Date(tx.date) >= monthStart;
  // The app's own current period (it can start on payday) wins over the calendar month.
  const month = Array.isArray(input.monthExpenses)
    ? input.monthExpenses.filter((e) => e && e.categoryId !== 'savings')
    : all.filter(inMonth);
  const income = num(input.totalIncome);
  const spent = sum(month);
  // Money moved to savings is no longer spendable: same balance as the home screen.
  const balance = Number.isFinite(Number(input.totalExpenses)) && input.totalExpenses !== undefined
    ? income - num(input.totalExpenses)
    : income - spent;

  // Same window last month, to compare like with like.
  const prevStart = new Date(monthStart.getFullYear(), monthStart.getMonth() - 1, monthStart.getDate());
  const prevSameDay = new Date(prevStart.getTime() + (today - monthStart) + DAY);
  const prevMonthEnd = new Date(monthStart.getTime() - 1);
  const prevWindow = all.filter((t) => { const d = new Date(t.date); return d >= prevStart && d < prevSameDay; });
  const prevFull = all.filter((t) => { const d = new Date(t.date); return d >= prevStart && d <= prevMonthEnd; });
  const hasHistory = prevFull.length >= 5;

  // Recurring "fixed" spend: same category+note seen in at least 2 of the last 3 months.
  const sigOf = (t) => `${t.categoryId}|${String(t.note || '').trim().toLowerCase()}`;
  const months = new Map();
  all.forEach((t) => {
    const d = new Date(t.date); if (today - d > 100 * DAY) return;
    const key = sigOf(t); const m = `${d.getFullYear()}-${d.getMonth()}`;
    if (!months.has(key)) months.set(key, { months: new Set(), amounts: [], t });
    const e = months.get(key); e.months.add(m); e.amounts.push(num(t.amount));
  });
  const recurring = [...months.values()]
    // Monthly bills happen once or twice a month; daily purchases are not "fixed".
    .filter((e) => e.months.size >= 2 && e.amounts.length / e.months.size <= 2 && String(e.t.note || '').trim())
    .map((e) => ({ label: e.t.note.trim(), category: catName(e.t.categoryId), amount: Math.round(sum(e.amounts.map((a) => ({ amount: a }))) / e.amounts.length), paidThisMonth: month.some((t) => sigOf(t) === sigOf(e.t)) }));
  const fixedStillToPay = sum(recurring.filter((r) => !r.paidThisMonth));

  // Daily pace on variable spending (ignores single large outliers).
  const sorted = [...month].sort((a, b) => num(b.amount) - num(a.amount));
  const outlierCut = sorted.length >= 6 ? num(sorted[0].amount) : Infinity;
  const variable = month.filter((t) => num(t.amount) < outlierCut * 0.999 || sorted.length < 6);
  const pace = sum(variable) / elapsed;
  const projectedSpend = spent + pace * (daysLeft - 1) + fixedStillToPay;
  const projectedBalance = balance - pace * (daysLeft - 1) - fixedStillToPay;

  // Obligations due before month end.
  const endKey = monthEnd.toISOString().slice(0, 10);
  const debtsDue = (input.debts || []).filter((d) => num(d.remaining) > 0 && d.dueDate && d.dueDate <= endKey);
  const tontinesDue = (input.tontines || []).map((t) => ({ t, s: tontineStatus(t, today) }))
    .filter(({ s }) => !s.finished && s.nextDate && s.nextDate <= monthEnd);
  const obligations = sum(debtsDue, (d) => d.remaining) + sum(tontinesDue, ({ t }) => t.amount);

  const free = balance - obligations - fixedStillToPay;
  const safeDaily = Math.max(0, round100(free / daysLeft));

  // Categories.
  const cats = categories.filter((c) => c.id !== 'savings').map((c) => {
    const s = sum(month.filter((t) => t.categoryId === c.id));
    const budget = Math.round(income * num(c.limit));
    const prev = sum(prevWindow.filter((t) => t.categoryId === c.id));
    const expectedNow = budget * (elapsed / daysInMonth);
    return { id: c.id, name: c.name, spent: s, budget, prev, share: pct(s, spent), overPace: budget > 0 && s > expectedNow * 1.15 && s > 2000, over: budget > 0 && s > budget, delta: s - prev };
  }).filter((c) => c.spent > 0 || c.budget > 0).sort((a, b) => b.spent - a.spent);

  // Habits.
  const byWeekday = Array(7).fill(0); const weekCount = Array(7).fill(0);
  // Habits use everyday spending only: one-off big payments (rent, school fees) would skew them.
  const recent8w = all.filter((t) => today - new Date(t.date) < 56 * DAY);
  const amounts8w = recent8w.map((t) => num(t.amount)).sort((a, b) => a - b);
  const median = amounts8w.length ? amounts8w[Math.floor(amounts8w.length / 2)] : 0;
  const last8w = recent8w.filter((t) => num(t.amount) <= Math.max(median, 1) * 6 && t.categoryId !== 'housing');
  last8w.forEach((t) => { byWeekday[new Date(t.date).getDay()] += num(t.amount); });
  for (let i = 0; i < 56; i += 1) weekCount[new Date(today - i * DAY).getDay()] += 1;
  const avgByDay = byWeekday.map((v, i) => v / Math.max(1, weekCount[i]));
  const meanDay = avgByDay.reduce((a, b) => a + b, 0) / 7;
  const peak = avgByDay.indexOf(Math.max(...avgByDay));
  const peakDay = last8w.length >= 10 && avgByDay[peak] > meanDay * 1.6 ? { day: WEEKDAYS[peak], avg: avgByDay[peak], ratio: avgByDay[peak] / Math.max(1, meanDay) } : null;

  const smallCount = month.filter((t) => num(t.amount) <= 1000).length;
  const smallTotal = sum(month.filter((t) => num(t.amount) <= 1000));

  // Data quality: how much of the month is actually recorded.
  const recordedDays = new Set([...(input.activityDays || []), ...month.map((t) => String(t.date).slice(0, 10))].filter((d) => d >= monthStart.toISOString().slice(0, 10)));
  const coverage = Math.min(1, recordedDays.size / elapsed);

  // Savings and projects.
  const projects = (input.projects || []).map((p) => projectPlan(p, today, input.transactions || []));
  const committed = sum(projects, (p) => p.current);
  const unassigned = Math.max(0, num(input.savings) - committed);
  const monthlyNeed = sum(projects.filter((p) => !p.done), (p) => p.perMonth);
  const fundMonth = fundingPlan(projects, input.transactions || [], unassigned, 'month', today);
  const debtsOpen = (input.debts || []).filter((d) => num(d.remaining) > 0);
  const capacity = Math.max(0, projectedBalance - obligations);

  // Money people owe the user.
  const owed = sum((input.loans || []), (l) => num(l.amount) - num(l.repaid));

  const essentials = cats.filter((c) => ['food', 'housing', 'transport', 'health'].includes(c.id));
  const monthlyEssentials = hasHistory ? sum(prevFull.filter((t) => essentials.some((c) => c.id === t.categoryId))) : sum(essentials, (c) => c.spent) * (daysInMonth / elapsed);

  return {
    now, today, dayOfMonth, daysInMonth, daysLeft, elapsed, income, spent, balance, pace,
    projectedSpend, projectedBalance, obligations, debtsDue, tontinesDue, fixedStillToPay, recurring,
    free, safeDaily, cats, prevWindowSpent: sum(prevWindow), prevFullSpent: sum(prevFull), hasHistory,
    peakDay, smallCount, smallTotal, coverage, biggest: sorted[0] ? { ...sorted[0], category: catName(sorted[0].categoryId) } : null,
    savings: num(input.savings), committed, unassigned, projects, monthlyNeed, capacity, owed, fundMonth, debtsOpen,
    transactions: input.transactions || [],
    monthlyEssentials, reserveTarget: Math.round(monthlyEssentials), firstName: input.firstName || '',
    formatCurrency: input.formatCurrency || ((v) => `${Math.round(v)} F`),
  };
};

// One project: where it stands, what it needs, when it will be done at the current pace.
export const projectPlan = (p, today, transactions) => {
  const target = num(p.target_amount);
  const current = Math.min(target || Infinity, num(p.current_amount));
  const rest = Math.max(0, target - current);
  const deadline = p.deadline ? startOfDay(p.deadline) : null;
  const daysToDeadline = deadline ? Math.round((deadline - today) / DAY) : null;
  const monthsLeft = deadline ? Math.max(0.5, daysToDeadline / 30.4) : null;
  // Monthly amount for the months left, counting this month (money given this month is part of it).
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const mine = transactions.filter((t) => t.projectId === p.id);
  const inThisMonth = sum(mine.filter((t) => new Date(t.date) >= monthStart && (t.type === 'allocation' || t.type === 'deposit')))
    - sum(mine.filter((t) => new Date(t.date) >= monthStart && t.type === 'withdrawal'));
  const monthsCount = deadline ? Math.max(1, Math.ceil(daysToDeadline / 30.4)) : null;
  const perMonth = p.is_recurring ? num(p.monthly_allocation) || target
    : (deadline ? Math.min(rest + Math.max(0, inThisMonth), Math.ceil((rest + Math.max(0, inThisMonth)) / monthsCount / 100) * 100) : 0);
  // Real pace: money put on this project over the last 90 days, or since it was created if newer.
  const ageDays = p.created_at ? Math.max(30, Math.min(90, (today - startOfDay(p.created_at)) / DAY)) : 90;
  const recent = mine.filter((t) => (t.type === 'allocation' || t.type === 'deposit') && today - new Date(t.date) < 90 * DAY);
  const ratePerMonth = sum(recent) / (ageDays / 30.4);
  const monthsAtPace = ratePerMonth > 0 ? rest / ratePerMonth : null;
  const eta = monthsAtPace != null ? new Date(today.getTime() + monthsAtPace * 30.4 * DAY) : null;
  const onTrackThisMonth = deadline && inThisMonth >= perMonth;
  const late = onTrackThisMonth ? false
    : deadline && eta ? eta > deadline : deadline ? rest > 0 && ratePerMonth === 0 && daysToDeadline < 120 : false;
  return {
    id: p.id, name: p.name, raw: p, target, current, rest, deadline, daysToDeadline, monthsLeft, perMonth,
    ratePerMonth, eta, late: late && !p.is_recurring, done: !p.is_recurring && target > 0 && rest <= 0, passed: daysToDeadline != null && daysToDeadline < 0 && rest > 0,
    progress: pct(current, target), priority: num(p.priority) || 3, label: PRIORITY_LABEL(p.priority),
    milestones: (p.milestones || []).slice().sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0)),
  };
};


// ---------------------------------------------------------------- language

const greet = (f) => {
  const h = f.now.getHours();
  const name = f.firstName ? ` ${f.firstName}` : '';
  return h < 12 ? `Bonjour${name}.` : h < 18 ? `Bon après-midi${name}.` : `Bonsoir${name}.`;
};

// The daily briefing: what matters today, in order, as a short conversation.
export const briefing = (f) => {
  const m = f.formatCurrency;
  const seed = f.dayOfMonth + f.now.getMonth() * 31;
  const lines = [];
  const actions = [];

  if (f.income <= 0 && f.spent === 0) {
    return {
      headline: `${greet(f)} Commençons par vos revenus.`,
      lines: ['Indiquez votre salaire ou vos rentrées du mois : je pourrai ensuite vous dire chaque jour combien vous pouvez dépenser, et préparer vos projets.'],
      actions: [{ label: 'Ajouter un revenu', tab: 'budget' }],
      mood: 'info',
    };
  }

  // 1. The situation in one sentence.
  let mood = 'good';
  let headline;
  if (f.balance < 0) {
    mood = 'danger';
    headline = `${greet(f)} Vous avez dépensé ${m(-f.balance)} de plus que vos revenus ce mois-ci.`;
    lines.push(`Il reste ${f.daysLeft} jour${f.daysLeft > 1 ? 's' : ''}. L'objectif maintenant : ne plus rien ajouter qui ne soit indispensable, et noter chaque dépense pour voir d'où vient l'écart.`);
  } else if (f.free <= 0) {
    mood = 'danger';
    headline = `${greet(f)} Votre reste du mois est déjà réservé.`;
    lines.push(`Il vous reste ${m(f.balance)}, mais ${m(f.obligations + f.fixedStillToPay)} sont déjà promis (dettes, tontine, dépenses fixes). Chaque nouvelle dépense se fera sur cet argent.`);
  } else if (f.projectedBalance < 0) {
    mood = 'warn';
    const cut = round100(-f.projectedBalance / f.daysLeft);
    headline = `${greet(f)} Au rythme actuel, vous finirez le mois à découvert.`;
    lines.push(`Vous dépensez environ ${m(round100(f.pace))} par jour. Pour tenir jusqu'au ${f.daysInMonth}, il faudrait descendre à ${m(f.safeDaily)} par jour, soit ${m(cut)} de moins chaque jour.`);
  } else {
    headline = pick([
      `${greet(f)} Vous pouvez dépenser ${m(f.safeDaily)} par jour jusqu'à la fin du mois.`,
      `${greet(f)} Votre budget tient : ${m(f.safeDaily)} par jour pour les ${f.daysLeft} jours qui restent.`,
      `${greet(f)} Bonne tenue du budget. Repère du jour : ${m(f.safeDaily)}.`,
    ], seed);
    if (f.obligations + f.fixedStillToPay > 0) {
      lines.push(`Ce chiffre tient déjà compte de ${m(f.obligations + f.fixedStillToPay)} à payer d'ici la fin du mois (dettes, tontine, dépenses habituelles).`);
    }
    if (f.capacity > f.income * 0.05 && f.dayOfMonth > 10) {
      lines.push(`À ce rythme, il devrait vous rester environ ${m(round100(f.capacity))} le ${f.daysInMonth}, une fois tout payé. Vous pouvez en mettre une partie de côté dès maintenant.`);
      actions.push({ label: 'Mettre de côté', tab: 'savings' });
    }
  }

  // 2. Urgent deadlines.
  f.debtsDue.slice(0, 1).forEach((d) => {
    const days = Math.round((startOfDay(d.dueDate) - f.today) / DAY);
    if (days <= 7) lines.push(`${days <= 0 ? "Aujourd'hui" : days === 1 ? 'Demain' : `Dans ${days} jours`} : ${m(d.remaining)} à rembourser${d.lender ? ` à ${d.lender}` : ''}. Gardez cette somme de côté.`);
  });
  f.tontinesDue.slice(0, 1).forEach(({ t, s }) => {
    if (s.daysToNext <= 5) lines.push(`Tontine « ${t.name} » : ${m(t.amount)} à verser ${s.daysToNext <= 0 ? "aujourd'hui" : s.daysToNext === 1 ? 'demain' : `dans ${s.daysToNext} jours`}.`);
  });

  // 3. The one category to watch, with its cause.
  const hot = f.cats.find((c) => c.over) || f.cats.find((c) => c.overPace);
  if (hot) {
    const vsPrev = f.hasHistory && hot.prev > 0 && hot.delta > hot.prev * 0.2 ? ` C'est ${m(hot.delta)} de plus qu'à la même date le mois dernier.` : '';
    lines.push(hot.over
      ? `${hot.name} : ${m(hot.spent)} dépensés pour un budget de ${m(hot.budget)}.${vsPrev}`
      : `${hot.name} avance plus vite que prévu : ${m(hot.spent)} déjà, soit ${hot.share} % de vos dépenses.${vsPrev}`);
    actions.push({ label: `Voir ${hot.name}`, tab: 'budget' });
  } else if (f.peakDay && f.dayOfMonth % 3 === 0) {
    lines.push(`Une habitude à connaître : le ${f.peakDay.day}, vous dépensez en moyenne ${m(round100(f.peakDay.avg))}, ${f.peakDay.ratio.toFixed(1).replace('.', ',')} fois plus qu'un jour ordinaire.`);
  } else if (f.smallCount >= 15) {
    lines.push(`Les petites dépenses de moins de 1 000 F s'accumulent : ${f.smallCount} fois ce mois-ci, pour ${m(f.smallTotal)} au total.`);
  }

  // 4. Projects: the one that needs attention.
  const late = f.projects.find((p) => p.late && !p.done);
  const nearest = f.projects.filter((p) => !p.done && p.deadline && !p.passed).sort((a, b) => a.daysToDeadline - b.daysToDeadline)[0];
  if (late) {
    lines.push(`Projet « ${late.name} » : au rythme actuel, il sera en retard. Il faudrait y mettre ${m(late.perMonth)} par mois pour tenir la date.`);
    actions.push({ label: 'Voir mes projets', view: 'projects' });
  } else if (nearest) {
    lines.push(`Projet « ${nearest.name} » : ${nearest.progress} % atteint. Il reste ${m(nearest.rest)}, soit ${m(nearest.perMonth)} par mois jusqu'à l'échéance.`);
  }
  if (f.fundMonth.totalNeed > 0 && f.unassigned >= 1000) {
    lines.push(f.fundMonth.shortfall > 0
      ? `Vos projets demandent ${m(f.fundMonth.totalNeed)} ce mois-ci. Vous avez ${m(f.unassigned)} disponibles : je peux les répartir en commençant par le plus urgent.`
      : `Vos projets demandent ${m(f.fundMonth.totalNeed)} ce mois-ci et vous avez ${m(f.unassigned)} disponibles. Un clic suffit pour les financer.`);
    actions.push({ label: 'Financer mes projets', ask: 'fund' });
  } else if (f.unassigned >= 5000 && f.projects.some((p) => !p.done)) {
    lines.push(`Vous avez ${m(f.unassigned)} d'épargne qui n'est rangée dans aucun projet.`);
    actions.push({ label: 'Financer mes projets', view: 'projects' });
  }

  // 5. Data quality, said gently.
  if (f.coverage < 0.5 && f.elapsed >= 7) {
    lines.push(`Vous avez noté vos dépenses ${Math.round(f.coverage * f.elapsed)} jours sur ${f.elapsed} ce mois-ci. Plus vous notez, plus mes conseils sont justes.`);
  }

  return { headline, lines: lines.slice(0, 4), actions: actions.slice(0, 2), mood };
};

// ---------------------------------------------------------------- questions

export const QUESTIONS = [
  { id: 'canSpend', label: 'Puis-je faire cette dépense ?', needsAmount: true },
  { id: 'where', label: 'Où part mon argent ?' },
  { id: 'endMonth', label: 'Comment finir le mois ?' },
  { id: 'saveHowMuch', label: 'Combien mettre de côté ?' },
  { id: 'fund', label: 'Combien mettre sur mes projets ce mois-ci ?' },
  { id: 'projects', label: 'Mes projets seront-ils prêts à temps ?' },
  { id: 'goal', label: 'Combien épargner pour un achat ?', needsAmount: true, needsMonths: true },
  { id: 'debts', label: 'Comment rembourser mes dettes ?' },
  { id: 'compare', label: 'Ce mois-ci par rapport au mois dernier' },
];

// Reads an amount written the way people type it: "50 000", "50000f", "50k", "1,5 million".
export const parseAmount = (text) => {
  const t = String(text).toLowerCase().replace(/\s+/g, ' ');
  const mil = t.match(/(\d+(?:[.,]\d+)?)\s*(millions?|m\b)/);
  if (mil) return Math.round(parseFloat(mil[1].replace(',', '.')) * 1e6);
  const k = t.match(/(\d+(?:[.,]\d+)?)\s*(k|mille)\b/);
  if (k) return Math.round(parseFloat(k[1].replace(',', '.')) * 1000);
  const plain = t.match(/\d{1,3}(?:[ .]\d{3})+|\d+/g);
  if (!plain) return 0;
  return Math.max(...plain.map((x) => Number(x.replace(/[ .]/g, ''))));
};

const parseMonths = (text) => {
  const t = String(text).toLowerCase();
  const mo = t.match(/(\d+)\s*mois/); if (mo) return Number(mo[1]);
  const an = t.match(/(\d+)\s*ans?\b/); if (an) return Number(an[1]) * 12;
  if (/\bun an\b|\bune année\b/.test(t)) return 12;
  return 0;
};

const strip = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Free question → the closest answer, with the amount and delay found in the sentence.
export const interpret = (text, f) => {
  const t = strip(text);
  const amount = parseAmount(t.replace(/\d+\s*(mois|ans?|jours?)/g, ''));
  const months = parseMonths(t);
  const has = (...w) => w.some((x) => t.includes(x));
  let id;
  if (has('dette', 'rembours', 'credit', 'pret')) id = 'debts';
  else if (amount && months) id = 'goal';
  else if (has('acheter', 'achat', 'depenser', 'payer', 'puis-je', 'puis je', 'est-ce que je peux', 'je peux')) id = amount ? 'canSpend' : 'where';
  else if (has('projet', 'financ', 'repart', 'ranger')) id = has('temps', 'pret', 'retard', 'quand') ? 'projects' : 'fund';
  else if (has('epargn', 'economis', 'cote')) id = amount && months ? 'goal' : 'saveHowMuch';
  else if (has('fin du mois', 'finir', 'tenir', 'jusqu')) id = 'endMonth';
  else if (has('mois dernier', 'compar', 'avant', 'evolu')) id = 'compare';
  else if (has('ou part', 'depense', 'argent', 'categorie')) id = 'where';
  if (!id) {
    return { id: null, result: { verdict: 'info', lines: [
      "Je n'ai pas bien compris. Je peux vous aider sur : une dépense précise (« Puis-je acheter un téléphone à 80 000 ? »), un achat à préparer (« 300 000 dans 6 mois »), vos projets, vos dettes ou la fin du mois.",
    ] } };
  }
  return { id, result: answer(id, f, { amount, months }) };
};

export const answer = (id, f, opts = {}) => {
  const m = f.formatCurrency;
  switch (id) {
    case 'canSpend': {
      const a = num(opts.amount);
      if (!(a > 0)) return { verdict: 'info', lines: ['Indiquez le montant de la dépense envisagée.'] };
      const afterFree = f.free - a;
      const newDaily = Math.max(0, round100(afterFree / f.daysLeft));
      const lines = [];
      let verdict;
      if (afterFree < 0) {
        verdict = 'no';
        lines.push(`Je vous le déconseille ce mois-ci. Après ${m(a)}, il vous manquerait ${m(-afterFree)} pour payer ce qui est déjà prévu d'ici le ${f.daysInMonth}.`);
        if (f.unassigned >= a) lines.push(`Vous pourriez la financer avec votre épargne non rangée (${m(f.unassigned)}), mais ce serait puiser dans votre réserve.`);
        else lines.push(`Si elle peut attendre, faites-la après votre prochaine rentrée d'argent.`);
      } else if (newDaily < f.safeDaily * 0.6) {
        verdict = 'careful';
        lines.push(`C'est possible, mais serré. Votre repère passerait de ${m(f.safeDaily)} à ${m(newDaily)} par jour pour les ${f.daysLeft} jours restants.`);
        lines.push('Demandez-vous si elle peut attendre le début du mois prochain.');
      } else {
        verdict = 'yes';
        lines.push(`Oui. Après cette dépense, vous pourrez encore dépenser ${m(newDaily)} par jour jusqu'à la fin du mois (au lieu de ${m(f.safeDaily)}).`);
      }
      const atRisk = f.projects.find((p) => !p.done && p.perMonth > 0 && f.capacity - a < f.monthlyNeed);
      if (atRisk && verdict !== 'no') lines.push(`Attention : cela réduit ce que vous pourrez mettre sur « ${atRisk.name} » ce mois-ci.`);
      return { verdict, lines, decision: true };
    }
    case 'where': {
      if (f.spent === 0) return { verdict: 'info', lines: ['Aucune dépense notée ce mois-ci pour le moment.'] };
      const top = f.cats.filter((c) => c.spent > 0).slice(0, 3);
      const lines = [`Ce mois-ci, ${m(f.spent)} dépensés. ${top.map((c) => `${c.name} : ${m(c.spent)} (${c.share} %)`).join(', ')}.`];
      if (f.hasHistory && f.prevWindowSpent > 0) {
        const d = f.spent - f.prevWindowSpent;
        if (Math.abs(d) > f.prevWindowSpent * 0.1) lines.push(`C'est ${m(Math.abs(d))} ${d > 0 ? 'de plus' : 'de moins'} qu'à la même date le mois dernier.`);
        const riser = f.cats.filter((c) => c.prev > 0 && c.delta > Math.max(3000, c.prev * 0.3)).sort((a, b) => b.delta - a.delta)[0];
        if (riser) lines.push(`La plus forte hausse : ${riser.name}, ${m(riser.delta)} de plus.`);
      }
      if (f.biggest) lines.push(`Plus grosse dépense : ${m(f.biggest.amount)} (${f.biggest.note || f.biggest.category}).`);
      if (f.recurring.length) lines.push(`Dépenses qui reviennent chaque mois : ${f.recurring.slice(0, 3).map((r) => `${r.label} (${m(r.amount)})`).join(', ')}.`);
      if (f.peakDay) lines.push(`Vous dépensez le plus le ${f.peakDay.day}.`);
      return { verdict: 'info', lines };
    }
    case 'endMonth': {
      const lines = [];
      if (f.free <= 0) {
        lines.push(`Votre argent du mois est déjà engagé. Il manque ${m(-f.free)} pour couvrir ce qui reste à payer.`);
        lines.push("Priorité : les dépenses indispensables (nourriture, transport pour travailler). Reportez tout le reste.");
        if (f.owed > 0) lines.push(`On vous doit ${m(f.owed)} : c'est le moment de le réclamer.`);
        if (f.unassigned > 0) lines.push(`En dernier recours, votre épargne non rangée (${m(f.unassigned)}) peut couvrir l'écart.`);
        return { verdict: 'no', lines };
      }
      lines.push(`Pour finir le mois sereinement : ${m(f.safeDaily)} par jour au maximum, pendant ${f.daysLeft} jours.`);
      const cuts = f.cats.filter((c) => c.overPace || c.over).slice(0, 2);
      cuts.forEach((c) => lines.push(`${c.name} : levez le pied, vous êtes au-dessus du rythme prévu.`));
      if (f.peakDay) lines.push(`Le ${f.peakDay.day} est votre jour le plus dépensier : prévoyez-le à l'avance.`);
      if (f.fixedStillToPay > 0) lines.push(`N'oubliez pas ${m(f.fixedStillToPay)} de dépenses habituelles pas encore payées ce mois-ci.`);
      return { verdict: f.projectedBalance < 0 ? 'careful' : 'yes', lines };
    }
    case 'saveHowMuch': {
      const lines = [];
      if (f.capacity <= 0) return { verdict: 'careful', lines: ["Ce mois-ci, mieux vaut ne rien bloquer : votre budget est juste. Le plus important est de finir le mois sans dette."] };
      const suggestion = round100(Math.min(f.capacity * 0.7, Math.max(f.monthlyNeed, f.income * 0.1)));
      lines.push(`Je vous propose de mettre ${m(suggestion)} de côté ce mois-ci.`);
      lines.push(`Calcul : il devrait vous rester ${m(round100(f.capacity))} en fin de mois. J'en garde 30 % comme marge en cas d'imprévu.`);
      if (f.monthlyNeed > 0) lines.push(f.monthlyNeed <= suggestion ? `Cela couvre les ${m(f.monthlyNeed)} par mois dont vos projets ont besoin.` : `Vos projets demanderaient ${m(f.monthlyNeed)} par mois : il faudra allonger un délai ou augmenter vos revenus.`);
      if (f.reserveTarget > 0 && f.savings < f.reserveTarget) lines.push(`Votre réserve de sécurité idéale : ${m(f.reserveTarget)} (un mois de dépenses essentielles). Vous en avez ${m(f.savings)}.`);
      return { verdict: 'yes', lines };
    }
    case 'fund': {
      if (!f.projects.some((p) => !p.done)) return { verdict: 'info', lines: ["Vous n'avez pas de projet en cours. Créez-en un dans « Mes projets » et je calculerai ce qu'il faut y mettre chaque mois."] };
      const plan = f.fundMonth;
      if (plan.totalNeed <= 0) {
        return { verdict: 'yes', lines: [
          'Vos projets sont à jour pour ce mois-ci : rien de plus n\'est nécessaire pour tenir vos dates.',
          f.unassigned > 0 ? `Vous avez encore ${m(f.unassigned)} disponibles. Vous pouvez avancer plus vite avec « Tout répartir » dans Mes projets, ou les garder en réserve.` : '',
        ].filter(Boolean) };
      }
      const lines = [`Ce mois-ci, vos projets ont besoin de ${m(plan.totalNeed)} pour rester dans les temps.`];
      if (f.unassigned <= 0) {
        lines.push(`Vous n'avez pas d'épargne disponible pour l'instant. Mettez de côté dans Épargne, puis revenez : je répartirai automatiquement.`);
        if (f.capacity > 0) lines.push(`D'après votre budget, vous pourriez mettre environ ${m(round100(f.capacity))} de côté d'ici la fin du mois.`);
        return { verdict: 'careful', lines };
      }
      lines.push(plan.shortfall > 0
        ? `Vous avez ${m(f.unassigned)} disponibles, il manque donc ${m(plan.shortfall)}. Je commence par le plus urgent :`
        : `Vous avez ${m(f.unassigned)} disponibles, c'est suffisant. Voici la répartition :`);
      plan.lines.forEach((l) => lines.push(`${l.project.name} : ${m(l.amount)}${l.project.raw.is_recurring ? ' (dépense de chaque mois)' : l.project.late || l.project.passed ? ' (en retard)' : l.completes ? ' (projet terminé)' : ''}`));
      if (plan.left > 0) lines.push(`Il vous restera ${m(plan.left)} de libre, que vous pouvez garder en réserve.`);
      return { verdict: plan.shortfall > 0 ? 'careful' : 'yes', lines, plan };
    }
    case 'goal': {
      const a = num(opts.amount); const months = num(opts.months);
      if (!(a > 0) || !(months > 0)) return { verdict: 'info', lines: ['Indiquez le prix et dans combien de mois vous voulez l\'acheter.'] };
      const perMonth = Math.ceil(a / months / 100) * 100;
      const room = Math.max(0, round100(f.capacity - f.fundMonth.totalNeed));
      const lines = [`Pour réunir ${m(a)} en ${months} mois, il faut mettre ${m(perMonth)} de côté chaque mois, soit environ ${m(round100(perMonth / 30))} par jour.`];
      let verdict = 'yes';
      if (f.unassigned >= a) { lines.push(`Bonne nouvelle : vous avez déjà ${m(f.unassigned)} d'épargne libre, de quoi le payer dès maintenant.`); }
      else if (room >= perMonth) { lines.push(`C'est faisable : d'après ce mois-ci, il vous reste environ ${m(room)} par mois une fois vos projets financés.`); }
      else if (room > 0) {
        verdict = 'careful';
        const realistic = Math.ceil(a / room);
        lines.push(`C'est plus que votre marge actuelle (${m(room)} par mois). À ce niveau, comptez plutôt ${realistic} mois.`);
      } else {
        verdict = 'no';
        lines.push("Ce mois-ci, votre budget ne laisse pas de marge. Il faudra réduire une dépense ou allonger le délai.");
      }
      lines.push('Créez-le comme projet dans « Mes projets » : je suivrai son avancement et je le financerai automatiquement.');
      return { verdict, lines, decision: true };
    }
    case 'debts': {
      const open = [...f.debtsOpen].sort((a, b) => (a.dueDate || '9999') .localeCompare(b.dueDate || '9999'));
      if (!open.length) return { verdict: 'yes', lines: ["Vous n'avez aucune dette en cours. Gardez ce cap : c'est la base d'un budget solide."] };
      const total = sum(open, (d) => d.remaining);
      const lines = [`Vous devez ${m(total)} au total, à ${open.length} personne${open.length > 1 ? 's' : ''}.`];
      const first = open[0];
      if (first.dueDate) {
        const days = Math.round((startOfDay(first.dueDate) - f.today) / DAY);
        lines.push(days < 0
          ? `Priorité : ${first.lender || 'votre dette la plus ancienne'}, ${m(first.remaining)}, la date est dépassée de ${-days} jour${-days > 1 ? 's' : ''}.`
          : `Priorité : ${first.lender || 'la plus proche'}, ${m(first.remaining)} à rendre ${days === 0 ? "aujourd'hui" : `dans ${days} jour${days > 1 ? 's' : ''}`}.`);
        if (days > 0) lines.push(`En mettant ${m(Math.ceil(first.remaining / Math.max(1, days) / 100) * 100)} de côté par jour, vous serez prêt à temps.`);
      } else {
        lines.push(`Commencez par la plus petite : ${[...open].sort((a, b) => a.remaining - b.remaining)[0].lender || 'la plus petite'}. La solder vite libère l'esprit et la relation.`);
      }
      if (f.capacity > 0) {
        const monthsToClear = Math.ceil(total / f.capacity);
        lines.push(`Avec votre marge actuelle (${m(round100(f.capacity))} par mois), vous pouvez tout rembourser en ${monthsToClear} mois environ, avant de financer de nouveaux projets.`);
      } else lines.push('Votre budget est serré ce mois-ci : remboursez au moins le minimum promis, et évitez toute nouvelle dette.');
      if (f.owed > 0) lines.push(`On vous doit ${m(f.owed)} : le récupérer vous aiderait à rembourser.`);
      return { verdict: f.capacity > 0 ? 'yes' : 'careful', lines };
    }
    case 'compare': {
      if (!f.hasHistory) return { verdict: 'info', lines: ["Je n'ai pas encore assez de données du mois dernier pour comparer. Continuez à noter vos dépenses : la comparaison apparaîtra le mois prochain."] };
      const d = f.spent - f.prevWindowSpent;
      const lines = [`À la même date le mois dernier, vous aviez dépensé ${m(f.prevWindowSpent)}. Ce mois-ci : ${m(f.spent)}, soit ${m(Math.abs(d))} ${d > 0 ? 'de plus' : 'de moins'}.`];
      const up = f.cats.filter((c) => c.delta > 2000).sort((a, b) => b.delta - a.delta).slice(0, 2);
      const down = f.cats.filter((c) => c.delta < -2000).sort((a, b) => a.delta - b.delta).slice(0, 2);
      if (up.length) lines.push(`En hausse : ${up.map((c) => `${c.name} (+${m(c.delta)})`).join(', ')}.`);
      if (down.length) lines.push(`En baisse : ${down.map((c) => `${c.name} (-${m(-c.delta)})`).join(', ')}.`);
      lines.push(d > 0 ? `Le mois dernier, vous aviez dépensé ${m(f.prevFullSpent)} en tout. À ce rythme, vous le dépasserez : surveillez ${up[0]?.name || 'vos petites dépenses'}.` : 'Vous faites mieux que le mois dernier. Pensez à mettre la différence de côté.');
      return { verdict: d > 0 ? 'careful' : 'yes', lines };
    }
    case 'projects': {
      const open = f.projects.filter((p) => !p.done);
      if (!open.length) return { verdict: 'info', lines: [f.projects.length ? 'Tous vos projets sont financés. Bravo.' : "Vous n'avez pas encore de projet."] };
      const lines = open.slice(0, 4).map((p) => {
        if (p.passed) return `${p.name} : la date est passée, il manquait ${m(p.rest)}.`;
        if (!p.deadline) return `${p.name} : ${p.progress} % atteint, sans date limite.`;
        const date = p.deadline.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
        if (p.ratePerMonth <= 0) return `${p.name} : rien n'a été ajouté ces 3 derniers mois. Pour le ${date}, il faut ${m(p.perMonth)} par mois.`;
        const eta = p.eta.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
        return p.late
          ? `${p.name} : à votre rythme (${m(round100(p.ratePerMonth))} par mois), prêt en ${eta}, après l'échéance. Passez à ${m(p.perMonth)} par mois.`
          : `${p.name} : à votre rythme, prêt en ${eta}. Dans les temps.`;
      });
      if (f.monthlyNeed > f.capacity && f.capacity > 0) lines.push(`Ensemble, vos projets demandent ${m(f.monthlyNeed)} par mois, plus que ce que votre budget permet (${m(round100(f.capacity))}). Repoussez le moins urgent.`);
      return { verdict: open.some((p) => p.late) ? 'careful' : 'yes', lines };
    }
    default:
      return { verdict: 'info', lines: [] };
  }
};

// ---------------------------------------------------------------- plan score

// How healthy the projects plan is, from 0 to 100, with the reasons behind it.
export const planScore = (f) => {
  const open = f.projects.filter((p) => !p.done && !p.raw.is_recurring);
  const goals = f.projects.filter((p) => !p.raw.is_recurring);
  if (!goals.length) return null;
  if (!open.length) return { score: 100, level: 'good', title: 'Tous vos projets sont financés', desc: 'Bravo. Vous pouvez lancer un nouveau projet.' };
  let score = 100;
  const reasons = [];
  const late = open.filter((p) => p.late || p.passed);
  if (late.length) { score -= Math.min(45, late.length * 15); reasons.push(`${late.length} projet${late.length > 1 ? 's' : ''} en retard`); }
  const available = f.unassigned + Math.max(0, f.capacity);
  const need = f.fundMonth.totalNeed;
  if (need > 0 && need > available) {
    score -= Math.min(30, Math.round(30 * (1 - available / need)));
    reasons.push('les besoins du mois dépassent vos moyens');
  }
  const noDate = open.filter((p) => !p.deadline);
  if (noDate.length) { score -= Math.min(10, noDate.length * 5); reasons.push(`${noDate.length} projet${noDate.length > 1 ? 's' : ''} sans date`); }
  if (f.income > 0 && f.monthlyNeed > f.income * 0.5) { score -= 10; reasons.push('vos projets demandent plus de la moitié de vos revenus'); }
  score = Math.max(5, Math.min(100, Math.round(score)));
  if (score >= 75) return { score, level: 'good', title: 'Plan en bonne voie', desc: reasons.length ? `Point à surveiller : ${reasons[0]}.` : 'Continuez vos versements réguliers et gardez une marge pour les imprévus.' };
  if (score >= 50) return { score, level: 'warn', title: 'Quelques ajustements utiles', desc: `À revoir : ${reasons.join(', ')}.` };
  return { score, level: 'danger', title: 'Plan à rééquilibrer', desc: `En cause : ${reasons.join(', ')}. Repoussez une date ou réduisez un montant.` };
};

// ---------------------------------------------------------------- dashboard insights

const monthYear = (d) => d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

// Reads the user's real behaviour (funding history, pace, deadlines, savings) and picks
// what is most useful to say today on the dashboard cards.
export const dashboardInsights = (f) => {
  const m = f.formatCurrency;
  const tx = f.transactions || [];
  const goals = f.projects.filter((p) => !p.raw.is_recurring);
  const open = goals.filter((p) => !p.done);
  const target = sum(goals, (p) => p.target);
  const saved = sum(goals, (p) => p.current);
  const restAll = sum(open, (p) => p.rest);
  const progress = target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0;
  const monthStart = new Date(f.today.getFullYear(), f.today.getMonth(), 1);
  const funded = tx.filter((t) => t.type === 'allocation' || t.type === 'deposit');
  const fundedThisMonth = sum(funded.filter((t) => new Date(t.date) >= monthStart));
  const lastFund = funded.map((t) => new Date(t.date)).sort((a, b) => b - a)[0];
  const daysSinceFund = lastFund ? Math.floor((f.today - startOfDay(lastFund)) / DAY) : null;

  // Same real pace as each project card (money put on open projects recently).
  const rate = sum(open, (p) => p.ratePerMonth);
  const etaAll = rate > 0 && restAll > 0 ? new Date(f.today.getTime() + (restAll / rate) * 30.4 * DAY) : null;
  const lastDeadline = open.filter((p) => p.deadline).map((p) => p.deadline).sort((a, b) => b - a)[0];

  // Where the user should be today if each project was funded evenly from creation to deadline.
  let expected = 0; let expectedBase = 0;
  open.concat(goals.filter((p) => p.done)).forEach((p) => {
    if (!p.deadline || !p.raw.created_at) return;
    const start = startOfDay(p.raw.created_at);
    const span = Math.max(DAY, p.deadline - start);
    const frac = Math.min(1, Math.max(0, (f.today - start) / span));
    expected += p.target * frac; expectedBase += p.target;
  });
  const gapVsPlan = expectedBase > 0 ? saved - expected : 0;
  const monthNeed = f.fundMonth.totalNeed;
  const monthDone = monthNeed + fundedThisMonth > 0 ? Math.round((fundedThisMonth / (monthNeed + fundedThisMonth)) * 100) : 100;

  // ---- Point du jour: the single most useful thing to say.
  let point;
  const finishable = open.filter((p) => p.rest > 0 && p.rest <= f.unassigned).sort((a, b) => a.priority - b.priority || a.rest - b.rest)[0];
  const late = open.find((p) => p.passed) || open.find((p) => p.late);
  if (!goals.length) point = { tone: 'info', title: 'Point du jour', text: 'Créez votre premier projet : je calculerai l’effort de chaque mois et je suivrai votre rythme réel.' };
  else if (!open.length) point = { tone: 'good', title: 'Point du jour', text: `Tous vos objectifs sont atteints : ${m(saved)} réunis. ${f.unassigned > 0 ? `Il vous reste ${m(f.unassigned)} d’épargne libre pour un nouveau projet.` : 'C’est le moment de préparer le suivant.'}` };
  else if (late) point = { tone: 'danger', title: 'Point du jour', text: late.passed
    ? `« ${late.name} » a dépassé sa date avec ${m(late.rest)} manquants. Fixez une nouvelle échéance réaliste : je recalculerai l’effort mensuel.`
    : `« ${late.name} » prend du retard : à votre rythme actuel, il sera prêt ${late.eta ? `en ${monthYear(late.eta)}` : 'trop tard'}, après sa date. Passez à ${m(late.perMonth)} par mois.` };
  else if (finishable) point = { tone: 'good', title: 'Point du jour', text: `Bonne nouvelle : votre épargne disponible (${m(f.unassigned)}) suffit pour terminer « ${finishable.name} » dès aujourd’hui. Il ne lui manque que ${m(finishable.rest)}.` };
  else if (daysSinceFund != null && daysSinceFund > 35 && monthNeed > 0) point = { tone: 'warn', title: 'Point du jour', text: `Aucun versement sur vos projets depuis ${daysSinceFund} jours. Ce mois-ci, ils attendent ${m(monthNeed)} : un petit versement suffit à garder le cap.` };
  else if (fundedThisMonth > 0 && monthNeed === 0) point = { tone: 'good', title: 'Point du jour', text: `Mois bouclé : vous avez déjà mis ${m(fundedThisMonth)} sur vos projets ce mois-ci, tout l’effort prévu. Vous avez sécurisé ${progress} % de l’ensemble.` };
  else if (fundedThisMonth > 0) point = { tone: 'good', title: 'Point du jour', text: `Ce mois-ci, ${m(fundedThisMonth)} déjà versés, soit ${monthDone} % de l’effort prévu. Encore ${m(monthNeed)} pour être à jour.` };
  else if (gapVsPlan > target * 0.03) point = { tone: 'good', title: 'Point du jour', text: `Vous êtes en avance : ${m(Math.round(gapVsPlan / 100) * 100)} de plus que prévu à cette date. Vous avez sécurisé ${progress} % de vos projets.` };
  else point = { tone: monthNeed > 0 ? 'info' : 'good', title: 'Point du jour', text: `Vous avez sécurisé ${progress} % de vos projets (${m(saved)} sur ${m(target)}).${monthNeed > 0 ? ` Pour rester à l’heure ce mois-ci : ${m(monthNeed)}.` : ''}` };

  // ---- Progression: pace, projection and position against the calendar.
  let progressNote;
  if (!open.length) progressNote = { tone: 'good', text: goals.length ? 'Objectif global atteint.' : '' };
  else if (expectedBase > 0 && Math.abs(gapVsPlan) > target * 0.03) {
    progressNote = gapVsPlan > 0
      ? { tone: 'good', text: `En avance de ${m(Math.round(gapVsPlan / 100) * 100)} sur le calendrier.` }
      : { tone: 'warn', text: `En retard de ${m(Math.round(-gapVsPlan / 100) * 100)} sur le calendrier.` };
  } else progressNote = { tone: 'good', text: 'Dans les temps par rapport au calendrier.' };
  let projection = '';
  if (open.length) {
    if (etaAll) {
      const onTime = !lastDeadline || etaAll <= lastDeadline;
      projection = `À votre rythme (${m(round100(rate))} par mois), tout sera financé vers ${monthYear(etaAll)}${lastDeadline ? (onTime ? ', avant votre dernière échéance.' : `, après votre dernière échéance (${monthYear(lastDeadline)}).`) : '.'}`;
    } else projection = 'Pas encore de versement récent : je pourrai prévoir la date de fin dès votre premier financement.';
  }

  // ---- Effort: how heavy it is compared with what the month leaves.
  let effortNote = '';
  if (monthNeed > 0) {
    const room = Math.max(0, f.capacity) + f.unassigned;
    const share = f.capacity > 0 ? Math.round((monthNeed / f.capacity) * 100) : null;
    effortNote = room < monthNeed
      ? `C’est plus que vos moyens ce mois-ci (épargne libre et reste du mois). Repoussez le projet le moins urgent.`
      : share != null && share <= 100
        ? `Cela représente ${share} % de ce qu’il devrait vous rester en fin de mois.`
        : `Votre épargne disponible le couvre${f.unassigned >= monthNeed ? ' entièrement' : ' en partie'}.`;
  } else if (fundedThisMonth > 0) effortNote = `Déjà versé ce mois-ci : ${m(fundedThisMonth)}. Rien d’autre n’est nécessaire.`;

  return { point, progress, progressNote, projection, effortNote, fundedThisMonth, monthDone, rate, etaAll };
};
