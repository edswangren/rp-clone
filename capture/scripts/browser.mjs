// Capture browser: persistent logged-in profile, iPhone 15 Pro emulation, full HAR of the session.
// chrome-devtools-mcp attaches via --browserUrl=http://127.0.0.1:9222 and drives tabs in this context.
// HAR is written ONLY on clean close (Ctrl-C / window close) — never kill -9.
// Usage: cd capture && node scripts/browser.mjs [session-label]
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';

const HOME = process.env.HOME;
const label = process.argv[2] ?? 'session';
const ts = new Date().toISOString().replace(/[:.]/g, '-');
mkdirSync('raw/har', { recursive: true });

const { defaultBrowserType, ...iphone } = devices['iPhone 15 Pro']; // 393w, DPR 3, mobile, touch, iOS UA
const ctx = await chromium.launchPersistentContext(`${HOME}/.rp-capture/chrome-profile`, {
  channel: 'chrome',
  headless: false,
  ...iphone,
  viewport: { width: 393, height: 852 },
  serviceWorkers: 'block', // keep PWA/SW traffic on the page so it's recorded
  recordHar: { path: `raw/har/${ts}--${label}.har`, content: 'embed', mode: 'full' },
  args: ['--remote-debugging-port=9222'],
});

const page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto('https://training.rpstrength.com/');

const stop = async () => { await ctx.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
ctx.on('close', () => process.exit(0));
