// GitHub Pages serves 404.html for unknown paths; make it the app so deep links work.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// GitHub Pages ما بتبعتش ترويسات HTTP مخصصة، فالـ CSP لازم تيجي في meta جوه
// الصفحة. والـ meta مش بتدعم frame-ancestors ولا report-uri — الحماية من
// التأطير بتتعمل في frameGuard بتاع التطبيق.
//
// بنولّد البوليسي من الملف المبني نفسه عشان بصمات السكريبتات الـ inline
// تفضل مظبوطة لوحدها. لو اتكتبت بالإيد، أول تعديل في سكريبت جوه index.html
// كان هيبوّظ الصفحة من غير ما حد ياخد باله.
const SUPABASE = process.env.VITE_SUPABASE_URL || 'https://uwqtfwtciaucmsdydhrb.supabase.co';
const wss = SUPABASE.replace(/^https:/, 'wss:');

const html = readFileSync('dist/index.html', 'utf8');

const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
  .map((m) => m[1])
  .filter((code) => code.trim().length > 0)
  .map((code) => `'sha256-${createHash('sha256').update(code, 'utf8').digest('base64')}'`);

const policy = [
  "default-src 'self'",
  `script-src 'self' ${hashes.join(' ')}`.trim(),
  // React بيحط style= على عناصر كتير، ودي محتاجة unsafe-inline في style-src.
  // مش خطر زي اللي في script-src، بس برضه مش مجاني — لو اتشالت الـ inline
  // styles يومًا ما، تتشال من هنا.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: " + SUPABASE,
  "font-src 'self'",
  `connect-src 'self' ${SUPABASE} ${wss}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "upgrade-insecure-requests",
].join('; ');

const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}" />`;
if (!html.includes('Content-Security-Policy')) {
  writeFileSync('dist/index.html', html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    ${meta}`));
}

copyFileSync('dist/index.html', 'dist/404.html');
// الصفحات العامة اللي بيتبعت لينكها برّه (جوجل، محركات البحث) لازم ترجع 200
// مش 404، فبنحط نسخة حقيقية من الصفحة على العنوان نفسه.
for (const page of ['privacy', 'terms', 'welcome', 'login', 'subscribe']) {
  mkdirSync(`dist/${page}`, { recursive: true });
  copyFileSync('dist/index.html', `dist/${page}/index.html`);
}
writeFileSync('dist/.nojekyll', '');
console.log(`postbuild: 404.html, .nojekyll, CSP with ${hashes.length} inline-script hash(es)`);
