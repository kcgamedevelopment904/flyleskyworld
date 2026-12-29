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
// Buildings use oriented footprints so shop units can share party walls along a continuous
// street frontage without colliding with the carriageway or unrelated neighbouring blocks.
let seed=823;
function rnd(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
const sidewalkWidth=2.1;
const buildings=[];
const shopFrontageRows=[];
const shopSignLabels=['CAFE','MART','PHARMACY','BAKERY','GROCERY','TEA ROOM','MOBILE','STATIONERY'];
const shopSignColors=['#a64732','#28656a','#52638a','#a86a2d','#557448','#7e4b68','#40566f','#74623d'];
const shopGlass=new THREE.MeshStandardMaterial({color:'#8ec1ca',roughness:.22,metalness:.18,transparent:true,opacity:.76});
const shopDoorGlass=new THREE.MeshStandardMaterial({color:'#35535b',roughness:.2,metalness:.25,transparent:true,opacity:.72});
const shopFrame=mat('#d8d0c0',.7,.1);
const shopAwningMaterials=shopSignColors.map(c=>mat(c,.72,0));
const shopSignMaterials=shopSignLabels.map((label,i)=>{
  const signCanvas=document.createElement('canvas');signCanvas.width=512;signCanvas.height=128;
  const ctx=signCanvas.getContext('2d');
  ctx.fillStyle=shopSignColors[i];ctx.fillRect(0,0,512,128);
  ctx.fillStyle='#f4eee0';ctx.font='bold 66px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(label,256,66);
  ctx.fillStyle='rgba(255,255,255,.65)';ctx.fillRect(0,0,512,7);ctx.fillRect(0,121,512,7);
  const texture=new THREE.CanvasTexture(signCanvas);texture.colorSpace=THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({map:texture,roughness:.62});
});
for(const street of streets){
  const sampleCount=Math.max(120,Math.ceil(street.curve.getLength()/.75));
  street.samples=[];
  for(let i=0;i<=sampleCount;i++){
    const p=street.curve.getPointAt(i/sampleCount);
    street.samples.push({x:p.x,z:p.z});
  }
}
function frameOnStreetDistance(street,distance){
  const length=street.curve.getLength(),u=THREE.MathUtils.clamp(distance/length,0,1);
  const p=street.curve.getPointAt(u),tan=street.curve.getTangentAt(u);
  const side=new THREE.Vector3(-tan.z,0,tan.x).normalize();
  return {p,tan,side};
}
function pointToFootprintDistance(px,pz,rect){
  const dx=px-rect.x,dz=pz-rect.z,c=Math.cos(rect.yaw),s=Math.sin(rect.yaw);
  const localX=c*dx-s*dz,localZ=s*dx+c*dz;
  return Math.hypot(Math.max(Math.abs(localX)-rect.width/2,0),Math.max(Math.abs(localZ)-rect.depth/2,0));
}
function rectanglesTooClose(a,b,minimumGap=2.5){
  const axes=[
    [Math.cos(a.yaw),-Math.sin(a.yaw)],
    [Math.sin(a.yaw),Math.cos(a.yaw)],
    [Math.cos(b.yaw),-Math.sin(b.yaw)],
    [Math.sin(b.yaw),Math.cos(b.yaw)]
  ];
  const dx=b.x-a.x,dz=b.z-a.z;
  for(const [ax,az] of axes){
    const distance=Math.abs(dx*ax+dz*az);
    const ra=(a.width/2+minimumGap/2)*Math.abs(Math.cos(a.yaw)*ax-Math.sin(a.yaw)*az)
      +(a.depth/2+minimumGap/2)*Math.abs(Math.sin(a.yaw)*ax+Math.cos(a.yaw)*az);
    const rb=(b.width/2+minimumGap/2)*Math.abs(Math.cos(b.yaw)*ax-Math.sin(b.yaw)*az)
      +(b.depth/2+minimumGap/2)*Math.abs(Math.sin(b.yaw)*ax+Math.cos(b.yaw)*az);
    if(distance>=ra+rb)return false;
  }
  return true;
}
function nearestRoadClearance(x,z,w,d,yaw){
  const footprint={x,z,width:w,depth:d,yaw};
  let clearance=Infinity,nearest=null;
  for(const street of streets){
    let localBest=Infinity;
    for(const point of street.samples){
      const gap=pointToFootprintDistance(point.x,point.z,footprint)-street.width/2;
      if(gap<localBest)localBest=gap;
      if(localBest<=-street.width/2)break;
    }
    if(localBest<clearance){clearance=localBest;nearest=street.name;}
  }
  return {clearance,nearest};
}
function isBuildingPositionSafe(x,z,w,d,yaw,frontageId=null,frontageIndex=null){
  const radius=Math.hypot(w,d)/2;
  if(x-radius < -218 || x+radius > 218 || z-radius < -178 || z+radius > 178)return false;
  if(nearestRoadClearance(x,z,w,d,yaw).clearance < 3.15)return false;
  const villaReserveRadius=Math.hypot(18,14.5)/2;
  if(pointToFootprintDistance(-150,112,{x,z,width:w+6,depth:d+6,yaw})<villaReserveRadius+1.5)return false;
  const candidate={x,z,width:w,depth:d,yaw};
  for(const other of buildings){
    if(frontageId&&other.userData.frontageId===frontageId&&Math.abs(frontageIndex-other.userData.frontageIndex)===1)continue;
    const previous={x:other.position.x,z:other.position.z,width:other.userData.footprintWidth,depth:other.userData.footprintDepth,yaw:other.userData.yaw};
    const gap=frontageId&&other.userData.frontageId?1.0:2.5;
    if(rectanglesTooClose(candidate,previous,gap))return false;
  }
  return true;
}
function addShopfrontDetails(group,w,d,h,shopIndex){
  const groundHeight=3.8,z=d/2;
  const sideWall=mat('#c5bba8',.86);
  const roofUnitMat=mat('#777f7e',.72);
  // The upper floors form one continuous mass; the ground floor stays open for shop windows.
  const upper=new THREE.Mesh(new THREE.BoxGeometry(w,h-groundHeight,d),mat('#c7c0b2',.88));
  upper.position.y=groundHeight+(h-groundHeight)/2;upper.castShadow=true;upper.receiveShadow=true;group.add(upper);
  const rear=new THREE.Mesh(new THREE.BoxGeometry(w,groundHeight,.28),sideWall);
  rear.position.set(0,groundHeight/2,-d/2+.14);group.add(rear);
  const left=new THREE.Mesh(new THREE.BoxGeometry(.28,groundHeight,d),sideWall);
  left.position.set(-w/2+.14,groundHeight/2,0);group.add(left);
  const right=left.clone();right.position.x=w/2-.14;group.add(right);
  const floor=new THREE.Mesh(new THREE.BoxGeometry(w,.24,d),mat('#aaa394'));
  floor.position.y=.12;group.add(floor);
  // A glazed shopfront, recessed door and fascia create a readable individual shop unit.
  const glazing=new THREE.Mesh(new THREE.BoxGeometry(w-.78,2.35,.12),shopGlass);
  glazing.position.set(0,1.55,z+.04);group.add(glazing);
  const doorX=w*.22;
  const door=new THREE.Mesh(new THREE.BoxGeometry(.92,2.45,.15),shopDoorGlass);
  door.position.set(doorX,1.48,z+.13);group.add(door);
  const doorFrame=new THREE.Mesh(new THREE.BoxGeometry(1.08,2.58,.12),shopFrame);
  doorFrame.position.set(doorX,1.48,z+.09);group.add(doorFrame);
  const handle=new THREE.Mesh(new THREE.BoxGeometry(.055,.46,.06),mat('#d4c6a0',.35,.7));
  handle.position.set(doorX+.32,1.43,z+.22);group.add(handle);
  for(const x of [-w/2+.16,w/2-.16]){
    const pillar=new THREE.Mesh(new THREE.BoxGeometry(.28,groundHeight,.35),shopFrame);
    pillar.position.set(x,groundHeight/2,z+.08);group.add(pillar);
  }
  const fascia=new THREE.Mesh(new THREE.BoxGeometry(w-.18,.82,.34),shopSignMaterials[shopIndex%shopSignMaterials.length]);
  fascia.position.set(0,3.42,z+.2);fascia.castShadow=true;group.add(fascia);
  const awning=new THREE.Mesh(new THREE.BoxGeometry(w-.12,.2,.92),shopAwningMaterials[shopIndex%shopAwningMaterials.length]);
  awning.position.set(0,2.88,z+.57);awning.castShadow=true;group.add(awning);
  const awningLip=new THREE.Mesh(new THREE.BoxGeometry(w-.12,.14,.12),shopFrame);
  awningLip.position.set(0,2.79,z+1.02);group.add(awningLip);
  // Repeated upper-floor windows and a continuous balcony edge tie neighbouring shops together.
  const upperFloors=Math.max(2,Math.floor((h-groundHeight-1)/3.1));
  for(let floorIndex=0;floorIndex<upperFloors;floorIndex++){
    const y=groundHeight+1.45+floorIndex*3.05;
    if(y>h-1.5)continue;
    const window=new THREE.Mesh(new THREE.BoxGeometry(Math.min(1.8,w*.42),1.48,.12),glass);
    window.position.set(0,y,d/2+.08);group.add(window);
    const frame=new THREE.Mesh(new THREE.BoxGeometry(Math.min(2,w*.47),1.68,.14),shopFrame);
    frame.position.set(0,y,d/2+.02);group.add(frame);
    if(floorIndex===0){
      const balcony=new THREE.Mesh(new THREE.BoxGeometry(w-.25,.12,.62),mat('#9e9d92',.72,.18));
      balcony.position.set(0,y-.93,d/2+.32);group.add(balcony);
      const rail=new THREE.Mesh(new THREE.BoxGeometry(w-.25,.09,.08),roofUnitMat);
      rail.position.set(0,y-.52,d/2+.6);group.add(rail);
    }
  }
  // Small rooftop service equipment is kept behind the parapet.
  const parapet=new THREE.Mesh(new THREE.BoxGeometry(w+.18,.42,d+.18),roof);
  parapet.position.y=h+.2;group.add(parapet);
  const ac=new THREE.Mesh(new THREE.BoxGeometry(1.2,.62,.9),roofUnitMat);
  ac.position.set(0,h+.64,-d*.2);ac.castShadow=true;group.add(ac);
  return {shopfrontGlazing:1,shopSign:1,shopDoor:1};
}
function building(x,z,w,d,h,style=0,yaw=0,kind='town-building',meta={}){
  const base=heightAt(x,z)+.5,group=new THREE.Group();
  group.position.set(x,base,z);group.rotation.y=yaw;
  let details={shopfrontGlazing:0,shopSign:0,shopDoor:0};
  if(style===2){
    details=addShopfrontDetails(group,w,d,h,meta.shopIndex||0);
  }else{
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
  }
  const footprintRadius=Math.hypot(w,d)/2;
  const roadCheck=nearestRoadClearance(x,z,w,d,yaw);
  group.userData={
    kind,footprintRadius,roadClearance:roadCheck.clearance,nearestRoad:roadCheck.nearest,
    footprintWidth:w,footprintDepth:d,yaw,
    frontageId:meta.frontageId||null,frontageIndex:Number.isInteger(meta.frontageIndex)?meta.frontageIndex:null,
    shopIndex:Number.isInteger(meta.shopIndex)?meta.shopIndex:null,...details
  };
  scene.add(group);buildings.push(group);return group;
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
  const yaw=Math.atan2(-tan.z,tan.x)+(side===1?Math.PI:0);
  if(!isBuildingPositionSafe(x,z,w,d,yaw))return false;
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
function placeShopFrontageRows(){
  const plans=[
    {street:'Po Tung Road',side:-1,start:.18,units:4},
    {street:'Po Tung Road',side:1,start:.56,units:4},
    {street:'Fuk Man Road',side:-1,start:.22,units:4},
    {street:'Fuk Man Road',side:1,start:.57,units:4},
    {street:'Chan Man Street',side:-1,start:.16,units:4},
    {street:'Mei Yu Street',side:1,start:.48,units:4}
  ];
  const unitWidth=6.4,depth=10.5;
  let placed=0,attempts=0;
  for(let rowIndex=0;rowIndex<plans.length;rowIndex++){
    const plan=plans[rowIndex],street=streets.find(s=>s.name===plan.street);
    const rowId='shopfront-'+(rowIndex+1),length=street.curve.getLength();
    const startDistance=length*plan.start;
    const rowHeight=17+rnd()*4;
    const rowUnits=[];
    for(let i=0;i<plan.units;i++){
      attempts++;
      const distance=startDistance+(i+.5)*unitWidth;
      if(distance+unitWidth/2>length-2)continue;
      const {p,tan,side:normal}=frameOnStreetDistance(street,distance);
      const offset=street.width/2+sidewalkWidth+depth/2+1.65;
      const x=p.x+normal.x*offset*plan.side;
      const z=p.z+normal.z*offset*plan.side;
      const yaw=Math.atan2(-tan.z,tan.x)+(plan.side===1?Math.PI:0);
      if(!isBuildingPositionSafe(x,z,unitWidth,depth,yaw,rowId,i))continue;
      const shopIndex=(rowIndex*3+i)%shopSignLabels.length;
      const unit=building(x,z,unitWidth,depth,rowHeight,2,yaw,'shop-unit',{frontageId:rowId,frontageIndex:i,shopIndex});
      rowUnits.push({index:i,x,z,width:unitWidth,depth,yaw,shopIndex});
      placed++;
    }
    if(rowUnits.length)shopFrontageRows.push({id:rowId,street:plan.street,side:plan.side,units:rowUnits});
  }
  return {placed,attempts,rows:shopFrontageRows.length};
}
// Storefront rows are created first so later residential infill respects the continuous
// commercial frontage. Each four-shop row shares party walls and a continuous upper mass.
const midRisePlacement=placeShopFrontageRows();
const lowRisePlacement=placeStreetBuildings(26,0);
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
  buildings:buildings.map(b=>({
    kind:b.userData.kind,x:b.position.x,z:b.position.z,footprintRadius:b.userData.footprintRadius,
    footprintWidth:b.userData.footprintWidth,footprintDepth:b.userData.footprintDepth,yaw:b.userData.yaw,
    frontageId:b.userData.frontageId,frontageIndex:b.userData.frontageIndex,
    shopfrontGlazing:b.userData.shopfrontGlazing,shopSign:b.userData.shopSign,shopDoor:b.userData.shopDoor,
    roadClearance:b.userData.roadClearance,nearestRoad:b.userData.nearestRoad
  })),
  shopFrontages:shopFrontageRows.map(row=>({...row,units:row.units.map(unit=>({...unit}))})),
  shopUnitCount:buildings.filter(b=>b.userData.kind==='shop-unit').length,
  placement:{lowRise:lowRisePlacement,midRise:midRisePlacement,junctionPads:intersectionMeshes.length}
};
const grid=new THREE.GridHelper(440,44,'#b2c9c9','#b2c9c9');grid.position.y=-1.2;grid.material.transparent=true;grid.material.opacity=.12;scene.add(grid);
const views={overview:[185,145,210,0,12,0],villa:[-120,65,95,-150,9,110],town:[205,75,105,155,15,-90]};function setView(k){const v=views[k];camera.position.set(v[0],v[1],v[2]);controls.target.set(v[3],v[4],v[5]);controls.update()}document.querySelectorAll('[data-camera]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.camera)));
let high=!isTouchDevice;document.querySelector('#quality').addEventListener('click',e=>{high=!high;renderer.setPixelRatio(Math.min(devicePixelRatio,high?1.75:1));sun.shadow.mapSize.setScalar(high?1536:768);sun.shadow.needsUpdate=true;renderer.shadowMap.enabled=high;e.currentTarget.textContent='高畫質：'+(high?'開':'省電')});document.querySelector('#quality').textContent='高畫質：'+(high?'開':'省電');
const resize=()=>{const w=canvas.clientWidth,h=canvas.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()};new ResizeObserver(resize).observe(canvas);
let frames=0,last=performance.now(),raf=0;function animate(){raf=requestAnimationFrame(animate);controls.update();renderer.render(scene,camera);renderedFrames++;frames++;const now=performance.now();if(now-last>1000){document.querySelector('#fps').textContent='FPS '+Math.round(frames*1000/(now-last));frames=0;last=now}}document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf)}else{last=performance.now();animate()}});setView('overview');document.querySelector('#status').textContent='自製 3D 場景已建立 · 無需 API Key';animate();