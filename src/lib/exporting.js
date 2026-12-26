// أي ملف بينزل من البرنامج بيتسجّل قبل ما ينزل: مين، إيه، وكام صف. بيانات المرضى لصاحب المركز بس، والسيرفر بيتأكد.
import { supabase } from './supabase.js';
import { sync } from './sync.js';
import { downloadCsv } from './format.js';
import { t, serverMessage } from './i18n.js';
import { useToast } from '../components/ui.jsx';

async function allowed(toast, what, rows) {
  if (!navigator.onLine) { toast(t('online_only'), 'bad'); return false; }
  const { error } = await supabase.rpc('log_export', { p_clinic: sync.clinicId, p_what: what, p_rows: Math.max(0, rows) });
  if (error) toast(serverMessage(error.message), 'bad');
  return !error;
}
export function useExport() {
  const toast = useToast();
  return async (what, name, rows) => { if (await allowed(toast, what, rows.length - 1)) downloadCsv(name, rows); };
}
/** ملف جاهز (إكسل): بيتعمل بعد ما التنزيل يتسجّل. make بترجّع الـBlob. */
export function useExportFile() {
  const toast = useToast();
  return async (what, name, rows, make) => { if (!await allowed(toast, what, rows)) return; const { downloadBlob } = await import('./xlsx.js'); downloadBlob(name.replace(/[\\/:*?"<>|]/g, '-'), await make()); };
}
