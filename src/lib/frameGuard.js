// الحماية من التأطير (clickjacking): حد يحط التطبيق جوه iframe في صفحة بتاعته
// ويخلي أخصائي داخل بحسابه يدوس على حاجة من غير ما ياخد باله.
//
// الحل الصح ترويسة X-Frame-Options أو frame-ancestors، وGitHub Pages ما
// بتبعتش ترويسات، والـ meta مش بتقبل frame-ancestors. فده أضعف من الصح،
// بس مش ولا حاجة.
//
// بنحاول نطلع بره الإطار الأول. لو المهاجم مقفّل التنقّل بـ sandbox، مش
// هينفع نخرج — فبنفضّي الصفحة ونوريه تحذير، يعني ما يبقاش فيه حاجة يدوس
// عليها أصلاً.
export function frameGuard() {
  let framed = false;
  try {
    framed = window.top !== window.self;
  } catch {
    // الوصول لـ window.top اترفض، يعني إحنا جوه إطار من أصل تاني.
    framed = true;
  }
  if (!framed) return;

  try {
    window.top.location = window.self.location.href;
  } catch { /* sandbox مانع التنقّل — بنكمل على الخطة التانية */ }

  const ar = (document.documentElement.lang || 'ar').startsWith('ar');
  document.documentElement.innerHTML = '';
  const b = document.createElement('body');
  b.setAttribute('style', 'margin:0;display:flex;align-items:center;justify-content:center;'
    + 'min-height:100vh;font-family:system-ui,sans-serif;text-align:center;padding:24px');
  b.setAttribute('dir', ar ? 'rtl' : 'ltr');
  const p = document.createElement('p');
  p.textContent = ar
    ? 'لأسباب أمنية، Physiolize مش بيشتغل جوه صفحة تانية. افتحه في نافذة لوحده.'
    : 'For security, Physiolize does not run inside another page. Open it in its own window.';
  b.appendChild(p);
  document.documentElement.appendChild(b);
}
