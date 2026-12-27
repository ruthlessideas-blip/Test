// Captures five camera angles with realism off and on, for a visual check.
//   npm run inspect            -> shots/before-*.png and shots/after-*.png
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
let chromium; try { ({ chromium } = await import('playwright')); } catch { try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { console.error('Install Playwright first: npm i -D playwright && npx playwright install chromium'); process.exit(1); } }
const server = await createServer({ server: { port: 0 }, logLevel: 'error' }); await server.listen();
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], browser = await chromium.launch({ args }).catch(() => chromium.launch({ args, executablePath: process.env.CHROME || '/opt/pw-browsers/chromium' }));
const page = await browser.newPage({ viewport: { width: 960, height: 540 } }); let failed = false;
page.on('pageerror', e => { failed = true; console.error(e.message); }); page.on('console', m => { if (m.type() === 'error') { failed = true; console.error(m.text()); } });
await page.goto(server.resolvedUrls.local[0]); await page.waitForFunction(() => window.__inspect);
mkdirSync('shots', { recursive: true });
for (const [name, on] of [['before', false], ['after', true]]) for (const [i, view] of ['chase', 'front', 'rear', 'cockpit', 'wide'].entries()) {
  const [url, cost] = await page.evaluate(([i, on]) => { const cost = window.__inspect(i, on); return [document.getElementById('c').toDataURL('image/png'), cost]; }, [i, on]); if (on) console.log(view, cost.triangles.toLocaleString(), 'triangles,', cost.calls, 'draw calls');
  (await import('node:fs')).writeFileSync(`shots/${name}-${i + 1}-${view}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close(); await server.close(); console.log('Wrote 10 images to shots/'); process.exit(failed ? 1 : 0);
