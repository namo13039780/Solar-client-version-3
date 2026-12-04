// Bundles the game into dist/ as plain files that work from file:// (Android WebView).
// Images are inlined as data URLs so WebGL never sees a cross-origin texture.
import * as esbuild from 'esbuild';
import { mkdirSync, copyFileSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
await esbuild.build({
  entryPoints: ['web/src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome80'],
  outfile: 'dist/game.js',
  loader: { '.png': 'dataurl' },
  logLevel: 'info',
});
copyFileSync('web/index.html', 'dist/index.html');
copyFileSync('web/style.css', 'dist/style.css');
console.log('built dist/');
