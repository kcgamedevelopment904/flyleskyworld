import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('./sai-kung-ipad-safari-check.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\\s\\S]*?)<\\/script>/g)].map(match => match[1]);
assert.equal(scripts.length, 1, 'device check page has one inline script');
assert.match(html, /src="\.\.\/index\.html"/, 'device check opens the actual game in same origin');
assert.match(html, /isRealIPadSafari/, 'device check distinguishes real iPad Safari');
assert.match(html, /maxTouchPoints/, 'device check reads real touch capability');
assert.match(html, /5 秒觸控測試/, 'device check includes a physical touch movement test');
assert.match(html, /saiKungTownFbx/, 'device check reads FBX gate status');
assert.match(html, /villa/, 'device check verifies the villa');
new Function(scripts[0]);
console.log('Physical iPad Safari diagnostic page syntax and content: PASS');
