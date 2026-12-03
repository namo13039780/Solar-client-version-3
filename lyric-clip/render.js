// Usage: node render.js out.mp4 [fps]       (preview stills: node render.js --stills dir t1 t2 ...)
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');

(async () => {
  const args = process.argv.slice(2);
  const browser = await chromium.launch();
  const scale = Number(process.env.SCALE || 1);  // SCALE=2 -> 2160x3840 (4K)
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: scale });
  await page.goto('file://' + path.resolve(__dirname, 'scene.html'));
  await page.evaluate(() => document.fonts.ready);

  if (args[0] === '--stills') {
    const dir = args[1]; const times = args.slice(2).map(Number); const fps = 30;
    const total = await page.evaluate(() => TOTAL_SECONDS);
    let f = 0;
    for (const T of times) {
      for (; f / fps <= T; f++) await page.evaluate(([t, dt]) => renderFrame(t, dt), [f / fps, 1 / fps]);
      await page.screenshot({ path: `${dir}/t${T}.png` });
    }
    console.log('total', total); await browser.close(); return;
  }

  const out = args[0] || 'clip.mp4'; const fps = Number(args[1] || 30);
  const total = await page.evaluate(() => TOTAL_SECONDS);
  const N = Math.round((Number(process.env.DURATION) || total) * fps);  // DURATION extends past the loop point (holds the opening frame)
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', scale > 1 ? '15' : '17', '-preset', 'medium', '-movflags', '+faststart', out],
    { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = 0; f < N; f++) {
    await page.evaluate(([t, dt]) => renderFrame(t, dt), [f / fps, 1 / fps]);
    const buf = await page.screenshot({ type: 'jpeg', quality: 94 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (f % 60 === 0) process.stderr.write(`frame ${f}/${N}\n`);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  await browser.close();
  console.log('done', out, N, 'frames', total.toFixed(2) + 's');
})();
