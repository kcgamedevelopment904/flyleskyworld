(() => {
'use strict';
const canvas=document.getElementById('renderCanvas'),status=document.getElementById('status');
if(!window.BABYLON){status.textContent='Babylon.js CDN 載入失敗；請檢查網絡連線。';return;}
const B=window.BABYLON,engine=new B.Engine(canvas,true,{preserveDrawingBuffer:false,stencil:true,powerPreference:'high-performance'});
let highQuality=false,scene,camera;
function mat(name,color,roughness=.82,metallic=0){const m=new B.PBRMaterial(name,scene);m.albedoColor=B.Color3.FromHexString(color);m.roughness=roughness;m.metallic=metallic;return m;}
function buildScene(){
 scene=new B.Scene(engine);scene.clearColor=new B.Color4(.66,.82,.91,1);
 camera=new B.ArcRotateCamera('sai-kung-camera',-Math.PI/2.25,1.08,255,new B.Vector3(0,14,0),scene);camera.attachControl(canvas,true);camera.lowerRadiusLimit=55;camera.upperRadiusLimit=420;camera.wheelPrecision=35;camera.panningSensibility=75;camera.lowerBetaLimit=.35;camera.upperBetaLimit=1.48;
 const hemi=new B.HemisphericLight('sky-light',new B.Vector3(0,1,0),scene);hemi.intensity=.82;
 const sun=new B.DirectionalLight('sun',new B.Vector3(-.55,-1,.35),scene);sun.position=new B.Vector3(100,180,-80);sun.intensity=2.1;
 const ground=B.MeshBuilder.CreateGround('island-ground',{width:520,height:520,subdivisions:120},scene),positions=ground.getVerticesData(B.VertexBuffer.PositionKind);
 for(let i=0;i<positions.length;i+=3){const x=positions[i],z=positions[i+2],hill=10*Math.sin(x*.018)*Math.cos(z*.014)+5*Math.sin((x+z)*.035),ridge=22*Math.exp(-Math.pow((x+90)/72,2))*Math.exp(-Math.pow(z/210,2));positions[i+1]=Math.max(-3,hill+ridge);}
 ground.updateVerticesData(B.VertexBuffer.PositionKind,positions);ground.convertToFlatShadedMesh();ground.material=mat('green hillside','#66866a',.98);
 const sea=B.MeshBuilder.CreateGround('sai-kung-bay',{width:900,height:900},scene);sea.position.y=-4.2;sea.material=mat('sea','#327e9a',.28,.08);
 const road=B.MeshBuilder.CreateGround('coastal-road',{width:15,height:360},scene);road.position.set(8,3.1,0);road.rotation.y=.18;road.material=mat('road asphalt','#343b40',.94);
 const lineMat=mat('road markings','#e8e2c9',.8);for(let z=-160;z<170;z+=18){const d=B.MeshBuilder.CreateBox('road-dash',{width:.28,height:.08,depth:7},scene);d.position.set(8,3.2,z);d.rotation.y=.18;d.material=lineMat;}
 const buildingMats=['#d7d0c2','#b8c5c9','#d4b98e','#9cabb0'].map((c,i)=>mat('building-'+i,c,.72,.05)),glass=mat('window glass','#527b8c',.22,.38);
 for(let row=0;row<7;row++)for(let col=0;col<8;col++){const x=-92+col*25+(row%2)*8,z=-88+row*27,floors=2+((row*7+col*3)%9),h=floors*3.1,w=10+(col%3)*2,d=10+(row%2)*3,b=B.MeshBuilder.CreateBox('test-building',{width:w,height:h,depth:d},scene);b.position.set(x,h/2+3,z);b.material=buildingMats[(row+col)%buildingMats.length];for(let f=1;f<floors;f++){const band=B.MeshBuilder.CreateBox('window-band',{width:w*.82,height:.48,depth:.05},scene);band.position.set(x,3+f*3.1,z-d/2-.04);band.material=glass;}}
 const villa=B.MeshBuilder.CreateBox('villa-marker',{width:22,height:7,depth:18},scene);villa.position.set(-25,9,-125);villa.material=mat('villa facade','#e7dfce',.66);
 const pool=B.MeshBuilder.CreateBox('villa-pool',{width:15,height:.35,depth:8},scene);pool.position.set(-25,5.45,-112);pool.material=mat('pool water','#48a7b5',.16,.18);
 const base=B.MeshBuilder.CreateBox('villa-marker-base',{width:27,height:.5,depth:23},scene);base.position.set(-25,5.1,-125);base.material=mat('villa base','#bca77d',.9);
 const sunDisc=B.MeshBuilder.CreateSphere('sun-disc',{diameter:18,segments:16},scene);sunDisc.position.set(-170,135,190);sunDisc.material=mat('sun material','#fff0c2',.35);
 scene.onBeforeRenderObservable.add(()=>{status.textContent='引擎：Babylon.js｜FPS：'+engine.getFps().toFixed(0)+'｜物件：'+scene.meshes.length+'｜畫質：'+(highQuality?'高':'省電')+'｜測試座標：22.3814, 114.2705';});
}
buildScene();document.getElementById('quality').addEventListener('click',()=>{highQuality=!highQuality;engine.setHardwareScalingLevel(highQuality?1:Math.max(1.35,window.devicePixelRatio||1));});
document.getElementById('reset').addEventListener('click',()=>{camera.alpha=-Math.PI/2.25;camera.beta=1.08;camera.radius=255;camera.target.set(0,14,0);});
document.getElementById('home').addEventListener('click',()=>location.href='../');
engine.setHardwareScalingLevel(Math.max(1.25,window.devicePixelRatio||1));engine.runRenderLoop(()=>{if(scene)scene.render();});window.addEventListener('resize',()=>engine.resize());
})();