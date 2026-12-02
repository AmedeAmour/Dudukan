import React, { useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { PlusCircle, MinusCircle, Check, Utensils, Car, Home, CreditCard, PiggyBank, AlertCircle, User, Info } from 'lucide-react';

const ICONS = { Utensils, Car, Home, CreditCard, PiggyBank, AlertCircle, User };
const QUICK_AMOUNTS = [500, 1000, 2000, 5000, 10000];
import { motion, AnimatePresence } from 'framer-motion';

const Expenses = () => {
  const { categories, addExpense, addIncome, currency } = useFinance();
  const [type, setType] = useState('expense'); // 'expense' or 'income'
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('food');
  const [note, setNote] = useState('');
  const todayInput = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const [date, setDate] = useState(todayInput);
  const [showSuccess, setShowSuccess] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!amount || parseFloat(amount) <= 0) return;

    if (type === 'expense') {
      addExpense({ amount: parseFloat(amount), categoryId, note, date });
    } else {
      addIncome({ amount: parseFloat(amount), note, date });
    }

    setAmount('');
    setNote('');
    setDate(todayInput());
    setShowSuccess(true);
    setTimeout(() => setShowSuccess(false), 2000);
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="free-screen free-expenses-screen"
      style={{ padding: '24px 20px' }}
    >
      <header style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '24px' }}>Ajouter une opération</h1>
        <p style={{ color: 'var(--text-light)', fontSize: '14px' }}>Enregistrez vos entrées et sorties</p>
      </header>

      <div className="free-expense-type-toggle" style={{ display: 'flex', gap: '12px', marginBottom: '24px' }}>
        <button 
          onClick={() => setType('expense')}
          style={{ 
            flex: 1, 
            padding: '12px', 
            borderRadius: '16px', 
            border: 'none',
            background: type === 'expense' ? 'var(--navy)' : 'var(--white)',
            color: type === 'expense' ? 'white' : 'var(--text-main)',
            boxShadow: 'var(--shadow-soft)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            fontWeight: '600'
          }}
        >
          <MinusCircle size={20} /> Dépense
        </button>
        <button 
          onClick={() => setType('income')}
          style={{ 
            flex: 1, 
            padding: '12px', 
            borderRadius: '16px', 
            border: 'none',
            background: type === 'income' ? 'var(--emerald)' : 'var(--white)',
            color: type === 'income' ? 'white' : 'var(--text-main)',
            boxShadow: 'var(--shadow-soft)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            fontWeight: '600'
          }}
        >
          <PlusCircle size={20} /> Revenu
        </button>
      </div>

      <div className="card">
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '20px' }}>
            <label className="label">Montant ({currency.code})</label>
            <input 
              type="number"
              inputMode="numeric"
              min="1"
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              autoFocus
              style={{ fontSize: '28px', fontWeight: 800, textAlign: 'center' }}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
              {QUICK_AMOUNTS.map(value => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAmount(String((parseFloat(amount) || 0) + value))}
                  style={{ flex: '1 0 28%', minHeight: '44px', borderRadius: '12px', border: '1.5px solid #E5E7EB', background: 'white', fontWeight: 700, fontSize: '15px', color: 'var(--navy)', cursor: 'pointer' }}
                >
                  +{value.toLocaleString('fr-FR')}
                </button>
              ))}
              {amount && (
                <button
                  type="button"
                  onClick={() => setAmount('')}
                  style={{ flex: '1 0 28%', minHeight: '44px', borderRadius: '12px', border: 'none', background: '#F3F4F6', fontWeight: 600, fontSize: '14px', color: 'var(--text-light)', cursor: 'pointer' }}
                >
                  Effacer
                </button>
              )}
            </div>
          </div>

          {type === 'expense' && (
            <div style={{ marginBottom: '20px' }}>
              <p className="label">Pour quoi ?</p>
              <div role="radiogroup" aria-label="Catégorie" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                {categories.map(cat => {
                  const Icon = ICONS[cat.icon] || Info;
                  const selected = cat.id === categoryId;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setCategoryId(cat.id)}
                      style={{
                        minHeight: '84px',
                        borderRadius: '16px',
                        border: selected ? `2.5px solid var(${cat.color})` : '1.5px solid #E5E7EB',
                        background: selected ? `var(${cat.color}-light)` : 'white',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        padding: '8px 4px',
                        cursor: 'pointer',
                        color: 'var(--navy)',
                      }}
                    >
                      <Icon size={26} color={`var(${cat.color})`} />
                      <span style={{ fontSize: '12px', fontWeight: 600, lineHeight: 1.2, textAlign: 'center' }}>{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ marginBottom: '20px' }}>
            <label className="label" htmlFor="expense-date">Date</label>
            <input
              id="expense-date"
              type="date"
              value={date}
              max={todayInput()}
              onChange={(e) => setDate(e.target.value || todayInput())}
            />
            <p style={{ color: 'var(--text-light)', fontSize: '12px', marginTop: '6px' }}>
              Vous avez oublié de noter une dépense ? Choisissez le bon jour.
            </p>
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label className="label">Note (Optionnel)</label>
            <input 
              type="text" 
              placeholder={type === 'expense' && categoryId === 'debt' ? "Ex: Remboursement prêt, Boutique..." : "Ex: Marché, Taxi, Prime..."} 
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <button 
            type="submit" 
            className="btn-primary"
            style={{ background: type === 'expense' ? 'var(--navy)' : 'var(--emerald)' }}
          >
            {type === 'expense' ? 'Enregistrer la dépense' : 'Enregistrer le revenu'}
          </button>
        </form>
      </div>

      <AnimatePresence>
        {showSuccess && (
          <motion.div 
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            style={{ 
              position: 'fixed', 
              bottom: '100px', 
              left: '50%', 
              transform: 'translateX(-50%)',
              background: 'var(--emerald)',
              color: 'white',
              padding: '12px 24px',
              borderRadius: '20px',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 10px 20px rgba(16, 185, 129, 0.2)',
              zIndex: 2000
            }}
          >
            <Check size={20} /> Opération enregistrée !
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default Expenses;
