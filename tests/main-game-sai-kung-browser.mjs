import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {chromium,webkit,devices} from 'playwright';
const root=process.cwd(),out=path.join(root,'.artifacts','main-game-sai-kung');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.wasm':'application/wasm'};
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://127.0.0.1'),p=decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname),f=path.resolve(root,'.'+p);assert.ok(f.startsWith(root+path.sep),'requested asset stays inside repository');const body=await readFile(f);res.writeHead(200,{'content-type':mime[path.extname(f)]||'application/octet-stream','cache-control':'no-store'});res.end(body);}catch(e){res.writeHead(e?.code==='ENOENT'?404:500);res.end(e?.code==='ENOENT'?'Not found':'test server error');}});
await mkdir(out,{recursive:true});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';const results=[];
async function check(profile,browser,contextOptions,isTouch){
 const context=await browser.newContext(contextOptions),page=await context.newPage(),errors=[],badLocal=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.url().includes('/assets/sai-kung-official/')&&r.status()>=400)badLocal.push({url:r.url(),status:r.status()});});
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForFunction(()=>window.FLYLE_DEBUG?.G?.ready&&!!document.querySelector('#start-btn')&&!document.querySelector('#start-btn').classList.contains('hidden'),null,{timeout:70000});
 await page.waitForFunction(()=>window.FLYLE_DEBUG?.saiKungOfficialData?.loadedChunks===4,null,{timeout:35000});
 const d=await page.evaluate(()=>({ready:window.FLYLE_DEBUG.G.ready,touch:window.FLYLE_DEBUG.G.touch,dem:window.FLYLE_DEBUG.demStatus,official:window.FLYLE_DEBUG.saiKungOfficialData,roads:window.FLYLE_DEBUG.roadSurfaceAudit,drawCalls:window.FLYLE_DEBUG.renderer.info.render.calls,triangles:window.FLYLE_DEBUG.renderer.info.render.triangles,canvas:{width:document.querySelector('#gl').width,height:document.querySelector('#gl').height},viewport:{width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth}}));
 assert.equal(d.ready,true,profile+': main game not ready');
 assert.equal(d.official.loadedChunks,4,profile+': official 800m overlay chunks missing');
 assert.ok(d.official.pedestrianFeatures>0&&d.official.pedestrianSegments>1000,profile+': 3D pedestrian lines missing');
 assert.ok(d.official.markingSegments>100&&d.official.railingSegments>100,profile+': official TD markings/railings missing');
 assert.equal(d.official.failedAssets,0,profile+': local overlay assets failed');
 assert.ok(d.official.verticalCalibration.length===4,profile+': missing HKPD/DEM calibration report');
 assert.ok(d.roads.meshCount>0&&d.roads.sampleCount>100,profile+': draped asphalt road surfaces missing');
 assert.ok(d.roads.maxAbsoluteResidualM<.005,profile+': asphalt terrain residual too large: '+d.roads.maxAbsoluteResidualM);
 assert.ok(d.drawCalls>0&&d.triangles>1000,profile+': 3D scene did not render');
 assert.ok(d.viewport.scrollWidth<=d.viewport.width+1,profile+': viewport overflow');
 assert.deepEqual(errors,[],profile+': JavaScript page errors');
 assert.deepEqual(badLocal,[],profile+': local official file request errors');
 await page.screenshot({path:path.join(out,isTouch?'ipad-webkit.png':'desktop-chromium.png'),fullPage:true});
 await page.locator('#start-btn').click();
 await page.waitForFunction(()=>window.FLYLE_DEBUG?.G?.started===true,null,{timeout:10000});
 assert.equal(await page.locator('#hud').isVisible(),true,profile+': HUD not visible after entering game');
 results.push({profile,status:'passed',...d,enteredGame:true,screenshot:isTouch?'ipad-webkit.png':'desktop-chromium.png'});
 await context.close();
}
try{
 const desktop=await chromium.launch({headless:true,args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
 try{await check('Desktop Chromium 1440x900',desktop,{viewport:{width:1440,height:900},deviceScaleFactor:1},false);}finally{await desktop.close();}
 const tablet=await webkit.launch({headless:true});
 try{await check('iPad Pro 11 WebKit touch emulation 834x1194',tablet,{...devices['iPad Pro 11'],viewport:{width:834,height:1194},screen:{width:834,height:1194},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'zh-TW'},true);}finally{await tablet.close();}
 console.log(JSON.stringify({status:'passed',results,deviceTestNote:'iPad Pro 11 Safari/WebKit touch emulation; this is not a physical iPad test.'},null,2));
}catch(e){console.error(JSON.stringify({status:'failed',results,error:e.stack||e.message},null,2));process.exitCode=1;}
finally{await new Promise(r=>server.close(r));}
