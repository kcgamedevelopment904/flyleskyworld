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
  '.svg': 'image/svg+xml'
};

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const filename = path.resolve(root, '.' + pathname);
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

async function checkDesktop() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', (error) => failures.push('Desktop Chromium page error: ' + error.message));
    const officialRequests = [];
    page.on('request', (request) => {
      if (request.url().includes('data.map.gov.hk')) officialRequests.push(request.url());
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#cesiumContainer .cesium-viewer', { timeout: 60000 });
    await page.waitForFunction(() => window.Cesium?.Viewer && document.querySelectorAll('#cesiumContainer canvas').length > 0, null, { timeout: 60000 });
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
    page.on('pageerror', (error) => failures.push('Tablet WebKit page error: ' + error.message));
    const officialRequests = [];
    page.on('request', (request) => {
      if (request.url().includes('data.map.gov.hk')) officialRequests.push(request.url());
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#cesiumContainer .cesium-viewer', { timeout: 60000 });
    await page.waitForFunction(() => window.Cesium?.Viewer && document.querySelectorAll('#cesiumContainer canvas').length > 0, null, { timeout: 60000 });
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
  await checkDesktop();
  await checkTabletWebKit();
  assert.deepEqual(failures, [], 'no uncaught page errors');
  console.log(JSON.stringify({ status: 'passed', results, pageErrors: failures }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ status: 'failed', results, pageErrors: failures, error: error.message }, null, 2));
  process.exitCode = 1;
} finally {
  await new Promise((resolve) => server.close(resolve));
}
