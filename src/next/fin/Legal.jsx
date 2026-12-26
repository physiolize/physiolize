// بيانات المركز الرسمية اللي بتطلع أعلى التقارير وتحتها. بتتكتب مرة واحدة، وكلها اختيارية.
import { useState } from 'react';
import { useApp } from '../../lib/app.jsx';
import { sync } from '../../lib/sync.js';
import { Input, Modal, Select, useToast } from '../../components/ui.jsx';
import { T } from '../catalog.js';
import { FORMS } from './official.js';

const ltr = { dir: 'ltr' };
export function Legal({ onClose }) {
  const { clinic } = useApp(); const toast = useToast(); const [f, setF] = useState(() => ({ ...clinic.legal, tax: clinic.tax_registration_number || '' })); const field = (k, en, ar, more = {}) => <Input label={T(en, ar)} value={f[k] || ''} maxLength={120} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...more} />;
  const save = () => { const { tax, ...rest } = f; const legal = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, String(v || '').trim()]).filter(([, v]) => v)); sync.update('clinics', clinic.id, { legal, tax_registration_number: tax.trim() || null }); toast(T('Saved', 'تم الحفظ')); onClose(); };
  return (
    <Modal wide title={T('Official details of the centre', 'البيانات الرسمية للمركز')} onClose={onClose} footer={<><button type="button" className="btn-secondary btn-md" onClick={onClose}>{T('Cancel', 'إلغاء')}</button><button type="button" className="btn-primary btn-md" onClick={save}>{T('Save', 'حفظ')}</button></>}>
      <p className="text-body-s muted mb-4">{T('They appear on printed reports and Excel files. Anything left blank is not shown.', 'تظهر على التقارير المطبوعة وملفات Excel، ولا يظهر ما يُترك فارغًا.')}</p>
      <div className="grid sm:grid-cols-2 gap-3">
        {field('name', 'Legal name', 'الاسم القانوني', { placeholder: clinic.name_ar || clinic.name_en || '' })}<Select label={T('Legal form', 'الشكل القانوني')} value={f.form || ''} placeholder="—" onChange={(e) => setF({ ...f, form: e.target.value })} options={FORMS.map(([v, en, ar]) => ({ value: v, label: T(en, ar) }))} />
        {field('register_no', 'Commercial register no.', 'رقم السجل التجاري', ltr)}{field('register_office', 'Commercial register office', 'مكتب السجل التجاري')}
        {field('tax', 'Tax registration no.', 'رقم التسجيل الضريبي', ltr)}{field('tax_office', 'Tax office', 'مأمورية الضرائب')}
        {field('licence_no', 'Ministry of Health licence no.', 'رقم ترخيص وزارة الصحة', ltr)}{field('owner', 'Owner or legal representative', 'صاحب المركز أو من يمثله')}
        {field('manager', 'Manager', 'المدير المسؤول')}{field('accountant', 'Accountant', 'المحاسب')}
        {field('auditor', 'Auditor (if any)', 'مراقب الحسابات (إن وُجد)')}{field('auditor_no', 'Auditor registration no.', 'رقم قيده بسجل المحاسبين والمراجعين', ltr)}
      </div>
      <details className="mt-4"><summary className="cursor-pointer text-label title py-1">{T('In English, for the English reports (optional)', 'البيانات بالإنجليزية، للتقارير الإنجليزية (اختياري)')}</summary>
        <div className="grid sm:grid-cols-2 gap-3 mt-3">
          {field('name_en', 'Legal name', 'الاسم القانوني', { ...ltr, placeholder: clinic.name_en || '' })}{field('address_en', 'Address', 'العنوان', ltr)}
          {field('register_office_en', 'Commercial register office', 'مكتب السجل التجاري', ltr)}{field('tax_office_en', 'Tax office', 'مأمورية الضرائب', ltr)}
          {field('owner_en', 'Owner or legal representative', 'صاحب المركز أو من يمثله', ltr)}{field('manager_en', 'Manager', 'المدير المسؤول', ltr)}
          {field('accountant_en', 'Accountant', 'المحاسب', ltr)}{field('auditor_en', 'Auditor (if any)', 'مراقب الحسابات (إن وُجد)', ltr)}
        </div></details>
    </Modal>
  );
}
