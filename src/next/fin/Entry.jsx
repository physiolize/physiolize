// الحركات اللي السيستم ما يقدرش يعرفها لوحده: أرصدة البداية، وفلوس صاحب المركز، والأجهزة، والقروض، والقيد اليدوي.
// اللي بيكتب بيملا كلام عادي، والمدين والدائن بيتكتبوا لوحدهم.
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { sync } from '../../lib/sync.js';
import { L } from '../../lib/i18n.js';
import { money, monthStart, today } from '../../lib/format.js';
import { round2 } from '../../lib/ledger.js';
import { ACCOUNTS } from '../../lib/books.js';
import { useClosed } from '../../components/Closing.jsx';
import { ForwardIcon, Input, Modal, Select, firstClick, useToast } from '../../components/ui.jsx';
import { T } from '../catalog.js';
import { HAND } from './reports.js';
import { day } from './words.js';

const HINT = { take_out: ['Amounts withdrawn by the owner for personal use', 'مبالغ سحبها صاحب المركز لحسابه الشخصي'], put_in: ['Amounts added by the owner or paid from personal funds', 'مبالغ أضافها صاحب المركز أو سددها من ماله'], transfer: ['A cash deposit in the bank or a withdrawal from it', 'إيداع نقدي في البنك أو سحب منه'], asset: ['A device, furniture or a computer', 'جهاز علاجي أو أثاث أو حاسب آلي'], bill: ['Rent or a supplier not paid yet', 'إيجار أو مستحقات مورد لم تُسدد بعد'], bill_paid: ['An expense recorded earlier as accrued', 'مصروف سبق تسجيله ضمن المستحقات'], loan_in: ['From a bank or a person', 'من بنك أو من شخص'], loan_out: ['The principal of an instalment and its interest', 'أصل القسط وفائدته'], tax: ['Amounts paid to the Tax Authority', 'ما سُدد إلى مصلحة الضرائب'], opening: ['Recorded once, on the first day of the accounts', 'تُسجل مرة واحدة في أول يوم للحسابات'], manual: ['For the accountant: debit and credit', 'للمحاسب: مدين ودائن'] };
const W = { required: () => T('This field is required.', 'هذا الحقل مطلوب.'), closed: () => T('The month of this date is closed.', 'شهر هذا التاريخ مغلق.'), save: () => T('Save', 'حفظ'), cancel: () => T('Cancel', 'إلغاء'), back: () => T('Back', 'رجوع'), remove: () => T('Remove', 'حذف'), date: () => T('Date', 'التاريخ'), amount: () => T('Amount', 'المبلغ'), source: () => T('Paid from', 'مصدر السداد'), into: () => T('Deposited in', 'أُودع في') };
const name = (k) => T(HAND[k][0], HAND[k][1]); const acc = (k) => T(ACCOUNTS[k].en, ACCOUNTS[k].ar); const n = (v) => round2(Number(v || 0));
const cashOptions = () => ['safe', 'bank', 'wallet'].map((k) => ({ value: k, label: acc(k) }));
const paidOptions = () => [...cashOptions(), { value: 'loans', label: T('Loan', 'قرض') }, { value: 'bills', label: T('Not paid yet (accrued)', 'لم يُسدد بعد (مستحق)') }, { value: 'capital', label: T('Paid by the owner, or owned previously', 'سدده صاحب المركز أو كان مملوكًا من قبل') }];
const OPEN = ['drawer', 'safe', 'bank', 'wallet', 'loans', 'bills'];

/** من القيد المحفوظ لخانات الفورم. */
function toForm(e) {
  const m = {}; for (const l of e.lines) m[l.account] = n(m[l.account]) + n(l.debit) - n(l.credit); const base = { on: e.entry_on, note: e.note || '' }; const plus = Object.keys(m).find((k) => m[k] > 0 && ['safe', 'bank', 'wallet'].includes(k)); const less = Object.keys(m).find((k) => m[k] < 0);
  switch (e.kind) {
    case 'opening': return { ...base, ...Object.fromEntries(OPEN.map((k) => [k, m[k] ? Math.abs(m[k]) : ''])), months: e.meta?.months || '' };
    case 'put_in': case 'loan_in': return { ...base, amount: m[plus], from: plus, months: e.meta?.months || '' };
    case 'transfer': return { ...base, amount: m[plus], to: plus, from: less };
    case 'asset': return { ...base, amount: m.assets, from: less, life: n(e.meta?.life) / 12, salvage: e.meta?.salvage || '', service: e.meta?.service_id || '', out_on: e.meta?.out_on || '', out_for: e.meta?.out_for || '', out_to: e.meta?.out_to || 'safe' };
    case 'loan_out': return { ...base, amount: m.loans, interest: m.interest || '', from: less };
    case 'bill': { const cat = Object.keys(m).find((k) => k.startsWith('x:')); return { ...base, amount: m[cat], cat: cat?.slice(2) }; }
    case 'manual': return { ...base, rows: e.lines.map((l) => ({ account: l.account, debit: l.debit || '', credit: l.credit || '' })) };
    default: return { ...base, amount: Math.abs(m[less]), from: less };
  }
}
/** من الفورم للقيد: { lines, meta } أو { error, field }. */
function toEntry(kind, f) {
  const D = (account, v) => ({ account, debit: n(v) }); const C = (account, v) => ({ account, credit: n(v) }); const a = n(f.amount); const need = { error: W.required(), field: 'amount' }; const months = Math.round(n(f.months)); const term = months > 0 ? { meta: { months } } : {};
  if (kind === 'opening') {
    const lines = [...OPEN.slice(0, 4).filter((k) => n(f[k]) > 0).map((k) => D(k, f[k])), ...OPEN.slice(4).filter((k) => n(f[k]) > 0).map((k) => C(k, f[k]))]; if (!lines.length) return { error: T('Enter at least one balance.', 'أدخل رصيدًا واحدًا على الأقل.'), field: 'bank' };
    const left = round2(lines.reduce((s, l) => s + n(l.debit) - n(l.credit), 0)); if (left) lines.push(left > 0 ? C('capital', left) : D('capital', -left)); return { lines, ...(n(f.loans) > 0 ? term : {}) };
  }
  if (kind === 'manual') {
    const rows = f.rows.filter((r) => r.account && (n(r.debit) || n(r.credit))); const dr = round2(rows.reduce((s, r) => s + n(r.debit), 0)); const cr = round2(rows.reduce((s, r) => s + n(r.credit), 0)); if (rows.length < 2) return { error: T('An entry requires at least two lines.', 'يلزم للقيد سطران على الأقل.'), field: 'rows' };
    if (rows.some((r) => n(r.debit) && n(r.credit))) return { error: T('Each line is either a debit or a credit.', 'كل سطر إما مدين وإما دائن.'), field: 'rows' }; if (dr !== cr) return { error: T(`Debit and credit differ by ${Math.abs(round2(dr - cr))}.`, `الفرق بين المدين والدائن ${Math.abs(round2(dr - cr))}.`), field: 'rows' };
    return { lines: rows.map((r) => (n(r.debit) ? D(r.account, r.debit) : C(r.account, r.credit))) };
  }
  if (!(a > 0)) return need;
  switch (kind) {
    case 'put_in': return { lines: [D(f.from, a), C('capital', a)] }; case 'take_out': return { lines: [D('owner', a), C(f.from, a)] }; case 'loan_in': return { lines: [D(f.from, a), C('loans', a)], ...term };
    case 'transfer': return f.from === f.to ? { error: T('Choose two different accounts.', 'اختر حسابين مختلفين.'), field: 'to' } : { lines: [D(f.to, a), C(f.from, a)] };
    case 'loan_out': { const i = n(f.interest); return { lines: [D('loans', a), ...(i > 0 ? [D('interest', i)] : []), C(f.from, round2(a + i))] }; }
    case 'bill': return f.cat ? { lines: [D(`x:${f.cat}`, a), C('bills', a)] } : { error: W.required(), field: 'cat' }; case 'bill_paid': return { lines: [D('bills', a), C(f.from, a)] }; case 'tax': return { lines: [D('vat', a), C(f.from, a)] };
    default: { // جهاز
      const life = Math.round(n(f.life) * 12); if (!f.note?.trim()) return { error: W.required(), field: 'note' }; if (!(life > 0)) return { error: W.required(), field: 'life' }; if (n(f.salvage) >= a) return { error: T('It must be less than the cost.', 'يجب أن تقل عن التكلفة.'), field: 'salvage' }; if (f.out_on && f.out_on < f.on) return { error: T('This date is before the purchase.', 'هذا التاريخ سابق لتاريخ الشراء.'), field: 'out_on' };
      return { lines: [D('assets', a), C(f.from, a)], meta: { life, ...(n(f.salvage) ? { salvage: n(f.salvage) } : {}), ...(f.service ? { service_id: f.service } : {}), ...(f.out_on ? { out_on: f.out_on, out_for: n(f.out_for), out_to: f.out_to || 'safe' } : {}) } };
    }
  }
}

function Choices({ onPick, book }) {
  const { clinic } = useApp(); const list = ['take_out', 'put_in', 'transfer', 'asset', 'bill', 'bill_paid', 'loan_in', 'loan_out', ...(clinic?.vat_enabled ? ['tax'] : []), ...(book?.b.set ? [] : ['opening']), 'manual'];
  return <ul className="-mx-2">{list.map((k) => <li key={k}><button type="button" className="w-full flex items-center gap-3 text-start px-2 py-2.5 rounded-field hover:bg-ink-100 dark:hover:bg-night-elevated" onClick={() => onPick(k)}><span className="flex-1"><span className="block text-label title">{name(k)}</span><span className="block text-body-s muted">{T(HINT[k][0], HINT[k][1])}</span></span><ForwardIcon size={18} className="subtle shrink-0" aria-hidden="true" /></button></li>)}</ul>;
}

function Manual({ f, setF, error, cats, cur }) {
  const accounts = [...['safe', 'bank', 'wallet', 'bills', 'loans', 'vat', 'salaries', 'capital', 'owner', 'other_income', 'interest', 'tax'].map((k) => ({ value: k, label: acc(k) })), ...cats.map((c) => ({ value: `x:${c.id}`, label: L(c) }))]; const put = (i, patch) => setF({ ...f, rows: f.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }); const sum = (k) => round2(f.rows.reduce((s, r) => s + n(r[k]), 0)); const dr = sum('debit'); const cr = sum('credit');
  return (
    <div className="col-span-2 space-y-2">
      <div className="grid grid-cols-[minmax(0,1fr)_92px_92px_36px] gap-2 text-caption muted"><span>{T('Account', 'الحساب')}</span><span>{T('Debit', 'مدين')}</span><span>{T('Credit', 'دائن')}</span><span /></div>
      {f.rows.map((r, i) => <div key={i} className="grid grid-cols-[minmax(0,1fr)_92px_92px_36px] gap-2 items-center"><select className="field" value={r.account} aria-label={T('Account', 'الحساب')} onChange={(e) => put(i, { account: e.target.value })}><option value="">{T('Choose…', 'اختر…')}</option>{accounts.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</select>
        <Input type="number" value={r.debit} aria-label={T('Debit', 'مدين')} onChange={(e) => put(i, { debit: e.target.value, credit: '' })} /><Input type="number" value={r.credit} aria-label={T('Credit', 'دائن')} onChange={(e) => put(i, { credit: e.target.value, debit: '' })} />
        {f.rows.length > 2 ? <button type="button" className="btn-ghost btn-icon" onClick={() => setF({ ...f, rows: f.rows.filter((_, j) => j !== i) })} aria-label={W.remove()}><Trash2 size={16} /></button> : <span />}</div>)}
      <div className="flex flex-wrap items-center justify-between gap-2"><button type="button" className="btn-ghost btn-sm" onClick={() => setF({ ...f, rows: [...f.rows, { account: '', debit: '', credit: '' }] })}><Plus size={16} />{T('Add a line', 'إضافة سطر')}</button><span className="text-body-s tabular">{T('Debit', 'مدين')} {money(dr, cur)} · {T('Credit', 'دائن')} {money(cr, cur)}</span></div>
      {error && <p className="error-text" role="alert">{error}</p>}
      <p className="hint">{T('The accounts of patients, insurance companies, packages, inventory and the cash drawer are not listed, because they are calculated from their own screens.', 'لا تظهر هنا حسابات المرضى وشركات التأمين والباقات والمخزون والخزينة، لأنها تُحتسب من شاشاتها.')}</p>
    </div>
  );
}

/** kind: نوع الحركة، وفاضي = يختار. entry: تعديل حركة محفوظة. */
export function EntryDialog({ kind: first, entry, book, onClose }) {
  const { clinic } = useApp(); const cur = clinic?.currency; const cats = useTable('expense_categories'); const { services } = useLookups(); const closedIn = useClosed(); const toast = useToast(); const [kind, setKind] = useState(entry?.kind || first || ''); const [sure, setSure] = useState(false); const [bad, setBad] = useState({});
  const [f, setF] = useState(() => (entry ? toForm(entry) : { on: first === 'opening' ? monthStart() : today(), note: '', amount: '', from: 'safe', to: 'bank', life: 5, cat: cats[0]?.id || '', rows: [{ account: '', debit: '', credit: '' }, { account: '', debit: '', credit: '' }] }));
  const pick = (k) => { setKind(k); setBad({}); if (k === 'opening') setF({ ...f, on: monthStart() }); }; const set = (k) => (e) => { setBad({}); setF({ ...f, [k]: e.target.value }); };
  if (!kind) return <Modal title={T('New entry', 'تسجيل قيد')} onClose={onClose}><Choices onPick={pick} book={book} /></Modal>;
  const shut = (d) => (d && closedIn.month(d) ? W.closed() : ''); const old = !!entry && kind === 'asset' && !!shut(entry.entry_on); const start = book?.b.set ? book.b.start : null;
  const save = () => {
    const blocked = !old && (shut(f.on) || (entry && shut(entry.entry_on))); if (!f.on || blocked) return setBad({ on: blocked || W.required() }); if (f.on > today()) return setBad({ on: T('This date is in the future.', 'هذا التاريخ لم يحل بعد.') });
    if (start && f.on < start && !['asset', 'opening'].includes(kind)) return setBad({ on: T(`The accounts start on ${day(start)}. Choose a later date.`, `تبدأ الحسابات في ${day(start)}. اختر تاريخًا لاحقًا.`) });
    const out = toEntry(kind, f); if (out.error) return setBad({ [out.field]: out.error }); if (kind === 'asset' && f.out_on && shut(f.out_on) && f.out_on !== entry?.meta?.out_on) return setBad({ out_on: shut(f.out_on) }); if (!firstClick('ledger')) return undefined;
    const row = { kind, entry_on: f.on, note: f.note?.trim() || null, lines: out.lines, meta: out.meta || {} }; if (entry) sync.update('ledger_entries', entry.id, row); else sync.insert('ledger_entries', row); toast(T('Saved', 'تم الحفظ')); onClose(); return undefined;
  };
  const drop = () => { const b = shut(entry.entry_on); if (b) return setBad({ on: b }); if (!sure) return setSure(true); sync.softDelete('ledger_entries', entry.id); toast(T('Removed', 'تم الحذف')); onClose(); return undefined; };
  const amount = (label = W.amount(), k = 'amount', extra = {}) => <Input label={label} type="number" min="0" step="0.01" value={f[k] ?? ''} onChange={set(k)} error={bad[k]} {...extra} />; const from = (label, k = 'from', options = cashOptions()) => <Select label={label} value={f[k]} onChange={set(k)} options={options} error={bad[k]} />;
  const date = <Input label={kind === 'opening' ? T('Accounts start on', 'تاريخ بدء الحسابات') : W.date()} type="date" max={today()} value={f.on} onChange={set('on')} error={bad.on} />; const months = <Input label={T('Monthly instalments (optional)', 'عدد الأقساط الشهرية (اختياري)')} hint={T('Separates what is due within a year in the balance sheet.', 'لفصل المستحق خلال سنة في الميزانية.')} type="number" min="0" value={f.months || ''} onChange={set('months')} />; const note = (label = T('Description', 'البيان'), extra = {}) => <Input label={label} value={f.note} onChange={set('note')} error={bad.note} className="col-span-2" {...extra} />;
  const FORM = {
    opening: () => <><div className="col-span-2">{date}</div>{amount(acc('drawer'), 'drawer')}{amount(acc('safe'), 'safe')}{amount(acc('bank'), 'bank')}{amount(acc('wallet'), 'wallet')}{amount(acc('bills'), 'bills')}{amount(T('Outstanding loans', 'القروض القائمة'), 'loans')}{n(f.loans) > 0 && <div className="col-span-2">{months}</div>}
      <p className="hint col-span-2">{T('Enter the balances at the start of that day. Amounts due from patients and insurance companies, packages, inventory and fixed assets are calculated by the system.', 'أدخل الأرصدة في بداية ذلك اليوم. أما مديونية المرضى وشركات التأمين والباقات والمخزون والأصول الثابتة فيحتسبها النظام.')}</p></>,
    put_in: () => <>{amount()}{date}{from(W.into())}{note(undefined, { className: '' })}</>, take_out: () => <>{amount()}{date}{from(T('Withdrawn from', 'سُحب من'))}{note(undefined, { className: '' })}</>, transfer: () => <>{amount()}{date}{from(T('From', 'من'))}{from(T('To', 'إلى'), 'to')}{note()}</>,
    asset: () => <>{note(T('Asset', 'اسم الأصل'))}{old ? <p className="hint col-span-2">{T(`Purchased on ${day(f.on)} for ${money(f.amount, cur)}, in a closed month. Only its sale or disposal can be recorded.`, `اشتُري في ${day(f.on)} بمبلغ ${money(f.amount, cur)}، وشهر الشراء مغلق، فلا يُسجل إلا بيعه أو استبعاده.`)}</p> : <>{amount(T('Cost', 'التكلفة'))}{date}{from(W.source(), 'from', paidOptions())}<Input label={T('Useful life (years)', 'العمر الإنتاجي (بالسنوات)')} type="number" min="0" value={f.life} onChange={set('life')} error={bad.life} />{amount(T('Residual value (if any)', 'القيمة التخريدية (إن وُجدت)'), 'salvage')}<Select className="col-span-2" label={T('Service it is used for (optional)', 'الخدمة التي يعمل فيها (اختياري)')} hint={T('To show how much of its cost has been recovered.', 'لبيان ما استُرد من تكلفته.')} placeholder="—" value={f.service || ''} onChange={set('service')} options={services.filter((s) => s.active !== false).map((s) => ({ value: s.id, label: L(s) }))} /></>}
      {entry && <><Input label={T('Date of sale or disposal', 'تاريخ البيع أو الاستبعاد')} type="date" max={today()} value={f.out_on} onChange={set('out_on')} error={bad.out_on} />{f.out_on && <>{amount(T('Sale proceeds', 'قيمة البيع'), 'out_for')}{from(W.into(), 'out_to')}</>}</>}
      <p className="hint col-span-2">{T('Its cost is charged as monthly depreciation over these years.', 'تُحمّل تكلفته إهلاكًا شهريًا على هذه السنوات.')}</p></>,
    loan_in: () => <>{amount()}{date}{from(W.into())}{note(T('Lender', 'الجهة المقرضة'), { className: '' })}<div className="col-span-2">{months}</div></>, loan_out: () => <>{amount(T('Principal', 'أصل القسط'))}{amount(T('Interest', 'الفائدة'), 'interest')}{from(W.source())}{date}{note()}</>,
    bill: () => <>{amount()}<Select label={T('Expense item', 'بند المصروف')} value={f.cat} onChange={set('cat')} options={cats.map((c) => ({ value: c.id, label: L(c) }))} error={bad.cat} />{date}{note(T('Payable to', 'الجهة المستحقة'), { className: '' })}<p className="hint col-span-2">{T('It is charged as an expense on this date and shown as a liability until it is paid.', 'يُحمّل مصروفًا في هذا التاريخ، ويظهر ضمن الالتزامات إلى حين سداده.')}</p></>, bill_paid: () => <>{amount()}{date}{from(W.source())}{note(T('Paid to', 'الجهة المسدد إليها'), { className: '' })}</>, tax: () => <>{amount()}{date}{from(W.source())}{note(undefined, { className: '' })}</>,
    manual: () => <><Manual f={f} setF={(v) => { setBad({}); setF(v); }} error={bad.rows} cats={cats} cur={cur} />{date}{note(undefined, { className: '' })}</>,
  };
  return (
    <Modal title={name(kind)} onClose={onClose} wide={kind === 'manual'} footer={<>{entry && !old && <button type="button" className="btn-danger btn-md me-auto" onClick={drop}>{sure ? T('Confirm removal', 'تأكيد الحذف') : W.remove()}</button>}<button type="button" className="btn-secondary btn-md" onClick={!entry && first === '' ? () => setKind('') : onClose}>{!entry && first === '' ? W.back() : W.cancel()}</button><button type="button" className="btn-primary btn-md" onClick={save}>{W.save()}</button></>}>
      <div className="grid grid-cols-2 gap-3">{FORM[kind]()}</div>
    </Modal>
  );
}
