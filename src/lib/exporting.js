// أي ملف بينزل من البرنامج بيتسجّل قبل ما ينزل: مين، إيه، وكام صف. بيانات المرضى لصاحب المركز بس، والسيرفر بيتأكد.
import { supabase } from './supabase.js';
import { sync } from './sync.js';
import { downloadCsv } from './format.js';
import { t, serverMessage } from './i18n.js';
import { useToast } from '../components/ui.jsx';

export function useExport() {
  const toast = useToast();
  return async (what, name, rows) => {
    if (!navigator.onLine) return toast(t('online_only'), 'bad');
    const { error } = await supabase.rpc('log_export', { p_clinic: sync.clinicId, p_what: what, p_rows: Math.max(0, rows.length - 1) });
    if (error) return toast(serverMessage(error.message), 'bad');
    downloadCsv(name, rows);
    return undefined;
  };
}
