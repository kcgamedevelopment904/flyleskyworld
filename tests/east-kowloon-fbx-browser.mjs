import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { chromium, webkit, devices } from 'playwright';

const root=process.cwd();
const screenshots=path.join(root,'.artifacts','east-kowloon-fbx');
const mime={
  '.html':'text/html; charset=utf-8',
  '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8',
  '.fbx':'application/octet-stream'
};

const html=`<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>FLYLE East Kowloon FBX browser verification</title>
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#101820;color:#f4f0e6;font:14px system-ui,sans-serif}
#view{display:block;width:100vw;height:100vh}
#status{position:fixed;left:12px;top:12px;z-index:2;padding:9px 12px;background:rgba(5,12,17,.82);border:1px solid rgba(220,205,165,.4);border-radius:8px;max-width:min(620px,calc(100vw - 48px));white-space:pre-wrap;line-height:1.4}
</style>
<script type="importmap">
{"imports":{"three":"https://unpkg.com/three@0.160.1/build/three.module.js","three/addons/":"https://unpkg.com/three@0.160.1/examples/jsm/"}}
</script>
</head>
<body>
<canvas id="view"></canvas>
<div id="status">載入 FBX 驗證器…</div>
<script type="module">
import * as THREE from 'three';
import { createEastKowloonFbxRegion } from '/src/east-kowloon-fbx.js';

const canvas=document.querySelector('#view');
const label=document.querySelector('#status');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
renderer.setSize(window.innerWidth,window.innerHeight,false);
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.05;
const scene=new THREE.Scene();
scene.background=new THREE.Color('#9bbdcb');
scene.fog=new THREE.Fog('#a8c0c7',6000,18000);
scene.add(new THREE.HemisphereLight(0xd7edff,0x59634f,1.8));
const sun=new THREE.DirectionalLight(0xffe4bc,2.4);
sun.position.set(-3000,6000,2800);
scene.add(sun);

const terrain=new THREE.Mesh(new THREE.BoxGeometry(200,1,200),new THREE.MeshStandardMaterial({color:'#657b58'}));
const ocean=new THREE.Mesh(new THREE.BoxGeometry(200,1,200),new THREE.MeshStandardMaterial({color:'#397d91'}));
scene.add(terrain,ocean);
const anchor={lat:22.3074,lon:114.2128};
const gameOrigin={lat:22.3814,lon:114.2705};
const projection={
  toWorld(lat,lon){
    const mLon=111320*Math.cos(gameOrigin.lat*Math.PI/180);
    return {x:(lon-gameOrigin.lon)*mLon,z:-(lat-gameOrigin.lat)*111320};
  }
};
const anchorWorld=projection.toWorld(anchor.lat,anchor.lon);
const region=createEastKowloonFbxRegion({
  scene,
  toWorld:(lat,lon)=>projection.toWorld(lat,lon),
  terrainHeight:()=>5.5,
  getTerrainMesh:()=>terrain,
  getOcean:()=>ocean,
  isTouch:matchMedia('(pointer:coarse)').matches,
  onStatus:(s)=>{label.textContent='東九龍 FBX：'+s.state+'\\n'+JSON.stringify(s.diagnostics||s.error||{},null,2);}
});

const camera=new THREE.PerspectiveCamera(48,window.innerWidth/window.innerHeight,.1,30000);
camera.position.set(anchorWorld.x+3400,2600,anchorWorld.z+3900);
camera.lookAt(anchorWorld.x,120,anchorWorld.z+200);
let frames=0;
function animate(){
  requestAnimationFrame(animate);
  renderer.render(scene,camera);
  frames++;
}
animate();

region.update(new THREE.Vector3(anchorWorld.x,5.5,anchorWorld.z));
const waitForLoad=async()=>{
  const started=performance.now();
  while(performance.now()-started<90000){
    const state=region.status;
    if(state.state==='loaded'){
      region.update(new THREE.Vector3(anchorWorld.x,5.5,anchorWorld.z));
      const bounds=state.bounds;
      const width=bounds.max[0]-bounds.min[0];
      const height=bounds.max[1]-bounds.min[1];
      const depth=bounds.max[2]-bounds.min[2];
      const anchorAlignment=state.diagnostics.anchorAlignment;
      if(!anchorAlignment||anchorAlignment.verticalError>0.05) throw new Error('Kai Tak Cruise Terminal must sit on the live terrain surface.');
      const anchorChunkX=Math.floor(anchorWorld.x/800);
      const anchorChunkZ=Math.floor(anchorWorld.z/800);
      const overlappingChunk=region.shouldReplaceChunk(anchorChunkX,anchorChunkZ);
      if(!region.isActive) throw new Error('Loaded FBX region did not become active at its anchor.');
      if(terrain.visible||ocean.visible) throw new Error('FBX active state did not hide the duplicate base terrain/ocean layers.');
      if(!overlappingChunk) throw new Error('FBX region did not replace its matching streamed map chunk.');
      const activeStatus=region.status;
      region.update(new THREE.Vector3(anchorWorld.x+12000,5.5,anchorWorld.z+12000));
      if(region.isActive||!terrain.visible||!ocean.visible) throw new Error('Leaving FBX region did not restore the original base world layers.');
      region.update(new THREE.Vector3(anchorWorld.x,5.5,anchorWorld.z));
      await new Promise(resolve=>setTimeout(resolve,350));
      const result={
        state:activeStatus.state,
        active:true,
        width,height,depth,
        meshes:activeStatus.diagnostics.meshes,
        vertices:activeStatus.diagnostics.vertices,
        triangles:activeStatus.diagnostics.triangles,
        materials:activeStatus.diagnostics.materials,
        chunks:activeStatus.diagnostics.chunks,
        landmarks:activeStatus.diagnostics.landmarks,
        overlappingChunk,
        anchorAlignment
      };
      window.__FBX_TEST__={result,frames,getRenderState:()=>({drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles}),pageWidth:document.documentElement.scrollWidth,viewportWidth:document.documentElement.clientWidth};
      label.textContent='East Kowloon FBX loaded and streaming checks passed\\n'+JSON.stringify(result,null,2);
      return;
    }
    if(state.state==='failed') throw new Error('FBX region loader failed: '+state.error);
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw new Error('Timed out waiting for the FBX region loader.');
};
await waitForLoad();
</script>
</body>
</html>`;

const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1');
    if(url.pathname==='/') {
      res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
      res.end(html);return;
    }
    const rel=decodeURIComponent(url.pathname).replace(/^\//,'');
    const filename=path.resolve(root,rel);
    assert.ok(filename.startsWith(root+path.sep),'request must stay inside repository');
    const data=await readFile(filename);
    res.writeHead(200,{'content-type':mime[path.extname(filename)]||'application/octet-stream','content-length':String(data.length),'cache-control':'no-store'});
    res.end(data);
  }catch(error){
    res.writeHead(error?.code==='ENOENT'?404:500,{'content-type':'text/plain; charset=utf-8'});
    res.end(error?.code==='ENOENT'?'Not found':'Test server error');
  }
});

await mkdir(screenshots,{recursive:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const baseUrl='http://127.0.0.1:'+server.address().port+'/';
const results=[];

async function runProfile(profile,browserType,contextOptions,screenshotName){
  const browser=await browserType.launch({headless:true,args:browserType===chromium?['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']:[]});
  try{
    const context=await browser.newContext(contextOptions);
    const page=await context.newPage();
    const errors=[],failedRequests=[],consoleErrors=[],httpFailures=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text());});
    page.on('requestfailed',r=>failedRequests.push(r.url()+' '+(r.failure()?.errorText||'')));
    page.on('response',response=>{if(response.status()>=400)httpFailures.push(response.status()+' '+response.url());});
    await page.goto(baseUrl,{waitUntil:'domcontentloaded',timeout:45000});
    try{
      await page.waitForFunction(()=>window.__FBX_TEST__?.result?.state==='loaded'&&window.__FBX_TEST__.frames>=3,null,{timeout:120000});
    }catch(error){
      const snapshot=await page.evaluate(()=>({
        status:document.querySelector('#status')?.textContent,
        readyState:document.readyState,
        test:window.__FBX_TEST__||null,
        fbxError:window.__FBX_ERROR__||null
      })).catch(e=>({snapshotError:e.message}));
      throw new Error(profile+': FBX scene did not reach rendered state. '+JSON.stringify({snapshot,errors,consoleErrors,httpFailures,failedRequests})+' '+error.message);
    }
    const data=await page.evaluate(()=>({
      ...window.__FBX_TEST__.result,
      render:window.__FBX_TEST__.getRenderState(),
      pageWidth:window.__FBX_TEST__.pageWidth,
      viewportWidth:window.__FBX_TEST__.viewportWidth
    }));
    assert.equal(data.state,'loaded',profile+': FBX loader did not complete');
    assert.ok(data.width>=5500&&data.width<=7000,profile+': unexpected FBX width '+data.width);
    assert.ok(data.height>=500&&data.height<=750,profile+': unexpected FBX vertical range '+data.height);
    assert.ok(data.depth>=4200&&data.depth<=5200,profile+': unexpected FBX depth '+data.depth);
    assert.ok(data.meshes>=35,profile+': too few imported meshes '+data.meshes);
    assert.ok(data.vertices>=200000,profile+': FBX vertex geometry missing');
    assert.ok(data.triangles>=150000,profile+': FBX triangle geometry missing');
    assert.ok(data.materials>=15,profile+': FBX material assignments missing');
    assert.ok(data.chunks>=20,profile+': separated FBX chunk meshes missing');
    assert.ok(data.landmarks>=10,profile+': named landmark meshes missing');
    assert.ok(data.overlappingChunk,profile+': streamed chunk replacement check failed');
    assert.ok(data.render.drawCalls>0&&data.render.triangles>10000,profile+': imported FBX did not render');
    assert.ok(data.pageWidth<=data.viewportWidth+1,profile+': viewport overflow');
    assert.deepEqual(errors,[],profile+': browser runtime errors');
    assert.deepEqual(failedRequests,[],profile+': failed asset/network requests');
    await page.screenshot({path:path.join(screenshots,screenshotName),fullPage:true});
    const image=await stat(path.join(screenshots,screenshotName));
    assert.ok(image.size>25000,profile+': screenshot must show the loaded city model');
    results.push({profile,status:'passed',...data,screenshot:screenshotName,screenshotBytes:image.size});
    await context.close();
  }finally{
    await browser.close();
  }
}

try{
  await runProfile('Desktop Chromium 1440x1000',chromium,{viewport:{width:1440,height:1000},deviceScaleFactor:1},'desktop-east-kowloon-fbx.png');
  await runProfile('iPad Pro 11 WebKit touch emulation 834x1194',webkit,{...devices['iPad Pro 11'],viewport:{width:834,height:1194},screen:{width:834,height:1194},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'zh-TW'},'ipad-east-kowloon-fbx.png');
  console.log(JSON.stringify({status:'passed',results,screenshots:'.artifacts/east-kowloon-fbx/'},null,2));
}catch(error){
  console.error(JSON.stringify({status:'failed',results,error:error.stack||error.message},null,2));
  process.exitCode=1;
}finally{
  await new Promise(resolve=>server.close(resolve));
}
