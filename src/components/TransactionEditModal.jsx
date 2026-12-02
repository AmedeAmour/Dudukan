import { useState } from 'react';
import { X, Trash2, Check } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

const toDateInput = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const TransactionEditModal = ({ tx, onClose }) => {
  const { categories, currency, updateTransaction, deleteTransaction, formatCurrency } = useFinance();
  const [amount, setAmount] = useState(String(tx.amount));
  const [categoryId, setCategoryId] = useState(tx.categoryId || 'food');
  const [note, setNote] = useState(tx.note || '');
  const [date, setDate] = useState(toDateInput(tx.date));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  const isExpense = tx.type === 'expense';
  const isDebtPayment = isExpense && tx.categoryId === 'debt';
  const today = toDateInput();

  const handleSave = (e) => {
    e.preventDefault();
    const ok = updateTransaction(tx, {
      amount: isDebtPayment ? undefined : amount,
      categoryId: isExpense && !isDebtPayment ? categoryId : undefined,
      note,
      date: date !== toDateInput(tx.date) ? date : undefined,
    });
    if (ok === false) {
      setError('Le montant doit être supérieur à 0.');
      return;
    }
    onClose();
  };

  const handleDelete = () => {
    deleteTransaction(tx);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Modifier l'opération"
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.5)', zIndex: 3000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: '480px', margin: 0, borderRadius: '24px 24px 0 0', padding: '24px 20px 32px', maxHeight: '90vh', overflowY: 'auto' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ fontSize: '20px' }}>{isExpense ? 'Modifier la dépense' : 'Modifier le revenu'}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" style={{ background: 'none', border: 'none', padding: '8px', cursor: 'pointer', color: 'var(--text-light)' }}>
            <X size={24} />
          </button>
        </div>

        {confirmDelete ? (
          <div>
            <p style={{ fontSize: '16px', marginBottom: '8px' }}>Supprimer cette opération ?</p>
            <p style={{ color: 'var(--text-light)', marginBottom: '24px' }}>
              {tx.note || (isExpense ? 'Dépense' : 'Revenu')} : {formatCurrency(tx.amount)}
              {isDebtPayment && tx.debtAllocations ? ' — le montant sera remis sur la dette.' : ''}
            </p>
            <button type="button" className="btn-primary" onClick={handleDelete} style={{ background: 'var(--accent-red)', marginBottom: '12px' }}>
              <Trash2 size={20} /> Oui, supprimer
            </button>
            <button type="button" className="btn-secondary" onClick={() => setConfirmDelete(false)} style={{ width: '100%' }}>
              Non, garder
            </button>
          </div>
        ) : (
          <form onSubmit={handleSave}>
            <div style={{ marginBottom: '16px' }}>
              <label className="label" htmlFor="tx-amount">Montant ({currency.code})</label>
              <input
                id="tx-amount"
                type="number"
                inputMode="numeric"
                min="1"
                value={amount}
                onChange={(e) => { setAmount(e.target.value); setError(''); }}
                disabled={isDebtPayment}
                required
              />
              {isDebtPayment && (
                <p style={{ color: 'var(--text-light)', fontSize: '12px', marginTop: '6px' }}>
                  Pour changer le montant d'un remboursement, supprimez-le puis enregistrez-le à nouveau.
                </p>
              )}
            </div>

            {isExpense && !isDebtPayment && (
              <div style={{ marginBottom: '16px' }}>
                <label className="label" htmlFor="tx-category">Catégorie</label>
                <select
                  id="tx-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  style={{ width: '100%', padding: '14px', borderRadius: '12px', border: '1.5px solid #E5E7EB', fontSize: '16px', background: 'white' }}
                >
                  {categories.filter(c => c.id !== 'debt').map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ marginBottom: '16px' }}>
              <label className="label" htmlFor="tx-date">Date</label>
              <input id="tx-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} required />
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label className="label" htmlFor="tx-note">Note</label>
              <input id="tx-note" type="text" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>

            {error && <p style={{ color: 'var(--accent-red)', marginBottom: '12px' }}>{error}</p>}

            <button type="submit" className="btn-primary" style={{ marginBottom: '12px' }}>
              <Check size={20} /> Enregistrer
            </button>
            <button type="button" className="btn-secondary" onClick={() => setConfirmDelete(true)} style={{ width: '100%', color: 'var(--accent-red)' }}>
              <Trash2 size={18} /> Supprimer
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default TransactionEditModal;
