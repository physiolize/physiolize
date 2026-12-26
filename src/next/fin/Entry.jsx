// الحركات اللي السيستم ما يقدرش يعرفها لوحده: أرصدة البداية، وفلوس صاحب المركز، والأجهزة، والقروض، والقيد اليدوي.
// اللي بيكتب بيملا كلام عادي، والمدين والدائن بيتكتبوا لوحدهم.
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useApp, useLookups, useTable } from '../../lib/app.jsx';
import { sync } from '../../lib/sync.js';
import { L, t } from '../../lib/i18n.js';
import { fmtDate, money, monthStart, today } from '../../lib/format.js';
import { round2 } from '../../lib/ledger.js';
import { ACCOUNTS } from '../../lib/books.js';
import { useClosed } from '../../components/Closing.jsx';
import { ForwardIcon, Input, Modal, Select, firstClick, useToast } from '../../components/ui.jsx';
import { T } from '../catalog.js';
import { HAND } from './reports.js';

const HINT = { take_out: ['For themselves, from cash or the bank', 'لنفسه، من الكاش أو البنك'], put_in: ['Added money, or paid from their pocket', 'زوّد فلوس في المركز'], transfer: ['Put cash in the bank or took it out', 'إيداع كاش في البنك أو سحب منه'], asset: ['A bed, a device, a computer', 'سرير أو جهاز أو كمبيوتر'], bill: ['Rent or a supplier still to be paid', 'إيجار أو مورّد لسه له فلوس'], bill_paid: ['One that was written as not paid', 'كانت متسجّلة علينا واتدفعت'], loan_in: ['From a bank or a person', 'من بنك أو من حد'], loan_out: ['An instalment and its interest', 'القسط وفايدته'], tax: ['What was handed over to the tax office', 'اللي اتدفع لمصلحة الضرايب'], opening: ['Written once, on the first day of the accounts', 'بتتكتب مرة واحدة، في أول يوم للحسابات'], manual: ['For the accountant: debit and credit', 'للمحاسب: مدين ودائن'] };
const name = (k) => T(HAND[k][0], HAND[k][1]); const acc = (k) => T(ACCOUNTS[k].en, ACCOUNTS[k].ar); const n = (v) => round2(Number(v || 0));
const cashOptions = () => ['safe', 'bank', 'wallet'].map((k) => ({ value: k, label: acc(k) }));
const paidOptions = () => [...cashOptions(), { value: 'loans', label: T('A loan', 'من قرض') }, { value: 'bills', label: T('Not paid yet', 'لسه ما اتدفعش') }, { value: 'capital', label: T('The owner paid, or it is old', 'صاحب المركز دفعه، أو جهاز قديم') }];
const OPEN = ['drawer', 'safe', 'bank', 'wallet', 'loans', 'bills'];

/** من القيد المحفوظ لخانات الفورم. */
function toForm(e) {
  const m = {}; for (const l of e.lines) m[l.account] = n(m[l.account]) + n(l.debit) - n(l.credit); const base = { on: e.entry_on, note: e.note || '' }; const plus = Object.keys(m).find((k) => m[k] > 0 && ['safe', 'bank', 'wallet'].includes(k)); const less = Object.keys(m).find((k) => m[k] < 0);
  switch (e.kind) {
    case 'opening': return { ...base, ...Object.fromEntries(OPEN.map((k) => [k, m[k] ? Math.abs(m[k]) : ''])) };
    case 'put_in': case 'loan_in': return { ...base, amount: m[plus], from: plus };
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
  const D = (account, v) => ({ account, debit: n(v) }); const C = (account, v) => ({ account, credit: n(v) }); const a = n(f.amount); const need = { error: t('required'), field: 'amount' };
  if (kind === 'opening') {
    const lines = [...OPEN.slice(0, 4).filter((k) => n(f[k]) > 0).map((k) => D(k, f[k])), ...OPEN.slice(4).filter((k) => n(f[k]) > 0).map((k) => C(k, f[k]))]; if (!lines.length) return { error: T('Write at least one balance.', 'اكتب رصيد واحد على الأقل.'), field: 'bank' };
    const left = round2(lines.reduce((s, l) => s + n(l.debit) - n(l.credit), 0)); if (left) lines.push(left > 0 ? C('capital', left) : D('capital', -left)); return { lines };
  }
  if (kind === 'manual') {
    const rows = f.rows.filter((r) => r.account && (n(r.debit) || n(r.credit))); const dr = round2(rows.reduce((s, r) => s + n(r.debit), 0)); const cr = round2(rows.reduce((s, r) => s + n(r.credit), 0)); if (rows.length < 2) return { error: T('An entry needs two lines at least.', 'القيد محتاج سطرين على الأقل.'), field: 'rows' };
    if (rows.some((r) => n(r.debit) && n(r.credit))) return { error: T('Each line is either a debit or a credit.', 'كل سطر مدين أو دائن، مش الاتنين.'), field: 'rows' }; if (dr !== cr) return { error: T(`Debit and credit differ by ${Math.abs(round2(dr - cr))}.`, `المدين والدائن بينهم فرق ${Math.abs(round2(dr - cr))}.`), field: 'rows' };
    return { lines: rows.map((r) => (n(r.debit) ? D(r.account, r.debit) : C(r.account, r.credit))) };
  }
  if (!(a > 0)) return need;
  switch (kind) {
    case 'put_in': return { lines: [D(f.from, a), C('capital', a)] }; case 'take_out': return { lines: [D('owner', a), C(f.from, a)] }; case 'loan_in': return { lines: [D(f.from, a), C('loans', a)] };
    case 'transfer': return f.from === f.to ? { error: T('Choose two different accounts.', 'اختار حسابين مختلفين.'), field: 'to' } : { lines: [D(f.to, a), C(f.from, a)] };
    case 'loan_out': { const i = n(f.interest); return { lines: [D('loans', a), ...(i > 0 ? [D('interest', i)] : []), C(f.from, round2(a + i))] }; }
    case 'bill': return f.cat ? { lines: [D(`x:${f.cat}`, a), C('bills', a)] } : { error: t('required'), field: 'cat' }; case 'bill_paid': return { lines: [D('bills', a), C(f.from, a)] }; case 'tax': return { lines: [D('vat', a), C(f.from, a)] };
    default: { // جهاز
      const life = Math.round(n(f.life) * 12); if (!f.note?.trim()) return { error: t('required'), field: 'note' }; if (!(life > 0)) return { error: t('required'), field: 'life' }; if (n(f.salvage) >= a) return { error: T('It must be less than the price.', 'لازم تبقى أقل من تمنه.'), field: 'salvage' }; if (f.out_on && f.out_on < f.on) return { error: T('That is before it was bought.', 'ده قبل ما يتشرى.'), field: 'out_on' };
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
      {f.rows.map((r, i) => <div key={i} className="grid grid-cols-[minmax(0,1fr)_92px_92px_36px] gap-2 items-center"><select className="field" value={r.account} aria-label={T('Account', 'الحساب')} onChange={(e) => put(i, { account: e.target.value })}><option value="">{t('choose')}</option>{accounts.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</select>
        <Input type="number" value={r.debit} aria-label={T('Debit', 'مدين')} onChange={(e) => put(i, { debit: e.target.value, credit: '' })} /><Input type="number" value={r.credit} aria-label={T('Credit', 'دائن')} onChange={(e) => put(i, { credit: e.target.value, debit: '' })} />
        {f.rows.length > 2 ? <button type="button" className="btn-ghost btn-icon" onClick={() => setF({ ...f, rows: f.rows.filter((_, j) => j !== i) })} aria-label={t('remove')}><Trash2 size={16} /></button> : <span />}</div>)}
      <div className="flex flex-wrap items-center justify-between gap-2"><button type="button" className="btn-ghost btn-sm" onClick={() => setF({ ...f, rows: [...f.rows, { account: '', debit: '', credit: '' }] })}><Plus size={16} />{t('add_row')}</button><span className="text-body-s tabular">{T('Debit', 'مدين')} {money(dr, cur)} · {T('Credit', 'دائن')} {money(cr, cur)}</span></div>
      {error && <p className="error-text" role="alert">{error}</p>}
      <p className="hint">{T('Patients, insurers, packages, stock and the drawer are not here: they are counted from their own screens.', 'المرضى والتأمين والباقات والمخزن والدرج مش هنا، بيتحسبوا من شاشاتهم.')}</p>
    </div>
  );
}

/** kind: نوع الحركة، وفاضي = يختار. entry: تعديل حركة محفوظة. */
export function EntryDialog({ kind: first, entry, book, onClose }) {
  const { clinic } = useApp(); const cur = clinic?.currency; const cats = useTable('expense_categories'); const { services } = useLookups(); const closedIn = useClosed(); const toast = useToast(); const [kind, setKind] = useState(entry?.kind || first || ''); const [sure, setSure] = useState(false); const [bad, setBad] = useState({});
  const [f, setF] = useState(() => (entry ? toForm(entry) : { on: first === 'opening' ? monthStart() : today(), note: '', amount: '', from: 'safe', to: 'bank', life: 5, cat: cats[0]?.id || '', rows: [{ account: '', debit: '', credit: '' }, { account: '', debit: '', credit: '' }] }));
  const pick = (k) => { setKind(k); setBad({}); if (k === 'opening') setF({ ...f, on: monthStart() }); }; const set = (k) => (e) => { setBad({}); setF({ ...f, [k]: e.target.value }); };
  if (!kind) return <Modal title={T('Write a move', 'سجّل حركة')} onClose={onClose}><Choices onPick={pick} book={book} /></Modal>;
  const shut = (d) => (d && closedIn.month(d) ? t('month_closed_msg') : ''); const old = !!entry && kind === 'asset' && !!shut(entry.entry_on); const start = book?.b.set ? book.b.start : null;
  const save = () => {
    const blocked = !old && (shut(f.on) || (entry && shut(entry.entry_on))); if (!f.on || blocked) return setBad({ on: blocked || t('required') }); if (f.on > today()) return setBad({ on: T('This date has not come yet.', 'التاريخ ده لسه ما جاش.') });
    if (start && f.on < start && !['asset', 'opening'].includes(kind)) return setBad({ on: T(`The accounts start on ${fmtDate(start)}. Pick a later date.`, `الحسابات بتبدأ من ${fmtDate(start)}. اختار تاريخ بعده.`) });
    const out = toEntry(kind, f); if (out.error) return setBad({ [out.field]: out.error }); if (kind === 'asset' && f.out_on && shut(f.out_on) && f.out_on !== entry?.meta?.out_on) return setBad({ out_on: shut(f.out_on) }); if (!firstClick('ledger')) return undefined;
    const row = { kind, entry_on: f.on, note: f.note?.trim() || null, lines: out.lines, meta: out.meta || {} }; if (entry) sync.update('ledger_entries', entry.id, row); else sync.insert('ledger_entries', row); toast(t('saved')); onClose(); return undefined;
  };
  const drop = () => { const b = shut(entry.entry_on); if (b) return setBad({ on: b }); if (!sure) return setSure(true); sync.softDelete('ledger_entries', entry.id); toast(T('Removed', 'اتمسحت')); onClose(); return undefined; };
  const amount = (label = t('amount'), k = 'amount', extra = {}) => <Input label={label} type="number" min="0" step="0.01" value={f[k] ?? ''} onChange={set(k)} error={bad[k]} {...extra} />; const from = (label, k = 'from', options = cashOptions()) => <Select label={label} value={f[k]} onChange={set(k)} options={options} error={bad[k]} />;
  const date = <Input label={kind === 'opening' ? T('The accounts start on', 'أول يوم في الحسابات') : t('date')} type="date" max={today()} value={f.on} onChange={set('on')} error={bad.on} />; const note = (label = T('Note', 'ملاحظة'), extra = {}) => <Input label={label} value={f.note} onChange={set('note')} error={bad.note} className="col-span-2" {...extra} />;
  const FORM = {
    opening: () => <><div className="col-span-2">{date}</div>{amount(T('Cash in the drawer', 'كاش في الدرج'), 'drawer')}{amount(T('Cash outside it', 'كاش بره الدرج'), 'safe')}{amount(T('In the bank', 'في البنك'), 'bank')}{amount(T('In the wallet', 'في المحفظة'), 'wallet')}{amount(T('Loans still to repay', 'قروض لسه عليك'), 'loans')}{amount(T('Bills still to pay', 'فواتير لسه عليك'), 'bills')}
      <p className="hint col-span-2">{T('Write what was there on the morning of that day. Patients\' debts, insurers, packages, stock and equipment are already known.', 'اكتب اللي كان موجود صباح اليوم ده. ديون المرضى والتأمين والباقات والمخزن والأجهزة السيستم عارفها لوحده.')}</p></>,
    put_in: () => <>{amount()}{date}{from(T('Went into', 'دخلت في'))}{note(undefined, { className: '' })}</>, take_out: () => <>{amount()}{date}{from(T('Taken from', 'اتسحبت من'))}{note(undefined, { className: '' })}</>, transfer: () => <>{amount()}{date}{from(T('From', 'من'))}{from(T('To', 'إلى'), 'to')}{note()}</>,
    asset: () => <>{note(T('What is it', 'اسم الجهاز'))}{old ? <p className="hint col-span-2">{T(`Bought ${fmtDate(f.on)} for ${money(f.amount, cur)}, in a month that is closed. Only selling or retiring it can be written.`, `اتشرى ${fmtDate(f.on)} بـ ${money(f.amount, cur)}، وشهره اتقفل. اللي ينفع يتكتب إنه اتباع أو خرج من الخدمة.`)}</p> : <>{amount(T('Price', 'تمنه'))}{date}{from(T('Paid from', 'اتدفع من'), 'from', paidOptions())}<Input label={T('Works for (years)', 'هيشتغل كام سنة')} type="number" min="0" value={f.life} onChange={set('life')} error={bad.life} />{amount(T('Worth at the end (if any)', 'قيمته في الآخر (لو ليه)'), 'salvage')}<Select className="col-span-2" label={T('Works in a service (optional)', 'بيشتغل في خدمة (اختياري)')} hint={T('To see how much of its price it has brought back.', 'عشان تعرف رجّع كام من تمنه.')} placeholder="—" value={f.service || ''} onChange={set('service')} options={services.filter((s) => s.active !== false).map((s) => ({ value: s.id, label: L(s) }))} /></>}
      {entry && <><Input label={T('Sold or retired on', 'اتباع أو خرج يوم')} type="date" max={today()} value={f.out_on} onChange={set('out_on')} error={bad.out_on} />{f.out_on && <>{amount(T('Sold for', 'اتباع بكام'), 'out_for')}{from(T('Money went into', 'الفلوس دخلت في'), 'out_to')}</>}</>}
      <p className="hint col-span-2">{T('Its price is spread over these years as depreciation, month by month.', 'تمنه بيتوزّع على السنين دي إهلاك، شهر بشهر.')}</p></>,
    loan_in: () => <>{amount()}{date}{from(T('Went into', 'دخلت في'))}{note(T('From whom', 'من مين'), { className: '' })}</>, loan_out: () => <>{amount(T('Off the loan', 'من أصل القرض'))}{amount(T('Interest', 'فايدة'), 'interest')}{from(T('Paid from', 'اتدفع من'))}{date}{note()}</>,
    bill: () => <>{amount()}<Select label={t('category')} value={f.cat} onChange={set('cat')} options={cats.map((c) => ({ value: c.id, label: L(c) }))} error={bad.cat} />{date}{note(T('To whom', 'لمين'), { className: '' })}<p className="hint col-span-2">{T('It counts as an expense today and as money you owe until it is paid.', 'بتتحسب مصروف من النهارده، وفلوس عليك لحد ما تتدفع.')}</p></>, bill_paid: () => <>{amount()}{date}{from(T('Paid from', 'اتدفع من'))}{note(T('To whom', 'لمين'), { className: '' })}</>, tax: () => <>{amount()}{date}{from(T('Paid from', 'اتدفع من'))}{note(undefined, { className: '' })}</>,
    manual: () => <><Manual f={f} setF={(v) => { setBad({}); setF(v); }} error={bad.rows} cats={cats} cur={cur} />{date}{note(undefined, { className: '' })}</>,
  };
  return (
    <Modal title={name(kind)} onClose={onClose} wide={kind === 'manual'} footer={<>{entry && !old && <button type="button" className="btn-danger btn-md me-auto" onClick={drop}>{sure ? T('Yes, remove it', 'أيوه امسحها') : t('remove')}</button>}<button type="button" className="btn-secondary btn-md" onClick={!entry && first === '' ? () => setKind('') : onClose}>{!entry && first === '' ? t('back') : t('cancel')}</button><button type="button" className="btn-primary btn-md" onClick={save}>{t('save')}</button></>}>
      <div className="grid grid-cols-2 gap-3">{FORM[kind]()}</div>
    </Modal>
  );
}
