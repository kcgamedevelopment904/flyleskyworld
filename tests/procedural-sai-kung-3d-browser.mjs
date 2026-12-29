import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { chromium, webkit, devices } from 'playwright';

const root=process.cwd();
const screenshots=path.join(root,'.artifacts','procedural-sai-kung-3d');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8'};
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1');
    const pathname=decodeURIComponent(url.pathname);
    const rel=pathname==='/procedural-sai-kung-3d/'?'procedural-sai-kung-3d/index.html':pathname.replace(/^\//,'');
    const filename=path.resolve(root,rel);
    assert.ok(filename.startsWith(root+path.sep),'request must stay inside repository');
    const data=await readFile(filename);
    res.writeHead(200,{'content-type':mime[path.extname(filename)]||'application/octet-stream','cache-control':'no-store'});
    res.end(data);
  }catch(error){
    res.writeHead(error?.code==='ENOENT'?404:500,{'content-type':'text/plain; charset=utf-8'});
    res.end(error?.code==='ENOENT'?'Not found':'Test server error');
  }
});
await mkdir(screenshots,{recursive:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const baseUrl='http://127.0.0.1:'+server.address().port+'/procedural-sai-kung-3d/';
const results=[];

function distancePointToLine(point,a,b){
  const dx=b.x-a.x,dz=b.z-a.z,len=dx*dx+dz*dz;
  const t=len?Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.z-a.z)*dz)/len)):0;
  return Math.hypot(point.x-(a.x+t*dx),point.z-(a.z+t*dz));
}
function distanceToPolyline(point,samples){
  let best=Infinity;
  for(let i=1;i<samples.length;i++)best=Math.min(best,distancePointToLine(point,samples[i-1],samples[i]));
  return best;
}
function validateGeometry(data,profile){
  assert.ok(data,'Three.js diagnostics must be exposed by the scene');
  assert.equal(data.roads.length,12,profile+': expected all mapped street centre lines');
  assert.equal(data.intersections.length,9,profile+': expected all explicit junction nodes');
  assert.ok(data.placement.junctionPads===9,profile+': all junctions need asphalt connection pads');
  const byName=new Map(data.roads.map(road=>[road.name,road]));
  for(const junction of data.intersections){
    for(const streetName of junction.streets){
      const road=byName.get(streetName);
      assert.ok(road,profile+': junction references known road '+streetName);
      const gap=distanceToPolyline({x:junction.x,z:junction.z},road.samples);
      assert.ok(gap<1.0,profile+': '+streetName+' misses junction '+junction.id+' by '+gap.toFixed(2)+'m');
    }
  }
  assert.ok(data.placement.lowRise.placed>=18,profile+': too few low-rise buildings were safely placed');
  assert.ok(data.placement.midRise.placed>=12,profile+': too few mid-rise buildings were safely placed ('+data.placement.midRise.placed+' placed after '+data.placement.midRise.attempts+' attempts; shopRows='+data.shopRows.length+', individualShops='+data.shopRows.reduce((sum,row)=>sum+row.shopBays,0)+')');
  assert.ok(data.buildings.length>=31,profile+': building placement unexpectedly sparse');
  assert.ok(data.shopRows.length>=6,profile+': too few continuous street-front shop rows ('+data.shopRows.length+')');
  assert.ok(data.shopRows.reduce((sum,row)=>sum+row.shopBays,0)>=30,profile+': too few individual street-front shops');
  for(const row of data.shopRows){
    assert.equal(row.continuousFrontage,true,profile+': shopfront must be continuous');
    assert.equal(row.sharedStructure,true,profile+': adjacent shops must share one connected building structure');
    assert.ok(row.roadClearance>=3.15,profile+': shop row blocks pedestrian path or road clearance');
    assert.ok(row.length>=24,profile+': five-shop continuous frontage must span at least 24m');
  }
  for(const b of data.buildings){
    assert.ok(b.roadClearance>=3.15,profile+': '+b.kind+' violates road/footpath clearance near '+b.nearestRoad+' ('+b.roadClearance.toFixed(2)+'m)');
  }
  for(let i=0;i<data.buildings.length;i++)for(let j=i+1;j<data.buildings.length;j++){
    const a=data.buildings[i],b=data.buildings[j];
    const gap=Math.hypot(a.x-b.x,a.z-b.z)-a.footprintRadius-b.footprintRadius;
    assert.ok(gap>=2.9,profile+': building footprints overlap or lack spacing ('+gap.toFixed(2)+'m)');
  }
}

async function waitForScene(page,profile,errors,failedRequests){
  await page.goto(baseUrl,{waitUntil:'domcontentloaded',timeout:45000});
  await page.waitForFunction(()=>window.__FLYLE_TEST__?.getState?.().renderedFrames>=3,null,{timeout:45000}).catch(async error=>{
    const title=await page.title().catch(()=>'title unavailable');
    throw new Error(profile+': Three.js scene did not render three frames. '+JSON.stringify({title,errors,failedRequests})+' '+error.message);
  });
  const state=await page.evaluate(()=>({
    title:document.title,
    status:document.querySelector('#status')?.textContent,
    canvasRect:(()=>{const r=document.querySelector('#view').getBoundingClientRect();return {width:r.width,height:r.height}})(),
    webgl:(()=>{const c=document.querySelector('#view');return !!(c.getContext('webgl2')||c.getContext('webgl'))})(),
    diagnostics:window.__FLYLE_TEST__.getState(),
    geometry:{
      roads:window.__FLYLE_TEST__.roads,
      intersections:window.__FLYLE_TEST__.intersections,
      buildings:window.__FLYLE_TEST__.buildings,
      shopRows:window.__FLYLE_TEST__.shopRows,
      placement:window.__FLYLE_TEST__.placement
    }
  }));
  assert.ok(state.webgl,profile+': WebGL context unavailable');
  assert.ok(state.canvasRect.width>=320&&state.canvasRect.height>=300,profile+': 3D canvas is too small');
  assert.ok(state.diagnostics.drawCalls>0,profile+': renderer has no draw calls');
  assert.ok(state.diagnostics.triangles>1000,profile+': scene is not drawing meaningful 3D geometry');
  assert.ok(state.diagnostics.ribbonSurfaces>=50,profile+': road and footpath surface meshes are missing');
  assert.ok(state.diagnostics.ribbonUpwardRatio>.97,profile+': road/footpath mesh normals face down instead of up ('+state.diagnostics.ribbonUpwardRatio.toFixed(3)+')');
  assert.equal(state.diagnostics.junctionPads,9,profile+': asphalt junction pads are missing');
  assert.ok(state.diagnostics.junctionUpwardRatio>.97,profile+': junction asphalt normals face down instead of up ('+state.diagnostics.junctionUpwardRatio.toFixed(3)+')');
  assert.ok(state.diagnostics.canvasWidth>0&&state.diagnostics.canvasHeight>0,profile+': drawing buffer has no size');
  assert.match(state.status,/自製 3D 場景已建立/,profile+': scene did not report ready');
  const diagnosticName=profile.startsWith('Desktop')?'desktop-chromium-diagnostic.png':'ipad-webkit-diagnostic.png';
  await page.screenshot({path:path.join(screenshots,diagnosticName),fullPage:true});
  validateGeometry(state.geometry,profile);
  assert.deepEqual(errors,[],profile+': browser page errors');
  assert.deepEqual(failedRequests,[],profile+': failed network requests');
  return state;
}

async function checkDesktop(){
  const browser=await chromium.launch({headless:true,args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
  try{
    const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});
    const page=await context.newPage(),errors=[],failedRequests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('requestfailed',r=>failedRequests.push(r.url()+' '+(r.failure()?.errorText||'')));
    const state=await waitForScene(page,'Desktop Chromium 1440x1000',errors,failedRequests);
    const initialPose=await page.evaluate(()=>window.__FLYLE_TEST__.getCameraState());
    await page.locator('[data-camera="villa"]').click();
    const villaPose=await page.evaluate(()=>window.__FLYLE_TEST__.getCameraState());
    await page.locator('[data-camera="town"]').click();
    const townPose=await page.evaluate(()=>window.__FLYLE_TEST__.getCameraState());
    assert.notDeepEqual(villaPose.position,townPose.position,'desktop view presets must select different camera positions');
    await page.locator('[data-camera="overview"]').click();
    const box=await page.locator('#view').boundingBox();
    assert.ok(box&&box.width>0&&box.height>0,'desktop canvas must have a real layout box');
    const beforeRotate=await page.evaluate(()=>window.__FLYLE_TEST__.getCameraPosition());
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.down();await page.mouse.move(box.x+box.width/2+70,box.y+box.height/2+35,{steps:6});await page.mouse.up();
    await page.waitForTimeout(180);
    const afterRotate=await page.evaluate(()=>window.__FLYLE_TEST__.getCameraPosition());
    assert.notDeepEqual(afterRotate,beforeRotate,'desktop drag should orbit the camera');
    const beforeZoom=await page.evaluate(()=>window.__FLYLE_TEST__.getCameraState().distance);
    await page.mouse.wheel(0,-120);await page.waitForTimeout(180);
    const afterZoom=await page.evaluate(()=>window.__FLYLE_TEST__.getCameraState().distance);
    assert.ok(afterZoom<beforeZoom,'desktop wheel should zoom the camera in');
    const quality=page.locator('#quality');
    const initialQuality=await quality.innerText();await quality.click();
    assert.notEqual(await quality.innerText(),initialQuality,'desktop quality control must toggle');
    await page.screenshot({path:path.join(screenshots,'desktop-chromium.png'),fullPage:true});
    const image=await stat(path.join(screenshots,'desktop-chromium.png'));
    assert.ok(image.size>20000,'desktop screenshot must contain the rendered scene');
    results.push({profile:'Desktop Chromium 1440x1000',status:'passed',drawCalls:state.diagnostics.drawCalls,triangles:state.diagnostics.triangles,buildings:state.geometry.buildings.length,screenshot:'desktop-chromium.png',screenshotBytes:image.size});
    await context.close();
  }finally{await browser.close()}
}

async function checkIPad(){
  const browser=await webkit.launch({headless:true});
  try{
    const context=await browser.newContext({...devices['iPad Pro 11'],viewport:{width:834,height:1194},screen:{width:834,height:1194},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'zh-TW'});
    const page=await context.newPage(),errors=[],failedRequests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('requestfailed',r=>failedRequests.push(r.url()+' '+(r.failure()?.errorText||'')));
    const state=await waitForScene(page,'iPad WebKit touch emulation 834x1194',errors,failedRequests);
    const layout=await page.evaluate(()=>({viewportWidth:document.documentElement.clientWidth,pageWidth:document.documentElement.scrollWidth,canvasWidth:document.querySelector('#view').getBoundingClientRect().width,canvasHeight:document.querySelector('#view').getBoundingClientRect().height}));
    assert.ok(layout.pageWidth<=layout.viewportWidth+1,'iPad layout must not overflow horizontally');
    const initialPose=await page.evaluate(()=>window.__FLYLE_TEST__.getCameraState().position);
    await page.locator('[data-camera="villa"]').tap();
    const villaPose=await page.evaluate(()=>window.__FLYLE_TEST__.getCameraState().position);
    await page.locator('[data-camera="town"]').tap();
    const townPose=await page.evaluate(()=>window.__FLYLE_TEST__.getCameraState().position);
    assert.notDeepEqual(villaPose,townPose,'iPad view buttons must switch camera positions');
    await page.locator('[data-camera="overview"]').tap();
    assert.notDeepEqual(await page.evaluate(()=>window.__FLYLE_TEST__.getCameraState().position),villaPose,'iPad overview button must restore a distinct camera position');
    const quality=page.locator('#quality');
    const initialQuality=await quality.innerText();await quality.tap();
    assert.notEqual(await quality.innerText(),initialQuality,'iPad touch quality control must toggle');
    await page.locator('#view').tap({position:{x:layout.canvasWidth/2,y:layout.canvasHeight/2}});
    await page.waitForTimeout(180);
    await page.screenshot({path:path.join(screenshots,'ipad-webkit.png'),fullPage:true});
    const image=await stat(path.join(screenshots,'ipad-webkit.png'));
    assert.ok(image.size>15000,'iPad screenshot must contain the rendered scene');
    results.push({profile:'iPad Pro 11 WebKit touch emulation 834x1194',status:'passed',...layout,drawCalls:state.diagnostics.drawCalls,triangles:state.diagnostics.triangles,buildings:state.geometry.buildings.length,screenshot:'ipad-webkit.png',screenshotBytes:image.size});
    await context.close();
  }finally{await browser.close()}
}

try{
  await checkDesktop();
  await checkIPad();
  console.log(JSON.stringify({status:'passed',results,screenshots:'.artifacts/procedural-sai-kung-3d/'},null,2));
}catch(error){
  console.error(JSON.stringify({status:'failed',results,error:error.stack||error.message},null,2));
  process.exitCode=1;
}finally{
  await new Promise(resolve=>server.close(resolve));
}
