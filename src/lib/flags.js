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

/* شاشات جديدة مطفية افتراضيًا، فالعيادة الشغالة ما تشوفهاش.
 *   المتابعة:     ?followup=on   ?followup=off
 *   طابور اليوم:  ?queue=on      ?queue=off
 * التشغيل بيبقى على الجهاز ده بس.
 */
export function readScreenFlagsFromUrl() {
  let params;
  try { params = new URLSearchParams(window.location.search); } catch { return; }
  for (const name of ['followup', 'queue', 'next']) {
    const value = params.get(name);
    if (value === null) continue;
    const flags = read();
    if (value === 'on') flags[name] = true;
    else delete flags[name];
    write(flags);
  }
}
export const followUpOn = () => read().followup === true;
export const queueOn = () => read().queue === true;

/* مساحة الشغل الطبي الجديدة (التقييم، النوت، الخطة، المقاييس، الاختصارات).
 *   ?next=on   ?next=off
 * مقفولة افتراضيًا، والتشغيل على الجهاز ده بس. محتاجة migration رقم 32 يتنفّذ الأول.
 */
export const nextOn = () => read().next === true;
