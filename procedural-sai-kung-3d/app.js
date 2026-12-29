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
const ribbonMeshes=[];
function ribbon(points,width,y,material){const curve=new THREE.CatmullRomCurve3(points.map(([x,z])=>new THREE.Vector3(x,heightAt(x,z)+y,z)));const verts=[],idx=[];for(let i=0;i<=100;i++){const p=curve.getPoint(i/100),t=curve.getTangent(i/100),side=new THREE.Vector3(-t.z,0,t.x).normalize();verts.push(p.x+side.x*width/2,p.y,p.z+side.z*width/2,p.x-side.x*width/2,p.y,p.z-side.z*width/2);if(i<100){let a=i*2;idx.push(a,a+2,a+1,a+1,a+2,a+3)}}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.setIndex(idx);g.computeVertexNormals();const m=new THREE.Mesh(g,material);m.receiveShadow=true;scene.add(m);ribbonMeshes.push(m);return curve}
// Sai Kung street network. Local prototype coordinates are visually digitised from the
// Transport Department's Sai Kung street map (NTE2019032, 2020-01-17), not survey-grade GIS.
// Intersections deliberately reuse identical control points so road centre lines meet.
const streetSpecs=[
  {name:'Po Tung Road',width:12,points:[[-58,-105],[-58,-80],[-58,-72],[-58,-42],[-58,-20],[-58,8],[-58,35],[-55,65]]},
  {name:'Fuk Man Road',width:10,points:[[-58,-20],[-38,-5],[-16,12],[5,27],[28,40],[52,60],[78,78],[104,95]]},
  {name:'Chan Man Street',width:7,points:[[8,65],[18,52],[28,40],[40,27],[53,14]]},
  {name:'Man Nin Street',width:7,points:[[28,40],[12,55],[-5,70],[-22,84]]},
  {name:'Mei Yu Street',width:7,points:[[-58,-72],[-35,-65],[-10,-56],[15,-46],[40,-34],[65,-22],[86,-10],[104,0]]},
  {name:'Mei Fuk Street',width:7,points:[[104,-42],[86,-54],[66,-68],[45,-83],[25,-100],[5,-118]]},
  {name:'Mei Tuen Street',width:7,points:[[104,-60],[82,-76],[60,-94],[38,-112],[18,-130]]},
  {name:'Mei Tak Street',width:7,points:[[104,-80],[84,-98],[64,-116],[45,-134],[30,-152]]},
  {name:'Wai Man Road',width:9,points:[[104,-155],[104,-120],[104,-90],[104,-80],[104,-60],[104,-42],[104,-15],[104,0],[104,35],[104,70],[104,95]]},
  {name:'Tan Cheung Road',width:10,points:[[-190,-36],[-160,-26],[-130,-18],[-100,-10],[-78,-2],[-58,8]]},
  {name:"Hiram's Highway",width:13,points:[[-195,65],[-165,58],[-135,51],[-108,45],[-83,39],[-58,35]]},
  {name:'Sai Kung Road',width:8,points:[[-58,35],[-42,20],[-25,5],[-8,-10],[10,-25],[25,-42]]}
];
const streets=streetSpecs.map(s=>({...s,curve:ribbon(s.points,s.width,.36,asphalt)}));
function frameOnStreet(street,t){
  const p=street.curve.getPoint(t),tan=street.curve.getTangent(t);
  const side=new THREE.Vector3(-tan.z,0,tan.x).normalize();
  return {p,tan,side};
}
for(const street of streets){
  const count=Math.max(32,Math.ceil(street.curve.getLength()/3));
  for(const sign of [-1,1]){
    const path=[],edge=[];
    for(let i=0;i<=count;i++){
      const {p,side}=frameOnStreet(street,i/count);
      path.push([p.x+side.x*(street.width/2+1.7)*sign,p.z+side.z*(street.width/2+1.7)*sign]);
      edge.push([p.x+side.x*(street.width/2-.35)*sign,p.z+side.z*(street.width/2-.35)*sign]);
    }
    ribbon(path,2.1,.24,sidewalk);
    ribbon(edge,.18,.44,white);
  }
}
// Create asphalt junction pads where at least two road centre lines share an exact node.
const intersectionSpecs=[
  {id:'po-tung-fuk-man',x:-58,z:-20,streets:['Po Tung Road','Fuk Man Road']},
  {id:'po-tung-mei-yu',x:-58,z:-72,streets:['Po Tung Road','Mei Yu Street']},
  {id:'po-tung-tan-cheung',x:-58,z:8,streets:['Po Tung Road','Tan Cheung Road']},
  {id:'po-tung-hirams-sai-kung',x:-58,z:35,streets:['Po Tung Road',"Hiram's Highway",'Sai Kung Road']},
  {id:'fuk-man-chan-man',x:28,z:40,streets:['Fuk Man Road','Chan Man Street','Man Nin Street']},
  {id:'mei-yu-wai-man',x:104,z:0,streets:['Mei Yu Street','Wai Man Road']},
  {id:'mei-fuk-wai-man',x:104,z:-42,streets:['Mei Fuk Street','Wai Man Road']},
  {id:'mei-tuen-wai-man',x:104,z:-60,streets:['Mei Tuen Street','Wai Man Road']},
  {id:'mei-tak-wai-man',x:104,z:-80,streets:['Mei Tak Street','Wai Man Road']}
];
const intersectionMeshes=[];
for(const node of intersectionSpecs){
  const radius=Math.max(...node.streets.map(name=>streets.find(s=>s.name===name).width/2))+.6;
  const segments=24,vertices=[node.x,heightAt(node.x,node.z)+.43,node.z],indices=[];
  for(let i=0;i<segments;i++){
    const a=i/segments*Math.PI*2,x=node.x+Math.cos(a)*radius,z=node.z+Math.sin(a)*radius;
    vertices.push(x,heightAt(x,z)+.43,z);
  }
  for(let i=0;i<segments;i++)indices.push(0,1+((i+1)%segments),1+i);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const pad=new THREE.Mesh(geometry,asphalt);pad.receiveShadow=true;scene.add(pad);intersectionMeshes.push(pad);
}
// Dashed centre markings are restricted to the wider distributor roads.
const lineMat=new THREE.MeshStandardMaterial({color:'#e6d9a7',emissive:'#453d20',roughness:.7});
for(const street of streets.filter(s=>s.width>=10)){
  const n=Math.max(8,Math.floor(street.curve.getLength()/7));
  for(let i=0;i<n;i++){
    const t=(i+.5)/n,p=street.curve.getPoint(t),tan=street.curve.getTangent(t);
    const dash=new THREE.Mesh(new THREE.BoxGeometry(.16,.045,2.3),lineMat);
    dash.position.set(p.x,heightAt(p.x,p.z)+.49,p.z);
    dash.rotation.y=-Math.atan2(tan.x,tan.z);scene.add(dash);
  }
}
// Detailed buildings are placed only after checking their complete conservative footprint
// against every road centre line and every previously placed building.
let seed=823;
function rnd(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
const sidewalkWidth=2.1;
const buildings=[];
const shopRows=[];
for(const street of streets){
  const sampleCount=Math.max(120,Math.ceil(street.curve.getLength()/.75));
  street.samples=[];
  for(let i=0;i<=sampleCount;i++){
    const p=street.curve.getPoint(i/sampleCount);
    street.samples.push({x:p.x,z:p.z});
  }
}
function pointToPolylineDistance(x,z,points){
  let best=Infinity;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z;
    const lengthSq=dx*dx+dz*dz;
    const t=lengthSq?THREE.MathUtils.clamp(((x-a.x)*dx+(z-a.z)*dz)/lengthSq,0,1):0;
    const px=a.x+t*dx,pz=a.z+t*dz;
    best=Math.min(best,Math.hypot(x-px,z-pz));
  }
  return best;
}
function nearestRoadClearance(x,z,radius){
  let clearance=Infinity,nearest=null;
  for(const street of streets){
    const gap=pointToPolylineDistance(x,z,street.samples)-street.width/2-radius;
    if(gap<clearance){clearance=gap;nearest=street.name;}
  }
  return {clearance,nearest};
}
function isBuildingPositionSafe(x,z,w,d){
  const radius=Math.hypot(w+1,d+1.5)/2;
  if(x-radius < -218 || x+radius > 218 || z-radius < -178 || z+radius > 178)return false;
  if(nearestRoadClearance(x,z,radius).clearance < 3.2)return false;
  const villaReserveRadius=Math.hypot(18,14.5)/2;
  if(Math.hypot(x+150,z-112) < radius+villaReserveRadius+3)return false;
  for(const other of buildings){
    const separation=Math.hypot(x-other.position.x,z-other.position.z);
    if(separation < radius+other.userData.footprintRadius+3)return false;
  }
  return true;
}
function building(x,z,w,d,h,style=0,yaw=0,kind='town-building'){
  const base=heightAt(x,z)+.5,group=new THREE.Group();
  group.position.set(x,base,z);group.rotation.y=yaw;
  const body=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(style?'#d0c9b9':'#c9c5b9'));
  body.position.y=h/2;body.castShadow=true;body.receiveShadow=true;group.add(body);
  const roofMesh=new THREE.Mesh(new THREE.BoxGeometry(w+.6,.8,d+.6),roof);
  roofMesh.position.y=h+.4;roofMesh.castShadow=true;group.add(roofMesh);
  const roofUnitMat=mat('#777f7e',.72),ledgeMat=mat('#b9b5a9',.8);
  for(let level=1;level<Math.max(2,Math.floor(h/3.1));level++){
    const band=new THREE.Mesh(new THREE.BoxGeometry(w+.18,.16,d+.18),ledgeMat);
    band.position.y=level*2.65+.95;group.add(band);
  }
  if(h>13){
    for(let unit=0;unit<2;unit++){
      const ac=new THREE.Mesh(new THREE.BoxGeometry(1.5,.75,1.1),roofUnitMat);
      ac.position.set((unit?1:-1)*w*.23,h+1.15,(unit?1:-1)*d*.2);ac.castShadow=true;group.add(ac);
    }
  }
  const floors=Math.max(2,Math.floor(h/3.1)),cols=Math.max(2,Math.floor(w/2.5));
  const windowGeo=new THREE.BoxGeometry(Math.min(1.35,w/(cols+1)*.58),1.15,.12);
  const frameGeo=new THREE.BoxGeometry(Math.min(1.55,w/(cols+1)*.68),1.38,.15);
  for(let f=0;f<floors;f++)for(let c=0;c<cols;c++){
    const xx=-w/2+(c+1)*w/(cols+1),yy=2+f*2.65;if(yy>h-1)continue;
    const win=new THREE.Mesh(windowGeo,glass);win.position.set(xx,yy,d/2+.08);group.add(win);
    const frame=new THREE.Mesh(frameGeo,mat('#e6dfd0'));frame.position.set(xx,yy,d/2+.02);group.add(frame);
    if(style&&f>0){const balcony=new THREE.Mesh(new THREE.BoxGeometry(1.65,.12,.65),sidewalk);balcony.position.set(xx,yy-.85,d/2+.38);group.add(balcony);}
  }
  const sideCount=Math.max(2,Math.floor(d/3));
  for(let f=0;f<floors;f++)for(let c=0;c<sideCount;c++){
    const win=new THREE.Mesh(new THREE.BoxGeometry(.12,1.1,1.15),darkGlass);
    win.position.set(w/2+.08,2+f*2.65,-d/2+(c+1)*d/(sideCount+1));group.add(win);
  }
  if(style){
    const canopy=new THREE.Mesh(new THREE.BoxGeometry(w+.4,.28,.9),mat('#59666a',.65,.15));
    canopy.position.set(0,1.55,d/2+.35);group.add(canopy);
  }
  const footprintRadius=Math.hypot(w+1,d+1.5)/2;
  const roadCheck=nearestRoadClearance(x,z,footprintRadius);
  group.userData={kind,footprintRadius,roadClearance:roadCheck.clearance,nearestRoad:roadCheck.nearest,width:w,depth:d};
  scene.add(group);buildings.push(group);return group;
}
const shopSignPalette=['#9b3e35','#246b72','#a36e22','#425c91','#78517f','#41734f'];
const shopTypes=['茶餐廳','便利店','藥房','麵包店','凍飲店','文具店','街坊食店','電器行'];
function shopSignTexture(label,background){
  const signCanvas=document.createElement('canvas');signCanvas.width=512;signCanvas.height=128;
  const ctx=signCanvas.getContext('2d');
  ctx.fillStyle=background;ctx.fillRect(0,0,512,128);
  ctx.fillStyle='#fff4df';ctx.font='bold 58px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.shadowColor='#171717';ctx.shadowBlur=4;ctx.fillText(label,256,66,480);
  const texture=new THREE.CanvasTexture(signCanvas);texture.colorSpace=THREE.SRGBColorSpace;return texture;
}
function shopRowIsSafe(street,side,t,length,depth){
  const {p,tan,side:normal}=frameOnStreet(street,t);
  const sidewalkOuter=1.7+2.1/2;
  const frontGap=.42;
  const offset=street.width/2+sidewalkOuter+frontGap+depth/2;
  const x=p.x+normal.x*offset*side,z=p.z+normal.z*offset*side;
  const radius=Math.hypot(length+1,depth+1.5)/2;
  if(x-radius < -218 || x+radius > 218 || z-radius < -178 || z+radius > 178)return null;
  let minRoadClearance=Infinity;
  const samples=Math.max(10,Math.ceil(length/3));
  for(let i=0;i<=samples;i++){
    const along=(i/samples-.5)*length;
    const sx=x+tan.x*along,sz=z+tan.z*along;
    const clearance=nearestRoadClearance(sx,sz,depth/2).clearance;
    minRoadClearance=Math.min(minRoadClearance,clearance);
    if(clearance<3.15)return null;
  }
  for(const other of buildings){
    const separation=Math.hypot(x-other.position.x,z-other.position.z);
    if(separation < radius+other.userData.footprintRadius+3)return null;
  }
  return {x,z,tan,normal:normal.clone(),radius,roadClearance:minRoadClearance};
}
function createConnectedShopRow(street,side,t,length=24,depth=8.5,floors=5){
  const safe=shopRowIsSafe(street,side,t,length,depth);
  if(!safe)return null;
  const storey=3.25,height=floors*storey;
  const group=new THREE.Group();
  group.position.set(safe.x,heightAt(safe.x,safe.z)+.5,safe.z);
  const baseYaw=Math.atan2(-safe.tan.z,safe.tan.x);
  group.rotation.y=baseYaw+(side>0?Math.PI:0);
  const shell=new THREE.Mesh(new THREE.BoxGeometry(length,height,depth),mat('#c8c0af'));
  shell.position.y=height/2;shell.castShadow=true;shell.receiveShadow=true;group.add(shell);
  const roofCap=new THREE.Mesh(new THREE.BoxGeometry(length+.7,.75,depth+.7),roof);
  roofCap.position.y=height+.38;roofCap.castShadow=true;group.add(roofCap);
  const facadeBand=new THREE.Mesh(new THREE.BoxGeometry(length+.18,.22,.24),mat('#e2d8c6'));
  facadeBand.position.set(0,height-.55,depth/2+.08);group.add(facadeBand);
  const bayWidth=length/5,front=depth/2+.075;
  const glassShop=new THREE.MeshStandardMaterial({color:'#6093a0',roughness:.24,metalness:.14,transparent:true,opacity:.93});
  const doorMat=new THREE.MeshStandardMaterial({color:'#253f49',roughness:.3,metalness:.18});
  const trim=mat('#eee4d3',.72);
  const awningMats=shopSignPalette.map(c=>mat(c,.65,.05));
  for(let bay=0;bay<5;bay++){
    const centre=-length/2+(bay+.5)*bayWidth;
    const sign= new THREE.Mesh(
      new THREE.PlaneGeometry(bayWidth-.35,.64),
      new THREE.MeshStandardMaterial({map:shopSignTexture(shopTypes[(shopRows.length*5+bay)%shopTypes.length],shopSignPalette[(shopRows.length*5+bay)%shopSignPalette.length]),roughness:.7})
    );
    sign.position.set(centre,2.92,front+.055);group.add(sign);
    const awning=new THREE.Mesh(new THREE.BoxGeometry(bayWidth-.22,.18,.72),awningMats[(shopRows.length*5+bay)%awningMats.length]);
    awning.position.set(centre,2.48,front+.32);awning.castShadow=true;group.add(awning);
    const leftGlass=new THREE.Mesh(new THREE.PlaneGeometry(bayWidth*.48,1.85),glassShop);
    leftGlass.position.set(centre-bayWidth*.245,1.35,front+.06);group.add(leftGlass);
    const rightGlass=new THREE.Mesh(new THREE.PlaneGeometry(bayWidth*.24,1.85),glassShop);
    rightGlass.position.set(centre+bayWidth*.37,1.35,front+.06);group.add(rightGlass);
    const door=new THREE.Mesh(new THREE.PlaneGeometry(.92,2.12),doorMat);
    door.position.set(centre+bayWidth*.08,1.28,front+.085);group.add(door);
    const doorFrame=new THREE.Mesh(new THREE.BoxGeometry(.1,2.2,.12),trim);
    doorFrame.position.set(centre+bayWidth*.08-.5,1.3,front+.1);group.add(doorFrame);
    const handle=new THREE.Mesh(new THREE.SphereGeometry(.045,8,6),mat('#d6b878',.28,.7));
    handle.position.set(centre+bayWidth*.08+.33,1.28,front+.16);group.add(handle);
    for(let floor=1;floor<floors;floor++){
      const y=floor*storey+1.75;
      for(const dx of [-bayWidth*.23,bayWidth*.23]){
        const upper=new THREE.Mesh(new THREE.PlaneGeometry(Math.min(1.9,bayWidth*.34),1.3),glass);
        upper.position.set(centre+dx,y,front+.035);group.add(upper);
        const sill=new THREE.Mesh(new THREE.BoxGeometry(Math.min(2.05,bayWidth*.36),.12,.18),trim);
        sill.position.set(centre+dx,y-.72,front+.07);group.add(sill);
      }
    }
    if(bay>0){
      const pier=new THREE.Mesh(new THREE.BoxGeometry(.16,height,.22),trim);
      pier.position.set(-length/2+bay*bayWidth,height/2,depth/2+.07);group.add(pier);
    }
  }
  const footprintRadius=safe.radius;
  group.userData={
    kind:'shop-row',streetName:street.name,side,t,length,depth,
    footprintRadius,roadClearance:safe.roadClearance,
    width:length,shopBays:5,continuousFrontage:true,sharedStructure:true
  };
  scene.add(group);buildings.push(group);shopRows.push(group);return group;
}
function placeConnectedShopRows(){
  const streetOrder=['Po Tung Road','Fuk Man Road','Mei Yu Street','Wai Man Road','Chan Man Street','Sai Kung Road','Mei Fuk Street'];
  const positions=[.2,.48,.76];
  for(const name of streetOrder){
    const street=streets.find(s=>s.name===name);if(!street)continue;
    for(let i=0;i<positions.length;i++){
      const side=((shopRows.length+i)%2===0)?-1:1;
      createConnectedShopRow(street,side,positions[i],24,8.5,5);
      if(shopRows.length>=6)return {placed:shopRows.length};
    }
  }
  return {placed:shopRows.length};
}

function tryPlaceAlongStreet(street,style){
  const w=style?8+rnd()*5:7+rnd()*5;
  const d=style?7+rnd()*4:7+rnd()*5;
  const h=style?18+rnd()*28:7+rnd()*12;
  const t=.12+rnd()*.76,side=rnd()<.5?-1:1,along=(rnd()-.5)*7;
  const {p,tan,side:normal}=frameOnStreet(street,t);
  const offset=street.width/2+sidewalkWidth+d/2+7+rnd()*3.5;
  const x=p.x+normal.x*offset*side+tan.x*along;
  const z=p.z+normal.z*offset*side+tan.z*along;
  if(!isBuildingPositionSafe(x,z,w,d))return false;
  const yaw=Math.atan2(-tan.z,tan.x);
  building(x,z,w,d,h,style,yaw,style?'mid-rise':'low-rise');
  return true;
}
function placeStreetBuildings(count,style){
  const candidates=streets.filter(s=>!["Hiram's Highway",'Tan Cheung Road'].includes(s.name));
  let placed=0,attempts=0,maxAttempts=count*(style?350:100);
  while(placed<count&&attempts<maxAttempts){
    attempts++;
    const street=candidates[Math.floor(rnd()*candidates.length)];
    if(tryPlaceAlongStreet(street,style))placed++;
  }
  return {placed,attempts};
}
const shopRowPlacement=placeConnectedShopRows();
// Reserve the larger town-centre plots for mid-rise blocks first; low-rise buildings fill the remaining parcels.
const midRisePlacement=placeStreetBuildings(12,1);
const lowRisePlacement=placeStreetBuildings(18,0);
// Villa compound on the west end, with gate, terrace, glass frontage and garden.
const villa=building(-150,112,17,13,8,1,0,'villa');villa.children[0].material=mat('#e0d5bd');const pool=new THREE.Mesh(new THREE.BoxGeometry(10,.35,5),new THREE.MeshStandardMaterial({color:'#4c9eae',metalness:.25,roughness:.2}));pool.position.set(-150,heightAt(-150,96)+.8,96);scene.add(pool);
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
let renderedFrames=0;
window.__FLYLE_TEST__={
  getState:()=>({
    renderedFrames,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
    canvasWidth:canvas.width,canvasHeight:canvas.height,sceneChildren:scene.children.length,
    ribbonSurfaces:ribbonMeshes.length,
    ribbonUpwardRatio:(()=>{let good=0,total=0;for(const mesh of ribbonMeshes){const n=mesh.geometry.attributes.normal;for(let i=0;i<n.count;i++){if(n.getY(i)>.25)good++;total++;}}return total?good/total:0;})(),
    junctionPads:intersectionMeshes.length,
    junctionUpwardRatio:(()=>{let good=0,total=0;for(const mesh of intersectionMeshes){const n=mesh.geometry.attributes.normal;for(let i=0;i<n.count;i++){if(n.getY(i)>.25)good++;total++;}}return total?good/total:0;})()
  }),
  getCameraPosition:()=>camera.position.toArray(),
  getCameraState:()=>({position:camera.position.toArray(),distance:camera.position.distanceTo(controls.target)}),
  roads:streets.map(s=>({name:s.name,width:s.width,samples:s.samples.map(p=>({x:p.x,z:p.z}))})),
  intersections:intersectionSpecs.map(node=>({...node})),
  buildings:buildings.map(b=>({kind:b.userData.kind,x:b.position.x,z:b.position.z,footprintRadius:b.userData.footprintRadius,roadClearance:b.userData.roadClearance,nearestRoad:b.userData.nearestRoad,shopBays:b.userData.shopBays||0,continuousFrontage:!!b.userData.continuousFrontage,sharedStructure:!!b.userData.sharedStructure})),
  shopRows:shopRows.map(b=>({streetName:b.userData.streetName,shopBays:b.userData.shopBays,continuousFrontage:b.userData.continuousFrontage,sharedStructure:b.userData.sharedStructure,roadClearance:b.userData.roadClearance,length:b.userData.length})),
  placement:{shopRows:shopRowPlacement,lowRise:lowRisePlacement,midRise:midRisePlacement,junctionPads:intersectionMeshes.length}
};
const grid=new THREE.GridHelper(440,44,'#b2c9c9','#b2c9c9');grid.position.y=-1.2;grid.material.transparent=true;grid.material.opacity=.12;scene.add(grid);
const views={overview:[185,145,210,0,12,0],villa:[-120,65,95,-150,9,110],town:[205,75,105,155,15,-90]};function setView(k){const v=views[k];camera.position.set(v[0],v[1],v[2]);controls.target.set(v[3],v[4],v[5]);controls.update()}document.querySelectorAll('[data-camera]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.camera)));
let high=!isTouchDevice;document.querySelector('#quality').addEventListener('click',e=>{high=!high;renderer.setPixelRatio(Math.min(devicePixelRatio,high?1.75:1));sun.shadow.mapSize.setScalar(high?1536:768);sun.shadow.needsUpdate=true;renderer.shadowMap.enabled=high;e.currentTarget.textContent='高畫質：'+(high?'開':'省電')});document.querySelector('#quality').textContent='高畫質：'+(high?'開':'省電');
const resize=()=>{const w=canvas.clientWidth,h=canvas.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()};new ResizeObserver(resize).observe(canvas);
let frames=0,last=performance.now(),raf=0;function animate(){raf=requestAnimationFrame(animate);controls.update();renderer.render(scene,camera);renderedFrames++;frames++;const now=performance.now();if(now-last>1000){document.querySelector('#fps').textContent='FPS '+Math.round(frames*1000/(now-last));frames=0;last=now}}document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf)}else{last=performance.now();animate()}});setView('overview');document.querySelector('#status').textContent='自製 3D 場景已建立 · 無需 API Key';animate();