import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium,webkit,devices} from 'playwright';
const root=process.cwd(),out=path.join(root,'.artifacts','main-game-sai-kung');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.wasm':'application/wasm'};
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://127.0.0.1'),p=decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname),f=path.resolve(root,'.'+p);assert.ok(f.startsWith(root+path.sep),'requested asset stays inside repository');const body=await readFile(f);res.writeHead(200,{'content-type':mime[path.extname(f)]||'application/octet-stream','cache-control':'no-store'});res.end(body);}catch(e){res.writeHead(e?.code==='ENOENT'?404:500);res.end(e?.code==='ENOENT'?'Not found':'test server error');}});
await mkdir(out,{recursive:true});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';const results=[],failures=[];
async function check(profile,browser,contextOptions,isTouch){
 const context=await browser.newContext(contextOptions),page=await context.newPage(),errors=[],consoleMessages=[],badLocal=[],overlayResponses=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')consoleMessages.push({type:m.type(),text:m.text().slice(0,300)});});
 page.on('response',r=>{if(r.url().includes('/assets/sai-kung-official/')){overlayResponses.push({url:new URL(r.url()).pathname,status:r.status()});if(r.status()>=400)badLocal.push({url:r.url(),status:r.status()});}});
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForFunction(()=>window.FLYLE_DEBUG?.G?.ready&&!!document.querySelector('#start-btn')&&!document.querySelector('#start-btn').classList.contains('hidden'),null,{timeout:70000});
 const allChunksLoaded=await page.waitForFunction(()=>window.FLYLE_DEBUG?.saiKungOfficialData?.loadedChunks===4,null,{timeout:50000}).then(()=>true).catch(()=>false);
 // Enter the world before measuring WebGL draws: the loading overlay is still visible before this click.
 await page.locator('#start-btn').click();
 await page.waitForFunction(()=>window.FLYLE_DEBUG?.G?.started===true,null,{timeout:10000});
 await page.waitForFunction(()=>!document.querySelector('#hud').classList.contains('hidden'),null,{timeout:5000});
 await page.waitForTimeout(1800);
 const d=await page.evaluate(()=>{const debug=window.FLYLE_DEBUG;return {
   ready:debug.G.ready,started:debug.G.started,touch:debug.G.touch,dem:debug.demStatus,
   official:debug.saiKungOfficialData,roads:debug.roadSurfaceAudit,
   activeChunkKeys:[...debug.chunks.keys()],
   allActiveChunks:[...debug.chunks.values()].map(ch=>({key:ch.key,cx:ch.cx,cz:ch.cz,ped:!!ch.saiKungOfficialPedestrian,td:!!ch.saiKungOfficialTransport})),
   drawCalls:debug.renderer.info.render.calls,triangles:debug.renderer.info.render.triangles,
   sceneChildren:debug.scene.children.length,
   geometryCount:debug.renderer.info.memory.geometries,
   canvas:{width:document.querySelector('#gl').width,height:document.querySelector('#gl').height},
   viewport:{width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth},
   hudVisible:!document.querySelector('#hud').classList.contains('hidden')
 };});
 const diagnostic={profile,allChunksLoaded,...d,errors,consoleMessages,badLocal,overlayResponses};
 await page.screenshot({path:path.join(out,isTouch?'ipad-webkit.png':'desktop-chromium.png'),fullPage:true}).catch(()=>{});
 await writeFile(path.join(out,isTouch?'ipad-webkit-diagnostics.json':'desktop-chromium-diagnostics.json'),JSON.stringify(diagnostic,null,2));
 const checks=[
  [d.ready===true,'main game readiness'],
  [d.started===true&&d.hudVisible,'player entered the game and HUD appeared'],
  [allChunksLoaded&&d.official.loadedChunks===4,'all four official chunks loaded'],
  [d.official.pedestrianFeatures>0&&d.official.pedestrianSegments>1000,'3D pedestrian lines present'],
  [d.official.markingSegments>100&&d.official.railingSegments>100,'official markings and railings present'],
  [d.official.failedAssets===0,'no local overlay asset/build failures'],
  [d.official.verticalCalibration.length===4&&d.official.verticalCalibration.every(x=>x.calibrated),'HKPD/DEM calibration accepted for all four chunks'],
  [d.roads.meshCount>0&&d.roads.sampleCount>100,'draped asphalt road surfaces'],
  [Number.isFinite(d.roads.maxAbsoluteResidualM)&&d.roads.maxAbsoluteResidualM<.005,'road/terrain vertical residual below 5 mm'],
  [d.drawCalls>1&&d.triangles>1000&&d.geometryCount>0,'3D world geometry rendered after entering the game'],
  [d.viewport.scrollWidth<=d.viewport.width+1,'no horizontal overflow'],
  [errors.length===0,'no page JavaScript errors'],
  [badLocal.length===0,'no local official asset HTTP errors']
 ];
 const failed=checks.filter(([ok])=>!ok).map(([,label])=>label);
 if(failed.length)failures.push({profile,failed,diagnostic});
 else results.push({profile,status:'passed',...diagnostic});
 await context.close();
}
try{
 const desktop=await chromium.launch({headless:true,args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
 try{await check('Desktop Chromium 1440x900',desktop,{viewport:{width:1440,height:900},deviceScaleFactor:1},false);}finally{await desktop.close();}
 const tablet=await webkit.launch({headless:true});
 try{await check('iPad Pro 11 WebKit touch emulation 834x1194',tablet,{...devices['iPad Pro 11'],viewport:{width:834,height:1194},screen:{width:834,height:1194},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'zh-TW'},true);}finally{await tablet.close();}
 const report={status:failures.length?'failed':'passed',results,failures,deviceTestNote:'iPad Pro 11 Safari/WebKit touch emulation; this is not a physical iPad test.'};
 await writeFile(path.join(out,'summary.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
 if(failures.length)process.exitCode=1;
}catch(e){console.error(JSON.stringify({status:'harness-error',results,failures,error:e.stack||e.message},null,2));process.exitCode=1;}
finally{await new Promise(r=>server.close(r));}
