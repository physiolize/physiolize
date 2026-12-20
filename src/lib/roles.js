import { useSyncState } from './app.jsx';
import { getLang } from './i18n.js';

// اسم الدور زي ما شاشة الموظفين بتعرضه، من role_templates.
export function useRoleLabel() {
  const s = useSyncState();
  const roles = s.static?.role_templates || [];
  const ar = getLang() === 'ar';
  return (key) => {
    const r = roles.find((x) => x.key === key);
    return r ? (ar ? r.label_ar : r.label_en) : key;
  };
}
