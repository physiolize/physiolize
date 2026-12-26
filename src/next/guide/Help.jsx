// شباك الاختبار: الفيديو جوه السيستم، الطريقة، إمتى يبقى موجب، والنتيجة. فيديو المركز نفسه بيظهر الأول لو موجود.
import { useState } from 'react';
import { ExternalLink, Video, WifiOff } from 'lucide-react';
import { useApp, useLookups, useSyncState, useTable } from '../../lib/app.jsx';
import { sync } from '../../lib/sync.js';
import { t, L } from '../../lib/i18n.js';
import { personName } from '../../lib/format.js';
import { Modal, Input, useToast, firstClick } from '../../components/ui.jsx';
import { Chips } from '../parts.jsx';
import { useGuide } from './use.js';
import { embedOf } from './embed.js';
import { ResultFor } from './results.jsx';
import { T } from '../catalog.js';

const OPEN = (site) => T(`Open on ${site}`, `افتحه على ${site}`);
function Player({ v, title }) {
  const { online } = useSyncState();
  const note = !online ? [WifiOff, T('The video needs a connection. The steps are written below.', 'الفيديو محتاج نت. الطريقة مكتوبة تحت.')] : !v.src ? [Video, v.note] : null;
  const Icon = note?.[0];
  return (
    <div className="aspect-video w-full rounded-field overflow-hidden bg-[#0f1c26]">
      {note ? <div className="h-full grid place-content-center justify-items-center gap-3 p-4 text-center text-white text-body-s"><Icon size={26} aria-hidden="true" /><p>{note[1]}</p>
        {online && <a className="btn-secondary btn-sm" href={v.open} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} />{OPEN(v.site)}</a>}</div>
        : v.kind === 'file' ? <video key={v.src} src={v.src} title={title} className="w-full h-full" controls autoPlay muted playsInline />
          : <iframe key={v.src} src={v.src} title={title} className="w-full h-full border-0" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
    </div>
  );
}

/** لينك فيديو من عند المركز لنفس الاختبار */
function OwnVideo({ id, name, row, onDone }) {
  const { me } = useApp(); const toast = useToast();
  const [url, setUrl] = useState(row?.data?.url || ''); const [bad, setBad] = useState(false);
  const save = () => {
    const e = embedOf(url); if (!e) { setBad(true); return; }
    if (!firstClick('test_video')) return;
    if (row) sync.update('care_templates', row.id, { data: { ...row.data, url: e.open } });
    else sync.insert('care_templates', { kind: 'test_video', name: name.slice(0, 120), author_id: me.id, data: { key: id, url: e.open } });
    toast(t('saved')); onDone();
  };
  return (
    <form className="rounded-field border line p-3 space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Input label={T('Link of your video', 'لينك الفيديو بتاعكم')} dir="ltr" inputMode="url" value={url} onChange={(e) => { setUrl(e.target.value); setBad(false); }} autoFocus
        error={bad ? T('This link is not a video we can play. Use a YouTube, Vimeo or Google Drive link.', 'اللينك ده مش لفيديو نقدر نشغّله. حط لينك يوتيوب أو Vimeo أو جوجل درايف.') : ''}
        hint={T('Upload it to YouTube as Unlisted and paste the link. Everyone in the centre sees it first.', 'ارفعه على يوتيوب «غير مدرج» (Unlisted) والزق اللينك. هيظهر الأول لكل اللي في المركز.')} />
      <div className="flex flex-wrap gap-2 justify-end">
        {row && <button type="button" className="btn-ghost btn-sm me-auto text-bad-600" onClick={() => { sync.softDelete('care_templates', row.id); onDone(); }}>{T('Remove the video', 'شيل الفيديو')}</button>}
        <button type="button" className="btn-secondary btn-sm" onClick={onDone}>{t('cancel')}</button><button type="submit" className="btn-primary btn-sm" disabled={!url.trim()}>{t('save')}</button>
      </div>
    </form>
  );
}

export default function TestHelp({ id, sheet, onClose }) {
  const { guide, failed, retry } = useGuide();
  const { me, can, clinic } = useApp(); const { staffById } = useLookups();
  const care = useTable('care_templates');
  const [at, setAt] = useState(0); const [edit, setEdit] = useState(false);
  const h = guide?.helpOf(id);
  const own = care.filter((c) => c.kind === 'test_video' && c.data?.key === id).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  const list = [
    ...own.map((row) => ({ ...embedOf(row.data.url), row, label: T('Our video', 'فيديو المركز'), by: L(clinic) || personName(staffById[row.author_id]) })).filter((v) => v.open),
    ...(h?.videos || []).map((v) => ({ ...embedOf(`https://youtu.be/${v.id}`), label: v.ar ? T('In Arabic', 'شرح بالعربي') : T('Video', 'فيديو'), by: v.by })),
  ].map((v, i, all) => ({ ...v, label: all.filter((x) => x.label === v.label).length > 1 ? `${v.label} ${all.slice(0, i + 1).filter((x) => x.label === v.label).length}` : v.label }));
  const v = list[Math.min(at, list.length - 1)];
  const mine = v?.row && (v.row.author_id === me?.id || can('settings.manage'));
  if (!guide || !h) {
    return <Modal title={T('How to test', 'طريقة الاختبار')} onClose={onClose}>{failed ? <div className="space-y-3"><p className="text-body-s">{T('This part needs a connection the first time.', 'الجزء ده محتاج نت أول مرة.')}</p><button type="button" className="btn-secondary btn-sm" onClick={retry}>{T('Try again', 'جرّب تاني')}</button></div> : <p className="muted text-body-s" role="status">{T('Loading…', 'بيتحمّل…')}</p>}</Modal>;
  }
  return (
    <Modal title={h.other ? `${h.name} · ${h.other}` : h.name} wide onClose={onClose}>
      <div className="space-y-4">
        {/* البداية من فوق: من غير السطر ده الشباك بينزل لأول خانة، والكيبورد بيفتح على الموبايل */}
        <p className="text-body-s muted -mt-1 empty:!m-0" data-autofocus tabIndex={-1} style={{ outline: 'none' }}>{h.what}</p>
        {v && <div className="space-y-2">
          <Player v={v} title={h.name} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {list.length > 1 && <Chips label={T('Videos', 'الفيديوهات')} options={list.map((x, i) => [i, x.label, x.label])} value={Math.min(at, list.length - 1)} onChange={(i) => { if (i != null) { setAt(i); setEdit(false); } }} />}
            <a className="text-caption muted underline ms-auto" href={v.open} target="_blank" rel="noopener noreferrer"><bdi>{v.by}</bdi> · {v.site}</a>
          </div>
        </div>}
        {h.how && <section><h3 className="text-label title">{T('How', 'الطريقة')}</h3><p className="text-body-s mt-0.5">{h.how}</p></section>}
        {h.positive && <section><h3 className="text-label title">{T('Positive when', 'يبقى موجب لو')}</h3><p className="text-body-s mt-0.5">{h.positive}</p></section>}
        {sheet && !sheet.disabled && id !== 'grades' && <section className="space-y-2"><h3 className="text-label title">{T('Result', 'النتيجة')}</h3><ResultFor id={id} sheet={sheet} /></section>}
        {h.grades && <section><h3 className="text-label title">{T('Grades', 'الدرجات')}</h3>
          <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body-s">{guide.GRADES.map((g) => <div key={g[0]} className="contents"><dt className="tabular title font-semibold">{g[0]}/5</dt><dd>{T(g[1], g[2])}</dd></div>)}</dl></section>}
        {can('clinical.edit') && id !== 'grades' && (edit ? <OwnVideo id={id} name={h.name} row={mine ? v.row : null} onDone={() => { setEdit(false); setAt(0); }} />
          : <button type="button" className="btn-ghost btn-sm" onClick={() => setEdit(true)}><Video size={16} />{mine ? T('Change our video', 'غيّر فيديو المركز') : T('Add our own video', 'حط فيديو من عندنا')}</button>)}
      </div>
    </Modal>
  );
}
