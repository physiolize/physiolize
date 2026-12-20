// الجداول تبقى كروت على الموبايل (قسم 6b في البريف).
//
// بدل ما نعدّل كل جدول في كل صفحة، بنقرا عناوين الأعمدة مرة واحدة
// وبنحطها على كل خانة في data-label، والـCSS بيبني الكارت منها.
// شغّال في ثيم ERP وعلى الشاشات الصغيرة بس.

const NARROW = '(max-width: 767px)';

function labelCells(table) {
  const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim());
  if (!heads.length) return;
  for (const row of table.querySelectorAll('tbody tr')) {
    const cells = row.children;
    for (let i = 0; i < cells.length; i += 1) {
      const label = heads[i] || '';
      // ما نكتبش من غير داعي: الكتابة بتعمل إعادة رسم
      if (cells[i].getAttribute('data-label') !== label) {
        cells[i].setAttribute('data-label', label);
      }
    }
  }
}

function sweep(root) {
  for (const table of root.querySelectorAll('table.table')) labelCells(table);
}

/** بيشغّل المراقبة ويرجّع دالة الإيقاف. */
export function startTableCards() {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};

  const media = window.matchMedia(NARROW);
  let observer = null;
  let queued = false;

  const run = () => {
    queued = false;
    sweep(document);
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(run);
  };

  const active = () => media.matches && document.documentElement.dataset.design === 'erp';

  const sync = () => {
    if (active() && !observer) {
      observer = new MutationObserver(schedule);
      observer.observe(document.body, { childList: true, subtree: true });
      schedule();
    } else if (!active() && observer) {
      observer.disconnect();
      observer = null;
    }
  };

  media.addEventListener('change', sync);
  // الثيم بيتغيّر على <html>، فبنراقب السمة نفسها
  const themeWatch = new MutationObserver(sync);
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  sync();

  return () => {
    media.removeEventListener('change', sync);
    themeWatch.disconnect();
    if (observer) observer.disconnect();
  };
}
