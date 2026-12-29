import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const root = process.cwd();
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff'
};

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const filename = path.resolve(root, '.' + pathname);
    assert.ok(filename.startsWith(root + path.sep), 'requested file must stay inside workspace');
    const body = await readFile(filename);
    response.writeHead(200, {
      'content-type': mime[path.extname(filename)] || 'application/octet-stream',
      'cache-control': 'no-store'
    });
    response.end(body);
  } catch (error) {
    response.writeHead(error?.code === 'ENOENT' ? 404 : 500, { 'content-type': 'text/plain; charset=utf-8' });
    response.end(error?.code === 'ENOENT' ? 'Not found' : 'Test server error');
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
const baseUrl = 'http://127.0.0.1:' + address.port + '/';
const browserErrors = [];
const failedRequests = [];
const badResponses = [];
let browser;

try {
  await (await import('node:fs/promises')).mkdir('.artifacts/main-game-startup', { recursive: true });
  browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (error) => browserErrors.push('pageerror: ' + error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push('console: ' + message.text());
  });
  page.on('requestfailed', (request) => failedRequests.push({
    url: request.url(),
    error: request.failure()?.errorText
  }));
  page.on('response', (response) => {
    if (response.status() >= 400) badResponses.push({ url: response.url(), status: response.status() });
  });

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => {
    const button = document.querySelector('#start-btn');
    const status = document.querySelector('#load-pct')?.textContent || '';
    return (button && !button.classList.contains('hidden')) || /失敗|超時/.test(status);
  }, null, { timeout: 55000 }).catch(() => {});

  const diagnostics = await page.evaluate(() => {
    const button = document.querySelector('#start-btn');
    const pct = document.querySelector('#load-pct');
    const label = document.querySelector('#load-label');
    const canvas = document.querySelector('#gl');
    return {
      title: document.title,
      ready: !!window.FLYLE_DEBUG?.G?.ready,
      started: !!window.FLYLE_DEBUG?.G?.started,
      startButtonVisible: !!button && !button.classList.contains('hidden'),
      loadingLabel: label?.textContent || null,
      loadingPercent: pct?.textContent || null,
      demStatus: window.FLYLE_DEBUG?.demStatus || null,
      canvas: canvas ? { width: canvas.width, height: canvas.height } : null,
      webgl: (() => {
        try {
          const probe = document.createElement('canvas');
          return !!(probe.getContext('webgl2') || probe.getContext('webgl'));
        } catch { return false; }
      })()
    };
  });

  await page.screenshot({
    path: '.artifacts/main-game-startup/desktop-chromium.png',
    fullPage: true
  }).catch(() => {});

  assert.ok(
    diagnostics.ready && diagnostics.startButtonVisible,
    'main FLYLE browser startup failed: ' + JSON.stringify({
      diagnostics,
      browserErrors: browserErrors.slice(-15),
      failedRequests: failedRequests.slice(-15),
      badResponses: badResponses.slice(-15)
    })
  );

  console.log(JSON.stringify({
    status: 'passed',
    profile: 'Main FLYLE desktop Chromium 1440x900',
    diagnostics,
    browserErrors: browserErrors.slice(-8),
    failedRequests: failedRequests.slice(-8),
    badResponses: badResponses.slice(-8)
  }, null, 2));
  await context.close();
} catch (error) {
  console.error('Main FLYLE startup browser test failed:', error);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
}
