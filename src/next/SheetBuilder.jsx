// المركز يظبط شيت التقييم بنفسه: يشيل خانات، يضيف، يغيّر الاسم والترتيب.
// كل حفظ نسخة جديدة، فالتقييمات اللي اتوقعت بتفضل بالشيت اللي اتكتبت بيه.
import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, Lock } from 'lucide-react';
import { useTable } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t } from '../lib/i18n.js';
import { CONDITION_TYPES, conditionTypeLabel } from '../lib/labels.js';
import { Panel, Input, Select, ConfirmButton, useToast } from '../components/ui.jsx';
import { T } from './catalog.js';

const TYPES = [['text', 'Short text', 'نص قصير'], ['longtext', 'Long text', 'نص طويل'], ['number', 'Number', 'رقم'], ['yesno', 'Yes or no', 'أيوه أو لأ'], ['date', 'Date', 'تاريخ'], ['scale10', '0 to 10', 'من 0 لـ10'], ['select', 'Choose one', 'اختيار من قايمة']];
const SAFETY = ['red_flags', 'red_flag_action'];
const slug = () => `c_${crypto.randomUUID().slice(0, 8)}`;

export default function SheetBuilder() {
  const all = useTable('assessment_templates');
  const toast = useToast();
  const [type, setType] = useState('musculoskeletal');
  const [draft, setDraft] = useState(null);
  const of = (tp) => all.filter((x) => x.condition_type === tp && x.active !== false);
  const own = of(type).find((x) => x.clinic_id); const base = of(type).find((x) => !x.clinic_id);
  const cur = draft || own || base;
  if (!cur) return null;
  const secs = cur.schema.sections;
  const edit = (sections) => setDraft({ ...(draft || cur), schema: { ...cur.schema, sections } });
  const setSec = (i, patch) => edit(secs.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const setField = (i, k, patch) => setSec(i, { fields: secs[i].fields.map((f, j) => (j === k ? { ...f, ...patch } : f)) });
  const move = (i, k, d) => { const fs = [...secs[i].fields]; const j = k + d; if (j < 0 || j >= fs.length) return; [fs[k], fs[j]] = [fs[j], fs[k]]; setSec(i, { fields: fs }); };
  const rename = (v) => ({ ar: v, en: v });
  const save = () => {
    const sections = secs.map((s) => ({ ...s, fields: s.fields.filter((f) => (f.ar || f.en || '').trim()).map((f) => (f.type === 'select' ? { ...f, options: (f.options || []).filter((o) => o[1].trim()) } : f)).filter((f) => f.type !== 'select' || f.options.length) })).filter((s) => s.fields.length && (s.ar || s.en || '').trim());
    // فحص السلامة ما بيتشالش من أي شيت
    if (!sections.some((s) => s.fields.some((f) => f.key === 'red_flags'))) return toast(T('The safety screening must stay in the sheet.', 'فحص العلامات التحذيرية لازم يفضل في الشيت.'), 'bad');
    sync.insert('assessment_templates', { condition_type: type, name_en: cur.name_en, name_ar: cur.name_ar, schema: { sections }, active: true });
    for (const o of of(type).filter((x) => x.clinic_id)) sync.update('assessment_templates', o.id, { active: false });
    setDraft(null); toast(t('saved'));
  };
  const reset = () => { for (const o of of(type).filter((x) => x.clinic_id)) sync.update('assessment_templates', o.id, { active: false }); setDraft(null); toast(t('saved')); };
  const lb = (x) => T(x.en || x.ar, x.ar || x.en);
  return (
    <div className="space-y-4 max-w-4xl">
      <Panel><div className="flex flex-wrap items-end gap-3">
        <Select className="flex-1 min-w-[200px]" label={t('template')} value={type} onChange={(e) => { if (draft && !window.confirm(T('Your changes are not saved. Leave them?', 'التعديلات لسه ما اتحفظتش. تسيبها؟'))) return; setDraft(null); setType(e.target.value); }} options={CONDITION_TYPES.map((c) => ({ value: c[0], label: conditionTypeLabel(c[0]) }))} />
        <span className={`chip mb-2 ${own ? 'chip-brand' : 'chip-grey'}`}>{own ? T('Your clinic\'s version', 'نسخة المركز') : T('Built-in sheet', 'الشيت الأساسي')}</span></div>
        <p className="text-body-s muted mt-3">{T('Region, pain map, tests, range, strength, goals and plan are in every sheet. Here you change the questions of this specialty.', 'المنطقة وخريطة الألم والاختبارات والمدى والقوة والأهداف والخطة موجودين في كل شيت. هنا بتغيّر أسئلة التخصص ده.')}</p></Panel>
      {secs.map((s, i) => (
        <Panel key={s.key}><div className="flex items-end gap-2 mb-3"><Input className="flex-1" label={T('Section', 'القسم')} dir="auto" value={lb(s)} onChange={(e) => setSec(i, rename(e.target.value))} />
          {!s.fields.some((f) => SAFETY.includes(f.key)) && <button type="button" className="btn-ghost btn-icon mb-1" aria-label={t('remove')} onClick={() => edit(secs.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}</div>
          <ul className="space-y-2">{s.fields.map((f, k) => { const lock = SAFETY.includes(f.key); return (
            <li key={f.key} className="rounded-field border line p-2.5 flex flex-wrap items-center gap-2">
              <input className="field flex-1 min-w-[160px]" dir="auto" aria-label={T('Question', 'السؤال')} value={lb(f)} disabled={lock} onChange={(e) => setField(i, k, rename(e.target.value))} />
              {f.key.startsWith('c_') ? <select className="field !w-36" aria-label={T('Kind', 'النوع')} value={f.type} onChange={(e) => setField(i, k, { type: e.target.value, options: e.target.value === 'select' ? f.options || [] : undefined })}>{TYPES.map((x) => <option key={x[0]} value={x[0]}>{T(x[1], x[2])}</option>)}</select> : <span className="chip chip-grey">{T(...(TYPES.find((x) => x[0] === f.type)?.slice(1) || ['List', 'قايمة']))}</span>}
              {lock ? <span className="chip chip-warn"><Lock size={13} />{T('Always there', 'ثابت')}</span> : <span className="flex"><button type="button" className="btn-ghost btn-icon" aria-label={T('Up', 'لفوق')} onClick={() => move(i, k, -1)}><ArrowUp size={16} /></button><button type="button" className="btn-ghost btn-icon" aria-label={T('Down', 'لتحت')} onClick={() => move(i, k, 1)}><ArrowDown size={16} /></button>
                <button type="button" className="btn-ghost btn-icon" aria-label={t('remove')} onClick={() => setSec(i, { fields: s.fields.filter((_, j) => j !== k) })}><Trash2 size={16} /></button></span>}
              {f.type === 'select' && f.key.startsWith('c_') && <input className="field w-full" dir="auto" aria-label={T('Choices, separated by a comma', 'الاختيارات، بينها فاصلة')} placeholder={T('Choices, separated by a comma', 'الاختيارات، بينها فاصلة')} value={f.raw ?? (f.options || []).map((o) => o[1]).join('، ')} onChange={(e) => setField(i, k, { raw: e.target.value, options: e.target.value.split(/[،,]/).map((x) => x.trim()).filter(Boolean).map((x) => [x, x, x]) })} />}
            </li>); })}</ul>
          <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => setSec(i, { fields: [...s.fields, { key: slug(), type: 'text', ar: '', en: '' }] })}><Plus size={16} />{T('Add a question', 'أضف سؤال')}</button></Panel>
      ))}
      <button type="button" className="btn-secondary btn-md" onClick={() => edit([...secs, { key: slug(), ...rename(T('New section', 'قسم جديد')), fields: [{ key: slug(), type: 'text', ar: '', en: '' }] }])}><Plus size={16} />{T('Add a section', 'أضف قسم')}</button>
      <div className="flex flex-wrap justify-end gap-2 sticky bar-bottom py-3 bg-surface/95 dark:bg-night-bg/95">
        {own && !draft && <ConfirmButton className="btn-ghost btn-md me-auto" message={T('Go back to the built-in sheet? Assessments already written keep your version.', 'ترجع للشيت الأساسي؟ التقييمات المكتوبة بتفضل بنسختك.')} onConfirm={reset}>{T('Back to the built-in sheet', 'ارجع للشيت الأساسي')}</ConfirmButton>}
        {draft && <button type="button" className="btn-secondary btn-md" onClick={() => setDraft(null)}>{t('cancel')}</button>}
        <button type="button" className="btn-primary btn-md" disabled={!draft} onClick={save}>{t('save')}</button>
      </div>
    </div>
  );
}
