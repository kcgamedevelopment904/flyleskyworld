import { createEngine } from './engine.js';
import { generateWorldData } from './world-worker-client.js';
import { buildWorld } from './world.js';
import { bindUI } from './ui.js';

async function start() {
  const canvas=document.getElementById('renderCanvas');
  const status=document.getElementById('status');
  if(!window.BABYLON){status.textContent='Babylon.js CDN 載入失敗；請檢查網絡連線。';return;}
  const B=window.BABYLON;
  status.textContent='正在啟動圖像引擎…';
  const {engine}=createEngine(canvas,B);
  const scene=new B.Scene(engine);
  scene.clearColor=new B.Color4(.66,.82,.91,1);
  const camera=new B.ArcRotateCamera('sai-kung-camera',-Math.PI/2.25,1.08,255,new B.Vector3(0,14,0),scene);
  camera.attachControl(canvas,true);camera.lowerRadiusLimit=55;camera.upperRadiusLimit=420;camera.wheelPrecision=35;camera.panningSensibility=75;camera.lowerBetaLimit=.35;camera.upperBetaLimit=1.48;
  const hemi=new B.HemisphericLight('sky-light',new B.Vector3(0,1,0),scene);hemi.intensity=.82;
  const sun=new B.DirectionalLight('sun',new B.Vector3(-.55,-1,.35),scene);sun.position=new B.Vector3(100,180,-80);sun.intensity=2.1;
  status.textContent='正在背景生成地形及城市資料…';
  const data=await generateWorldData();
  status.textContent='正在建立地形、道路及建築…';
  buildWorld(B,scene,data);
  bindUI({engine,scene,camera,status});
  engine.runRenderLoop(()=>scene.render());
  status.textContent='場景已就緒。';
}
start().catch(error=>{console.error('FLYLE Babylon startup error',error);const status=document.getElementById('status');if(status)status.textContent='啟動失敗：'+(error?.message||String(error));});
