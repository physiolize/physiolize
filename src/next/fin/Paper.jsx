// التقرير على ورق رسمي: ترويسة المنشأة وأرقامها، واسم القايمة ومدتها وعملتها، والإيضاحات، والتوقيعات والختم، ورقم كل صفحة.
// نفس الأرقام اللي على الشاشة. بيطلع بالعربي الفصيح أو بالإنجليزي، والجدول العريض بيتطبع بالعرض.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { useApp, useTable } from '../../lib/app.jsx';
import { today } from '../../lib/format.js';
import { NotAllowed, asset, clinicLogoUrl } from '../../components/ui.jsx';
import { T } from '../catalog.js';
import { Legal } from './Legal.jsx';
import { BRACKETS, SAMPLE, amountsIn, issued, legalOf, missingIn, numbersOf, refOf, signers, spanOf, standing } from './official.js';
import { NAMES_IN, REPORTS } from './reports.js';
import { fullSet } from './set.js';
import { FinTable, hasMinus, hasPiasters } from './table.jsx';
import { useBooks, usePeriod } from './use.js';
import { LangPicker, Loading, NeedPerms, PeriodBar, Warnings } from './View.jsx';
import { inLang } from './words.js';

const quote = (s) => `"${String(s).replace(/["\\\n]/g, ' ')}"`; const ALL = ['billing.view', 'expenses.view', 'payroll.view', 'inventory.view'];
const titleOf = (r, out) => (out.sub ? `${r.title().replace(/:.*$/, '')}: ${out.sub}` : r.title());

// الأجزاء دي دوال عادية مش مكوّنات، عشان كلامها كله يطلع بلغة التقرير مش بلغة الشاشة
function letterhead(g, logo) {
  // الاسم الطويل (أو اللي جنبه لوجو) بياخد السطر لوحده، والعنوان والأرقام تحته
  const long = g.name.length + (logo ? 16 : 0) > 42; const contact = [g.phone, g.email].filter(Boolean); const place = <>{g.address && <p><bdi>{g.address}</bdi></p>}{contact.length > 0 && <p>{contact.map((v, i) => <span key={v}>{i ? ' · ' : ''}<bdi dir="ltr">{v}</bdi></span>)}</p>}</>;
  const ids = <div className="ids">{numbersOf(g).map(([l, v, more]) => <p key={l}>{l}: <bdi dir="ltr">{v}</bdi>{more ? ` ${more}` : ''}</p>)}</div>;
  return <header className={long ? 'letter long' : 'letter'}><div className="who">{logo && <img src={logo} alt="" />}<div><h2><bdi>{g.name}</bdi></h2>{g.form && <p>{g.form}</p>}{!long && place}</div></div>{long ? <div className="facts"><div>{place}</div>{ids}</div> : ids}</header>;
}
const heading = ({ title, line, cur, to, demo }) => <div className="heading"><h1>{title}</h1><p>{line}</p>{cur && <p className="small">({amountsIn(cur)})</p>}{to && <p>{T('Submitted to', 'مقدم إلى')}: <bdi>{to}</bdi></p>}{demo && <p className="demo">{SAMPLE()}</p>}</div>;
const table = (t, parts, lang, key) => (t.rows.length ? <FinTable key={key} table={t} piasters={parts} lang={lang} paper /> : <p key={key}>{t.empty}</p>);
/** سطر توقيعات تحت القايمة، أو خانات كاملة بالختم في آخر الورق. */
const signs = (g, full, plain) => (
  <section className={full ? 'signs full' : 'signs'}>
    {signers(g, plain).map(([act, role, name]) => <div key={act}>{full && <p className="act">{act}</p>}<p>{role}</p><p className="who-signs">{name ? <bdi>{name}</bdi> : full && <span className="dots" />}</p><p className="line-of"><span>{T('Signature', 'التوقيع')}:</span><span className="dots" /></p>{full && <p className="line-of"><span>{T('Date', 'التاريخ')}:</span><span className="dots" /></p>}</div>)}
    {full && <div className="stamp">{T('Stamp of the entity', 'ختم المنشأة')}</div>}
    {full && !plain && g.auditor && <div className="audit"><p className="act">{T('Auditor', 'مراقب الحسابات')}</p><p><b><bdi>{g.auditor}</bdi></b>{g.auditorNo && <> – {T('registration no.', 'رقم القيد بسجل المحاسبين والمراجعين')} <bdi dir="ltr">{g.auditorNo}</bdi></>}</p><p className="line-of"><span>{T('Signature and stamp', 'التوقيع والختم')}:</span><span className="dots" /></p></div>}
  </section>
);

/** آخر الورق: مسؤولية الأرقام والتوقيعات وتاريخ الإصدار، كتلة واحدة ما بتتقسمش على ورقتين. */
const closing = ({ r, g, me, lang, id, at }, whole) => (
  <div className="closing"><p className="standing">{standing(whole, r?.plain)}</p>{signs(g, true, r?.plain)}
    <footer><span>{T('Issued', 'تاريخ الإصدار')}: {issued(today(), at)}{me ? <> · {T('Issued by', 'أصدره')}: <bdi>{lang === 'ar' ? me.full_name_ar || me.full_name_en : me.full_name_en || me.full_name_ar}</bdi></> : ''} · {T('Reference', 'المرجع')}: <bdi dir="ltr">{refOf(id, at)}</bdi></span><span className="by"><img src={asset('brand/physiolize-icon-crimson.svg')} alt="" />Physiolize</span></footer></div>
);
function one(p) {
  const { r, out, x, lang, to, cur, demo } = p;
  const parts = hasPiasters(out.tables); const notes = [...(hasMinus(out.tables) ? [BRACKETS()] : []), ...(out.notes || [])];
  return <>{heading({ title: titleOf(r, out), line: spanOf(r, x, out), cur: !r.plain && cur, to, demo })}
    {out.tables.map((y, i) => <section key={i} className={y.rows.length < 20 ? 'keep' : ''}>{y.title && <h3>{y.title}</h3>}{table(y, parts, lang)}</section>)}
    {notes.length > 0 && <section className="keep"><h3>{T('Notes', 'إيضاحات')}</h3><ol>{notes.map((n) => <li key={n}>{n}</li>)}</ol></section>}{closing(p)}</>;
}
function complete(p) {
  const { out, g, logo, lang, to, cur, demo } = p;
  const parts = hasPiasters([...out.statements.map((s) => s.table), ...out.notes.flatMap((n) => n.tables || [])]); const last = out.notes.length; const attached = T(`The accompanying notes from (1) to (${last}) are an integral part of these financial statements.`, `الإيضاحات المرفقة من (1) إلى (${last}) جزء لا يتجزأ من هذه القوائم المالية وتُقرأ معها.`);
  return <>
    <section className="cover">{logo && <img src={logo} alt="" />}<h2><bdi>{g.name}</bdi></h2>{g.form && <p>{g.form}</p>}<h1>{out.title}</h1><p className="line">{out.line}</p><p className="small">({amountsIn(cur)})</p>{to && <p>{T('Submitted to', 'مقدم إلى')}: <bdi>{to}</bdi></p>}{demo && <p className="demo">{SAMPLE()}</p>}
      <div className="toc"><h3>{T('Contents', 'المحتويات')}</h3><ol>{out.statements.map((s) => <li key={s.key}>{s.title}</li>)}<li>{T(`Notes to the financial statements (1 to ${last})`, `الإيضاحات المتممة للقوائم المالية (من 1 إلى ${last})`)}</li></ol></div>
      <div className="ids">{numbersOf(g).map(([l, v, more]) => <p key={l}>{l}: <bdi dir="ltr">{v}</bdi>{more ? ` ${more}` : ''}</p>)}</div><p className="standing">{standing(true)}</p></section>
    {out.statements.map((s) => <section key={s.key} className="page">{letterhead(g, logo)}{heading({ title: s.title, line: s.line, cur })}{table(s.table, parts, lang)}{hasMinus([s.table]) && <p className="standing">{BRACKETS()}</p>}<p className="standing">{attached}</p>{signs(g)}</section>)}
    <section className="page">{letterhead(g, logo)}{heading({ title: T('Notes to the Financial Statements', 'الإيضاحات المتممة للقوائم المالية'), line: out.line, cur })}
      {out.notes.map((n) => <section key={n.key} className="keep note"><h3>({n.no}) {n.title}</h3>{n.text?.length > 0 && (n.tables ? n.text.map((v) => <p key={v}>{v}</p>) : <ul>{n.text.map((v) => <li key={v}>{v}</li>)}</ul>)}{(n.tables || []).map((t, i) => table(t, parts, lang, i))}</section>)}
      {closing(p, true)}</section></>;
}

export function ReportSheet({ id }) {
  const whole = id === 'set'; const r = whole ? { key: 'set', period: 'm', needs: ALL, title: () => T('Financial Statements', 'القوائم المالية') } : REPORTS[id]; const { can, clinic, me } = useApp(); const p = usePeriod(r?.period); const { lang } = p; const { book, missing } = useBooks(); const visits = useTable('appointments'); const appts = r?.plain ? visits : null; const [legal, setLegal] = useState(false); const [to, setTo] = useState('');
  const qs = JSON.stringify(p.q); const x = useMemo(() => book && { ...book, appts, from: p.from, to: p.to, day: p.day, q: JSON.parse(qs) }, [book, appts, p.from, p.to, p.day, qs]); const need = (r?.needs || []).filter((k) => missing.includes(k)); const out = useMemo(() => (x && r && !need.length ? inLang(lang, () => (whole ? fullSet(x) : r.make(x))) : null), [x, id, lang, need.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // اسم الملف لما يتحفظ PDF: التقرير والمنشأة والمدة
  const file = out ? inLang(lang, () => [whole ? out.title : titleOf(r, out), legalOf(clinic).name, r.period === 'on' ? p.day : T(`${p.from} to ${p.to}`, `من ${p.from} إلى ${p.to}`)].join(' - ')) : ''; useEffect(() => { if (!file) return undefined; const old = document.title; document.title = file; return () => { document.title = old; }; }, [file]);
  const [at] = useState(() => new Date()); if (!r || !(r.open || ['reports.financial']).every(can)) return <NotAllowed />; if (need.length) return <div className="p-8"><NeedPerms list={need} /></div>; if (!out) return <Loading />;
  const say = (f) => inLang(lang, f); const g = say(() => legalOf(clinic)); const logo = clinicLogoUrl(clinic?.logo_path); const wide = !whole && out.tables.some((t) => t.wide && t.cols.length > 5); const lost = missingIn(legalOf(clinic)); const props = { id, r, out, x, g, logo, lang, me, at, to: to.trim(), cur: clinic?.currency, demo: clinic?.is_demo };
  const running = say(() => `${g.name} – ${whole ? out.title : titleOf(r, out)} – ${whole ? out.line : spanOf(r, x, out)}`); const [a, b, c] = say(() => [T('Page ', 'صفحة '), T(' of ', ' من '), `${T('Reference', 'المرجع')}: ${refOf(id, at)}`]); const [start, end] = lang === 'ar' ? ['right', 'left'] : ['left', 'right'];
  return (
    <div className="min-h-screen bg-ink-100 dark:bg-night-bg py-6 print:py-0 print:bg-white">
      <style>{`@media print { @page { size: A4 ${wide ? 'landscape' : 'portrait'}; margin: 16mm 12mm 15mm; @top-${start} { content: ${quote(running)}; font: 8pt Cairo, Arial, sans-serif; color: #55636e; direction: ${lang === 'ar' ? 'rtl' : 'ltr'}; width: 100%; text-align: ${start}; } @top-${end} { content: ""; width: 0; } @bottom-center { content: ${quote(a)} counter(page) ${quote(b)} counter(pages); font: 8pt Cairo, Arial, sans-serif; color: #55636e; direction: ${lang === 'ar' ? 'rtl' : 'ltr'}; } @bottom-${end} { content: ${quote(c)}; font: 8pt Cairo, Arial, sans-serif; color: #55636e; direction: ${lang === 'ar' ? 'rtl' : 'ltr'}; } } @page :first { margin-top: 10mm; @top-${start} { content: ""; } } }`}</style>
      <div className={`${wide ? 'max-w-6xl' : 'max-w-4xl'} mx-auto px-4 mb-3 no-print`}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3"><Link className="btn-secondary btn-md" to={whole ? `/reports${p.search}` : `/reports/${id}?${new URLSearchParams(p.q)}`}>{T('Back', 'رجوع')}</Link><button type="button" className="btn-primary btn-md" onClick={() => window.print()}><Printer size={16} aria-hidden="true" />{T('Print or save as PDF', 'طباعة أو حفظ PDF')}</button></div>
        {whole ? <PeriodBar p={p} kind="m" /> : <div className="flex flex-wrap items-center gap-2 mb-4"><LangPicker p={p} /></div>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-3"><input className="field !w-72 max-w-full" value={to} maxLength={120} onChange={(e) => setTo(e.target.value)} placeholder={T('Submitted to (optional)', 'الجهة المقدم إليها (اختياري)')} aria-label={T('Submitted to', 'الجهة المقدم إليها')} />
          {NAMES_IN.has(id) && <label className="inline-flex items-center gap-2 text-body-s"><input type="checkbox" checked={p.q.names === '0'} onChange={(e) => p.set({ names: e.target.checked ? '0' : null })} />{T('File numbers instead of patients\' names', 'رقم الملف بدلًا من اسم المريض')}</label>}
          {can('settings.manage') && <button type="button" className="btn-ghost btn-sm" onClick={() => setLegal(true)}>{T('Official details of the centre', 'البيانات الرسمية للمركز')}</button>}</div>
        {lost.length > 0 && can('settings.manage') && <p className="chip chip-warn whitespace-normal !rounded-field py-1.5 mb-3">{T(`Not recorded yet: ${lost.join(', ')}. `, `بيانات لم تُسجل بعد: ${lost.join('، ')}. `)}<button type="button" className="underline" onClick={() => setLegal(true)}>{T('Add', 'إضافة')}</button></p>}
        <Warnings list={out.warn} cur={clinic?.currency} lang={lang} />
      </div>
      <article className={`official ${wide ? 'max-w-6xl' : 'max-w-4xl'}`} dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
        {say(() => <>{!whole && letterhead(g, logo)}{whole ? complete(props) : one(props)}</>)}
      </article>
      {legal && <Legal onClose={() => setLegal(false)} />}
    </div>
  );
}
