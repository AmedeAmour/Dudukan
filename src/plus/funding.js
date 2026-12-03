// Funding engine for Plus projects.
// "month": give each project what it needs this month to stay on schedule (never more).
// "all": cover this month's needs first, then share everything left by urgency, capped at what each project still needs.
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round100 = (v) => Math.floor(v / 100) * 100;
const PRIORITY_WEIGHT = (p) => (num(p) <= 2 ? 3 : num(p) <= 3 ? 2 : 1);

// Money put on (or taken from) a project since the start of the month.
export const addedThisMonth = (projectId, transactions, today = new Date()) => {
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  return (transactions || []).reduce((a, t) => {
    if (t.projectId !== projectId || new Date(t.date) < start) return a;
    if (t.type === 'allocation' || t.type === 'deposit') return a + num(t.amount);
    if (t.type === 'withdrawal') return a - num(t.amount);
    return a;
  }, 0);
};

// What a project still needs this month to stay on track.
export const monthNeed = (p, transactions, today = new Date()) => {
  if (p.done) return 0;
  const added = Math.max(0, addedThisMonth(p.id, transactions, today));
  if (p.raw.is_recurring) {
    const perMonth = p.raw.frequency === 'weekly' ? Math.round(p.target * 52 / 12) : p.target;
    return Math.max(0, perMonth - added);
  }
  if (!p.deadline) return 0;
  if (p.passed) return p.rest;
  // perMonth was computed on the amount still missing today, so add back what was already given this month.
  const monthsLeft = Math.max(1, Math.ceil(p.daysToDeadline / 30.4));
  const target = Math.ceil((p.rest + added) / monthsLeft / 100) * 100;
  return Math.min(p.rest, Math.max(0, target - added));
};

const urgency = (p) => (p.raw.is_recurring ? 10 : 1)
  * PRIORITY_WEIGHT(p.priority)
  * (p.deadline ? 1 + 6 / Math.max(1, p.monthsLeft || 1) : 0.6)
  * (p.late || p.passed ? 1.6 : 1);

// Shares `pool` among lines proportionally to weight, never above each line's cap.
const waterfill = (lines, pool, capOf, weightOf) => {
  let left = pool;
  for (let pass = 0; pass < 8 && left >= 100; pass += 1) {
    const open = lines.filter((l) => capOf(l) - l.extra >= 100);
    const w = open.reduce((a, l) => a + weightOf(l), 0);
    if (!w) break;
    let used = 0;
    open.forEach((l) => {
      const share = Math.min(capOf(l) - l.extra, round100((left * weightOf(l)) / w));
      l.extra += share; used += share;
    });
    if (!used) {
      // Pool too small to split: give the remainder to the most urgent line.
      const top = open.sort((a, b) => weightOf(b) - weightOf(a))[0];
      const share = Math.min(capOf(top) - top.extra, round100(left));
      top.extra += share; used = share;
      if (!used) break;
    }
    left -= used;
  }
  return left;
};

export const fundingPlan = (projects, transactions, available, mode = 'month', today = new Date()) => {
  const open = projects.filter((p) => !p.done && (p.raw.is_recurring || p.rest > 0));
  const lines = open.map((p) => ({ project: p, need: monthNeed(p, transactions, today), extra: 0 }));
  const totalNeed = lines.reduce((a, l) => a + l.need, 0);
  let pool = Math.max(0, round100(available));

  // Step 1: this month's needs. Enough money: everyone gets theirs. Not enough: most urgent first, proportionally.
  if (totalNeed <= pool) {
    lines.forEach((l) => { l.extra = l.need; });
    pool -= totalNeed;
  } else {
    // Not enough: the most urgent project is served in full first, then the next one.
    [...lines].sort((a, b) => urgency(b.project) - urgency(a.project)).forEach((l) => {
      const give = Math.min(l.need, round100(pool));
      l.extra = give; pool -= give;
    });
  }
  lines.forEach((l) => { l.month = l.extra; });

  // Step 2 (all): what is left goes to projects that still miss money, recurring bills excluded.
  if (mode === 'all' && pool >= 100) {
    pool = waterfill(lines.filter((l) => !l.project.raw.is_recurring), pool,
      (l) => l.project.rest, (l) => urgency(l.project));
  }

  const result = lines.filter((l) => l.extra > 0).map((l) => ({
    project: l.project, amount: l.extra, monthPart: l.month, need: l.need,
    completes: !l.project.raw.is_recurring && l.extra >= l.project.rest,
  })).sort((a, b) => b.amount - a.amount);
  return {
    lines: result,
    total: result.reduce((a, l) => a + l.amount, 0),
    totalNeed,
    shortfall: Math.max(0, totalNeed - available),
    left: Math.max(0, available - result.reduce((a, l) => a + l.amount, 0)),
  };
};

// Group the funding history into operations (same minute = same operation).
export const fundingHistory = (transactions) => {
  const ops = [];
  (transactions || []).filter((t) => t.type === 'allocation' || t.type === 'withdrawal')
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .forEach((t) => {
      const time = new Date(t.date).getTime();
      const op = ops.find((o) => o.type === t.type && Math.abs(o.time - time) <= 60000);
      const mode = /automatique/i.test(t.note || '') ? 'auto' : 'manual';
      if (op) { op.items.push(t); op.total += num(t.amount); if (mode === 'auto') op.mode = 'auto'; }
      else ops.push({ id: t.id, type: t.type, time, date: t.date, total: num(t.amount), items: [t], mode });
    });
  return ops;
};
