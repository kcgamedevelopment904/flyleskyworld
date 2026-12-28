import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const canvas=document.querySelector('#view');
const renderer=new THREE.WebGLRenderer({canvas,antialias:devicePixelRatio<2,powerPreference:'high-performance'});
const isTouchDevice=matchMedia('(pointer: coarse)').matches;let qualityLevel='high';renderer.setPixelRatio(Math.min(devicePixelRatio,isTouchDevice?1.5:1.75));renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
const scene=new THREE.Scene();scene.background=new THREE.Color('#9bbdcb');scene.fog=new THREE.Fog('#a8c0c7',240,620);
const camera=new THREE.PerspectiveCamera(48,canvas.clientWidth/canvas.clientHeight,.1,1600);camera.position.set(185,145,210);
const controls=new OrbitControls(camera,canvas);controls.target.set(0,12,0);controls.enableDamping=true;controls.maxPolarAngle=Math.PI*.47;controls.minDistance=28;controls.maxDistance=480;
scene.add(new THREE.HemisphereLight(0xd7edff,0x64745b,2.0));
const sun=new THREE.DirectionalLight(0xffe4bc,3.2);sun.position.set(-100,180,90);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-220;sun.shadow.camera.right=220;sun.shadow.camera.top=220;sun.shadow.camera.bottom=-220;scene.add(sun);
const mat=(color,rough=.85,metal=0)=>new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal});
const grass=mat('#71866c'),rock=mat('#65766d'),asphalt=mat('#343d42'),sidewalk=mat('#b4b2a6'),white=mat('#d8d8cd'),glass=mat('#6e9baa',.28,.2),darkGlass=mat('#263f4b',.3,.25),roof=mat('#777d7b'),trunk=mat('#5a4634'),leaf=mat('#47745a');
const terrainGeo=new THREE.PlaneGeometry(440,360,110,90);terrainGeo.rotateX(-Math.PI/2);const pos=terrainGeo.attributes.position;
function heightAt(x,z){const hill=19*Math.exp(-((x+95)**2/10500+(z+10)**2/15000))+12*Math.exp(-((x-120)**2/9000+(z-95)**2/12000));const rolling=2.5*Math.sin(x*.027)*Math.cos(z*.021)+1.2*Math.sin((x+z)*.052);const coastFade=THREE.MathUtils.smoothstep(z,-145,-80);return hill+rolling+coastFade*1.8}
const terrainColors=[];for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i),h=heightAt(x,z)-1;pos.setY(i,h);const n=(Math.sin(x*.13+z*.07)*Math.cos(z*.11)+1)*.5;const c=new THREE.Color(h>18?'#69776a':h>9?'#778b70':'#8b9a7c');c.lerp(new THREE.Color('#a3a58a'),n*.22);terrainColors.push(c.r,c.g,c.b)}terrainGeo.setAttribute('color',new THREE.Float32BufferAttribute(terrainColors,3));terrainGeo.computeVertexNormals();const terrain=new THREE.Mesh(terrainGeo,new THREE.MeshStandardMaterial({color:'#ffffff',roughness:1,vertexColors:true}));terrain.receiveShadow=true;scene.add(terrain);
const sea=new THREE.Mesh(new THREE.PlaneGeometry(520,260),new THREE.MeshStandardMaterial({color:'#397d91',roughness:.24,metalness:.12,transparent:true,opacity:.94}));sea.rotation.x=-Math.PI/2;sea.position.set(0,-1.5,-225);scene.add(sea);
// road ribbon follows the shallow valley; coordinates are local prototype metres.
function ribbon(points,width,y,material){const curve=new THREE.CatmullRomCurve3(points.map(([x,z])=>new THREE.Vector3(x,heightAt(x,z)+y,z)));const verts=[],idx=[];for(let i=0;i<=100;i++){const p=curve.getPoint(i/100),t=curve.getTangent(i/100),side=new THREE.Vector3(-t.z,0,t.x).normalize();verts.push(p.x+side.x*width/2,p.y,p.z+side.z*width/2,p.x-side.x*width/2,p.y,p.z-side.z*width/2);if(i<100){let a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2)}}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.setIndex(idx);g.computeVertexNormals();const m=new THREE.Mesh(g,material);m.receiveShadow=true;scene.add(m);return curve}
// Sai Kung town-centre street layout traced approximately from the Transport Department's
// Sai Kung street map (map sheet NTE2019032, 2020-01-17). Coordinates below are local
// prototype metres digitised from the published map image; they are not survey-grade GIS.
const streetSpecs=[
{name:'Po Tung Road',width:12,points:[[-58,-105],[-57,-78],[-57,-48],[-56,-18],[-54,12],[-48,42],[-35,66]]},
{name:'Fuk Man Road',width:10,points:[[-48,-35],[-30,-22],[-12,-8],[8,7],[28,22],[47,39],[65,57]]},
{name:'Chan Man Street',width:7,points:[[-25,-5],[-9,10],[9,25],[28,39],[46,54]]},
{name:'Man Nin Street',width:7,points:[[18,45],[35,61],[52,76],[70,88]]},
{name:'Mei Yu Street',width:7,points:[[-28,-83],[-9,-78],[12,-72],[33,-64],[50,-53]]},
{name:'Mei Fuk Street',width:7,points:[[8,-118],[25,-102],[43,-84],[60,-67]]},
{name:'Mei Tuen Street',width:7,points:[[28,-112],[46,-95],[64,-77],[82,-59]]},
{name:'Mei Tak Street',width:7,points:[[52,-91],[69,-74],[86,-56],[101,-39]]},
{name:'Wai Man Road',width:9,points:[[105,-155],[104,-125],[103,-94],[102,-63],[100,-32],[98,-3]]},
{name:'Tan Cheung Road',width:10,points:[[-190,-36],[-160,-26],[-130,-18],[-101,-8],[-78,5],[-58,18]]},
{name:"Hiram's Highway",width:13,points:[[-195,125],[-165,108],[-135,91],[-108,73],[-83,54],[-62,35]]},
{name:'Sai Kung Road',width:8,points:[[-74,112],[-51,101],[-29,91],[-8,80],[12,70]]}
];
const streets=streetSpecs.map(s=>({...s,curve:ribbon(s.points,s.width,.36,asphalt)}));
const road=streets[0].curve;
function roadFrame(t){const p=road.getPoint(t),tan=road.getTangent(t),side=new THREE.Vector3(-tan.z,0,tan.x).normalize();return {p,tan,side}}
function frameOnStreet(street,t){const p=street.curve.getPoint(t),tan=street.curve.getTangent(t),side=new THREE.Vector3(-tan.z,0,tan.x).normalize();return {p,tan,side}}
for(const street of streets){
  const count=Math.max(32,Math.ceil(street.curve.getLength()/3));
  for(const sign of [-1,1]){
    const path=[];for(let i=0;i<=count;i++){const {p,side}=frameOnStreet(street,i/count);path.push([p.x+side.x*(street.width/2+1.7)*sign,p.z+side.z*(street.width/2+1.7)*sign])}
    ribbon(path,2.1,.24,sidewalk);
    const edge=[];for(let i=0;i<=count;i++){const {p,side}=frameOnStreet(street,i/count);edge.push([p.x+side.x*(street.width/2-.35)*sign,p.z+side.z*(street.width/2-.35)*sign])}
    ribbon(edge,.18,.44,white);
  }
}
// Dashed centre markings are restricted to the two wider distributor roads.
const lineMat=new THREE.MeshStandardMaterial({color:'#e6d9a7',emissive:'#453d20',roughness:.7});
for(const street of streets.filter(s=>s.width>=10)){
 const n=Math.max(8,Math.floor(street.curve.getLength()/7));
 for(let i=0;i<n;i++){const t=(i+.5)/n,p=street.curve.getPoint(t),tan=street.curve.getTangent(t);const dash=new THREE.Mesh(new THREE.BoxGeometry(.16,.045,2.3),lineMat);dash.position.set(p.x,heightAt(p.x,p.z)+.49,p.z);dash.rotation.y=-Math.atan2(tan.x,tan.z);scene.add(dash)}
}
// Detailed low-rise village houses and denser town blocks with repeated facade modules.
function building(x,z,w,d,h,style=0){const base=heightAt(x,z)+.5;const group=new THREE.Group();group.position.set(x,base,z);const body=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(style?'#d0c9b9':'#c9c5b9'));body.position.y=h/2;body.castShadow=true;body.receiveShadow=true;group.add(body);const roofMesh=new THREE.Mesh(new THREE.BoxGeometry(w+.6,.8,d+.6,1,1,1),roof);roofMesh.position.y=h+.4;roofMesh.castShadow=true;group.add(roofMesh);const roofUnitMat=mat('#777f7e',.72),ledgeMat=mat('#b9b5a9',.8);for(let level=1;level<Math.max(2,Math.floor(h/3.1));level++){const band=new THREE.Mesh(new THREE.BoxGeometry(w+.18,.16,d+.18),ledgeMat);band.position.y=level*2.65+.95;group.add(band)}if(h>13){for(let unit=0;unit<2;unit++){const ac=new THREE.Mesh(new THREE.BoxGeometry(1.5,.75,1.1),roofUnitMat);ac.position.set((unit?1:-1)*w*.23,h+1.15,(unit?1:-1)*d*.2);ac.castShadow=true;group.add(ac)}}
const floors=Math.max(2,Math.floor(h/3.1)),cols=Math.max(2,Math.floor(w/2.5));const windowGeo=new THREE.BoxGeometry(Math.min(1.35,w/(cols+1)*.58),1.15,.12);const frameGeo=new THREE.BoxGeometry(Math.min(1.55,w/(cols+1)*.68),1.38,.15);for(let f=0;f<floors;f++)for(let c=0;c<cols;c++){const xx=-w/2+(c+1)*w/(cols+1),yy=2+f*2.65;if(yy>h-1)continue;const win=new THREE.Mesh(windowGeo,glass);win.position.set(xx,yy,d/2+.08);group.add(win);const frame=new THREE.Mesh(frameGeo,mat('#e6dfd0'));frame.position.set(xx,yy,d/2+.02);group.add(frame);if(style&&f>0){const balcony=new THREE.Mesh(new THREE.BoxGeometry(1.65,.12,.65),sidewalk);balcony.position.set(xx,yy-.85,d/2+.38);group.add(balcony)}}const sideCount=Math.max(2,Math.floor(d/3));for(let f=0;f<floors;f++)for(let c=0;c<sideCount;c++){const win=new THREE.Mesh(new THREE.BoxGeometry(.12,1.1,1.15),darkGlass);win.position.set(w/2+.08,2+f*2.65,-d/2+(c+1)*d/(sideCount+1));group.add(win)}if(style){const canopy=new THREE.Mesh(new THREE.BoxGeometry(w+.4,.28,.9),mat('#59666a',.65,.15));canopy.position.set(0,1.55,d/2+.35);group.add(canopy)}scene.add(group);return group}
let seed=823;function rnd(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
function roadsidePosition(t,side,offset,along=0){const street=streets[Math.min(streets.length-1,Math.floor(t*streets.length))],u=(t*streets.length)%1,{p,tan,side:n}=frameOnStreet(street,u);return {x:p.x+n.x*offset*side+tan.x*along,z:p.z+n.z*offset*side+tan.z*along}}
for(let i=0;i<26;i++){const t=(i+.5)/26,side=i%2?1:-1,q=roadsidePosition(t,side,23+rnd()*17,(rnd()-.5)*12);building(q.x,q.z,7+rnd()*5,7+rnd()*6,7+rnd()*12,0)}
for(let i=0;i<20;i++){const t=.56+rnd()*.4,side=i%2?1:-1,q=roadsidePosition(t,side,25+rnd()*19,(rnd()-.5)*10);building(q.x,q.z,10+rnd()*9,9+rnd()*8,18+rnd()*28,1)}
// Villa compound on the west end, with gate, terrace, glass frontage and garden.
const villa=building(-150,112,17,13,8,1);villa.children[0].material=mat('#e0d5bd');const pool=new THREE.Mesh(new THREE.BoxGeometry(10,.35,5),new THREE.MeshStandardMaterial({color:'#4c9eae',metalness:.25,roughness:.2}));pool.position.set(-150,heightAt(-150,96)+.8,96);scene.add(pool);
const trunkGeo=new THREE.CylinderGeometry(.22,.34,3,7),crownGeo=new THREE.IcosahedronGeometry(2.4,1);const trunkInstances=new THREE.InstancedMesh(trunkGeo,trunk,180),crownInstances=new THREE.InstancedMesh(crownGeo,leaf,180);const dummy=new THREE.Object3D();let treeCount=0;for(let i=0;i<180;i++){const x=(rnd()-.5)*400,z=(rnd()-.5)*300;let lateral=Infinity;for(const street of streets){for(let j=0;j<=24;j++){const p=street.curve.getPoint(j/24);lateral=Math.min(lateral,Math.hypot(x-p.x,z-p.z))}}if(lateral<13||z<-155)continue;const scale=.65+rnd()*.9,y=heightAt(x,z);dummy.position.set(x,y+1.5*scale,z);dummy.scale.setScalar(scale);dummy.updateMatrix();trunkInstances.setMatrixAt(treeCount,dummy.matrix);dummy.position.set(x,y+4*scale,z);dummy.scale.set(scale,1.25*scale,scale);dummy.updateMatrix();crownInstances.setMatrixAt(treeCount,dummy.matrix);treeCount++}trunkInstances.count=treeCount;crownInstances.count=treeCount;trunkInstances.castShadow=true;crownInstances.castShadow=true;scene.add(trunkInstances,crownInstances);
// Guardrails are only placed on the exposed outer edge of the two distributor roads;
// local town streets keep their footpaths clear.
const railMat=mat('#aeb7b8',.38,.72),postMat=mat('#626c70',.42,.65);
for(const street of streets.filter(s=>s.name==="Hiram's Highway"||s.name==='Tan Cheung Road')){
 for(const sign of [-1,1]){const railPts=[],n=Math.max(24,Math.ceil(street.curve.getLength()/3));for(let i=0;i<=n;i++){const {p,side}=frameOnStreet(street,i/n),x=p.x+side.x*(street.width/2+4.1)*sign,z=p.z+side.z*(street.width/2+4.1)*sign;railPts.push(new THREE.Vector3(x,heightAt(x,z)+1.05,z))}const railCurve=new THREE.CatmullRomCurve3(railPts);const rail=new THREE.Mesh(new THREE.TubeGeometry(railCurve,n,.11,8,false),railMat);rail.castShadow=true;scene.add(rail);for(let i=0;i<=n;i+=2){const v=railPts[i],post=new THREE.Mesh(new THREE.BoxGeometry(.16,1.05,.16),postMat);post.position.set(v.x,v.y-.52,v.z);post.castShadow=true;scene.add(post)}}
}
// Streetlights, lane-side lighting and road signs.
for(const street of streets){const n=Math.max(2,Math.floor(street.curve.getLength()/32));for(let i=0;i<n;i++){const {p,side}=frameOnStreet(street,(i+.5)/n);for(const sign of [-1,1]){const x=p.x+side.x*(street.width/2+3.2)*sign,z=p.z+side.z*(street.width/2+3.2)*sign,y=heightAt(x,z);const pole=new THREE.Mesh(new THREE.CylinderGeometry(.08,.12,4.5,8),mat('#4d5555',.4,.65));pole.position.set(x,y+2.25,z);scene.add(pole);const lamp=new THREE.Mesh(new THREE.BoxGeometry(.8,.16,.3),mat('#e6d4a0',.35));lamp.position.set(x-side.x*.4,y+4.5,z-side.z*.4);scene.add(lamp)}}}
const marker=(x,z,color,label)=>{const y=heightAt(x,z);const pin=new THREE.Mesh(new THREE.CylinderGeometry(.15,.15,8,10),mat(color));pin.position.set(x,y+4,z);scene.add(pin);const orb=new THREE.Mesh(new THREE.SphereGeometry(1.4,16,12),mat(color));orb.position.set(x,y+8.5,z);scene.add(orb)};
marker(-150,112,'#d9ad62','villa');marker(175,-90,'#70c9dc','town');
const grid=new THREE.GridHelper(440,44,'#b2c9c9','#b2c9c9');grid.position.y=-1.2;grid.material.transparent=true;grid.material.opacity=.12;scene.add(grid);
const views={overview:[185,145,210,0,12,0],villa:[-120,65,95,-150,9,110],town:[205,75,105,155,15,-90]};function setView(k){const v=views[k];camera.position.set(v[0],v[1],v[2]);controls.target.set(v[3],v[4],v[5]);controls.update()}document.querySelectorAll('[data-camera]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.camera)));
let high=!isTouchDevice;document.querySelector('#quality').addEventListener('click',e=>{high=!high;renderer.setPixelRatio(Math.min(devicePixelRatio,high?1.75:1));sun.shadow.mapSize.setScalar(high?1536:768);sun.shadow.needsUpdate=true;renderer.shadowMap.enabled=high;e.currentTarget.textContent='高畫質：'+(high?'開':'省電')});document.querySelector('#quality').textContent='高畫質：'+(high?'開':'省電');
const resize=()=>{const w=canvas.clientWidth,h=canvas.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()};new ResizeObserver(resize).observe(canvas);
let frames=0,last=performance.now(),raf=0;function animate(){raf=requestAnimationFrame(animate);controls.update();renderer.render(scene,camera);frames++;const now=performance.now();if(now-last>1000){document.querySelector('#fps').textContent='FPS '+Math.round(frames*1000/(now-last));frames=0;last=now}}document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf)}else{last=performance.now();animate()}});setView('overview');document.querySelector('#status').textContent='自製 3D 場景已建立 · 無需 API Key';animate();