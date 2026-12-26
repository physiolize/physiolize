// الدفاتر: كل حركة فلوس في المركز بتتحوّل لوحدها لقيد مزدوج، وكل التقارير المالية بتتجمّع من القيود دي،
// فمفيش تقرير بيقول رقم وتاني بيقول غيره. مفيش هنا واجهة ولا كتابة، عشان يتختبر لوحده.
//
// نفس قواعد السيرفر (app.month_money و app.earned_by_invoice) اللي بيتحسب عليها نصيب الشركاء:
//   • الخدمة إيراد يوم الفاتورة، والباقة مع كل جلسة، وباقيها لما صلاحيتها تخلص. الضريبة مش إيراد.
//   • المرتجع بياكل الأول من الجلسات اللي لسه ما اتعملتش، وبعدها من الإيراد.
//   • مرتب اتصرف بالرقم اللي اتصرف، ولسه ما اتصرفش بالمحسوب.
// الزيادة عنه: المشتريات للمخزن بتبقى مصروف لما تتصرف مش يوم الشراء، والجهاز بينزل على عمره.
//
// المبالغ بالقروش (أعداد صحيحة) عشان مفيش قرش يضيع في الكسور. موجب = مدين، سالب = دائن.
import { addDays, addMonths, localDateOf } from './format.js';
import { isSalaryCategory } from './ledger.js';

export const cents = (n) => Math.round(Number(n || 0) * 100);
const add = (o, k, v) => { if (v) o[k] = (o[k] || 0) + v; return o; };
const monthOf = (d) => `${d.slice(0, 7)}-01`;
export const monthEnd = (d) => addDays(addMonths(monthOf(d), 1), -1);

// ---------------------------------------------------------------- دليل الحسابات
// [الاسم في البيانات، الرقم، النوع، إنجليزي، عربي]
const LIST = [
  ['drawer', 1101, 'cash', 'Reception cash drawer', 'خزينة الاستقبال'],
  ['safe', 1102, 'cash', 'Cash held by management', 'نقدية لدى الإدارة'],
  ['bank', 1103, 'cash', 'Bank accounts', 'الحسابات البنكية'],
  ['wallet', 1104, 'cash', 'Mobile wallet', 'المحفظة الإلكترونية'],
  ['patients', 1201, 'asset', 'Receivable from patients', 'مديونية المرضى'],
  ['insurers', 1202, 'asset', 'Receivable from insurance companies', 'مديونية شركات التأمين'],
  ['advances', 1203, 'asset', 'Advances to staff', 'سلف العاملين'],
  ['stock', 1301, 'asset', 'Inventory', 'المخزون'],
  ['assets', 1401, 'fixed', 'Equipment and furniture at cost', 'أجهزة وتجهيزات (بالتكلفة)'],
  ['dep', 1402, 'fixed', 'Accumulated depreciation', 'مجمع الإهلاك'],
  ['deferred', 2101, 'liab', 'Deferred revenue: session packages', 'إيرادات مؤجلة (باقات جلسات مدفوعة مقدمًا)'],
  ['credit', 2102, 'liab', 'Advance payments from patients', 'دفعات مقدمة من المرضى'],
  ['salaries', 2103, 'liab', 'Accrued salaries', 'أجور ومرتبات مستحقة'],
  ['bills', 2104, 'liab', 'Suppliers and accrued expenses', 'موردون ومصروفات مستحقة'],
  ['vat', 2105, 'liab', 'Tax Authority: value added tax', 'مصلحة الضرائب: ضريبة القيمة المضافة'],
  ['loans', 2201, 'liab', 'Loans', 'قروض'],
  ['capital', 3101, 'equity', 'Capital', 'رأس المال'],
  ['owner', 3102, 'equity', 'Owner drawings', 'المسحوبات الشخصية'],
  ['retained', 3103, 'equity', 'Retained earnings', 'أرباح مرحّلة'],
  ['sales', 4101, 'income', 'Treatment sessions and services', 'إيرادات الجلسات والخدمات العلاجية'],
  ['packages', 4102, 'income', 'Session packages', 'إيرادات باقات الجلسات'],
  ['products', 4103, 'income', 'Product sales', 'مبيعات المنتجات'],
  ['fees', 4104, 'income', 'No-show and cancellation fees', 'رسوم عدم الحضور والإلغاء'],
  ['discounts', 4201, 'less', 'Discounts allowed', 'خصومات ممنوحة'],
  ['refunds', 4202, 'less', 'Refunds', 'مردودات الإيرادات'],
  ['other_income', 4301, 'other', 'Other income', 'إيرادات أخرى'],
  ['commissions', 5101, 'direct', 'Therapist commissions', 'عمولات الأخصائيين'],
  ['supplies', 5102, 'direct', 'Medical supplies used', 'مستلزمات مستهلكة'],
  ['cogs', 5103, 'direct', 'Cost of products sold', 'تكلفة المنتجات المبيعة'],
  ['wages', 6101, 'expense', 'Basic salaries', 'الأجور والمرتبات الأساسية'],
  ['extras', 6102, 'expense', 'Bonuses net of deductions', 'مكافآت بعد خصم الجزاءات'],
  ['depreciation', 6901, 'expense', 'Depreciation of fixed assets', 'إهلاك الأصول الثابتة'],
  ['diff', 6902, 'expense', 'Cash and inventory count differences', 'فروق الجرد والخزينة'],
  ['bad_debt', 6903, 'expense', 'Bad debts written off', 'ديون معدومة'],
  ['gain', 6904, 'expense', 'Loss (gain) on disposal of fixed assets', 'خسائر (أرباح) استبعاد أصول ثابتة'],
  ['interest', 7101, 'finance', 'Interest on loans', 'فوائد القروض'],
  ['tax', 7201, 'taxes', 'Income tax', 'ضريبة الدخل'],
  ['partners', 7301, 'partners', "Partners' shares of profit", 'حصص الشركاء في الأرباح'],
];
export const ACCOUNTS = Object.fromEntries(LIST.map(([id, code, type, en, ar]) => [id, { id, code, type, en, ar }]));
export const CASH = ['drawer', 'safe', 'bank', 'wallet'];
/** حساب بيبدأ من الصفر كل سنة: إيراد أو مصروف. */
const YEARLY = new Set(['income', 'less', 'other', 'direct', 'expense', 'finance', 'taxes', 'partners']);

/** الحساب باسمه. بنود المصروفات بتاعة المركز: x:<رقم البند>. */
export function accountOf(books, id) {
  if (ACCOUNTS[id]) return ACCOUNTS[id];
  const k = books.cats[id.slice(2)];
  const en = k?.name_en || k?.name_ar || 'Unclassified expenses'; const ar = k?.name_ar || k?.name_en || 'مصروفات غير مبوبة';
  return { id, code: 6200 + (k?.n || 99), type: 'expense', en: en === 'Other' ? 'Other expenses' : en, ar: ar === 'أخرى' ? 'مصروفات أخرى' : ar };
}
export const isYearly = (books, id) => YEARLY.has(accountOf(books, id).type);

// الدفعة نزلت فين: الكارت والتحويل وإنستاباي والتأمين بينزلوا في حساب البنك
const PAID_INTO = { cash: 'drawer', card: 'bank', instapay: 'bank', bank_transfer: 'bank', insurance: 'bank', installment: 'bank', vodafone_cash: 'wallet', credit: 'credit' };
export const intoOf = (method) => PAID_INTO[method] || 'bank';
// المصروف خرج منين. اللي مش مكتوب (cash = lost): كاش من بره الدرج عشان العدّ ما يتلخبطش، ولو المركز ما بيقفلش الدرج أصلًا يبقى الكاش كله واحد
const fromOf = (method, lost) => ({ cash: 'drawer', cash_outside: 'safe', card: 'bank', instapay: 'bank', bank_transfer: 'bank', vodafone_cash: 'wallet' }[method] || lost);
// مرتب أو سلفة كاش: لو من الدرج، حركة الدرج بتاعتها متسجّلة لوحدها («مرتب» أو «سلفة موظف») وبتعدّي على نفس الحساب
const payOf = (method, lost) => ({ instapay: 'bank', bank_transfer: 'bank', vodafone_cash: 'wallet' }[method] || (method ? 'safe' : lost));

// ---------------------------------------------------------------- الفاتورة
/** حالة الفاتورة بعد كل حاجة حصلت عليها. الفرق بين حالتين هو القيد. */
function invoiceMachine(i, { basis, packs, uses, today }) {
  const total = cents(i.total); const vat = cents(i.vat_amount); const net = total - vat; const pShare = cents(i.patient_share);
  const gross = { sales: 0, packages: 0, products: 0, fees: 0 }; const lines = {};
  for (const l of i.items || []) {
    const v = cents(Number(l.qty) * Number(l.price)); const k = l.type === 'package' ? 'packages' : l.type === 'product' ? 'products' : l.type === 'fee' ? 'fees' : 'sales';
    gross[k] += v; if (k === 'packages' && l.package_id) { const x = (lines[l.package_id] ||= { qty: 0, value: 0 }); x.qty += Number(l.qty); x.value += v; }
  }
  if (!(i.items || []).length) gross.sales = net + cents(i.discount_amount);
  const sub = gross.sales + gross.packages + gross.products + gross.fees; const factor = sub > 0 ? net / sub : 0;
  const pkgNet = Math.round(gross.packages * factor); const rest = sub - gross.packages;
  // كل باقة اتباعت في الفاتورة: قيمتها بعد الخصم، وجلساتها
  const mine = [];
  if (basis !== 'sale') for (const [id, l] of Object.entries(lines)) {
    for (const p of packs.filter((x) => x.package_id === id).sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1)).slice(0, l.qty)) {
      const days = (uses[p.id] || []).map((u) => u.used_on);
      mine.push({ id: p.id, value: (l.value * factor) / l.qty, total: Number(p.sessions_total), silent: Math.max(0, Number(p.sessions_used) - days.length), used: 0, over: false, days, ends: p.expires_on && p.expires_on < today ? p.expires_on : null });
    }
  }
  const at = { on: false, paidP: 0, paidI: 0, back: 0, off: 0 };
  const state = () => {
    if (!at.on) return { patients: -at.paidP, insurers: -at.paidI };
    const W = Math.round(mine.reduce((s, p) => s + (p.over ? 0 : p.value * (1 - Math.min(1, (p.silent + p.used) / p.total))), 0));
    const back = Math.max(0, Math.min(at.back, pShare - at.off - at.paidP)); const gone = back + at.off;
    const R = total > 0 ? Math.round((gone * net) / total) : 0; const Rb = total > 0 ? Math.round((back * net) / total) : 0;
    const lostBack = Math.max(0, Rb - W); const lost = R - Math.min(W, R);
    return { patients: pShare - gone - at.paidP, insurers: total - pShare - at.paidI, sales: -gross.sales, products: -gross.products, fees: -gross.fees,
      discounts: rest - (net - pkgNet), packages: -(pkgNet - W), deferred: -(W - Math.min(W, R)), refunds: lostBack, bad_debt: lost - lostBack, vat: -(vat - (gone - R)) };
  };
  return { at, state, mine };
}

function postInvoices(d, post, track) {
  const basis = d.clinic?.package_income_on || 'session'; const by = (rows, k) => { const m = {}; for (const r of rows) if (r[k]) (m[r[k]] ||= []).push(r); return m; };
  const paysOf = by(d.payments, 'invoice_id'); const packsOf = by(d.packs, 'invoice_id'); const usesOf = by(d.uses, 'patient_package_id'); const live = new Set();
  for (const i of d.invoices) {
    if (['void', 'draft'].includes(i.status)) continue;
    live.add(i.id); const m = invoiceMachine(i, { basis, packs: packsOf[i.id] || [], uses: usesOf, today: d.today }); const { at, mine } = m; const ref = i.number || ''; const pid = i.patient_id; const src = ['invoices', i.id];
    const late = (day) => (day < i.issued_on ? i.issued_on : day); const ev = [{ day: i.issued_on, o: 10, kind: 'invoice', go: () => { at.on = true; } }];
    for (const p of mine) { const n = {}; for (const u of p.days) add(n, late(u), 1); for (const [day, k] of Object.entries(n)) ev.push({ day, o: 20, kind: 'use', n: k, go: () => { p.used += k; } }); if (p.ends) ev.push({ day: late(p.ends), o: 90, kind: 'expire', go: () => { p.over = true; } }); }
    for (const p of paysOf[i.id] || []) {
      const v = cents(p.amount) * (p.kind === 'refund' ? -1 : 1); const ins = p.method === 'insurance' || !!p.claim_id; const day = localDateOf(p.paid_at);
      ev.push({ day, o: 30, at: p.paid_at, kind: p.kind === 'refund' ? 'refund' : ins ? 'pay_insurer' : 'pay', ref: p.receipt_number || ref, note: p.reason, method: p.method, cash: { [intoOf(p.method)]: v },
        go: () => { if (ins) at.paidI += v; else at.paidP += v; if (p.kind === 'refund' && p.refund_kind !== 'redo' && !ins) at.back -= v; } });
    }
    if (Number(i.written_off) > 0) ev.push({ day: i.written_off_at ? localDateOf(i.written_off_at) : i.issued_on, o: 60, at: i.written_off_at, kind: 'off', note: i.write_off_reason, go: () => { at.off = cents(i.written_off); } });
    ev.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.o - b.o || String(a.at || '').localeCompare(String(b.at || ''))));
    let prev = {}; const steps = [];
    for (const e of ev) {
      e.go(); const next = m.state(); const lines = { ...e.cash }; for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) add(lines, k, (next[k] || 0) - (prev[k] || 0)); prev = next;
      post(e.day, e.o, e.kind, lines, { ref: e.ref || ref, pid, note: e.note, method: e.method, n: e.n, src, at: e.at }); steps.push({ day: e.day, patients: next.patients || 0, insurers: next.insurers || 0, deferred: -(next.deferred || 0) });
    }
    track[i.id] = steps;
  }
  // دفعة على فاتورة اتلغت بعدها: الفلوس دخلت ورجعت فعلًا، فبتفضل في حركة الدرج
  for (const p of d.payments) if (!live.has(p.invoice_id)) { const v = cents(p.amount) * (p.kind === 'refund' ? -1 : 1); const ins = p.method === 'insurance' || !!p.claim_id;
    post(localDateOf(p.paid_at), 30, p.kind === 'refund' ? 'refund' : 'pay', { [intoOf(p.method)]: v, [ins ? 'insurers' : 'patients']: -v }, { ref: p.receipt_number || '', pid: p.patient_id, note: p.reason, method: p.method, src: ['invoices', p.invoice_id], at: p.paid_at }); }
}

// ---------------------------------------------------------------- المخزن، بمتوسط سعر الشراء
function postStock(d, post) {
  const cost = {}; for (const e of d.expenses) if (e.inventory_movement_id) cost[e.inventory_movement_id] = cents(e.amount);
  const item = Object.fromEntries(d.items.map((i) => [i.id, i])); const bag = {}; const known = {}; for (const m of d.stock) known[m.item_id] = (known[m.item_id] || 0) + Number(m.change);
  // كمية موجودة من غير حركة دخول (صنف قديم): بتتحسب من يوم ما الصنف اتسجّل
  for (const i of d.items) { const n = Number(i.quantity) - (known[i.id] || 0); if (Math.abs(n) < 0.001) continue; const v = Math.round(n * cents(i.unit_cost)); bag[i.id] = { q: n, v }; post(localDateOf(i.created_at), 5, 'stock_in', { stock: v, capital: -v }, { iid: i.id, n: Math.abs(n), src: ['inventory_items', i.id], at: i.created_at }); }
  for (const m of [...d.stock].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) {
    const it = item[m.item_id]; const b = (bag[m.item_id] ||= { q: 0, v: 0 }); const n = Number(m.change); const unit = cents(m.unit_cost ?? it?.unit_cost); const day = localDateOf(m.created_at); const info = { iid: m.item_id, n: Math.abs(n), note: m.note, src: ['inventory_items', m.item_id], at: m.created_at };
    const avg = b.q > 0 ? b.v / b.q : unit;
    if (m.reason === 'received') { const bought = cost[m.id]; const v = bought ?? Math.round(n * unit); b.q += n; b.v += v; if (bought === undefined) post(day, 40, 'stock_in', { stock: v, capital: -v }, info); continue; }
    const v = n > 0 ? Math.round(n * avg) : b.q + n <= 0.0001 ? -Math.max(0, b.v) : -Math.min(Math.max(0, b.v), Math.round(-n * avg)); b.q += n; b.v += v;
    const other = m.reason === 'used' ? 'supplies' : ['sold', 'returned'].includes(m.reason) ? 'cogs' : 'diff';
    post(day, 40, `stock_${m.reason}`, { stock: v, [other]: -v }, info);
  }
  return bag;
}

// ---------------------------------------------------------------- الدفاتر كلها
/**
 * d: صفوف الجداول زي ما هي على الجهاز + extra (public.books_extra: مرتبات لسه ما اتصرفتش، والشركاء) + today.
 * بيرجّع القيود بالترتيب، ومعاها حالة كل فاتورة بعد كل حركة عشان أعمار الديون في أي يوم.
 */
export function buildBooks(d) {
  let list = []; const track = {}; const cats = {}; const wrong = [];
  [...d.cats].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id))).forEach((c, n) => { cats[c.id] = { ...c, n: n + 1 }; });
  const post = (day, o, kind, lines, info = {}) => { const e = { day, o, kind, lines, ...info }; for (const k of Object.keys(lines)) if (!lines[k]) delete lines[k]; if (Object.keys(lines).length || kind === 'close') list.push(e); return e; };
  const live = (rows) => (rows || []).filter((r) => !r.deleted_at); const D = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.isArray(v) ? live(v) : v])); const today = d.today;

  const counts = D.closings.length > 0; const lost = counts ? 'safe' : 'drawer';
  // مركز بيكتب مرتباته في المصروفات وعمره ما صرف من كشف المرتبات: الكشف ما بيتحسبش، عشان المرتب ما يتحسبش مرتين
  const salary = new Set(D.cats.filter(isSalaryCategory).map((c) => c.id)); const byHand = !D.payroll.some((e) => e.paid_on) && D.expenses.some((e) => !e.payroll_covered && salary.has(e.category_id));

  postInvoices(D, post, track);
  for (const c of D.credits) if (c.kind !== 'use') { const v = cents(c.amount) * (c.kind === 'deposit' ? 1 : -1); post(localDateOf(c.moved_at), 30, c.kind === 'deposit' ? 'deposit' : 'deposit_back', { [intoOf(c.method)]: v, credit: -v }, { pid: c.patient_id, method: c.method, note: c.note, src: ['patients', c.patient_id], at: c.moved_at }); }
  for (const r of D.revenue) { const v = cents(r.amount); post(r.received_on, 35, 'income', { [intoOf(r.method)]: v, other_income: -v }, { note: [r.description, r.received_from].filter(Boolean).join(' · '), method: r.method, src: ['revenue', r.id] }); }
  // مصروف مكتوب عليه «اتحسب في المرتبات»: المرتب نفسه هو المصروف، وده بيقول الفلوس خرجت منين بس
  const itemOf = Object.fromEntries(D.stock.map((m) => [m.id, m.item_id]));
  // بيتطبّق على اللي اتصرف من غير ما يتكتب منين بس، عشان نفس الفلوس ما تخرجش مرتين
  let room = D.payroll.reduce((s, e) => s + (e.paid_on && !e.paid_from ? cents(e.base_salary) + cents(e.commission) + cents(e.bonus) - cents(e.deductions) + cents(e.correction) - cents(e.advance_deduction) : 0), 0); const share = (e, v) => { if (!e.payroll_covered) return v; const x = Math.max(0, Math.min(v, room)); room -= x; return x; };
  for (const e of [...D.expenses].sort((a, b) => (a.spent_on < b.spent_on ? -1 : a.spent_on > b.spent_on ? 1 : 0))) { const v = share(e, cents(e.amount)); const to = e.payroll_covered ? lost : e.inventory_movement_id ? 'stock' : `x:${e.category_id || ''}`; const lines = add({ [to]: v }, fromOf(e.method, lost), -v); post(e.spent_on, 45, e.payroll_covered ? 'covered' : e.inventory_movement_id ? 'buy' : 'expense', lines, { note: [e.description, e.paid_to].filter(Boolean).join(' · '), method: e.method, cat: e.category_id, iid: itemOf[e.inventory_movement_id], src: ['expenses', e.id] }); }

  // المرتبات
  const partners = new Set(d.extra?.partners || []);
  for (const e of D.payroll) if (e.paid_on) {
    const end = monthEnd(e.period_month); const own = partners.has(e.membership_id); const base = cents(e.base_salary); const com = cents(e.commission); const more = cents(e.bonus) - cents(e.deductions); const fix = cents(e.correction); const adv = cents(e.advance_deduction); const net = base + com + more + fix - adv;
    // الشريك: كل اللي بياخده تحت «نصيب الشركاء»، زي ما كشف المرتبات بيطلّع الربح من غيره
    const lines = { advances: -adv, salaries: -net }; add(lines, own ? 'partners' : 'wages', base); add(lines, own ? 'partners' : 'commissions', com); add(lines, own ? 'partners' : 'extras', more + fix); const info = { mid: e.membership_id, month: e.period_month, src: ['payroll', e.period_month] };
    post(e.paid_on < end ? e.paid_on : end, 70, 'salary', lines, info); post(e.paid_on, 75, 'salary_paid', { salaries: net, [payOf(e.paid_from, lost)]: -net }, { ...info, method: e.paid_from });
  }
  const unpaid = {}; if (!byHand) for (const s of d.extra?.staff || []) (unpaid[s.month] ||= []).push(s);
  for (const [month, rows] of Object.entries(unpaid)) {
    const end = monthEnd(month); const now = month === monthOf(today); const part = now ? Number(today.slice(8)) / Number(end.slice(8)) : 1; const lines = {};
    for (const s of rows) { const own = partners.has(s.member); add(lines, own ? 'partners' : 'wages', Math.round(cents(s.salary) * part)); add(lines, own ? 'partners' : 'commissions', cents(s.commission)); }
    lines.salaries = -Object.values(lines).reduce((s, v) => s + v, 0); post(now ? today : end, 72, 'salary_due', lines, { month, n: rows.length, soFar: now, src: ['payroll', month] });
  }
  for (const a of D.advances) { const v = cents(a.amount); post(a.given_on, 46, 'advance', { advances: v, [payOf(a.paid_from, lost)]: -v }, { mid: a.membership_id, note: a.note, method: a.paid_from, src: ['advances', a.id] }); }
  // رصيد مريض اتدفع كاش بيعمل حركة درج لوحده، وهو متسجّل فوق
  for (const m of D.moves) if (!m.credit_id) { const v = cents(m.amount) * (m.direction === 'in' ? 1 : -1); post(m.moved_on, 47, 'move', { drawer: v, [m.reason === 'bank' ? 'bank' : 'safe']: -v }, { reason: m.reason, note: m.note, src: ['drawer', m.moved_on] }); }
  for (const c of D.closings) post(c.closed_on, 95, 'close', {}, { closing: c, note: c.note, src: ['drawer', c.closed_on] });
  const bag = postStock(D, post);

  // الحركات اللي اتكتبت بالإيد، والأجهزة
  let start = null; let typed = null; const assets = []; const worn = {}; const loans = [];
  for (const e of D.entries) {
    const lines = {}; for (const l of e.lines || []) add(lines, l.account, cents(l.debit) - cents(l.credit)); const info = { note: e.note, id: e.id, src: ['entry', e.id], hand: true }; if (lines.loans < 0) loans.push({ on: e.entry_on, v: -lines.loans, months: Number(e.meta?.months) || 0 });
    if (e.kind === 'opening') { start = e.entry_on; typed = { lines, ...info }; continue; }
    post(e.entry_on, 48, e.kind, lines, info); if (e.kind !== 'asset') continue;
    const cost = lines.assets || 0; const life = Math.max(1, Number(e.meta?.life) || 60); const left = cents(e.meta?.salvage); const out = e.meta?.out_on || null; let done = 0; const upto = (k) => Math.round(((cost - left) * Math.min(life, k)) / life);
    // الإهلاك بيبدأ من الشهر اللي بعد الشراء، والشهر الحالي بنسبة أيامه
    for (let k = 1, m = addMonths(monthOf(e.entry_on), 1); m <= monthOf(today) && k <= life && (!out || m < monthOf(out)); k++, m = addMonths(m, 1)) {
      const now = m === monthOf(today); const v = upto(now ? k - 1 + Number(today.slice(8)) / Number(monthEnd(m).slice(8)) : k) - done; done += v; (worn[e.id] ||= []).push({ day: now ? today : monthEnd(m), v }); post(now ? today : monthEnd(m), 80, 'dep', { depreciation: v, dep: -v }, info);
    }
    if (out) { const got = cents(e.meta.out_for); post(out, 81, 'asset_out', add({ assets: -cost, dep: done, gain: cost - done - got }, e.meta.out_to || 'safe', got), info); }
    assets.push({ id: e.id, name: e.note, on: e.entry_on, cost, life, salvage: left, done, out, got: out ? cents(e.meta.out_for) : 0, entry: e });
  }

  const order = (a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.o - b.o || String(a.at || '').localeCompare(String(b.at || ''))); list.sort(order);
  // أرصدة البداية: اللي السيستم عارفه بيتحسب من تفاصيله، والكاش والبنك والقروض من اللي اتكتب، ورأس المال هو الباقي
  let first = null; const shelf = {};
  if (start) {
    const lines = {}; for (const e of list) if (e.day < start) for (const k of ['patients', 'insurers', 'advances', 'stock', 'deferred', 'credit', 'vat', 'salaries', 'assets', 'dep']) add(lines, k, e.lines[k] || 0);
    for (const e of list) if (e.day < start && e.lines.stock) add(shelf, e.iid || '', e.lines.stock);
    for (const k of ['drawer', 'safe', 'bank', 'wallet', 'loans', 'bills', 'vat', 'salaries']) add(lines, k, typed.lines[k] || 0);
    lines.capital = -Object.values(lines).reduce((s, v) => s + v, 0); for (const k of Object.keys(lines)) if (!lines[k]) delete lines[k];
    first = { day: start, o: -9, kind: 'opening', lines, id: typed.id, src: ['entry', typed.id], hand: true }; list = list.filter((e) => e.day >= start);
  }
  // قفل الدرج: اللي زاد عن المتروك لبكرة بيطلع بره الدرج، والفرق بيتسجّل باسمه
  let drawer = first?.lines.drawer || 0;
  for (const e of list) {
    if (e.kind === 'close') { const left = cents(e.closing.left_in_drawer); const short = -cents(e.closing.difference); e.lines = { drawer: left - drawer, diff: short, safe: drawer - left - short }; for (const k of Object.keys(e.lines)) if (!e.lines[k]) delete e.lines[k]; }
    drawer += e.lines.drawer || 0;
  }
  list = list.filter((e) => Object.keys(e.lines).length); if (first) list.unshift(first);

  // أول كل سنة: إيراد ومصروف السنة اللي فاتت بيتقفلوا في الأرباح السابقة
  const out = []; let year = list[0]?.day.slice(0, 4); let run = {}; const books = { cats }; const shut = (y) => { const lines = {}; let s = 0; for (const [k, v] of Object.entries(run)) if (v) { lines[k] = -v; s += v; } if (s || Object.keys(lines).length) { if (s) lines.retained = s; out.push({ day: `${y}-01-01`, o: -1, kind: 'year', lines, note: String(Number(y) - 1) }); } run = {}; };
  const end = [...list, ...(list.length && today.slice(0, 4) > year ? [{ day: today, stop: true }] : [])];
  for (const e of end) { while (e.day.slice(0, 4) > year) { year = String(Number(year) + 1); shut(year); } if (e.stop) continue; out.push(e); for (const [k, v] of Object.entries(e.lines)) if (isYearly(books, k)) add(run, k, v); }

  let y = ''; let n = 0; for (const e of out) { if (e.day.slice(0, 4) !== y) { y = e.day.slice(0, 4); n = 0; } e.no = ++n; const off = Object.values(e.lines).reduce((s, v) => s + v, 0); if (off) wrong.push({ off, e }); }
  return { entries: out, start: start || out[0]?.day || today, set: !!start, cats, track, assets, loans, dep: worn, stock: bag, counts, byHand, stockAtStart: shelf, wrong, pay: !!d.extra, today };
}

// ---------------------------------------------------------------- التجميع
const opens = (e, from) => e.day < from || e.kind === 'opening' || (e.day === from && e.kind === 'year');
/** مجموع كل حساب في الفترة. إقفال السنة مش حركة. */
export function moved(books, from, to) { const m = {}; for (const e of books.entries) { if (e.day > to) break; if (!opens(e, from) && e.kind !== 'year') for (const k in e.lines) add(m, k, e.lines[k]); } return m; }
/** رصيد كل حساب آخر اليوم. */
export function balances(books, day) { const m = {}; for (const e of books.entries) { if (e.day > day) break; for (const k in e.lines) add(m, k, e.lines[k]); } return m; }

const accounts = (books, m) => Object.keys(m).filter((k) => m[k]).map((k) => ({ ...accountOf(books, k), v: m[k] })).sort((a, b) => a.code - b.code);
const sumOf = (rows) => rows.reduce((s, r) => s + r.v, 0);

/**
 * الأرباح والخسائر بترتيب معيار المحاسبة المصري رقم 1: إيراد النشاط، وتكلفته، ومجمل الربح، وبعده الإيرادات الأخرى والمصروفات والتمويل والضريبة.
 * كل بند موجب في مكانه. profit هو اللي فاضل بعد كل حاجة، وبيساوي التغيّر في حقوق الملكية من الشغل.
 */
export function profitLoss(books, from, to) {
  const all = accounts(books, moved(books, from, to)); const pick = (t, sign = 1) => all.filter((a) => a.type === t).map((a) => ({ ...a, v: sign * a.v }));
  const income = pick('income', -1); const less = pick('less'); const direct = pick('direct'); const other = pick('other', -1); const expense = pick('expense'); const finance = pick('finance'); const taxes = pick('taxes'); const partners = pick('partners');
  const net = sumOf(income) - sumOf(less); const gross = net - sumOf(direct); const run = gross + sumOf(other) - sumOf(expense); const pre = run - sumOf(finance); const before = pre - sumOf(taxes); const share = sumOf(partners);
  return { income, less, direct, other, expense, finance, taxes, partners, net, gross, run, pre, before, share, profit: before - share, revenue: net + sumOf(other), spent: sumOf(direct) + sumOf(expense) + sumOf(finance) + sumOf(taxes) };
}
/** الميزانية العمومية في يوم معيّن. الأصول موجبة، والالتزامات وحقوق الملكية موجبة. */
export function balanceSheet(books, day) {
  const m = balances(books, day); const all = accounts(books, m); let profit = 0; const by = { cash: [], asset: [], fixed: [], liab: [], own: [] };
  for (const a of all) if (YEARLY.has(a.type)) profit -= a.v; else if (a.type === 'liab' || a.type === 'equity') by[a.type === 'liab' ? 'liab' : 'own'].push({ ...a, v: -a.v }); else by[a.type].push(a);
  // حساب بقى عكس طبيعته: صاحب المركز صرف من جيبه أكتر من اللي معاه، أو مريض دفع زيادة. بيبان في مكانه الصح.
  const flip = (list, to) => { for (const a of [...list]) if (a.v < 0 && a.id !== 'dep') { list.splice(list.indexOf(a), 1); by[to].push({ ...a, v: -a.v, flipped: true }); } }; flip(by.cash, 'liab'); flip(by.asset, 'liab'); flip(by.liab, 'asset');
  const assets = sumOf(by.cash) + sumOf(by.asset) + sumOf(by.fixed); const liab = sumOf(by.liab); const equity = sumOf(by.own) + profit;
  return { ...by, profit, assets, owed: liab, equity, off: assets - liab - equity };
}
/** ميزان المراجعة: أول المدة، والحركة مدين ودائن، وآخر المدة. */
export function trialBalance(books, from, to) {
  const rows = {}; const row = (k) => (rows[k] ||= { open: 0, dr: 0, cr: 0 });
  for (const e of books.entries) { if (e.day > to) break; for (const k in e.lines) { const v = e.lines[k]; const r = row(k); if (opens(e, from)) r.open += v; else if (v > 0) r.dr += v; else r.cr -= v; } }
  const list = Object.entries(rows).map(([k, r]) => ({ ...accountOf(books, k), ...r, close: r.open + r.dr - r.cr })).filter((r) => r.open || r.dr || r.cr).sort((a, b) => a.code - b.code);
  const t = (f) => list.reduce((s, r) => s + f(r), 0); const pos = (v) => Math.max(0, v);
  return { rows: list, total: { openDr: t((r) => pos(r.open)), openCr: t((r) => pos(-r.open)), dr: t((r) => r.dr), cr: t((r) => r.cr), closeDr: t((r) => pos(r.close)), closeCr: t((r) => pos(-r.close)) } };
}
/** حركة حساب واحد أو أكتر، والرصيد بعد كل حركة. */
export function accountRows(books, ids, from, to) {
  const set = new Set(ids); let open = 0; const rows = [];
  for (const e of books.entries) { if (e.day > to) break; let v = 0; for (const k in e.lines) if (set.has(k)) v += e.lines[k]; if (opens(e, from)) open += v; else if (v) rows.push({ e, v }); }
  let bal = open; for (const r of rows) { bal += r.v; r.bal = bal; } return { open, rows, close: bal };
}

// التدفقات: كل قيد غيّر الكاش بيتوزّع على الطرف التاني بتاعه
const FLOW = { patients: 'patients', credit: 'patients', deferred: 'patients', refunds: 'patients', sales: 'patients', packages: 'patients', products: 'patients', fees: 'patients', discounts: 'patients', insurers: 'insurers', other_income: 'other', salaries: 'staff', advances: 'staff', wages: 'staff', commissions: 'staff', extras: 'staff', partners: 'staff',
  stock: 'stock', supplies: 'stock', cogs: 'stock', vat: 'tax', tax: 'tax', assets: 'assets', dep: 'assets', gain: 'assets', depreciation: 'assets', loans: 'loans', interest: 'loans', capital: 'owner', owner: 'owner', retained: 'owner' };
// تحصيل ومرتجع: المبلغ كله للمريض أو لشركة التأمين، حتى الجزء اللي فيه ضريبة
const WHOLE = { pay: 'patients', refund: 'patients', deposit: 'patients', deposit_back: 'patients', pay_insurer: 'insurers' };
export function cashFlow(books, from, to) {
  const isCash = (k) => CASH.includes(k); const g = {}; const cat = {}; const per = Object.fromEntries(CASH.map((k) => [k, { open: 0, in: 0, out: 0, close: 0 }]));
  for (const e of books.entries) {
    if (e.day > to) break; let c = 0; const first = opens(e, from);
    for (const k of CASH) { const v = e.lines[k] || 0; if (!v) continue; c += v; if (first) per[k].open += v; else if (v > 0) per[k].in += v; else per[k].out -= v; }
    if (first || !c) continue;
    if (WHOLE[e.kind]) { const f = e.lines.insurers ? 'insurers' : WHOLE[e.kind]; add(g, f, c); if (f === 'patients') add(g, c < 0 ? 'patients_back' : 'patients_in', c); continue; }
    for (const k in e.lines) if (!isCash(k)) { const v = -e.lines[k]; const f = FLOW[k] || 'expense'; add(g, f, v); if (f === 'expense') add(cat, k, v); if (f === 'patients') add(g, v < 0 ? 'patients_back' : 'patients_in', v); const s = f === 'assets' ? (c > 0 ? 'assets_sold' : 'assets_bought') : k === 'interest' ? 'interest' : f === 'loans' ? (v < 0 ? 'loans_out' : 'loans_in') : f === 'owner' ? (v < 0 ? 'owner_out' : 'owner_in') : null; if (s) add(g, s, v); }
  }
  for (const k of CASH) per[k].close = per[k].open + per[k].in - per[k].out;
  const v = (k) => g[k] || 0; const work = v('patients') + v('insurers') + v('other') + v('staff') + v('stock') + v('tax') + v('expense'); const invest = v('assets'); const finance = v('loans') + v('owner');
  const open = CASH.reduce((s, k) => s + per[k].open, 0); return { g, cat, per, work, invest, finance, change: work + invest + finance, open, close: open + work + invest + finance };
}
/** ليه الربح غير الكاش: من الربح للتغير في الفلوس، بند بند. */
export function profitToCash(books, from, to) {
  const m = moved(books, from, to); const p = profitLoss(books, from, to); const v = (k) => -(m[k] || 0);
  const rows = [['patients', v('patients')], ['insurers', v('insurers')], ['deferred', v('deferred')], ['credit', v('credit')], ['salaries', v('salaries')], ['advances', v('advances')], ['stock', v('stock')], ['bills', v('bills')], ['vat', v('vat')], ['dep', v('dep') + v('assets')], ['loans', v('loans')], ['owner', v('owner') + v('capital') + v('retained')]].filter((r) => r[1]);
  return { profit: p.profit, rows, change: p.profit + rows.reduce((s, r) => s + r[1], 0) };
}
/** التغيّر في حقوق الملكية لكل مكوّن: رأس المال، والمسحوبات، والأرباح المرحلة ومعاها ربح السنة. */
export function ownerEquity(books, from, to) {
  const open = { capital: 0, owner: 0, kept: 0 }; let put = 0; let took = 0; let kept = 0;
  for (const e of books.entries) { if (e.day > to) break; const before = opens(e, from); if (!before && e.kind === 'year') continue;
    for (const k in e.lines) { const eq = accountOf(books, k).type === 'equity'; const v = -e.lines[k]; if (before) { if (eq || isYearly(books, k)) open[k === 'capital' ? 'capital' : k === 'owner' ? 'owner' : 'kept'] += v; } else if (k === 'owner') took -= v; else if (k === 'retained') kept += v; else if (eq) put += v; } }
  const { profit } = profitLoss(books, from, to); const close = { capital: open.capital + put, owner: open.owner - took, kept: open.kept + kept + profit }; const all = (o) => o.capital + o.owner + o.kept;
  return { parts: { open, close }, open: all(open), put, took, kept, profit, close: all(close) };
}
/** القروض: المستحق خلال سنة من عدد أقساطها، والباقي طويل الأجل. قرض من غير عدد أقساط بيتحسب طويل الأجل، وunknown بتقول كده. */
export function loanSplit(books, day) {
  const left = -(balances(books, day).loans || 0); if (left <= 0) return { left: 0, soon: 0, later: 0, unknown: false }; const until = addMonths(day, 12); let soon = 0; let unknown = false;
  for (const l of books.loans || []) if (l.on <= day) { if (!(l.months > 0)) { unknown = true; continue; } const end = addMonths(l.on, l.months); if (end <= day) continue; let n = 0; for (let k = 1; k <= l.months; k++) { const due = addMonths(l.on, k); if (due > day && due <= until) n++; } soon += Math.round((l.v * n) / l.months); }
  soon = Math.min(left, soon); return { left, soon, later: left - soon, unknown };
}
