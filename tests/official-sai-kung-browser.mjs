import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, webkit, devices } from 'playwright';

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
    const requestedPath = path.resolve(root, '.' + pathname);
    const filename = pathname.endsWith('/') ? path.join(requestedPath, 'index.html') : requestedPath;
    assert.ok(filename.startsWith(root + path.sep) || filename === path.join(root, 'index.html'), 'path must stay inside workspace');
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
const baseUrl = 'http://127.0.0.1:' + address.port + '/official-sai-kung-test/';
const failures = [];
const results = [];

async function waitForViewerOrExplain(page, profile, screenshotPath, browserErrors, failedRequests, badResponses) {
  await page.waitForFunction(() => !!document.querySelector('#cesiumContainer .cesium-viewer'), null, { timeout: 30000 }).catch(() => {});
  const diagnostics = await page.evaluate(() => {
    const canvas = [...document.querySelectorAll('#cesiumContainer canvas')];
    let webgl = 'unavailable';
    try {
      const probe = document.createElement('canvas');
      webgl = probe.getContext('webgl2') ? 'webgl2' : probe.getContext('webgl') ? 'webgl' : 'no-context';
    } catch (error) {
      webgl = 'error: ' + error.message;
    }
    return {
      readyState: document.readyState,
      cesiumGlobal: !!window.Cesium,
      viewerConstructor: typeof window.Cesium?.Viewer,
      ellipsoidTerrainProvider: typeof window.Cesium?.EllipsoidTerrainProvider,
      viewerElement: !!document.querySelector('#cesiumContainer .cesium-viewer'),
      canvasCount: canvas.length,
      canvasDimensions: canvas.map((item) => [item.width, item.height]),
      webglProbe: webgl,
      connectionState: document.querySelector('#connection-state')?.textContent,
      connectionError: document.querySelector('#connection-error')?.textContent,
      mapMessage: document.querySelector('#map-loading')?.innerText,
      cesiumScript: document.querySelector('script[src*="Cesium.js"]')?.src,
      cesiumResources: performance.getEntriesByType('resource').filter((item) => item.name.includes('Cesium.js') || item.name.includes('cesium@')).map((item) => ({ name: item.name, duration: Math.round(item.duration), bytes: item.transferSize }))
    };
  });
  await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});
  if (!diagnostics.viewerElement || !diagnostics.cesiumGlobal || diagnostics.canvasCount === 0) {
    throw new Error(profile + ' could not initialize Cesium Viewer: ' + JSON.stringify({
      diagnostics,
      browserErrors: browserErrors.slice(-15),
      failedRequests: failedRequests.slice(-15),
      badResponses: badResponses.slice(-15)
    }));
  }
}

async function checkDesktop() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const browserErrors = [];
    const failedRequests = [];
    const badResponses = [];
    page.on('pageerror', (error) => { browserErrors.push('pageerror: ' + error.message); failures.push('Desktop Chromium page error: ' + error.message); });
    page.on('console', (message) => { if (message.type() === 'error') browserErrors.push('console: ' + message.text()); });
    page.on('requestfailed', (request) => failedRequests.push({ url: request.url(), error: request.failure()?.errorText }));
    page.on('response', (response) => { if (response.status() >= 400) badResponses.push({ url: response.url(), status: response.status() }); });
    const officialRequests = [];
    page.on('request', (request) => {
      if (request.url().includes('data.map.gov.hk')) officialRequests.push(request.url());
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await waitForViewerOrExplain(page, 'Desktop Chromium', '.artifacts/official-sai-kung-test/desktop-chromium-diagnostics.png', browserErrors, failedRequests, badResponses);
    assert.equal(await page.locator('#device-mode').innerText(), '桌面');
    assert.equal(await page.locator('#load-data').isDisabled(), true, 'official data must remain blocked until guardian confirmation');
    assert.equal(await page.locator('#remove-data').isDisabled(), true);

    await page.locator('[data-quality="detail"]').click();
    assert.equal(await page.locator('[data-quality="detail"]').getAttribute('class'), 'selected');
    await page.locator('[data-view="villa"]').click();
    await page.locator('[data-view="town"]').click();
    await page.locator('[data-view="overview"]').click();

    await page.locator('#guardian-confirm').check();
    assert.equal(await page.locator('#load-data').isEnabled(), true);
    await page.locator('#guardian-confirm').uncheck();
    assert.equal(await page.locator('#load-data').isDisabled(), true);
    assert.equal(officialRequests.length, 0, 'no official tiles may be requested without a guardian-approved key');

    await page.screenshot({ path: '.artifacts/official-sai-kung-test/desktop-chromium.png', fullPage: true });
    results.push({
      profile: 'Desktop Chromium 1440x1000',
      status: 'passed',
      cesiumViewer: true,
      canvases: await page.locator('#cesiumContainer canvas').count(),
      guardianGate: true,
      officialTileRequestsWithoutKey: officialRequests.length
    });
    await context.close();
  } finally {
    await browser.close();
  }
}

async function checkTabletWebKit() {
  const browser = await webkit.launch({ headless: true });
  try {
    const context = await browser.newContext({
      ...devices['iPad Pro 11'],
      viewport: { width: 834, height: 1194 },
      screen: { width: 834, height: 1194 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: 'zh-TW'
    });
    const page = await context.newPage();
    const browserErrors = [];
    const failedRequests = [];
    const badResponses = [];
    page.on('pageerror', (error) => { browserErrors.push('pageerror: ' + error.message); failures.push('Tablet WebKit page error: ' + error.message); });
    page.on('console', (message) => { if (message.type() === 'error') browserErrors.push('console: ' + message.text()); });
    page.on('requestfailed', (request) => failedRequests.push({ url: request.url(), error: request.failure()?.errorText }));
    page.on('response', (response) => { if (response.status() >= 400) badResponses.push({ url: response.url(), status: response.status() }); });
    const officialRequests = [];
    page.on('request', (request) => {
      if (request.url().includes('data.map.gov.hk')) officialRequests.push(request.url());
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await waitForViewerOrExplain(page, 'Tablet WebKit touch emulation', '.artifacts/official-sai-kung-test/tablet-webkit-diagnostics.png', browserErrors, failedRequests, badResponses);
    assert.equal(await page.locator('#device-mode').innerText(), '觸控裝置');
    assert.equal(await page.locator('#load-data').isDisabled(), true);
    await page.locator('[data-quality="detail"]').tap();
    assert.equal(await page.locator('[data-quality="detail"]').getAttribute('class'), 'selected');
    await page.locator('[data-view="villa"]').tap();
    await page.locator('[data-view="town"]').tap();
    await page.locator('[data-view="overview"]').tap();

    const layout = await page.evaluate(() => ({
      viewportWidth: document.documentElement.clientWidth,
      pageWidth: document.documentElement.scrollWidth,
      viewerWidth: Math.round(document.querySelector('#cesiumContainer').getBoundingClientRect().width),
      viewerHeight: Math.round(document.querySelector('#cesiumContainer').getBoundingClientRect().height),
      hasWebGLCanvas: [...document.querySelectorAll('#cesiumContainer canvas')].some((canvas) => canvas.width > 0 && canvas.height > 0)
    }));
    assert.ok(layout.pageWidth <= layout.viewportWidth + 1, 'tablet layout must not overflow horizontally');
    assert.ok(layout.viewerWidth >= 300 && layout.viewerHeight >= 350, '3D viewer must remain usable at tablet size');
    assert.ok(layout.hasWebGLCanvas, 'Cesium must create a drawable canvas');
    assert.equal(officialRequests.length, 0, 'no official tiles may be requested without a guardian-approved key');

    await page.screenshot({ path: '.artifacts/official-sai-kung-test/tablet-webkit-emulation.png', fullPage: true });
    results.push({
      profile: 'Tablet WebKit / iPad Pro 11 viewport 834x1194, touch emulation',
      status: 'passed',
      ...layout,
      guardianGate: true,
      officialTileRequestsWithoutKey: officialRequests.length
    });
    await context.close();
  } finally {
    await browser.close();
  }
}

try {
  await (await import('node:fs/promises')).mkdir('.artifacts/official-sai-kung-test', { recursive: true });
  try { await checkDesktop(); } catch (error) { failures.push('Desktop test failed: ' + error.message); }
  try { await checkTabletWebKit(); } catch (error) { failures.push('Tablet WebKit test failed: ' + error.message); }
  assert.deepEqual(failures, [], 'desktop and tablet browser checks must pass without page errors');
  console.log(JSON.stringify({ status: 'passed', results, failures }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ status: 'failed', results, failures, error: error.message }, null, 2));
  process.exitCode = 1;
} finally {
  await new Promise((resolve) => server.close(resolve));
}
