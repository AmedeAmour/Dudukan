// Plus projects: same tables and same rules as the previous Plus app
// (projects, milestones, premium_transactions), so existing data shows unchanged.
import { supabase } from '../supabaseClient';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export const loadPlusData = async (userId) => {
  const [{ data: projects, error: pErr }, { data: txs, error: tErr }] = await Promise.all([
    supabase.from('projects').select('*, milestones(*)').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('premium_transactions').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
  ]);
  if (pErr) throw pErr;
  if (tErr) throw tErr;
  return {
    projects: projects || [],
    transactions: (txs || []).map((tx) => ({
      id: tx.id, type: tx.transaction_type, projectId: tx.project_id, projectName: tx.project_name,
      amount: num(tx.amount), date: tx.created_at, note: tx.description || tx.title,
    })),
  };
};

const logTx = (userId, tx) => supabase.from('premium_transactions').insert([{
  user_id: userId, transaction_type: tx.type, title: tx.title, description: tx.description || null,
  amount: tx.amount ?? null, project_id: tx.project_id || null, project_name: tx.project_name || null,
}]);

export const createProject = async (userId, { name, target, deadline, priority, steps, recurring, frequency }) => {
  const isComplex = Array.isArray(steps) && steps.length > 0;
  const { data, error } = await supabase.from('projects').insert({
    user_id: userId, name, target_amount: target, current_amount: 0, deadline: recurring ? null : deadline || null,
    priority, type: isComplex ? 'complex' : 'simple', status: 'active', is_complex: isComplex, is_recurring: Boolean(recurring),
    frequency: recurring ? frequency || 'monthly' : null,
  }).select().single();
  if (error) throw error;
  if (isComplex) {
    // One by one, so each step gets its own creation time and keeps its order.
    for (const s of steps) {
      const { error: mErr } = await supabase.from('milestones').insert({
        project_id: data.id, user_id: userId, name: s.name, target_amount: s.amount, target_date: s.date || null, is_completed: false,
      });
      if (mErr) throw mErr;
    }
  }
  return data;
};

// Milestones are filled in order, exactly like the previous Plus allocation.
const syncMilestones = async (project, newAmount) => {
  const ms = [...(project.milestones || [])].sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
  let before = 0;
  for (const m of ms) {
    const target = num(m.target_amount);
    const done = newAmount >= before + target;
    before += target;
    if (Boolean(m.is_completed) !== done) {
      await supabase.from('milestones').update({ is_completed: done }).eq('id', m.id);
    }
  }
};

export const addToProject = async (userId, project, amount, mode = 'manual') => {
  const newAmount = num(project.current_amount) + amount;
  const { error } = await supabase.from('projects').update({ current_amount: newAmount }).eq('id', project.id);
  if (error) throw error;
  if (project.is_complex) await syncMilestones(project, newAmount);
  const how = mode === 'auto' ? 'Financement automatique' : 'Financement manuel';
  await logTx(userId, { type: 'allocation', title: `Allocation - ${project.name}`, description: `${how} : ${project.name}`, amount, project_id: project.id, project_name: project.name });
};

// Several projects in one operation (automatic or manual funding).
export const fundProjects = async (userId, lines, mode) => {
  for (const l of lines) {
    if (l.amount > 0) await addToProject(userId, l.project, l.amount, mode);
  }
};

export const takeFromProject = async (userId, project, amount) => {
  const newAmount = Math.max(0, num(project.current_amount) - amount);
  const { error } = await supabase.from('projects').update({ current_amount: newAmount }).eq('id', project.id);
  if (error) throw error;
  if (project.is_complex) await syncMilestones(project, newAmount);
  await logTx(userId, { type: 'withdrawal', title: `Retrait - ${project.name}`, description: `Retrait du projet : ${project.name}`, amount, project_id: project.id, project_name: project.name });
};

// Edit name, amount, date, importance, frequency and steps; completed steps are recomputed from the money already in.
export const updateProject = async (userId, project, { name, target, deadline, priority, frequency, steps }) => {
  const hasSteps = Array.isArray(steps) && steps.length > 0;
  const total = hasSteps ? steps.reduce((a, s) => a + num(s.amount), 0) : num(target);
  const { error } = await supabase.from('projects').update({
    name, target_amount: total, priority,
    deadline: project.is_recurring ? null : deadline || null,
    frequency: project.is_recurring ? frequency || 'monthly' : null,
    is_complex: hasSteps, type: hasSteps ? 'complex' : 'simple',
  }).eq('id', project.id);
  if (error) throw error;
  const keep = new Set((steps || []).filter((s) => s.id).map((s) => s.id));
  for (const m of project.milestones || []) {
    if (!keep.has(m.id)) await supabase.from('milestones').delete().eq('id', m.id);
  }
  for (const s of steps || []) {
    const row = { name: s.name, target_amount: num(s.amount) };
    if (s.id) await supabase.from('milestones').update(row).eq('id', s.id);
    else await supabase.from('milestones').insert({ ...row, project_id: project.id, user_id: userId, is_completed: false });
  }
  if (hasSteps) {
    const { data } = await supabase.from('milestones').select('*').eq('project_id', project.id);
    await syncMilestones({ ...project, milestones: data || [] }, num(project.current_amount));
  }
};

export const deleteProject = async (project) => {
  await supabase.from('milestones').delete().eq('project_id', project.id);
  const { error } = await supabase.from('projects').delete().eq('id', project.id);
  if (error) throw error;
};

// The user confirms the project was really carried out: it leaves the list and shows in "Réalisations".
export const realizeProject = async (userId, project) => {
  const { error } = await supabase.from('projects').update({ status: 'completed', updated_at: new Date().toISOString() }).eq('id', project.id);
  if (error) throw error;
  await logTx(userId, {
    type: 'completion', title: `Projet réalisé : ${project.name}`, description: `Projet réalisé : ${project.name}`,
    amount: num(project.current_amount), project_id: project.id, project_name: project.name,
  });
};
