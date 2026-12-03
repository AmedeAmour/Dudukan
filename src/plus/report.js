// Full Dudukan Plus account report as a PDF (generated on the phone, nothing is sent anywhere).
import { jsPDF } from 'jspdf';
import { briefing } from './coach.js';
import { fundingHistory } from './funding.js';

const NAVY = [26, 43, 72];
const GOLD = [168, 123, 30];
const GREY = [107, 114, 128];
const LINE = [229, 231, 235];
const GREEN = [16, 185, 129];
const RED = [239, 68, 68];

// jsPDF's standard fonts do not know the narrow no-break space used by fr-FR formatting.
const clean = (t) => String(t ?? '').replace(/[\s]/g, ' ').replace(/’/g, "'").replace(/[«»]/g, '"');

export const downloadPlusReport = async ({ facts, score, transactions, user }) => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210; const M = 16; const CW = W - 2 * M;
  let y = 0;
  const money = (v) => clean(facts.formatCurrency(v));
  const date = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

  const ensure = (h) => { if (y + h > 280) { doc.addPage(); y = 20; } };
  const text = (t, x, size = 10, color = NAVY, style = 'normal', opts = {}) => {
    doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...color);
    doc.text(clean(t), x, y, opts);
  };
  const para = (t, size = 10, color = NAVY) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(size);
    const lines = doc.splitTextToSize(clean(t), CW);
    ensure(lines.length * size * 0.45 + 2);
    doc.setTextColor(...color); doc.text(lines, M, y);
    y += lines.length * size * 0.45 + 2;
  };
  const section = (t) => {
    ensure(18); y += 6;
    text(t, M, 13, NAVY, 'bold');
    y += 2; doc.setDrawColor(...GOLD); doc.setLineWidth(0.6); doc.line(M, y, M + 18, y); y += 7;
  };
  const row = (label, value, color = NAVY) => {
    ensure(8);
    text(label, M, 10, GREY);
    text(value, W - M, 10, color, 'bold', { align: 'right' });
    y += 2.5; doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(M, y, W - M, y); y += 5;
  };
  const bar = (pct, color = GOLD) => {
    doc.setFillColor(...LINE); doc.roundedRect(M, y, CW, 2.5, 1.2, 1.2, 'F');
    if (pct > 0) { doc.setFillColor(...color); doc.roundedRect(M, y, Math.max(2.5, (CW * Math.min(100, pct)) / 100), 2.5, 1.2, 1.2, 'F'); }
    y += 6;
  };

  // Header band.
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 38, 'F');
  y = 17; text('Dudukan Plus', M, 20, [255, 255, 255], 'bold');
  y = 25; text('Rapport complet de mon compte', M, 11, [220, 226, 236]);
  y = 32; text(`${user?.user_metadata?.full_name || ''}${user?.user_metadata?.full_name ? ' - ' : ''}${date(new Date())}`, M, 9, [180, 190, 205]);
  if (score) {
    doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.8); doc.circle(W - M - 11, 19, 10, 'S');
    y = 21; text(String(score.score), W - M - 11, 14, [255, 255, 255], 'bold', { align: 'center' });
    y = 34; text('Score du plan', W - M - 11, 7, [180, 190, 205], 'normal', { align: 'center' });
  }
  y = 50;

  // Analysis.
  const b = briefing(facts);
  section('Analyse du jour');
  para(b.headline, 11, NAVY);
  b.lines.forEach((l) => para(l, 10, GREY));
  if (score) para(`${score.title}. ${score.desc}`, 10, score.level === 'good' ? GREEN : score.level === 'warn' ? GOLD : RED);

  // Month.
  section('Mon mois');
  row('Revenus du mois', money(facts.income));
  row('Dépenses du mois', money(facts.spent));
  row('Ce qu\'il me reste', money(facts.balance), facts.balance < 0 ? RED : NAVY);
  row('À dépenser par jour au maximum', money(facts.safeDaily));
  if (facts.obligations + facts.fixedStillToPay > 0) row('Déjà promis d\'ici la fin du mois', money(facts.obligations + facts.fixedStillToPay));
  const topCats = facts.cats.filter((c) => c.spent > 0).slice(0, 6);
  if (topCats.length) {
    y += 2; text('Où part mon argent', M, 10, NAVY, 'bold'); y += 6;
    topCats.forEach((c) => row(`${c.name} (${c.share} %)`, money(c.spent), c.over ? RED : NAVY));
  }

  // Savings & projects.
  section('Mon épargne et mes projets');
  row('Épargne totale', money(facts.savings));
  row('Déjà dans mes projets', money(facts.committed));
  row('Épargne disponible', money(facts.unassigned), GOLD);
  row('Effort conseillé ce mois', money(facts.fundMonth.totalNeed));

  facts.projects.forEach((p) => {
    ensure(26); y += 3;
    text(p.name, M, 11, NAVY, 'bold');
    const tag = p.raw.is_recurring ? 'Chaque mois' : p.done ? 'Terminé' : p.passed ? 'Date passée' : p.late ? 'En retard' : p.label;
    text(tag, W - M, 9, p.done ? GREEN : p.late || p.passed ? RED : GREY, 'bold', { align: 'right' });
    y += 5;
    if (!p.raw.is_recurring) {
      bar(p.progress, p.done ? GREEN : p.late || p.passed ? RED : GOLD);
      text(`${money(p.current)} sur ${money(p.target)} (${p.progress} %)`, M, 9, GREY);
      if (p.deadline) text(`Échéance : ${date(p.deadline)}`, W - M, 9, GREY, 'normal', { align: 'right' });
      y += 5;
      if (!p.done && p.deadline && !p.passed) { text(`À mettre chaque mois : ${money(p.perMonth)}`, M, 9, NAVY); y += 5; }
      p.milestones.forEach((s) => { ensure(6); text(`${s.is_completed ? '[x]' : '[ ]'} ${s.name}`, M + 3, 9, s.is_completed ? GREEN : GREY); text(money(s.target_amount), W - M, 9, GREY, 'normal', { align: 'right' }); y += 5; });
    } else {
      text(`${money(p.target)} ${p.raw.frequency === 'weekly' ? 'par semaine' : 'par mois'}`, M, 9, GREY); y += 5;
    }
  });
  if (!facts.projects.length) para('Aucun projet pour le moment.', 10, GREY);

  // Debts & money owed.
  if (facts.debtsOpen.length || facts.owed > 0) {
    section('Dettes et prêts');
    facts.debtsOpen.forEach((d) => row(`Je dois à ${d.lender || '-'}${d.dueDate ? ` (avant le ${date(d.dueDate)})` : ''}`, money(d.remaining), RED));
    if (facts.owed > 0) row('On me doit', money(facts.owed), GREEN);
  }

  // Funding history.
  const ops = fundingHistory(transactions).slice(0, 15);
  if (ops.length) {
    section('Historique des financements');
    ops.forEach((o) => {
      ensure(12);
      text(`${date(o.date)} - ${o.type === 'withdrawal' ? 'Retrait' : o.mode === 'auto' ? 'Financement automatique' : 'Financement manuel'}`, M, 10, NAVY, 'bold');
      text(`${o.type === 'withdrawal' ? '-' : '+'}${money(o.total)}`, W - M, 10, o.type === 'withdrawal' ? RED : GREEN, 'bold', { align: 'right' });
      y += 5;
      para(o.items.map((t) => `${t.projectName || 'Projet'} : ${money(t.amount)}`).join(', '), 9, GREY);
      y += 1;
    });
  }

  // Footer on every page.
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GREY);
    doc.text(clean(`Dudukan Plus - rapport du ${date(new Date())}`), M, 290);
    doc.text(`${i} / ${pages}`, W - M, 290, { align: 'right' });
  }

  doc.save(`Rapport_Dudukan_Plus_${new Date().toISOString().slice(0, 10)}.pdf`);
};
