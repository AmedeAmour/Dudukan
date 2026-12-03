import webpush from 'web-push';
import { createSupabaseAdmin } from '../_utils/supabaseAdmin.js';
import { sendJson } from '../_utils/http.js';
import { tontineStatus } from '../../src/insights/plans.js';

// Reminder dispatcher. Safe to call every hour (Supabase pg_cron, see
// supabase/migrations/20261203_push_reminder_cron.sql) and once a day (Vercel Cron).
// Each device gets at most one reminder per local day, at the hour its owner chose
// in Réglages → Planning des rappels, with a message built from their own figures.
const DEFAULT_TIMEZONE = process.env.REMINDER_TIMEZONE || 'Africa/Porto-Novo';
const DEFAULT_TIME = '20:00';
const DAY = 24 * 60 * 60 * 1000;

const localParts = (date, timeZone) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short',
  }).formatToParts(new Date(date)).map(p => [p.type, p.value]));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    year: Number(parts.year), month: Number(parts.month), date: Number(parts.day),
    hour: Number(parts.hour) % 24, minute: Number(parts.minute), weekday,
  };
};

const safeZone = (tz) => {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return DEFAULT_TIMEZONE; }
};

const money = (value) => `${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} F`;
const sum = (list) => list.reduce((acc, x) => acc + (Number(x?.amount) || 0), 0);

const FALLBACK = [
  { title: 'Bonsoir', body: "Combien avez-vous dépensé aujourd'hui ? Notez-le en 10 secondes." },
  { title: 'Dudukan', body: "Marché, transport, crédit… Qu'avez-vous payé aujourd'hui ?" },
  { title: 'Faisons le point', body: 'Notez vos dépenses pour savoir combien il vous reste demain.' },
];

const streakEndingYesterday = (activityDays, local, timeZone) => {
  const set = new Set(activityDays || []);
  let count = 0;
  for (let i = 1; i < 400; i += 1) {
    const d = localParts(Date.now() - i * DAY, timeZone).day;
    if (!set.has(d)) break;
    count += 1;
  }
  return count;
};

// Returns { title, body, urgent } or null when nothing should be sent.
// Dudukan Plus: reminders about the user's projects (deadlines, monthly funding, delays).
// Trial or monthly Plus access ending: remind 3 days before and on the last day.
export const buildAccessReminder = (purchases, nowMs = Date.now()) => {
  const rows = (purchases || []);
  if (!rows.length || rows.some(p => String(p.plan_code || '').startsWith('lifetime'))) return null;
  const end = Math.max(...rows.map(p => (p.access_until ? new Date(p.access_until).getTime() : 0)));
  if (!end || end < nowMs) return null;
  const days = Math.ceil((end - nowMs) / 86400000);
  const trial = rows.every(p => p.provider === 'trial');
  const what = trial ? 'Votre essai gratuit de Dudukan Plus' : 'Votre mois Dudukan Plus';
  if (days === 3) return { title: 'Dudukan Plus', body: `${what} se termine dans 3 jours. Continuez pour 500 F CFA par mois, vos projets restent gardés.`, url: '/?tab=plus' };
  if (days === 1) return { title: 'Dudukan Plus', body: `${what} se termine aujourd'hui. Continuez pour 500 F CFA par mois pour garder votre coach et vos projets.`, url: '/?tab=plus' };
  return null;
};

export const buildPlusReminder = (projects, local) => {
  const open = (projects || []).filter(p => p && !p.is_recurring && Number(p.target_amount) > Number(p.current_amount || 0));
  const today = Date.UTC(local.year, local.month - 1, local.date);
  const rest = (p) => Number(p.target_amount) - Number(p.current_amount || 0);
  const withDays = open.filter(p => p.deadline).map(p => ({ p, days: Math.round((Date.parse(p.deadline.slice(0, 10)) - today) / DAY) }));

  // 1. A deadline is close: today, tomorrow, in 3 days or in a week.
  const close = withDays.filter(x => [0, 1, 3, 7].includes(x.days)).sort((a, b) => a.days - b.days)[0];
  if (close) {
    const when = close.days === 0 ? "aujourd'hui" : close.days === 1 ? 'demain' : `dans ${close.days} jours`;
    return { urgent: close.days <= 1, title: `Projet « ${close.p.name} »`, body: `Échéance ${when}. Il manque encore ${money(rest(close.p))}.`, url: '/?from=reminder&tab=plus' };
  }
  // 2. Start of the month: what the projects need this month.
  if (local.date === 1 || local.date === 5) {
    const need = withDays.filter(x => x.days > 0).reduce((a, x) => a + Math.ceil(rest(x.p) / Math.max(1, Math.ceil(x.days / 30.4)) / 100) * 100, 0);
    if (need > 0) return { title: 'Vos projets ce mois-ci', body: `Ils demandent ${money(need)}. Ouvrez Dudukan Plus pour les financer en un clic.`, url: '/?from=reminder&tab=plus' };
  }
  // 3. Sunday: a deadline already passed.
  if (local.weekday === 0) {
    const passed = withDays.find(x => x.days < 0);
    if (passed) return { title: `« ${passed.p.name} » en retard`, body: `La date est passée et il manque ${money(rest(passed.p))}. Choisissez une nouvelle date pour relancer le plan.`, url: '/?from=reminder&tab=plus' };
  }
  return null;
};

export const buildReminder = (data, local, timeZone) => {
  data = data || {};
  const expenses = Array.isArray(data.expenses) ? data.expenses : [];
  const income = Array.isArray(data.extraIncome) ? data.extraIncome : [];
  const dayOf = (iso) => localParts(iso, timeZone).day;

  // 1. Debt due today or tomorrow: sent even if the user already recorded something.
  const tomorrow = new Date(Date.UTC(local.year, local.month - 1, local.date + 1)).toISOString().slice(0, 10);
  const due = (Array.isArray(data.debts) ? data.debts : [])
    .find(d => d?.remaining > 0 && (d.dueDate === local.day || d.dueDate === tomorrow));
  if (due) {
    const who = due.lender ? ` envers ${due.lender}` : '';
    return {
      urgent: true,
      title: due.dueDate === local.day ? "Échéance aujourd'hui" : 'Échéance demain',
      body: `Dette${who} : ${money(due.remaining)} à rembourser ${due.dueDate === local.day ? "aujourd'hui" : 'demain'}.`,
      url: '/?from=reminder&tab=debts',
    };
  }

  // 1b. Tontine contribution due today or tomorrow.
  const todayDate = new Date(local.year, local.month - 1, local.date);
  for (const t of (Array.isArray(data.tontines) ? data.tontines : [])) {
    if (!t?.startDate) continue;
    const s = tontineStatus(t, todayDate);
    if (!s.finished && (s.daysToNext === 0 || s.daysToNext === 1)) {
      return {
        urgent: true,
        title: s.daysToNext === 0 ? "Tontine aujourd'hui" : 'Tontine demain',
        body: `« ${t.name} » : cotisation de ${money(t.amount)} à verser ${s.daysToNext === 0 ? "aujourd'hui" : 'demain'}.`,
        url: '/?from=reminder&tab=savings',
      };
    }
  }

  // Month figures, from the user's own data.
  const periodStart = data.periodStart ? new Date(data.periodStart) : new Date(Date.UTC(local.year, local.month - 1, 1));
  const inPeriod = (tx) => tx?.date && new Date(tx.date) >= periodStart;
  const totalIncome = (Number(data.salary) || 0) + sum(income.filter(tx => !tx?.date || inPeriod(tx)));
  const balance = totalIncome - sum(expenses.filter(inPeriod));
  const lastDay = new Date(Date.UTC(local.year, local.month, 0)).getUTCDate();
  const daysLeft = Math.max(1, lastDay - local.date + 1);
  const perDay = Math.round(balance / daysLeft / 100) * 100;

  // Already recorded something today: a short end-of-day summary instead of a nudge.
  const spentToday = sum(expenses.filter(tx => tx?.date && dayOf(tx.date) === local.day));
  const activeToday = (Array.isArray(data.activityDays) && data.activityDays.includes(local.day))
    || [...expenses, ...income].some(tx => tx?.date && dayOf(tx.date) === local.day);
  if (activeToday) {
    const head = spentToday > 0 ? `Aujourd'hui : ${money(spentToday)} de dépenses notées.` : 'Journée notée sans dépense.';
    const tail = totalIncome > 0 && balance > 0
      ? ` Il vous reste ${money(balance)}, soit ${money(perDay)} par jour jusqu'à la fin du mois.`
      : totalIncome > 0 ? ' Vos dépenses dépassent vos revenus ce mois-ci.' : ' Un oubli ? Ajoutez-le maintenant.';
    return { title: 'Bilan du jour', body: head + tail };
  }

  // 2. Start of the month: salary and saving first.
  if (local.date <= 2) {
    return { title: 'Nouveau mois', body: 'Votre salaire est arrivé ? Notez-le et mettez une part de côté avant les autres dépenses.' };
  }

  // 3. Streak about to break.
  const streak = streakEndingYesterday(data.activityDays, local, timeZone);
  if (streak >= 3) {
    return { title: `${streak} jours de suite`, body: "Ne cassez pas votre série : notez vos dépenses d'aujourd'hui, même si c'est zéro." };
  }

  // 4. What is left for the rest of the month.
  if (totalIncome > 0 && balance > 0) {
    return {
      title: local.date === 15 ? 'Mi-mois' : 'Bonsoir',
      body: `Il vous reste ${money(balance)} pour ${daysLeft} jours, soit ${money(perDay)} par jour. Notez vos dépenses du jour pour garder ce chiffre juste.`,
    };
  }
  if (totalIncome > 0 && balance <= 0) {
    return { title: 'Attention', body: 'Vos dépenses dépassent vos revenus ce mois-ci. Notez celles du jour pour voir où ajuster.' };
  }

  return FALLBACK[local.date % FALLBACK.length];
};

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return sendJson(res, 401, { error: 'Non autorise.' });
  }

  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || '').trim();
  if (!publicKey || !privateKey || !subject) {
    return sendJson(res, 503, { error: 'VAPID non configure.' });
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);

  try {
    const supabase = createSupabaseAdmin();
    const stats = { sent: 0, skipped: 0, removed: 0 };

    for (let from = 0; ; from += 500) {
      const { data: subs, error } = await supabase
        .from('push_subscriptions')
        .select('id, user_id, endpoint, p256dh, auth, timezone, last_sent_at')
        .order('created_at', { ascending: true })
        .range(from, from + 499);
      if (error) throw error;
      if (!subs || subs.length === 0) break;

      const userIds = [...new Set(subs.map(s => s.user_id))];
      const { data: rows } = await supabase.from('user_data').select('id, data').in('id', userIds);
      const dataByUser = new Map((rows || []).map(r => [r.id, r.data]));
      const { data: projectRows } = await supabase.from('projects').select('user_id, name, target_amount, current_amount, deadline, is_recurring').in('user_id', userIds).neq('status', 'completed');
      const { data: purchaseRows } = await supabase.from('premium_purchases').select('user_id, provider, plan_code, access_until').in('user_id', userIds).eq('status', 'approved');
      const purchasesByUser = new Map();
      (purchaseRows || []).forEach(p => { if (!purchasesByUser.has(p.user_id)) purchasesByUser.set(p.user_id, []); purchasesByUser.get(p.user_id).push(p); });
      const projectsByUser = new Map();
      (projectRows || []).forEach(p => { if (!projectsByUser.has(p.user_id)) projectsByUser.set(p.user_id, []); projectsByUser.get(p.user_id).push(p); });

      for (const sub of subs) {
        const timeZone = safeZone(sub.timezone || DEFAULT_TIMEZONE);
        const local = localParts(Date.now(), timeZone);
        const data = dataByUser.get(sub.user_id) || {};

        const schedule = Array.isArray(data.notificationSchedule) ? data.notificationSchedule : [];
        const dayConf = schedule.find(s => s?.day === local.weekday) || { enabled: true, time: DEFAULT_TIME };
        const [th, tm] = String(dayConf.time || DEFAULT_TIME).split(':').map(Number);
        const target = (th || 0) * 60 + (tm || 0);
        const now = local.hour * 60 + local.minute;
        // Called every 5 minutes: send during the hour that follows the chosen time.
        const inWindow = now >= target && now < target + 60;
        // Already sent today for this time slot. If the user moved the time later
        // after an earlier reminder, the new time still gets its reminder.
        const last = sub.last_sent_at ? localParts(sub.last_sent_at, timeZone) : null;
        const alreadySent = last && last.day === local.day && last.hour * 60 + last.minute >= target;

        if (!dayConf.enabled || !inWindow || alreadySent) { stats.skipped += 1; continue; }

        const base = buildReminder(data, local, timeZone);
        const plus = buildPlusReminder(projectsByUser.get(sub.user_id), local);
        // Debts and tontines due first, then urgent project deadlines, then project news, then the daily reminder.
        const access = buildAccessReminder(purchasesByUser.get(sub.user_id));
        const message = base?.urgent ? base : access || plus || base;
        if (!message) { stats.skipped += 1; continue; }

        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify({ title: message.title, body: message.body, url: message.url || '/?from=reminder' }),
            { TTL: 6 * 60 * 60, urgency: 'high' },
          );
          stats.sent += 1;
          await supabase.from('push_subscriptions').update({ last_sent_at: new Date().toISOString() }).eq('id', sub.id);
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await supabase.from('push_subscriptions').delete().eq('id', sub.id);
            stats.removed += 1;
          } else {
            console.error('Push send error:', err?.statusCode, err?.body);
          }
        }
      }

      if (subs.length < 500) break;
    }

    return sendJson(res, 200, { ok: true, ...stats });
  } catch (error) {
    console.error('Reminder error:', error);
    return sendJson(res, 500, { error: 'Erreur rappel.' });
  }
}
