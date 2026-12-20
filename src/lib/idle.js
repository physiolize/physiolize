// قرار الخروج التلقائي، مفصول عن الواجهة عشان يتختبر لوحده.
// كمبيوتر الاستقبال بيفضل مفتوح وعليه بيانات مرضى، فالبريف طالب خروج بعد
// 30 دقيقة خمول.

export const IDLE_MS = 30 * 60 * 1000;
export const WARN_MS = 60 * 1000; // ننبّه قبل الخروج بدقيقة

// idleMs: عدى قد إيه من غير أي ضغطة أو كتابة.
// pending: تعديلات لسه ما وصلتش للسيرفر.
// بترجّع: action = 'none' | 'warn' | 'hold' | 'signout'
//   warn    = وريه العداد
//   hold    = الوقت خلص بس فيه تعديلات معلّقة، فمش بنخرج ومش بنمسح حاجة
//   signout = اخرج دلوقتي
export function idleDecision(idleMs, pending = 0, { idle = IDLE_MS, warn = WARN_MS } = {}) {
  if (idleMs < idle - warn) return { action: 'none', secs: null };
  if (idleMs < idle) return { action: 'warn', secs: Math.ceil((idle - idleMs) / 1000) };
  // التعديلات اللي لسه ما اترفعتش أهم من الخروج: ملاحظة إكلينيكية ضايعة
  // أسوأ بكتير من شاشة سايبة مفتوحة. مش بنستخدم discard هنا أبدًا.
  if (pending > 0) return { action: 'hold', secs: 0 };
  return { action: 'signout', secs: 0 };
}
