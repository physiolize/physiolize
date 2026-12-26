// «مفيش حساسية»، «لا»، «NKDA»… كلها معناها إن مفيش. التنبيه الأحمر بيطلع بس لما يكون فيه حاجة فعلًا.
// القاعدة: كل كلمة في الجملة لازم تكون من كلام النفي، فـ«مفيش غير البنسلين» و«لا يتحمل الأسبرين» بيفضلوا تنبيه.
const NO = new Set(['لا', 'لاء', 'مفيش', 'مافيش', 'فيش', 'ليس', 'ليست', 'معندوش', 'معندهاش', 'ماعندوش', 'ماعندهاش', 'عندوش', 'عندهاش', 'بدون', 'لم', 'ولا', 'سليم', 'سليمه', 'لايوجد', 'لاتوجد', 'لاشي', 'لاشيء', 'منفي', 'نفي',
  'no', 'none', 'nil', 'nothing', 'not', 'denies', 'denied', 'nka', 'nkda', 'nkfa', 'na', 'unknown', 'x', '0', 'nad', 'negative']);
const FILLER = new Set(['يوجد', 'توجد', 'اي', 'حساسيه', 'حساسيات', 'معروفه', 'معروف', 'من', 'ادويه', 'دواء', 'دوا', 'اكل', 'طعام', 'حاجه', 'شيء', 'شي', 'شئ', 'لديه', 'لديها', 'عنده', 'عندها', 'يذكر', 'تذكر', 'خالص', 'حمد', 'لله', 'نهائي', 'نهائيا', 'ما', 'حتي', 'و', 'او', 'امراض', 'مزمنه', 'مرض', 'مزمن', 'عمليات', 'سابقه', 'موانع', 'احتياطات', 'هو', 'هي', 'المريض', 'مريض',
  'known', 'any', 'drug', 'drugs', 'food', 'allergy', 'allergies', 'allergic', 'reported', 'to', 'medication', 'medications', 'history', 'of', 'patient', 'has', 'the', 'recorded', 'stated', 'and', 'or', 'a', 'n', 'conditions', 'chronic', 'precautions', 'surgeries']);

const words = (s) => String(s).toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/غير\s*معروف(ه)?/g, ' مفيش ').replace(/n\s*\/\s*a|n\.a\.?/g, ' na ').replace(/n\.?k\.?d\.?a\.?/g, ' nkda ')
  .replace(/[^\u0600-\u06FFa-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
  .map((w) => (NO.has(w) || FILLER.has(w) ? w : /^لل/.test(w) ? w.slice(2) : /^ال./.test(w) ? w.slice(2) : w));

export function saysNothing(text) {
  if (text == null || !String(text).trim()) return true;
  const w = words(text);
  if (!w.length) return true; // شرط أو نقط بس
  return w.some((x) => NO.has(x)) && w.every((x) => NO.has(x) || FILLER.has(x));
}
export const meaningful = (text) => (typeof text === 'string' && !saysNothing(text) ? text : null);
