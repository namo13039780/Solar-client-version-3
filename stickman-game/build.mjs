// Bundles the game into dist/ as plain files that work from file:// (Android WebView).
// Images are inlined as data URLs so WebGL never sees a cross-origin texture.
import * as esbuild from 'esbuild';
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';

// CI sets BUILD_NUMBER (the GitHub run number); local builds are "dev"
const VERSION = process.env.BUILD_NUMBER || 'dev';

mkdirSync('dist', { recursive: true });
await esbuild.build({
  entryPoints: ['web/src/main.js'],
  bundle: true,
  minify: !process.env.NOMIN,
  format: 'iife',
  target: ['chrome80', 'safari14'],
  outfile: 'dist/game.js',
  loader: { '.png': 'dataurl', '.mp3': 'dataurl', '.bin': 'binary', '.glb': 'binary' },
  define: { __VERSION__: JSON.stringify(VERSION) },
  logLevel: 'info',
});
// ?v= makes browsers (iPhone home-screen web app) fetch the new game instead of a cached old one
writeFileSync('dist/index.html', readFileSync('web/index.html', 'utf8')
  .replace('href="style.css"', `href="style.css?v=${VERSION}"`).replace('src="game.js"', `src="game.js?v=${VERSION}"`));
copyFileSync('web/style.css', 'dist/style.css');
copyFileSync('web/manifest.json', 'dist/manifest.json');
copyFileSync('web/assets/logo.jpg', 'dist/logo.jpg');   // menu logo (assets-src/logo.jpg)
// launcher icon doubles as the iPhone home-screen icon
copyFileSync('android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', 'dist/icon.png');
console.log('built dist/ version', VERSION);
