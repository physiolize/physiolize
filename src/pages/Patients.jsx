import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { UserPlus, Search, Download } from 'lucide-react';
import { useApp, useTable, useLookups, useRow } from '../lib/app.jsx';
import { sync } from '../lib/sync.js';
import { t, L, getLang } from '../lib/i18n.js';
import { fullName, patientName, patientOtherName, personName, age, fmtDate, localDateOf, today, searchKey, dropNameCopies } from '../lib/format.js';
import { nextOn } from '../lib/flags.js';
import { useExport } from '../lib/exporting.js';
import { inBranch } from '../lib/branch.js';
import { SOURCES, splitName } from '../next/front.js';
import { opts } from '../next/shared.jsx';
import { T } from '../next/catalog.js';
import { PATIENT_STATUS, CONDITION_GROUPS, conditionGroupLabel, label, tone } from '../lib/labels.js';
import { PageHead, Empty, StatusChip, Avatar, Input, Select, TextArea, Checkbox, Tabs, useToast, showFirstError, firstClick } from '../components/ui.jsx';

export function PatientList() {
  const { can, me, prefs } = useApp();
  const seesDx = can('clinical.view');
  const seesVisits = can('schedule.view');
  const save = useExport();
  const everyone = useTable('patients');
  const patients = useMemo(() => (nextOn() ? everyone.filter(inBranch) : everyone), [everyone, prefs.branch]); // eslint-disable-line react-hooks/exhaustive-deps
  const appts = useTable('appointments');
  const { staffById, therapists, insurerById } = useLookups();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const status = params.get('status') || 'active';
  const therapist = params.get('mine') ? me?.id : params.get('therapist') || '';
  const nav = useNavigate();

  const visits = useMemo(() => {
    const last = {}; const next = {};
    const d = today();
    for (const a of appts) {
      const day = localDateOf(a.starts_at);
      if (a.status === 'completed' && (!last[a.patient_id] || day > last[a.patient_id])) last[a.patient_id] = day;
      if (['scheduled', 'requested'].includes(a.status) && day >= d && (!next[a.patient_id] || day < next[a.patient_id])) next[a.patient_id] = day;
    }
    return { last, next };
  }, [appts]);

  const rows = useMemo(() => {
    const s = searchKey(q).trim();
    return patients
      .filter((p) => status === 'all' || p.status === status)
      .filter((p) => !therapist || p.primary_therapist_id === therapist)
      .filter((p) => !s || [p.first_name_en, p.last_name_en, p.first_name_ar, p.last_name_ar, `${p.first_name_en || ''} ${p.last_name_en || ''}`, `${p.first_name_ar || ''} ${p.last_name_ar || ''}`, p.file_number, p.phone, p.national_id, p.diagnosis]
        .some((v) => v && searchKey(v).includes(s)))
      .sort((a, b) => fullName(a).localeCompare(fullName(b), getLang()));
  }, [patients, q, status, therapist]);

  const counts = useMemo(() => ({
    all: patients.length,
    active: patients.filter((p) => p.status === 'active').length,
    on_hold: patients.filter((p) => p.status === 'on_hold').length,
    discharged: patients.filter((p) => p.status === 'discharged').length,
  }), [patients]);

  const exportCsv = () => save('patients', 'patients.csv', [
    ['File', 'Name (EN)', 'Name (AR)', 'Gender', 'Date of birth', 'Phone', 'Diagnosis', 'Status', 'Therapist', 'Insurance'],
    ...rows.map((p) => [p.file_number, fullName(p, 'en'), fullName(p, 'ar'), p.gender, p.date_of_birth, p.phone, seesDx ? p.diagnosis : '', p.status,
      personName(staffById[p.primary_therapist_id], 'en'), insurerById[p.insurer_id]?.name_en || '']),
  ]);

  const setParam = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); if (k === 'therapist') n.delete('mine'); setParams(n, { replace: true }); };

  return (
    <div className="rise">
      <PageHead title={t('patients')} subtitle={t('patients_sub', { a: counts.active, n: counts.all })}
        actions={<>
          {me?.is_owner && <button type="button" className="btn-secondary btn-md" onClick={exportCsv}><Download size={16} />{t('export_csv')}</button>}
          {can('patients.edit') && <Link to="/patients/new" className="btn-primary btn-md"><UserPlus size={18} />{t('new_patient')}</Link>}
        </>} />
      <div className="flex flex-wrap gap-3 items-end mb-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute top-1/2 -translate-y-1/2 start-3 subtle" aria-hidden="true" />
          <input className="field ps-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('find_patient')} aria-label={t('search')} />
        </div>
        {can('patients.view_all') && <select className="field w-auto" value={therapist} onChange={(e) => setParam('therapist', e.target.value)} aria-label={t('therapist')}>
          <option value="">{t('every_therapist')}</option>
          {therapists.map((s) => <option key={s.id} value={s.id}>{personName(s)}</option>)}
        </select>}
      </div>
      <Tabs value={status} onChange={(v) => setParam('status', v)} tabs={[
        { value: 'active', label: t('status_active'), count: counts.active },
        { value: 'on_hold', label: t('status_on_hold'), count: counts.on_hold },
        { value: 'discharged', label: t('status_discharged'), count: counts.discharged },
        { value: 'all', label: t('everyone'), count: counts.all },
      ]} />
      <div className="panel overflow-x-auto">
        {rows.length ? (
          <table className="table">
            <thead><tr>
              <th>{t('patient')}</th>{seesDx && <th>{t('diagnosis')}</th>}<th className="hidden md:table-cell">{t('primary_therapist')}</th>
              {seesVisits && <><th className="hidden lg:table-cell">{t('last_visit')}</th><th className="hidden lg:table-cell">{t('next_visit')}</th></>}<th className={status === 'all' ? '' : 'hidden md:table-cell'}>{t('status')}</th>
            </tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="row-link" onClick={() => nav(`/patients/${p.id}`)}>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <Avatar name={patientName(p)} size={34} />
                      <div className="min-w-0">
                        <Link to={`/patients/${p.id}`} className="text-label title hover:underline block truncate" onClick={(e) => e.stopPropagation()}>{patientName(p)}</Link>
                        <div className="text-caption muted truncate"><span className="ltr">{p.file_number || t('pending_number')}</span>{p.date_of_birth ? ` · ${t('age_years', { n: age(p.date_of_birth) })}` : ''}{patientOtherName(p) ? ` · ${patientOtherName(p)}` : ''}</div>
                      </div>
                    </div>
                  </td>
                  {seesDx && <td><div className="truncate max-w-[220px]">{p.diagnosis || '—'}</div><div className="text-caption muted">{conditionGroupLabel(p.condition_group)}</div></td>}
                  <td className="hidden md:table-cell">{personName(staffById[p.primary_therapist_id])}</td>
                  {seesVisits && <><td className="hidden lg:table-cell tabular">{fmtDate(visits.last[p.id])}</td>
                  <td className="hidden lg:table-cell tabular">{fmtDate(visits.next[p.id])}</td></>}
                  <td className={status === 'all' ? '' : 'hidden md:table-cell'}><StatusChip tone={tone(PATIENT_STATUS, p.status)}>{label(PATIENT_STATUS, p.status)}</StatusChip></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty art="patients" title={t('no_results')} />}
      </div>
    </div>
  );
}

const EMPTY = {
  first_name_ar: '', last_name_ar: '', first_name_en: '', last_name_en: '', gender: '', date_of_birth: '', national_id: '',
  occupation: '', phone: '', email: '', address: '', city: '', referring_doctor: '', insurer_id: '', insurance_number: '',
  emergency_contact_name: '', emergency_contact_phone: '', condition_group: '', diagnosis: '', status: 'active', primary_therapist_id: '',
};

const fields = () => (nextOn() ? { ...EMPTY, referral_source: '', admin_note: '' } : EMPTY);
const PRECAUTIONS = ['pacemaker', 'pregnancy', 'metal_implant', 'anticoagulants', 'cancer', 'dvt', 'osteoporosis', 'epilepsy', 'skin'];

export function PatientForm() {
  const { id } = useParams();
  const existing = useRow('patients', id);
  const history = useRow('medical_history', id);
  const { me, can } = useApp();
  const { therapists, insurers, patients } = useLookups();
  const toast = useToast();
  const nav = useNavigate();
  // ملف جديد من طلب حجز أو من حد سأل: الاسم والرقم بييجوا جاهزين
  const [params] = useSearchParams();
  const request = useRow('booking_requests', nextOn() ? params.get('request') : null);
  const lead = useRow('leads', nextOn() ? params.get('lead') : null);
  const [f, setF] = useState(() => {
    if (existing) return { ...fields(), ...Object.fromEntries(Object.entries(dropNameCopies(existing, ['first_name', 'last_name'])).map(([k, v]) => [k, v ?? ''])) };
    const from = request || lead;
    const { first, last } = splitName(from?.name);
    const latin = from && /^[\x20-\x7e]+$/.test(from.name);
    const src = from && SOURCES.some((s) => s[0] === from.source) ? from.source : request ? 'website' : '';
    return { ...fields(), ...(from ? { [latin ? 'first_name_en' : 'first_name_ar']: first, [latin ? 'last_name_en' : 'last_name_ar']: last, phone: from.phone || '', referral_source: src } : {}), primary_therapist_id: can('patients.view_all') ? '' : me?.id || '' };
  });
  const [h, setH] = useState(() => ({ chronic_conditions: '', past_surgeries: '', medications: '', allergies: '', precautions: '', personal_history: '', present_history: '', special_history: '', ...(history || {}), precaution_flags: history?.precaution_flags || [] }));
  const [consent, setConsent] = useState(!!existing?.consent_given_at);
  const [errors, setErrors] = useState({});
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setHist = (k) => (e) => setH((x) => ({ ...x, [k]: e.target.value }));
  const ar = getLang() === 'ar';
  // تسجيل المريض بيانات شخصية بس. التشخيص والتاريخ المرضي مكانهم شيت التقييم.
  const clinicalForm = can('clinical.view') && (!nextOn() || (!!existing && can('clinical.edit')));
  // الرقم القومي والعنوان مقفولين على اللي مش بيتعامل مع الفواتير. وهو بيسجّل مريض جديد يقدر يكتبهم.
  const seesId = !existing || can('billing.view');

  const duplicate = useMemo(() => {
    const phone = f.phone.replace(/\D/g, '');
    return patients.find((p) => p.id !== id && ((phone.length > 6 && (p.phone || '').replace(/\D/g, '') === phone) || (f.national_id && p.national_id === f.national_id)));
  }, [f.phone, f.national_id, patients, id]);

  const save = (e) => {
    e.preventDefault();
    const er = {};
    if (!f.first_name_ar.trim() && !f.first_name_en.trim()) er.first_name = t('required');
    if (!f.last_name_ar.trim() && !f.last_name_en.trim()) er.last_name = t('required');
    if (!f.phone.trim()) er.phone = t('required');
    if (f.national_id && !/^\d{14}$/.test(f.national_id) && !/^[A-Z0-9-]{5,20}$/i.test(f.national_id)) er.national_id = t('required');
    if (!existing && !consent) er.consent = t('consent_needed');
    setErrors(er);
    if (Object.keys(er).length) { showFirstError(); return; }
    const clean = Object.fromEntries(Object.entries(f).filter(([k]) => k in fields()).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v]));
    clean.first_name_en = clean.first_name_en || clean.first_name_ar;
    clean.last_name_en = clean.last_name_en || clean.last_name_ar;
    clean.status = clean.status || 'active';
    let pid = id;
    if (!firstClick('patient')) return;
    if (existing) {
      const patch = Object.fromEntries(Object.entries(clean).filter(([k, v]) => (existing[k] ?? null) !== v));
      if (consent && !existing.consent_given_at) patch.consent_given_at = new Date().toISOString();
      if (Object.keys(patch).length) sync.update('patients', id, patch);
    } else {
      const row = sync.insert('patients', { ...clean, consent_given_at: new Date().toISOString() });
      pid = row.id;
    }
    if (can('clinical.edit')) {
      const hv = { chronic_conditions: h.chronic_conditions?.trim() || null, past_surgeries: h.past_surgeries?.trim() || null, medications: h.medications?.trim() || null, allergies: h.allergies?.trim() || null, precautions: h.precautions?.trim() || null, personal_history: h.personal_history?.trim() || null, present_history: h.present_history?.trim() || null, special_history: h.special_history?.trim() || null };
      const flagsChanged = JSON.stringify([...(history?.precaution_flags || [])].sort()) !== JSON.stringify([...h.precaution_flags].sort());
      if (history) {
        const patch = Object.fromEntries(Object.entries(hv).filter(([k, v]) => (history[k] ?? null) !== v));
        if (flagsChanged) patch.precaution_flags = h.precaution_flags;
        if (Object.keys(patch).length) sync.update('medical_history', pid, patch);
      } else if (Object.values(hv).some(Boolean) || h.precaution_flags.length) {
        sync.insert('medical_history', { patient_id: pid, ...hv, precaution_flags: h.precaution_flags });
      }
    }
    if (lead && !existing) sync.update('leads', lead.id, { status: 'booked', patient_id: pid });
    toast(t('patient_saved'));
    nav(request && !existing ? `/schedule?date=${localDateOf(request.starts_at)}` : (lead || (nextOn() && params.get('book'))) && !existing ? `/schedule/new?patient=${pid}` : `/patients/${pid}`);
  };

  return (
    <div className="rise max-w-4xl">
      <PageHead title={existing ? t('edit_patient') : t('new_patient')} back={existing ? `/patients/${id}` : '/patients'} />
      <form onSubmit={save} className="space-y-4" noValidate>
        <section className="panel panel-pad">
          <h2 className="text-title-3 title mb-4">{t('personal_details')}</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label={t('first_name_ar')} value={f.first_name_ar} onChange={set('first_name_ar')} dir="rtl" error={errors.first_name} />
            <Input label={t('last_name_ar')} value={f.last_name_ar} onChange={set('last_name_ar')} dir="rtl" error={errors.last_name} />
            <Input label={t('first_name_en')} value={f.first_name_en} onChange={set('first_name_en')} dir="ltr" />
            <Input label={t('last_name_en')} value={f.last_name_en} onChange={set('last_name_en')} dir="ltr" />
            <Select label={t('gender')} value={f.gender} onChange={set('gender')} placeholder="—" options={[{ value: 'male', label: t('male') }, { value: 'female', label: t('female') }]} />
            <Input label={t('date_of_birth')} type="date" typed value={f.date_of_birth} onChange={set('date_of_birth')} max={today()} />
            {seesId && <Input label={t('national_id')} value={f.national_id} onChange={set('national_id')} dir="ltr" inputMode="numeric" error={errors.national_id} />}
            <Input label={t('occupation')} value={f.occupation} onChange={set('occupation')} />
          </div>
        </section>
        <section className="panel panel-pad">
          <h2 className="text-title-3 title mb-4">{t('contact_details')}</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label={t('phone')} type="tel" value={f.phone} onChange={set('phone')} dir="ltr" error={errors.phone} required />
            <Input label={t('email')} type="email" value={f.email} onChange={set('email')} dir="ltr" />
            {seesId && <Input label={t('address')} value={f.address} onChange={set('address')} className="sm:col-span-2" />}
            <Input label={t('city')} value={f.city} onChange={set('city')} />
            {nextOn() && <Select label={T('How they heard of us', 'عرفنا منين')} value={f.referral_source} onChange={set('referral_source')} placeholder="—" options={opts(SOURCES)} />}
            <Input label={t('referring_doctor')} value={f.referring_doctor} onChange={set('referring_doctor')} />
            <Input label={t('emergency_name')} value={f.emergency_contact_name} onChange={set('emergency_contact_name')} />
            <Input label={t('emergency_phone')} type="tel" value={f.emergency_contact_phone} onChange={set('emergency_contact_phone')} dir="ltr" />
          </div>
          {duplicate && <p className="chip chip-warn mt-4 whitespace-normal">{t('duplicate_warning', { name: patientName(duplicate) })} · <Link className="underline" to={`/patients/${duplicate.id}`}>{t('open')}</Link></p>}
        </section>
        <section className="panel panel-pad">
          <h2 className="text-title-3 title mb-4">{clinicalForm ? <>{t('insurance')} · {t('diagnosis')}</> : T('Insurance and therapist', 'التأمين والأخصائي')}</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <Select label={t('insurer')} value={f.insurer_id} onChange={set('insurer_id')} placeholder={t('self_pay')} options={insurers.filter((i) => i.active).map((i) => ({ value: i.id, label: L(i) }))} />
            <Input label={t('insurance_number')} value={f.insurance_number} onChange={set('insurance_number')} dir="ltr" disabled={!f.insurer_id} />
            {clinicalForm && <><Select label={t('condition_group')} value={f.condition_group} onChange={set('condition_group')} placeholder="—" options={CONDITION_GROUPS.map((g) => ({ value: g[0], label: ar ? g[1] : g[0] }))} />
            <Input label={t('diagnosis')} value={f.diagnosis} onChange={set('diagnosis')} /></>}
            <Select label={t('primary_therapist')} value={f.primary_therapist_id} onChange={set('primary_therapist_id')} placeholder="—"
              disabled={!can('patients.view_all')} options={therapists.map((s) => ({ value: s.id, label: personName(s) }))} />
            {existing && <Select label={t('status')} value={f.status} onChange={set('status')} options={['active', 'on_hold', 'discharged'].map((s) => ({ value: s, label: label(PATIENT_STATUS, s) }))} />}
          </div>
        </section>
        {clinicalForm && can('clinical.edit') && (
          <section className="panel panel-pad">
            <h2 className="text-title-3 title mb-4">{t('medical_history')}</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <TextArea label={t('present_history')} hint={t('present_history_hint')} value={h.present_history || ''} onChange={setHist('present_history')} rows={2} />
              <TextArea label={t('personal_history')} hint={t('personal_history_hint')} value={h.personal_history || ''} onChange={setHist('personal_history')} rows={2} />
              <TextArea label={t('special_history')} hint={t('special_history_hint')} value={h.special_history || ''} onChange={setHist('special_history')} rows={2} />
              <TextArea label={t('chronic_conditions')} value={h.chronic_conditions || ''} onChange={setHist('chronic_conditions')} rows={2} />
              <TextArea label={t('past_surgeries')} value={h.past_surgeries || ''} onChange={setHist('past_surgeries')} rows={2} />
              <TextArea label={t('medications')} value={h.medications || ''} onChange={setHist('medications')} rows={2} />
              <TextArea label={t('allergies')} value={h.allergies || ''} onChange={setHist('allergies')} rows={2} />
            </div>
            <fieldset className="mt-4">
              <legend className="label">{t('precautions')}</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {PRECAUTIONS.map((k) => (
                  <Checkbox key={k} label={t(`prec_${k}`)} checked={h.precaution_flags.includes(k)}
                    onChange={(c) => setH((x) => ({ ...x, precaution_flags: c ? [...x.precaution_flags, k] : x.precaution_flags.filter((y) => y !== k) }))} />
                ))}
              </div>
            </fieldset>
            <TextArea className="mt-4" label={t('precautions_other')} value={h.precautions || ''} onChange={setHist('precautions')} rows={2} />
          </section>
        )}
        {!existing?.consent_given_at && (
          <section className="panel panel-pad">
            <h2 className="text-title-3 title mb-3">{t('consent')}</h2>
            <Checkbox label={t('consent_label')} checked={consent} onChange={setConsent} />
            {errors.consent && <div className="error-text">{errors.consent}</div>}
          </section>
        )}
        <div className="flex justify-end gap-2 sticky bar-bottom py-3 bg-surface/95 dark:bg-night-bg/95">
          <button type="button" className="btn-secondary btn-md" onClick={() => nav(-1)}>{t('cancel')}</button>
          <button type="submit" className="btn-primary btn-md">{t('save')}</button>
        </div>
      </form>
    </div>
  );
}
