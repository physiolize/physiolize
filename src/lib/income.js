import { localDateOf } from './format.js';

// كل الفلوس اللي دخلت العيادة في شكل واحد: دفعات الفواتير + الإيراد اليدوي.
// أي رقم «إيراد» أو «محصّل» أو «كاش في الدرج» لازم يتحسب من هنا، وإلا
// الإيراد اليدوي يتنسي في حتة ويظهر في حتة، والأرقام ما تتطابقش.
// المرتجع بيتحسب بالسالب زي ما كان.
export function incomeRows(payments, revenue = []) {
  return [
    ...payments.map((p) => ({
      day: localDateOf(p.paid_at),
      amount: (p.kind === 'refund' ? -1 : 1) * Number(p.amount),
      method: p.method,
      source: 'payment',
    })),
    ...revenue.filter((r) => !r.deleted_at).map((r) => ({
      day: r.received_on,
      amount: Number(r.amount),
      method: r.method,
      source: 'manual',
    })),
  ];
}

export const sumBetween = (rows, from, to) => rows
  .filter((r) => r.day >= from && r.day <= to)
  .reduce((s, r) => s + r.amount, 0);
