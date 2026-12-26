// زيارات خلصت ومحدش حاسبها. نفس النافذة عند الريسبشن والمحاسب والمدير.
import { useState } from 'react';
import { useApp, useLookups } from '../../lib/app.jsx';
import { L } from '../../lib/i18n.js';
import { arCount, fmtDate, money, patientName, personName } from '../../lib/format.js';
import { Empty, Modal, firstClick, useToast } from '../../components/ui.jsx';
import { T } from '../catalog.js';
import { Collect, makeBill, serviceLine } from './Collect.jsx';
import { priceFor } from './day.jsx';
import { Task } from './parts.jsx';

export const unbilledText = (n) => (n === 1 ? 'زيارة خلصت ومحدش حاسبها' : `${arCount(n, '', 'زيارتين', 'زيارات', 'زيارة')} خلصوا ومحدش حاسبهم`);
/** الزيارات اللي خلصت ومحدش حاسبها: واحدة واحدة، أو كل الفواتير مرة واحدة. */
export function UnbilledDialog({ list, onClose }) {
  const { clinic, can } = useApp(); const look = useLookups(); const toast = useToast(); const [one, setOne] = useState(null); const cur = clinic?.currency; const ready = list.filter((a) => Number(look.serviceById[a.service_id]?.price) > 0);
  if (one) return <Collect a={one} onClose={() => setOne(null)} />;
  const all = () => { if (!firstClick('bills', 3000)) return; for (const a of ready) { const p = look.patientById[a.patient_id]; makeBill({ a, line: serviceLine(look.serviceById[a.service_id]), clinic, ins: look.insurerById[p?.insurer_id] || null, can }); } toast(T(`${ready.length} invoices made`, ready.length === 1 ? 'الفاتورة اتعملت' : `اتعمل ${arCount(ready.length, '', 'فاتورتين', 'فواتير', 'فاتورة')}`)); onClose(); };
  return (
    <Modal wide title={T('Finished and never billed', 'زيارات خلصت ومحدش حاسبها')} onClose={onClose}
      footer={ready.length > 0 && can('billing.edit') && <button type="button" className="btn-primary btn-lg w-full" onClick={all}>{T(`Make ${ready.length} invoices`, ready.length === 1 ? 'اعمل الفاتورة' : `اعمل ${arCount(ready.length, '', 'الفاتورتين', 'فواتير', 'فاتورة')}`)}</button>}>
      {list.length ? <><p className="text-body-s muted mb-2">{T('Each invoice stays open on the patient until it is collected.', 'كل فاتورة بتفضل مفتوحة على المريض لحد ما تتحصّل.')}</p>
        <ul>{list.map((a) => { const price = priceFor(a, look); return <Task key={a.id} title={patientName(look.patientById[a.patient_id])} detail={[fmtDate(a.starts_at, 'short'), L(look.serviceById[a.service_id]) || T('no service on it', 'من غير خدمة'), personName(look.staffById[a.therapist_id])].filter(Boolean).join('، ')}
          button={price.list > 0 ? T(`Collect ${money(price.patient, cur)}`, `حصّل ${money(price.patient, cur)}`) : T('Set the price', 'حدد الخدمة')} onClick={() => setOne(a)} />; })}</ul></> : <Empty title={T('Everything is billed', 'كله اتحاسب')} />}
    </Modal>
  );
}
