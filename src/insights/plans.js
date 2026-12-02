// Pure date/plan helpers shared by the app (tontines, big expenses) and the reminder cron.
const DAY = 24 * 60 * 60 * 1000;
export const localKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseDay = (key) => { const [y, m, d] = String(key || '').split('-').map(Number); return y ? new Date(y, m - 1, d) : null; };

// Date of the i-th tontine contribution (0 = first one).
export const tontineDueDate = (t, i) => {
  const start = parseDay(t.startDate) || new Date();
  return t.frequency === 'weekly'
    ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + i * 7)
    : new Date(start.getFullYear(), start.getMonth() + i, start.getDate());
};

// Next unpaid contribution, my turn date and the pot.
// `today` must be a local-midnight Date of the user's day.
export const tontineStatus = (t, today = parseDay(localKey(new Date()))) => {
  const total = Math.max(1, Number(t.members) || 1);
  const paid = new Set(t.payments || []);
  let next = null;
  for (let i = 0; i < total; i += 1) {
    if (!paid.has(i)) { next = i; break; }
  }
  const finished = next === null;
  const nextDate = finished ? null : tontineDueDate(t, next);
  const turnIndex = Math.min(total, Math.max(1, Number(t.myTurn) || 1)) - 1;
  return {
    total, paidCount: paid.size, next, nextDate, finished,
    late: !finished && nextDate < today,
    turnDate: tontineDueDate(t, turnIndex),
    pot: (Number(t.amount) || 0) * total,
    daysToNext: nextDate ? Math.round((nextDate - today) / DAY) : null,
  };
};

// How much to put aside each week to reach a big-expense goal on time.
export const goalPlan = (g, today = parseDay(localKey(new Date()))) => {
  const rest = Math.max(0, (Number(g.target) || 0) - (Number(g.saved) || 0));
  const due = parseDay(g.dueDate);
  const daysLeft = due ? Math.round((due - today) / DAY) : null;
  const weeksLeft = daysLeft !== null ? Math.max(1, Math.ceil(daysLeft / 7)) : null;
  const perWeek = weeksLeft ? Math.ceil(rest / weeksLeft / 100) * 100 : null;
  return { rest, due, daysLeft, weeksLeft, perWeek, done: rest === 0, passed: daysLeft !== null && daysLeft < 0 };
};
