// ورق للطباعة: كشف حساب، جدول اليوم، ومطالبة شهر لشركة تأمين
import { useState } from 'react';
import { useApp, useTable, useLookups, useRow } from '../lib/app.jsx';
import { tp, L } from '../lib/i18n.js';
import { DateField } from '../components/DateField.jsx';
import { addDays, addMonths, fmtDate, fmtTime, localDateOf, money, monthStart, patientName, personName, today } from '../lib/format.js';
import { round2 } from '../lib/ledger.js';
import { inBranch } from '../lib/branch.js';
import { claimsOf, statementRows } from './money.jsx';
import { T } from './catalog.js';

const TH = ({ children }) => <th className="text-start py-1.5 pe-2">{children}</th>;
export function Statement({ id, Sheet }) {
  const p = useRow('patients', id); const { clinic, can } = useApp(); const invoices = useTable('invoices'); const payments = useTable('payments'); const credits = useTable('patient_credits'); const [r, setR] = useState({ from: addMonths(monthStart(), -11), to: today() }); const cur = clinic?.currency;
  if (!p || !can('billing.view')) return null; const s = statementRows({ pid: id, invoices, payments, credits, ...r, paper: true });
  return (
    <><div className="max-w-3xl mx-auto px-4 pt-4 flex gap-3 no-print">{['from', 'to'].map((k) => <label key={k} className="text-body-s">{k === 'from' ? T('From', 'من') : T('To', 'إلى')} <DateField required className="field w-auto inline-block" value={r[k]} onChange={(e) => e.target.value && setR({ ...r, [k]: e.target.value })} /></label>)}</div>
      <Sheet title={T('Statement of account', 'كشف حساب')}><p className="text-body mb-1">{patientName(p)} · <span className="ltr">{p.file_number}</span></p><p className="text-body-s text-ink-600 mb-5">{T(`From ${fmtDate(r.from)} to ${fmtDate(r.to)}`, `عن الفترة من ${fmtDate(r.from)} إلى ${fmtDate(r.to)}`)}</p>
        <table className="w-full text-body-s border-collapse"><thead><tr className="border-b border-ink-300"><TH>{tp('date')}</TH><TH>{tp('details')}</TH><TH>{T('Charged', 'المستحق')}</TH><TH>{T('Paid', 'المسدد')}</TH><TH>{T('Balance', 'الرصيد')}</TH></tr></thead>
          <tbody>{s.opening !== 0 && <tr className="border-b border-ink-100"><td /><td className="py-1.5">{T('Brought forward', 'رصيد سابق')}</td><td /><td /><td className="tabular">{money(s.opening, cur)}</td></tr>}
            {s.rows.map((x, i) => <tr key={i} className="border-b border-ink-100"><td className="py-1.5 pe-2 whitespace-nowrap">{fmtDate(x.day)}</td><td>{x.text}</td><td className="tabular">{x.plus ? money(x.plus, cur) : ''}</td><td className="tabular">{x.minus ? money(x.minus, cur) : ''}</td><td className="tabular">{money(x.balance, cur)}</td></tr>)}</tbody></table>
        <p className="text-title-3 mt-5 text-end">{s.closing >= 0 ? tp('balance_due') : T('In credit', 'رصيد للمريض')}: <span className="tabular">{money(Math.abs(s.closing), cur)}</span></p></Sheet></>
  );
}
export function DaySheet({ id, Sheet }) {
  const { can } = useApp(); const appts = useTable('appointments').filter((a) => localDateOf(a.starts_at) === id && a.status !== 'cancelled' && inBranch(a)).sort((a, b) => a.starts_at.localeCompare(b.starts_at)); const rooms = useTable('resources'); const { staffById, patientById, serviceById } = useLookups();
  if (!can('schedule.view')) return null; const groups = {}; for (const a of appts) (groups[a.therapist_id || ''] ||= []).push(a);
  return (
    <Sheet title={`${T('Schedule', 'جدول المواعيد')} · ${fmtDate(id, 'long')}`}>
      {!appts.length && <p>{T('No visits', 'لا توجد مواعيد')}</p>}
      {Object.entries(groups).map(([m, list]) => <section key={m} className="mb-6 break-inside-avoid"><h2 className="text-title-3 mb-2">{m ? personName(staffById[m]) : tp('unassigned')} ({list.length})</h2>
        <table className="w-full text-body-s border-collapse"><thead><tr className="border-b border-ink-300"><TH>{tp('start_time')}</TH><TH>{tp('patient')}</TH><TH>{tp('phone')}</TH><TH>{tp('service')}</TH><TH>{tp('notes')}</TH></tr></thead>
          <tbody>{list.map((a) => <tr key={a.id} className="border-b border-ink-100 align-top"><td className="py-1.5 pe-2 whitespace-nowrap">{fmtTime(a.starts_at)}</td><td>{patientName(patientById[a.patient_id])}</td><td className="ltr text-start">{patientById[a.patient_id]?.phone}</td><td>{[L(serviceById[a.service_id]) || tp(`kind_${a.kind}`), ...(a.resource_ids || []).map((r) => L(rooms.find((x) => x.id === r)))].filter(Boolean).join(' · ')}</td><td className="w-1/5">{a.notes}</td></tr>)}</tbody></table></section>)}
    </Sheet>
  );
}
export function ClaimSheet({ id, Sheet }) {
  const { clinic, can } = useApp(); const month = `${new URLSearchParams(window.location.search).get('month') || today().slice(0, 7)}-01`; const claims = useTable('insurance_claims'); const invoices = useTable('invoices'); const { insurerById, patientById } = useLookups(); const approvals = useTable('insurance_approvals');
  if (!can('billing.view') || !/^\d{4}-\d{2}-01$/.test(month)) return null; const rows = claimsOf(claims, invoices, id, month); const cur = clinic?.currency;
  return (
    <Sheet title={`${T('Insurance claim', 'مطالبة تأمين')} · ${L(insurerById[id])}`}><p className="text-body-s mb-5">{T(`From ${fmtDate(month)} to ${fmtDate(addDays(addMonths(month, 1), -1))}`, `عن الفترة من ${fmtDate(month)} إلى ${fmtDate(addDays(addMonths(month, 1), -1))}`)} · {T(`Claims: ${rows.length}`, `عدد المطالبات: ${rows.length}`)}{rows[0]?.c.batch_no && <> · <span className="ltr">{rows[0].c.batch_no}</span></>}</p>
      <table className="w-full text-body-s border-collapse"><thead><tr className="border-b border-ink-300"><TH>#</TH><TH>{tp('invoice_no')}</TH><TH>{tp('date')}</TH><TH>{tp('patient')}</TH><TH>{tp('insurance_number')}</TH><TH>{T('Approval no.', 'رقم الموافقة')}</TH><TH>{tp('total')}</TH><TH>{T('Claimed', 'المبلغ المطالب به')}</TH></tr></thead>
        <tbody>{rows.map(({ c, i }, n) => <tr key={c.id || i.id} className="border-b border-ink-100"><td className="py-1.5 pe-2">{n + 1}</td><td className="ltr text-start">{i.number}</td><td className="whitespace-nowrap">{fmtDate(i.issued_on)}</td><td>{patientName(patientById[c.patient_id])}</td><td className="ltr text-start">{patientById[c.patient_id]?.insurance_number}</td><td className="ltr text-start">{approvals.find((a) => a.patient_id === c.patient_id && a.valid_from <= i.issued_on && (!a.valid_to || a.valid_to >= i.issued_on))?.approval_number}</td><td className="tabular">{money(i.total, cur)}</td><td className="tabular">{money(c.amount, cur)}</td></tr>)}</tbody></table>
      <p className="text-title-3 mt-5 text-end">{tp('total')}: <span className="tabular">{money(round2(rows.reduce((s, x) => s + Number(x.c.amount), 0)), cur)}</span></p></Sheet>
  );
}
