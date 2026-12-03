// Budget familial: shared budget, every member adds expenses. Access rules live in the database (RLS).
import { supabase } from '../supabaseClient';

const ERRORS = {
  already_in_family: 'Vous faites déjà partie d’une famille.',
  invalid_code: 'Ce code n’existe pas ou a expiré. Demandez un nouveau code.',
  family_full: 'Cette famille a déjà 12 membres.',
  no_family: 'Vous ne faites partie d’aucune famille.',
};
const friendly = (error) => {
  const key = Object.keys(ERRORS).find((k) => String(error?.message || '').includes(k));
  return new Error(key ? ERRORS[key] : 'L’opération n’a pas abouti. Vérifiez votre connexion.');
};

export const FAMILY_CATEGORIES = [
  { id: 'food', label: 'Nourriture' },
  { id: 'home', label: 'Maison' },
  { id: 'kids', label: 'Enfants et école' },
  { id: 'health', label: 'Santé' },
  { id: 'transport', label: 'Transport' },
  { id: 'other', label: 'Autre' },
];

export const loadFamily = async (userId) => {
  const { data: me, error } = await supabase.from('family_members').select('family_id, role').eq('user_id', userId).maybeSingle();
  if (error) throw friendly(error);
  if (!me) return null;
  const since = new Date(); since.setMonth(since.getMonth() - 2); since.setDate(1);
  const [fam, members, expenses] = await Promise.all([
    supabase.from('families').select('*').eq('id', me.family_id).single(),
    supabase.from('family_members').select('user_id, display_name, role, joined_at').eq('family_id', me.family_id).order('joined_at'),
    supabase.from('family_expenses').select('*').eq('family_id', me.family_id).gte('spent_at', since.toISOString()).order('spent_at', { ascending: false }),
  ]);
  if (fam.error || members.error || expenses.error) throw friendly(fam.error || members.error || expenses.error);
  return { family: fam.data, role: me.role, members: members.data || [], expenses: expenses.data || [] };
};

const rpc = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw friendly(error);
  return data;
};
export const createFamily = (name, budget, memberName) => rpc('create_family', { family_name: name, budget, member_name: memberName });
export const joinFamily = (code, memberName) => rpc('join_family', { invite_code: code, member_name: memberName });
export const createInvite = () => rpc('create_family_invite');
export const leaveFamily = () => rpc('leave_family');

export const addFamilyExpense = async (familyId, userId, { amount, category, note, date }) => {
  const { error } = await supabase.from('family_expenses').insert({ family_id: familyId, user_id: userId, amount, category, note: note || '', spent_at: date });
  if (error) throw friendly(error);
};
export const deleteFamilyExpense = async (id) => {
  const { error } = await supabase.from('family_expenses').delete().eq('id', id);
  if (error) throw friendly(error);
};
export const setFamilyBudget = async (familyId, budget) => {
  const { error } = await supabase.from('families').update({ monthly_budget: budget }).eq('id', familyId);
  if (error) throw friendly(error);
};

// This month's figures: spent, left, per day, and each member's share.
export const familyMonth = (data, today = new Date()) => {
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const daysLeft = Math.max(1, daysInMonth - today.getDate() + 1);
  const month = data.expenses.filter((e) => new Date(e.spent_at) >= start);
  const spent = month.reduce((a, e) => a + Number(e.amount), 0);
  const budget = Number(data.family.monthly_budget) || 0;
  const left = budget - spent;
  const byMember = data.members.map((m) => ({ ...m, spent: month.filter((e) => e.user_id === m.user_id).reduce((a, e) => a + Number(e.amount), 0) }))
    .sort((a, b) => b.spent - a.spent);
  const byCategory = FAMILY_CATEGORIES.map((c) => ({ ...c, spent: month.filter((e) => e.category === c.id).reduce((a, e) => a + Number(e.amount), 0) }))
    .filter((c) => c.spent > 0).sort((a, b) => b.spent - a.spent);
  // Spending pace vs. the budget, to warn before the money runs out.
  const elapsed = today.getDate();
  const projected = elapsed > 0 ? Math.round((spent / elapsed) * daysInMonth) : spent;
  return { month, spent, budget, left, perDay: left > 0 ? Math.floor(left / daysLeft / 100) * 100 : 0, daysLeft, byMember, byCategory, projected, progress: budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0 };
};
