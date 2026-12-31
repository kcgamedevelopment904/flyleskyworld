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
 const context=await browser.newContext(contextOptions),page=await context.newPage(),errors=[],badLocal=[],overlayResponses=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.url().includes('/assets/sai-kung-official/')){overlayResponses.push({url:new URL(r.url()).pathname,status:r.status()});if(r.status()>=400)badLocal.push({url:r.url(),status:r.status()});}});
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForFunction(()=>window.FLYLE_DEBUG?.G?.ready&&!!document.querySelector('#start-btn')&&!document.querySelector('#start-btn').classList.contains('hidden'),null,{timeout:70000});
 // Wait for all official chunks, their HKPD-to-DEM calibration and the asphalt
 // mesh rebuild to settle before measuring the terrain-conformity residual.
 const mapStable=await page.waitForFunction(()=>{
  const d=window.FLYLE_DEBUG;if(!d?.G?.ready)return false;
  const o=d.saiKungOfficialData,dem=d.demStatus,road=d.roadSurfaceAudit;
  return o?.loadedChunks===4&&o.pedestrianFeatures===5649&&
   o.verticalCalibration?.length===4&&o.verticalCalibration.every(x=>x.calibrated)&&
   dem?.routeCovered===true&&dem.pendingRouteTiles?.length===0&&dem.pendingRefresh===false&&
   road?.meshCount>0&&road.sampleCount>100&&Number.isFinite(road.maxAbsoluteResidualM)&&road.maxAbsoluteResidualM<0.005;
 },null,{timeout:90000}).then(()=>true).catch(()=>false);
 // Ensure the same map state persists after a short quiet interval.
 await page.waitForTimeout(1200);
 const mapStableAgain=await page.evaluate(()=>{const d=window.FLYLE_DEBUG,o=d?.saiKungOfficialData,dem=d?.demStatus,r=d?.roadSurfaceAudit;
  return !!o&&o.loadedChunks===4&&o.pedestrianFeatures===5649&&o.verticalCalibration?.length===4&&
   o.verticalCalibration.every(x=>x.calibrated)&&dem?.routeCovered===true&&dem.pendingRouteTiles?.length===0&&dem.pendingRefresh===false&&
   r?.meshCount>0&&r.sampleCount>100&&Number.isFinite(r.maxAbsoluteResidualM)&&r.maxAbsoluteResidualM<0.005;
 });
 const allChunksLoaded=mapStable&&mapStableAgain;
 const before=await page.evaluate(()=>{const d=window.FLYLE_DEBUG;return{
  ready:d.G.ready,started:d.G.started,touch:d.G.touch,dem:d.demStatus,official:d.saiKungOfficialData,
  roads:d.roadSurfaceAudit,townFbx:d.saiKungTownFbx,
  villa:{present:!!d.villaGroup?.parent,visible:d.villaGroup?.visible!==false,spawn:{...d.villaSpawn}},
  hiddenBaseChunks:[...d.chunks.values()].filter(c=>!c.group.visible).map(c=>c.key),
  activeChunkKeys:[...d.chunks.keys()],
  activeChunks:[...d.chunks.values()].map(c=>({key:c.key,cx:c.cx,cz:c.cz,ped:!!c.saiKungOfficialPedestrian,td:!!c.saiKungOfficialTransport})),
  viewport:{width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth}
 };});
 // Confirm the start control is actionable. Prefer pointer interaction; if headless
 // hit-testing is blocked by the full-screen canvas, dispatch the same native click handler.
 const startControl=page.locator('#start-btn');
 const startVisible=await startControl.isVisible();
 const startEnabled=await startControl.isEnabled();
 let clickMode='forced-pointer';
 try{await startControl.click({force:true,timeout:8000});}
 catch(error){clickMode='native-dom-click';await page.evaluate(()=>document.querySelector('#start-btn')?.click());}
 await page.waitForFunction(()=>window.FLYLE_DEBUG?.G?.started===true,null,{timeout:15000});
 await page.waitForFunction(()=>{const c=document.querySelector('#gl');return c&&c.width>0&&c.height>0;},null,{timeout:10000});
 await page.waitForTimeout(1800);
 const after=await page.evaluate(()=>{const d=window.FLYLE_DEBUG;let sceneMeshes=0,visibleMeshes=0,sceneTriangles=0,positionVertices=0;
  d.scene.traverse(o=>{if(!o.isMesh||!o.geometry)return;sceneMeshes++;if(o.visible){visibleMeshes++;const g=o.geometry;if(g.index)sceneTriangles+=g.index.count/3;else if(g.attributes.position)sceneTriangles+=Math.max(0,g.attributes.position.count-2);if(g.attributes.position)positionVertices+=g.attributes.position.count;}});
  return{started:d.G.started,hudVisible:!document.querySelector('#hud').classList.contains('hidden'),
   scene:{meshCount:sceneMeshes,visibleMeshCount:visibleMeshes,triangleCount:sceneTriangles,positionVertices},
   renderer:{calls:d.renderer.info.render.calls,triangles:d.renderer.info.render.triangles},
   webgl:(()=>{const canvas=document.querySelector('#gl');const gl=canvas?.getContext('webgl2')||canvas?.getContext('webgl');return !!gl&&!gl.isContextLost()&&gl.drawingBufferWidth>0&&gl.drawingBufferHeight>0;})(),
   canvas:{width:document.querySelector('#gl').width,height:document.querySelector('#gl').height},
   dem:d.demStatus,official:d.saiKungOfficialData,roads:d.roadSurfaceAudit,
   townFbx:d.saiKungTownFbx,
   villa:{present:!!d.villaGroup?.parent,visible:d.villaGroup?.visible!==false,spawn:{...d.villaSpawn}},
   hiddenBaseChunks:[...d.chunks.values()].filter(c=>!c.group.visible).map(c=>c.key)};
 });
 const screenshot=isTouch?'ipad-webkit.png':'desktop-chromium.png';
 await page.screenshot({path:path.join(out,screenshot),fullPage:true}).catch(()=>{});
 const diagnostic={profile,allChunksLoaded,startVisible,startEnabled,clickMode,before,after,errors,badLocal,overlayResponses,screenshot};
 await writeFile(path.join(out,isTouch?'ipad-webkit-diagnostics.json':'desktop-chromium-diagnostics.json'),JSON.stringify(diagnostic,null,2));
 const checks=[
  [before.ready===true,'main game reached ready state'],
  [before.townFbx?.phase==='blocked-georeference'&&before.townFbx.registrationValid===false,'unregistered town FBX remains safely blocked'],
  [before.townFbx?.registrationApproved===false,'production georeference has not been falsely approved'],
  [before.villa.present===true&&before.villa.visible===true,'original Sai Kung villa remains present and visible'],
  [before.hiddenBaseChunks.length===0,'base map chunks are not hidden by the unregistered FBX'],
  [before.official.loadedChunks===4&&allChunksLoaded,'all four official chunks loaded'],
  [before.official.pedestrianFeatures===5649&&before.official.pedestrianSegments>5000,'official 3D pedestrian paths present'],
  [before.official.markingSegments===2690&&before.official.railingSegments===2799,'official transport markings and railings present'],
  [before.official.failedAssets===0&&badLocal.length===0,'no local official asset errors'],
  [allChunksLoaded&&before.official.verticalCalibration.length===4&&before.official.verticalCalibration.every(x=>x.calibrated),'all four HKPD/DEM vertical offsets calibrated after DEM refresh'],
  [before.roads.meshCount>0&&before.roads.sampleCount>100,'asphalt road surfaces available for terrain comparison'],
  [allChunksLoaded&&Number.isFinite(before.roads.maxAbsoluteResidualM)&&before.roads.maxAbsoluteResidualM<.005,'road/terrain vertical residual below 5 mm after DEM refresh'],
  [before.viewport.scrollWidth<=before.viewport.width+1,'no horizontal viewport overflow'],
  [errors.length===0,'no JavaScript page errors'],
  [after.started===true&&after.hudVisible===true,'player entered game and HUD became visible'],
  [after.townFbx?.phase==='blocked-georeference'&&after.townFbx.registrationValid===false,'town FBX remains blocked after game start'],
  [after.villa.present===true&&after.villa.visible===true,'villa remains visible after entering the game'],
  [after.villa.spawn.x===before.villa.spawn.x&&after.villa.spawn.z===before.villa.spawn.z,'villa spawn coordinates remain unchanged'],
  [after.hiddenBaseChunks.length===0,'base map chunks remain visible after entering the game'],
  [after.scene.visibleMeshCount>10&&after.scene.triangleCount>1000,'3D scene contains visible rendered meshes and triangles'],
  [after.official.loadedChunks===4&&after.official.verticalCalibration?.length===4&&after.official.verticalCalibration.every(x=>x.calibrated),'all official overlays remain loaded after entering the game'],
  [after.roads.meshCount>0&&after.roads.sampleCount>100&&Number.isFinite(after.roads.maxAbsoluteResidualM)&&after.roads.maxAbsoluteResidualM<.005,'road surface remains conformant after entering the game'],
  [after.webgl===true,'WebGL drawing context is active and not lost'],
  [after.canvas.width>0&&after.canvas.height>0,'WebGL canvas has a valid drawing size']
 ];
 const failed=checks.filter(([ok])=>!ok).map(([,name])=>name);
 if(failed.length)failures.push({profile,failed,diagnostic});else results.push({profile,status:'passed',...diagnostic});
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
