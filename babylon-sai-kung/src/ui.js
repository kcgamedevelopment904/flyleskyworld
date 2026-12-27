export function bindUI({engine,scene,camera,status}) {
  let highQuality=false;
  const update=()=>{status.textContent='引擎：Babylon.js｜FPS：'+engine.getFps().toFixed(0)+'｜物件：'+scene.meshes.length+'｜畫質：'+(highQuality?'高':'省電')+'｜測試座標：22.3814, 114.2705';};
  const quality=document.getElementById('quality');
  quality.addEventListener('click',()=>{highQuality=!highQuality;engine.setHardwareScalingLevel(highQuality?1:Math.max(1.35,window.devicePixelRatio||1));});
  document.getElementById('reset').addEventListener('click',()=>{camera.alpha=-Math.PI/2.25;camera.beta=1.08;camera.radius=255;camera.target.set(0,14,0);});
  document.getElementById('home').addEventListener('click',()=>{location.href='../';});
  scene.onBeforeRenderObservable.add(update);
}
