/* علم التصميم الجديد (ديزاين البريف الأبيض والأسود).
 *
 * مطفي افتراضيًا. العيادة الشغالة ما بتشوفش حاجة مختلفة لحد ما يتفتح بإيد.
 *
 *   تشغيل:  أضف ?design=erp على أي رابط — بيتسجّل ويفضل شغّال
 *   إطفاء:  ?design=off
 *
 * محفوظ في localStorage تحت physiolize:flags، منفصل عن physiolize:prefs
 * علشان تفضيلات المستخدم ما تختلطش بعلم تجريبي.
 */
const KEY = 'physiolize:flags';

function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function write(f) {
  try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* وضع خاص */ }
}

/** يقرا ?design= من الرابط ويسجّله. بيتندَه مرة واحدة عند الإقلاع. */
export function readDesignFlagFromUrl() {
  let value = null;
  try {
    value = new URLSearchParams(window.location.search).get('design');
  } catch { /* لا شيء */ }
  if (value === null) return;
  const flags = read();
  if (value === 'erp') flags.design = 'erp';
  else delete flags.design;
  write(flags);
}

/** true يعني ديزاين البريف شغّال. */
export function erpDesign() {
  return read().design === 'erp';
}

/* الشاشات الجديدة هي الأساسية لكل المستخدمين (1.8.0).
 *   ?next=off  يرجّع الجهاز ده بس للشكل القديم، و ?next=on يلغي الرجوع.
 * الشكل القديم فاضل في الكود كمخرج طوارئ مؤقت، ومش بيتعرض على حد.
 */
/** يقرا ?next= من الرابط ويسجّله على الجهاز ده بس. */
export function readScreenFlagsFromUrl() {
  let params;
  try { params = new URLSearchParams(window.location.search); } catch { return; }
  const value = params.get('next');
  if (value === null) return;
  const flags = read();
  if (value === 'off') flags.next = false;
  else delete flags.next;
  write(flags);
}

export const nextOn = () => read().next !== false;
