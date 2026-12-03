// Mon commerce: figures and plain-French insights from the shop entries.
// Entry: { id, type: 'sale' | 'purchase' | 'charge' | 'payout', amount, note, date }
const DAY = 86400000;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const SHOP_TYPES = {
  sale: { label: 'Vente', sign: 1 },
  purchase: { label: 'Achat de marchandise', sign: -1 },
  charge: { label: 'Charge', sign: -1 },
  payout: { label: 'Versé dans mon budget', sign: -1 },
};

const total = (list, type) => list.filter((e) => e.type === type).reduce((a, e) => a + num(e.amount), 0);

export const shopStats = (entries = [], today = new Date()) => {
  const list = entries.filter((e) => e && num(e.amount) > 0);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const prevStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const prevSameDay = new Date(prevStart.getTime() + (today - monthStart));
  const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
  const todayKey = dayKey(today);

  const month = list.filter((e) => new Date(e.date) >= monthStart);
  const prev = list.filter((e) => { const d = new Date(e.date); return d >= prevStart && d < prevSameDay; });
  const todayList = list.filter((e) => dayKey(e.date) === todayKey);

  const sales = total(month, 'sale');
  const purchases = total(month, 'purchase');
  const charges = total(month, 'charge');
  const profit = sales - purchases - charges;
  // Cash the business holds: everything in, minus everything out (including what was paid to the owner).
  const cash = total(list, 'sale') - total(list, 'purchase') - total(list, 'charge') - total(list, 'payout');
  const elapsed = Math.max(1, Math.floor((today - monthStart) / DAY) + 1);

  return {
    sales, purchases, charges, profit, cash, payouts: total(month, 'payout'),
    todaySales: total(todayList, 'sale'), todayOut: total(todayList, 'purchase') + total(todayList, 'charge'),
    prevSales: total(prev, 'sale'), prevProfit: total(prev, 'sale') - total(prev, 'purchase') - total(prev, 'charge'),
    salesPerDay: sales / elapsed, margin: sales > 0 ? Math.round((profit / sales) * 100) : null,
    list, month,
  };
};

// Short insights, most useful first. Only says what the data supports.
export const shopInsights = (s, entries = [], formatCurrency = (v) => String(v), today = new Date()) => {
  const m = formatCurrency;
  const out = [];
  if (!s.list.length) return out;

  if (s.prevSales > 0 && s.sales > 0) {
    const diff = Math.round(((s.sales - s.prevSales) / s.prevSales) * 100);
    if (Math.abs(diff) >= 10) out.push({ tone: diff > 0 ? 'good' : 'warn', text: `Vos ventes sont ${diff > 0 ? 'en hausse' : 'en baisse'} de ${Math.abs(diff)} % par rapport au mois dernier à la même date.` });
  }
  if (s.margin !== null && s.sales > 0) {
    if (s.profit < 0) out.push({ tone: 'warn', text: `Ce mois-ci, vous dépensez plus que vous ne vendez : il manque ${m(-s.profit)}. Vérifiez vos achats et vos charges.` });
    else out.push({ tone: 'good', text: `Sur 100 F vendus, il vous reste ${s.margin} F de bénéfice après achats et charges.` });
  }
  // Best selling weekday over the last 8 weeks.
  const since = today.getTime() - 56 * DAY;
  const byDay = Array(7).fill(0);
  const counts = Array(7).fill(0);
  entries.filter((e) => e.type === 'sale' && new Date(e.date).getTime() >= since).forEach((e) => { byDay[new Date(e.date).getDay()] += num(e.amount); });
  for (let i = 0; i < 56; i += 1) counts[new Date(today.getTime() - i * DAY).getDay()] += 1;
  const avg = byDay.map((v, i) => v / Math.max(1, counts[i]));
  const best = avg.indexOf(Math.max(...avg));
  const salesCount = entries.filter((e) => e.type === 'sale' && new Date(e.date).getTime() >= since).length;
  if (salesCount >= 8 && avg[best] > 0) out.push({ tone: 'info', text: `Votre meilleur jour est le ${WEEKDAYS[best]} : ${m(Math.round(avg[best]))} de ventes en moyenne. Prévoyez assez de marchandise ce jour-là.` });
  if (s.payouts > s.profit && s.profit > 0) out.push({ tone: 'warn', text: `Vous avez pris ${m(s.payouts)} pour vous ce mois-ci, plus que le bénéfice (${m(s.profit)}). Votre commerce s'appauvrit.` });
  return out;
};
