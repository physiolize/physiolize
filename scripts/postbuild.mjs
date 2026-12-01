// GitHub Pages serves 404.html for unknown paths; make it the app so deep links work.
import { copyFileSync, writeFileSync } from 'node:fs';
copyFileSync('dist/index.html', 'dist/404.html');
writeFileSync('dist/.nojekyll', '');
console.log('postbuild: 404.html and .nojekyll written');
