// حسابات المخزن: هيخلص إمتى، نطلب كام، وفيه استهلاك زيادة ولا لأ.
// كله محسوب من inventory_movements اللي سببها 'used' بس — التعديل بعد الجرد
// ('adjusted') والمنتهي ('expired') مش استهلاك، ولو دخلوا كانوا هيلخبطوا المعدل.

const DAY = 86400000;
const dateOf = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const plus = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dateOf(d);
};
const daysFrom = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / DAY);

// كمية الطلب بتكفي 4 أسابيع بعد ما المخزون الحالي يخلص، وبترجّع الحد الأدنى.
export const COVER_DAYS = 28;
// تحت كام يوم نبدأ ننبّه، وتحت كام يوم يبقى أحمر
export const WARN_DAYS = 14;
export const ALERT_DAYS = 7;

/**
 * items:  inventory_items
 * moves:  inventory_movements
 * today, weekStart: 'YYYY-MM-DD'
 * threshold: نسبة الزيادة المسموحة قبل ما نقول «استهلاك زيادة» (افتراضي 20%)
 */
export function stockStats(items, moves, { today, weekStart, threshold = 20 }) {
  const usedByItem = {};
  for (const m of moves) {
    if (m.reason !== 'used') continue;
    (usedByItem[m.item_id] ||= []).push({ day: dateOf(m.created_at), qty: Math.abs(Number(m.change)) });
  }

  return items.map((it) => {
    const uses = usedByItem[it.id] || [];
    const qty = Number(it.quantity) || 0;
    const reorder = Number(it.reorder_level) || 0;
    const first = uses.length ? uses.reduce((a, u) => (u.day < a ? u.day : a), uses[0].day) : null;

    // الأسبوع ده
    const usedWeek = uses.filter((u) => u.day >= weekStart && u.day <= today).reduce((s, u) => s + u.qty, 0);

    // الطبيعي: متوسط الأسابيع الكاملة اللي قبل الأسبوع ده (لحد 4). بنقسم على
    // عدد الأسابيع اللي فيها تاريخ فعلاً — لو قسمنا على 4 وعندنا أسبوعين بس،
    // الطبيعي هيطلع نص قيمته وكل حاجة هتبان «استهلاك زيادة».
    let normalWeek = null;
    if (first && first < weekStart) {
      const weeks = Math.min(4, Math.max(1, Math.floor(daysFrom(first, weekStart) / 7)));
      const from = plus(weekStart, -7 * weeks);
      const total = uses.filter((u) => u.day >= from && u.day < weekStart).reduce((s, u) => s + u.qty, 0);
      normalWeek = total / weeks;
    }

    // المعدل اليومي من آخر 28 يوم (أو من أول صرف لو أقرب). محتاجين أسبوع
    // على الأقل، وإلا يوم صرف كبير واحد يطلّع توقّع مرعب.
    let dailyRate = null;
    if (first) {
      const span = Math.min(28, daysFrom(first, today) + 1);
      if (span >= 7) {
        const from = plus(today, -(span - 1));
        const total = uses.filter((u) => u.day >= from && u.day <= today).reduce((s, u) => s + u.qty, 0);
        dailyRate = total > 0 ? total / span : null;
      }
    }

    const daysLeft = dailyRate ? Math.floor(qty / dailyRate) : null;
    const orderQty = dailyRate ? Math.max(0, Math.ceil(dailyRate * COVER_DAYS + reorder - qty)) : null;
    const low = qty <= reorder;
    const overuse = normalWeek !== null && normalWeek > 0 && usedWeek > normalWeek * (1 + threshold / 100);
    const soon = daysLeft !== null && daysLeft <= WARN_DAYS;

    let severity = null;
    if (low || (daysLeft !== null && daysLeft <= ALERT_DAYS)) severity = 'alert';
    else if (overuse || soon) severity = 'warn';

    return {
      id: it.id, item: it, quantity: qty, reorder, unit: it.unit,
      usedWeek, normalWeek, dailyRate, daysLeft, orderQty,
      low, overuse, soon, severity,
    };
  });
}
