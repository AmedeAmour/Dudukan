import { useState } from 'react';
import { X } from 'lucide-react';
import { supabase } from '../supabaseClient';

const DeleteAccountModal = ({ onClose }) => {
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const canDelete = confirm.trim().toUpperCase() === 'SUPPRIMER';

  const handleDelete = async () => {
    if (!canDelete || loading) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      const response = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'SUPPRIMER' }),
      });
      if (!response.ok) throw new Error('delete_failed');

      Object.keys(localStorage)
        .filter(key => key.startsWith('dudukan_'))
        .forEach(key => localStorage.removeItem(key));
      await supabase.auth.signOut().catch(() => {});
      window.location.replace('/');
    } catch {
      setError("La suppression n'a pas pu être faite. Vérifiez votre connexion et réessayez.");
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Supprimer mon compte"
      onClick={loading ? undefined : onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.5)', zIndex: 3000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: '480px', margin: 0, borderRadius: '24px 24px 0 0', padding: '24px 20px 32px' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h2 style={{ fontSize: '20px' }}>Supprimer mon compte</h2>
          <button type="button" onClick={onClose} disabled={loading} aria-label="Fermer" style={{ background: 'none', border: 'none', padding: '8px', cursor: 'pointer', color: 'var(--text-light)' }}>
            <X size={24} />
          </button>
        </div>

        <p style={{ fontSize: '14px', lineHeight: 1.5, marginBottom: '8px' }}>
          Votre compte et toutes vos données seront effacés définitivement : dépenses, revenus, dettes, épargne, projets et accès Plus.
        </p>
        <p style={{ fontSize: '14px', lineHeight: 1.5, fontWeight: 600, color: 'var(--accent-red)', marginBottom: '16px' }}>
          Cette action ne peut pas être annulée.
        </p>

        <label className="label" htmlFor="delete-confirm">Pour confirmer, écrivez SUPPRIMER</label>
        <input
          id="delete-confirm"
          type="text"
          autoComplete="off"
          autoCapitalize="characters"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          disabled={loading}
        />

        {error && <p style={{ color: 'var(--accent-red)', fontSize: '13px', marginTop: '10px' }}>{error}</p>}

        <button
          type="button"
          className="btn-primary"
          onClick={handleDelete}
          disabled={!canDelete || loading}
          style={{ background: 'var(--accent-red)', marginTop: '16px', opacity: canDelete ? 1 : 0.5 }}
        >
          {loading ? 'Suppression…' : 'Supprimer définitivement'}
        </button>
        <button type="button" className="btn-secondary" onClick={onClose} disabled={loading} style={{ width: '100%', marginTop: '12px' }}>
          Annuler
        </button>
      </div>
    </div>
  );
};

export default DeleteAccountModal;
