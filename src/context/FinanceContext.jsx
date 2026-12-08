import { buildInsights } from "../insights/buildInsights";
import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from './AuthContext';
import { supabase, withTimeout } from '../supabaseClient';

const FinanceContext = createContext();

export const useFinance = () => useContext(FinanceContext);

const DEFAULT_CATEGORIES = [
  { id: 'food', name: 'Alimentation', icon: 'Utensils', color: '--accent-orange', limit: 0.3 },
  { id: 'transport', name: 'Transport', icon: 'Car', color: '--accent-blue', limit: 0.15 },
  { id: 'housing', name: 'Logement', icon: 'Home', color: '--navy', limit: 0.2 },
  { id: 'debt', name: 'Dettes', icon: 'CreditCard', color: '--accent-red', limit: 0.15 },
  { id: 'savings', name: 'Épargne', icon: 'PiggyBank', color: '--emerald', limit: 0.05 },
  { id: 'emergency', name: 'Imprévus', icon: 'AlertCircle', color: '--accent-red', limit: 0.05 },
  { id: 'personal', name: 'Dépenses personnelles', icon: 'User', color: '--accent-blue', limit: 0.1 },
];

const DEFAULT_CURRENCY = { locale: 'fr-FR', code: 'XOF' };

const DEFAULT_SCHEDULE = [
  { day: 0, label: 'Dim', enabled: true, time: '20:00' },
  { day: 1, label: 'Lun', enabled: true, time: '20:00' },
  { day: 2, label: 'Mar', enabled: true, time: '20:00' },
  { day: 3, label: 'Mer', enabled: true, time: '20:00' },
  { day: 4, label: 'Jeu', enabled: true, time: '20:00' },
  { day: 5, label: 'Ven', enabled: true, time: '20:00' },
  { day: 6, label: 'Sam', enabled: true, time: '20:00' },
];

export const FinanceProvider = ({ children }) => {
  const { user } = useAuth();
  const [salary, setSalary] = useState(0);
  const [nextMonthSalary, setNextMonthSalary] = useState(0);
  const [extraIncome, setExtraIncome] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [debts, setDebts] = useState([]);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);
  const [savings, setSavings] = useState(0);
  const [onboarded, setOnboarded] = useState(false);
  // 'salarie' | 'independant' | null (older accounts: null = behave as before)
  const [profileType, setProfileType] = useState(null);
  const [periodStart, setPeriodStart] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
  });
  const [lastActivity, setLastActivity] = useState(new Date().toISOString());
  const [notificationSchedule, setNotificationSchedule] = useState(DEFAULT_SCHEDULE);
  const [lastNotifiedDate, setLastNotifiedDate] = useState(null);
  const [activityDays, setActivityDays] = useState([]);
  // Phase 4: money lent to others, tontines and planned big expenses.
  const [loans, setLoans] = useState([]);
  const [tontines, setTontines] = useState([]);
  const [goals, setGoals] = useState([]);
  // Mon commerce: sales and purchases of a small business, kept apart from the personal budget.
  const [shop, setShop] = useState([]);
  // Shopping list: { id, name, est, bought, paid, createdAt }
  const [groceries, setGroceries] = useState([]);
  const [isInitialized, setIsInitialized] = useState(false);
  const [dataLoadError, setDataLoadError] = useState(null);
  const [loadSource, setLoadSource] = useState('idle');
  const hasUserEditedRef = useRef(false);

  const storageKey = user ? `dudukan_data_${user.id}` : 'dudukan_data_anon';

  const hasFinancialContent = (data) => {
    if (!data) return false;
    const hasArrayData =
      (Array.isArray(data.extraIncome) && data.extraIncome.length > 0)
      || (Array.isArray(data.expenses) && data.expenses.length > 0)
      || (Array.isArray(data.debts) && data.debts.length > 0);

    return Boolean(
      Number(data.salary || 0) > 0
      || Number(data.nextMonthSalary || 0) > 0
      || Number(data.savings || 0) > 0
      || hasArrayData
    );
  };

  const isMeaningfulData = (data) => Boolean(data?.onboarded === true || hasFinancialContent(data));

  const isEmptyFinancialData = (data) => !isMeaningfulData(data);

  const markUserEdited = useCallback(() => {
    hasUserEditedRef.current = true;
  }, []);

  const setSalaryTracked = useCallback((value) => {
    markUserEdited();
    setSalary(value);
  }, [markUserEdited]);

  const setNextMonthSalaryTracked = useCallback((value) => {
    markUserEdited();
    setNextMonthSalary(value);
  }, [markUserEdited]);

  const setCategoriesTracked = useCallback((value) => {
    markUserEdited();
    setCategories(value);
  }, [markUserEdited]);

  const setCurrencyTracked = useCallback((value) => {
    markUserEdited();
    setCurrency(value);
  }, [markUserEdited]);

  const setSavingsTracked = useCallback((value) => {
    markUserEdited();
    setSavings(value);
  }, [markUserEdited]);

  const setOnboardedTracked = useCallback((value) => {
    markUserEdited();
    setOnboarded(value);
  }, [markUserEdited]);

  const setProfileTypeTracked = useCallback((value) => {
    markUserEdited();
    setProfileType(value);
  }, [markUserEdited]);

  const setNotificationScheduleTracked = useCallback((value) => {
    markUserEdited();
    setNotificationSchedule(value);
  }, [markUserEdited]);

  // Offline: changes made without network are kept on the phone and flagged, then sent when the network is back.
  const pendingKey = user ? `dudukan_pending_sync_${user.id}` : null;
  const syncWithCloud = async (dataToSync) => {
    if (!user || !isInitialized || dataLoadError || loadSource === 'load_failed' || loadSource === 'local_after_cloud_error') return;
    if (loadSource === 'new_user' && isEmptyFinancialData(dataToSync)) return;
    // Opened offline: never push before we know what the server holds (see reconcile below).
    if (loadSource === 'offline') { localStorage.setItem(pendingKey, '1'); return; }
    try {
      const { error } = await supabase.from('user_data').upsert({ id: user.id, data: dataToSync, updated_at: new Date().toISOString() });
      if (error) throw error;
      localStorage.removeItem(pendingKey);
    } catch (err) {
      localStorage.setItem(pendingKey, '1');
    }
  };

  const applyData = (data) => {
    if (!data) return;
    if (data.salary !== undefined) setSalary(data.salary);
    if (data.nextMonthSalary !== undefined) setNextMonthSalary(data.nextMonthSalary);
    if (data.extraIncome) setExtraIncome(data.extraIncome);
    if (data.expenses) setExpenses(data.expenses);
    if (data.debts) setDebts(data.debts);
    if (Array.isArray(data.categories) && data.categories.length > 0) {
      setCategories(data.categories);
    } else if (data.categories === undefined || (Array.isArray(data.categories) && data.categories.length === 0)) {
      setCategories(DEFAULT_CATEGORIES);
    }
    if (data.currency) setCurrency(data.currency);
    if (data.savings !== undefined) setSavings(data.savings);
    if (data.onboarded !== undefined) setOnboarded(data.onboarded);
    if (data.profileType !== undefined) setProfileType(data.profileType);
    if (data.periodStart) setPeriodStart(data.periodStart);
    if (data.lastActivity) setLastActivity(data.lastActivity);
    if (data.notificationSchedule) setNotificationSchedule(data.notificationSchedule);
    if (data.lastNotifiedDate) setLastNotifiedDate(data.lastNotifiedDate);
    if (Array.isArray(data.activityDays)) setActivityDays(data.activityDays);
    setLoans(Array.isArray(data.loans) ? data.loans : []);
    setTontines(Array.isArray(data.tontines) ? data.tontines : []);
    setGoals(Array.isArray(data.goals) ? data.goals : []);
    setShop(Array.isArray(data.shop) ? data.shop : []);
    setGroceries(Array.isArray(data.groceries) ? data.groceries : []);
  };

  useEffect(() => {
    // RESET state when user changes to prevent data leaks
    setIsInitialized(false);
    setDataLoadError(null);
    setLoadSource('loading');
    hasUserEditedRef.current = false;
    setSalary(0);
    setNextMonthSalary(0);
    setExtraIncome([]);
    setExpenses([]);
    setDebts([]);
    setCategories(DEFAULT_CATEGORIES);
    setCurrency(DEFAULT_CURRENCY);
    setSavings(0);
    setOnboarded(false);
    setProfileType(null);
    setPeriodStart(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString());
    setNotificationSchedule(DEFAULT_SCHEDULE);
    setLastNotifiedDate(null);
    setActivityDays([]);
    setLoans([]);
    setTontines([]);
    setGoals([]);
    setShop([]);
    setGroceries([]);
    setActivityDays([]);

    if (!user) {
      setLoadSource('anonymous');
      setIsInitialized(true);
      return; 
    }

    const loadData = async () => {
      let bestLocalData = null;
      let newestTimestamp = 0;
      let cloudLoadFailed = false;
      
      // For logged in users, we ONLY want their specific data
      const storageKeys = [`dudukan_data_${user.id}`];
      
      storageKeys.forEach(key => {
        const saved = localStorage.getItem(key);
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            const ts = new Date(parsed.lastActivity || 0).getTime();
            if (ts > newestTimestamp) { newestTimestamp = ts; bestLocalData = parsed; }
          } catch(e) {}
        }
      });

      try {
        // With data already on the phone, do not keep the user waiting on a bad network.
        const query = supabase.from('user_data').select('data, updated_at').eq('id', user.id).maybeSingle();
        // The phone knows it has no network at all (airplane mode, data off): no need to wait.
        if (bestLocalData && typeof navigator !== 'undefined' && navigator.onLine === false) throw new TypeError('offline');
        const { data: cloudRow, error } = await (bestLocalData ? withTimeout(query, 3000) : query);
        if (error) throw error;
        if (cloudRow && cloudRow.data && Object.keys(cloudRow.data).length > 2) {
          const cloudTs = new Date(cloudRow.updated_at).getTime();
          if (bestLocalData && hasFinancialContent(bestLocalData) && !hasFinancialContent(cloudRow.data)) {
            applyData(bestLocalData);
            setLoadSource('local_recovery');
            setIsInitialized(true);
            return;
          }

          if (cloudTs >= newestTimestamp || !bestLocalData) {
            applyData(cloudRow.data); 
            setLoadSource('cloud');
            setIsInitialized(true); 
            return;
          }
        }
      } catch (err) {
        cloudLoadFailed = true;
      }

      // No network but this phone has the user's data: open the app with it (offline mode).
      if (cloudLoadFailed && bestLocalData && isMeaningfulData(bestLocalData)) {
        applyData(bestLocalData);
        setLoadSource('offline');
        setIsInitialized(true);
        return;
      }

      if (cloudLoadFailed) {
        setLoadSource('load_failed');
        setDataLoadError("Impossible de charger vos donnees pour le moment. Vos donnees existantes n'ont pas ete modifiees.");
        setIsInitialized(false);
        return;
      }

      if (bestLocalData) {
        applyData(bestLocalData);
        setLoadSource('local');
        setIsInitialized(true);
        return;
      }

      setLoadSource('new_user');
      setIsInitialized(true);
    };
    loadData();
  }, [user]);

  useEffect(() => {
    if (!user || !isInitialized || dataLoadError || loadSource === 'load_failed') return;
    if (!hasUserEditedRef.current) return;
    const dataToSave = { salary, nextMonthSalary, extraIncome, expenses, debts, categories, onboarded, profileType, periodStart, currency, savings, lastActivity, notificationSchedule, lastNotifiedDate, activityDays, loans, tontines, goals, shop, groceries };
    if (loadSource === 'new_user' && isEmptyFinancialData(dataToSave)) return;
    localStorage.setItem(storageKey, JSON.stringify(dataToSave));
    const timeoutId = setTimeout(() => syncWithCloud(dataToSave), 2000);
    return () => clearTimeout(timeoutId);
  }, [isInitialized, dataLoadError, loadSource, user, salary, nextMonthSalary, extraIncome, expenses, debts, categories, onboarded, profileType, periodStart, currency, savings, lastActivity, notificationSchedule, lastNotifiedDate, activityDays, loans, tontines, goals, shop, groceries]);

  // Back online: merge what was done offline with what the server holds, then send it.
  // Lists are merged item by item (nothing added on either side is lost); for the rest, the most recent side wins.
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const reconcilingRef = useRef(false);
  const reconcile = useCallback(async () => {
    if (!user || reconcilingRef.current) return;
    const pending = localStorage.getItem(pendingKey) === '1';
    if (loadSource !== 'offline' && !pending) return;
    reconcilingRef.current = true;
    try {
      const { data: cloudRow, error } = await supabase.from('user_data').select('data, updated_at').eq('id', user.id).maybeSingle();
      if (error) return;
      let local = null;
      try { local = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch { local = null; }
      const cloud = cloudRow?.data && Object.keys(cloudRow.data).length > 2 ? cloudRow.data : null;

      if (!pending || !local) {
        if (cloud) applyData(cloud);
        setLoadSource('cloud');
        return;
      }
      const localNewer = !cloud || new Date(local.lastActivity || 0).getTime() >= new Date(cloudRow.updated_at).getTime();
      const base = localNewer ? { ...(cloud || {}), ...local } : { ...local, ...cloud };
      const mergeList = (key) => {
        const a = Array.isArray(cloud?.[key]) ? cloud[key] : [];
        const b = Array.isArray(local[key]) ? local[key] : [];
        const map = new Map();
        (localNewer ? [...a, ...b] : [...b, ...a]).forEach((x) => { if (x && x.id !== undefined) map.set(x.id, x); });
        const noId = [...a, ...b].filter((x) => x && x.id === undefined);
        return [...map.values(), ...noId];
      };
      ['expenses', 'extraIncome', 'debts', 'loans', 'tontines', 'goals', 'shop', 'groceries'].forEach((k) => { base[k] = mergeList(k); });

      const { error: upErr } = await supabase.from('user_data').upsert({ id: user.id, data: base, updated_at: new Date().toISOString() });
      if (upErr) return;
      localStorage.setItem(storageKey, JSON.stringify(base));
      localStorage.removeItem(pendingKey);
      applyData(base);
      setLoadSource('cloud');
    } catch {
      // Still offline: try again later.
    } finally {
      reconcilingRef.current = false;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, loadSource, pendingKey, storageKey]);

  useEffect(() => {
    const goOnline = () => { setOnline(true); reconcile(); };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    // navigator.onLine is not always reliable: also retry regularly while something is waiting.
    const t = setInterval(() => { if (loadSource === 'offline' || localStorage.getItem(pendingKey) === '1') reconcile(); }, 20000);
    if (isInitialized) reconcile();
    return () => { window.removeEventListener('online', goOnline); window.removeEventListener('offline', goOffline); clearInterval(t); };
  }, [reconcile, isInitialized, loadSource, pendingKey]);

  const currentMonthExpenses = expenses.filter(e => new Date(e.date) >= new Date(periodStart));
  const currentMonthIncome = extraIncome.filter(i => i.date ? new Date(i.date) >= new Date(periodStart) : true);
  const totalIncomeValue = salary + currentMonthIncome.reduce((acc, curr) => acc + curr.amount, 0);
  const totalExpensesValue = currentMonthExpenses.reduce((acc, curr) => acc + curr.amount, 0);
  const balanceValue = totalIncomeValue - totalExpensesValue;

  const getCategorySpent = (categoryId) => currentMonthExpenses.filter(e => e.categoryId === categoryId).reduce((acc, curr) => acc + curr.amount, 0);
  const getCategoryBudget = (categoryId) => {
    const cat = categories.find(c => c.id === categoryId);
    return cat ? Math.round(totalIncomeValue * cat.limit) : 0;
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat(currency.locale, {
      style: 'currency', currency: currency.code,
      minimumFractionDigits: 0, maximumFractionDigits: 0
    }).format(amount);
  };

  // Days (local yyyy-mm-dd) on which the user recorded something: feeds the streak.
  const localDayKey = (date = new Date()) => {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  useEffect(() => {
    if (!isInitialized || !hasUserEditedRef.current || !lastActivity) return;
    const day = localDayKey(lastActivity);
    setActivityDays(prev => (prev.includes(day) ? prev : [...prev, day].slice(-400)));
  }, [lastActivity, isInitialized]);

  const markNoSpendToday = () => {
    markUserEdited();
    setLastActivity(new Date().toISOString());
  };

  const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

  // Generic list helpers for loans / tontines / goals.
  const LIST_SETTERS = { loans: setLoans, tontines: setTontines, goals: setGoals, shop: setShop, groceries: setGroceries };
  const addItem = (kind, item) => {
    const set = LIST_SETTERS[kind];
    if (!set) return null;
    markUserEdited();
    const created = { ...item, id: newId(), createdAt: new Date().toISOString() };
    set(prev => [...prev, created]);
    return created;
  };
  const updateItem = (kind, id, changes) => {
    const set = LIST_SETTERS[kind];
    if (!set) return;
    markUserEdited();
    set(prev => prev.map(x => (x.id === id ? { ...x, ...(typeof changes === 'function' ? changes(x) : changes) } : x)));
  };
  const removeItem = (kind, id) => {
    const set = LIST_SETTERS[kind];
    if (!set) return;
    markUserEdited();
    set(prev => prev.filter(x => x.id !== id));
  };

  // Accepts an optional `date` (ISO string or yyyy-mm-dd) so users can record an operation after the fact.
  const normalizeDate = (value) => {
    if (!value) return new Date().toISOString();
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const today = new Date();
      const [y, m, d] = value.split('-').map(Number);
      const isToday = today.getFullYear() === y && today.getMonth() + 1 === m && today.getDate() === d;
      return isToday ? today.toISOString() : new Date(y, m - 1, d, 12, 0, 0).toISOString();
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
  };

  const addExpense = (expense, skipDebtUpdate = false) => {
    const amount = parseFloat(expense.amount);
    if (isNaN(amount) || amount <= 0) return;
    markUserEdited();
    const now = new Date().toISOString();
    let debtAllocations = expense.debtAllocations;
    if (expense.categoryId === 'debt' && !skipDebtUpdate) {
      // Spread the payment over open debts and remember the split, so a deletion can undo it.
      let remainingToPay = amount;
      debtAllocations = [];
      debts.forEach(debt => {
        if (remainingToPay <= 0 || debt.remaining <= 0) return;
        const pay = Math.min(debt.remaining, remainingToPay);
        remainingToPay -= pay;
        debtAllocations.push({ debtId: debt.id, amount: pay });
      });
      setDebts(prevDebts => prevDebts.map(debt => {
        const alloc = debtAllocations.find(a => a.debtId === debt.id);
        return alloc ? { ...debt, remaining: Math.max(0, debt.remaining - alloc.amount) } : debt;
      }));
    }
    setExpenses(prev => [...prev, {
      ...expense,
      amount,
      id: newId(),
      date: normalizeDate(expense.date),
      ...(debtAllocations ? { debtAllocations } : {}),
    }]);
    setLastActivity(now);
    if (expense.categoryId === 'savings') setSavings(prev => prev + amount);
  };

  const addIncome = (income) => {
    const amount = parseFloat(income.amount);
    if (isNaN(amount) || amount <= 0) return;
    markUserEdited();
    const now = new Date().toISOString();
    setExtraIncome(prev => [...prev, { ...income, amount, id: newId(), date: normalizeDate(income.date) }]);
    setLastActivity(now);
  };

  // Edit an expense or income. Debt repayments can only change their date and note:
  // changing the amount would silently desynchronise the debt balances.
  const updateTransaction = (tx, changes) => {
    markUserEdited();
    const now = new Date().toISOString();
    if (tx.type === 'income') {
      const amount = changes.amount !== undefined ? parseFloat(changes.amount) : tx.amount;
      if (isNaN(amount) || amount <= 0) return false;
      if (tx.fromSavings && amount !== tx.amount) {
        setSavings(prev => prev + tx.amount - amount);
      }
      setExtraIncome(prev => prev.map(i => i.id === tx.id ? {
        ...i,
        amount,
        note: changes.note ?? i.note,
        date: changes.date ? normalizeDate(changes.date) : i.date,
      } : i));
      setLastActivity(now);
      return true;
    }

    const isDebtPayment = tx.categoryId === 'debt';
    const amount = !isDebtPayment && changes.amount !== undefined ? parseFloat(changes.amount) : tx.amount;
    if (isNaN(amount) || amount <= 0) return false;
    const categoryId = !isDebtPayment && changes.categoryId && changes.categoryId !== 'debt' ? changes.categoryId : tx.categoryId;
    const oldSavings = tx.categoryId === 'savings' ? tx.amount : 0;
    const newSavings = categoryId === 'savings' ? amount : 0;
    if (oldSavings !== newSavings) setSavings(prev => Math.max(0, prev - oldSavings + newSavings));
    setExpenses(prev => prev.map(e => e.id === tx.id ? {
      ...e,
      amount,
      categoryId,
      note: changes.note ?? e.note,
      date: changes.date ? normalizeDate(changes.date) : e.date,
    } : e));
    setLastActivity(now);
    return true;
  };

  const deleteTransaction = (tx) => {
    markUserEdited();
    const now = new Date().toISOString();
    if (tx.type === 'income') {
      if (tx.fromSavings) setSavings(prev => prev + tx.amount);
      setExtraIncome(prev => prev.filter(i => i.id !== tx.id));
    } else {
      if (tx.categoryId === 'savings') setSavings(prev => Math.max(0, prev - tx.amount));
      if (tx.categoryId === 'debt' && Array.isArray(tx.debtAllocations)) {
        setDebts(prev => prev.map(debt => {
          const alloc = tx.debtAllocations.find(a => a.debtId === debt.id);
          return alloc ? { ...debt, remaining: Math.min(parseFloat(debt.amount) || Infinity, debt.remaining + alloc.amount) } : debt;
        }));
      }
      setExpenses(prev => prev.filter(e => e.id !== tx.id));
    }
    setLastActivity(now);
  };

  const addDebt = (debt) => {
    markUserEdited();
    setDebts(prev => [...prev, { ...debt, id: newId(), remaining: parseFloat(debt.amount) }]);
  };
  const updateDebt = (id, payment) => {
    const debt = debts.find(d => d.id === id);
    if (!debt) return;
    markUserEdited();
    const pay = Math.min(debt.remaining, payment);
    setDebts(prev => prev.map(d => d.id === id ? { ...d, remaining: Math.max(0, d.remaining - payment) } : d));
    addExpense({ amount: payment, categoryId: 'debt', note: `Remboursement : ${debt.lender}`, debtAllocations: [{ debtId: id, amount: pay }] }, true);
  };

  const addToSavings = (amount, note = '') => addExpense({ amount, categoryId: 'savings', note: note || 'Épargne' });
  const withdrawFromSavings = (amount, note = '') => {
    const val = parseFloat(amount);
    if (val > savings) return alert("Épargne insuffisante");
    markUserEdited();
    setSavings(prev => prev - val);
    addIncome({ amount: val, note: note || 'Retrait épargne', fromSavings: true });
  };

  const startNewPeriod = () => {
    if (window.confirm('Voulez-vous vraiment commencer un nouveau mois maintenant ? Vos compteurs de budget seront réinitialisés.')) {
      markUserEdited();
      const rolloverBalance = balanceValue;
      const now = new Date().toISOString();
      setPeriodStart(now);
      if (nextMonthSalary > 0) { setSalary(nextMonthSalary); setNextMonthSalary(0); }
      if (rolloverBalance > 0) addIncome({ amount: rolloverBalance, note: 'Report du mois précédent' });
      setLastActivity(now);
    }
  };

  const getFinancialHealth = () => {
    const today = new Date();
    const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const dayOfMonth = today.getDate();
    const monthProgress = dayOfMonth / daysInMonth;
    
    let score = 50; // Start at 50 (neutral)
    const insights = [];

    // 0. Initial State Check
    if (totalIncomeValue === 0 && totalExpensesValue === 0) {
      return { score: 50, projectedBalance: 0, insights: buildInsights({ formatCurrency }) };
    }

    // 1. Balance check
    if (balanceValue < 0) {
      score -= 40;
      insights.push("Critique : Votre budget est en déficit. Vous vivez au-dessus de vos moyens.");
    } else if (balanceValue === 0 && totalIncomeValue > 0) {
      score -= 10;
      insights.push("Attention : Votre solde est à zéro. Vous n'avez aucune marge de sécurité.");
    } else if (balanceValue > totalIncomeValue * 0.2) {
      score += 20;
      insights.push("Excellent : Vous maintenez un surplus confortable de plus de 20%.");
    } else {
      score += 10;
      insights.push("Correct : Votre solde est positif, mais surveillez vos prochaines dépenses.");
    }

    // 2. Spending Pacing
    const spendingRate = totalExpensesValue / (totalIncomeValue || 1);
    if (totalIncomeValue > 0) {
      if (spendingRate > monthProgress + 0.2) {
        score -= 20;
        insights.push(`Alerte Rythme : Vous dépensez trop vite (${Math.round(spendingRate * 100)}% du budget déjà utilisé alors que le mois n'en est qu'à ${Math.round(monthProgress * 100)}%).`);
      }
    }

    // 3. Category alerts
    categories.forEach(cat => {
      const spent = getCategorySpent(cat.id);
      const budget = getCategoryBudget(cat.id);
      if (budget > 0 && spent > budget) {
        score -= 5;
        insights.push(`Dépassement ${cat.name} : Vous avez excédé le budget prévu.`);
      }
    });

    // 4. Savings check
    if (savings === 0) {
      score -= 15;
      insights.push("Épargne Inexistante : Votre fond de sécurité est vide. C'est risqué en cas d'imprévu.");
    } else if (savings < totalIncomeValue * 0.1) {
      score -= 5;
      insights.push("Épargne Faible : Essayez d'atteindre au moins 10% de vos revenus en réserve.");
    } else {
      score += 15;
      insights.push("Félicitations : Votre épargne constitue un bon filet de sécurité.");
    }

    // 5. Debt check
    const totalDebt = debts.reduce((acc, d) => acc + d.remaining, 0);
    if (totalDebt > 0) {
      if (totalDebt > totalIncomeValue * 2) {
        score -= 20;
        insights.push("Endettement Élevé : Vos dettes pèsent lourd. Priorisez leur remboursement.");
      } else {
        insights.push("Rappel Dettes : Continuez vos remboursements pour libérer du budget.");
      }
    }

    return { 
      score: Math.max(0, Math.min(100, score)), 
      projectedBalance: balanceValue, 
      insights: buildInsights({ expenses, extraIncome, salary, savings, debts, categories, loans, tontines, goals, periodStart, totalIncome: totalIncomeValue, totalExpenses: totalExpensesValue, formatCurrency }),
    };
  };

  return (
    <FinanceContext.Provider value={{
      isInitialized, salary, setSalary: setSalaryTracked, nextMonthSalary, setNextMonthSalary: setNextMonthSalaryTracked,
      dataLoadError, loadSource, offline: loadSource === 'offline' || !online,
      extraIncome: currentMonthIncome, allIncome: extraIncome, addIncome, periodStart, 
      expenses: currentMonthExpenses, allExpenses: expenses, addExpense, updateTransaction, deleteTransaction,
      allTransactions: [...expenses.map(e => ({ ...e, type: 'expense' })), ...extraIncome.map(i => ({ ...i, type: 'income' }))].sort((a, b) => new Date(b.date) - new Date(a.date)),
      debts, addDebt, updateDebt, categories, setCategories: setCategoriesTracked, onboarded, setOnboarded: setOnboardedTracked, profileType, setProfileType: setProfileTypeTracked,
      totalIncome: totalIncomeValue, totalExpenses: totalExpensesValue, balance: balanceValue,
      getCategorySpent, getCategoryBudget,
      daysRemaining: Math.max(1, new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() - new Date().getDate() + 1),
      resteAVivre: balanceValue > 0 ? Math.round(balanceValue / Math.max(1, new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() - new Date().getDate() + 1)) : 0,
      startNewPeriod, currency, setCurrency: setCurrencyTracked, formatCurrency, savings, setSavings: setSavingsTracked, addToSavings, withdrawFromSavings,
      notificationSchedule, setNotificationSchedule: setNotificationScheduleTracked, lastNotifiedDate, setLastNotifiedDate, activityDays, markNoSpendToday,
      loans, tontines, goals, shop, groceries, setGroceries: (v) => { markUserEdited(); setGroceries(v); }, addItem, updateItem, removeItem,
      resetData: async () => { if (user) { try { await supabase.from('user_data').delete().eq('id', user.id); } catch (e) {} } localStorage.clear(); window.location.reload(); },
      getFinancialHealth
    }}>
      {children}
    </FinanceContext.Provider>
  );
};
