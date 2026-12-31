// Official LandsD 3D pedestrian-route overlay for the FLYLE Sai Kung game chunks.
// Coordinates: [gameX, original HKPD height, gameZ]. These are line symbols, not paved surfaces.
export function validatePedestrianChunk(payload,cx,cz){
  return !!payload&&payload.schemaVersion===1&&Array.isArray(payload.chunk)&&payload.chunk[0]===cx&&payload.chunk[1]===cz&&Array.isArray(payload.features);
}
function median(values){if(!values.length)return null;const a=[...values].sort((x,y)=>x-y),m=a.length>>1;return a.length%2?a[m]:(a[m-1]+a[m])*.5;}
export function estimatePedestrianVerticalOffset(features,sampleTerrain,options={}){
  const minSamples=Number.isInteger(options.minSamples)?options.minSamples:30;
  const maxSamples=Number.isInteger(options.maxSamples)?options.maxSamples:1200;
  const maxMad=Number.isFinite(options.maxMad)?options.maxMad:2.5;
  const maxOffset=Number.isFinite(options.maxOffset)?options.maxOffset:8;
  if(!Array.isArray(features)||typeof sampleTerrain!=='function')return{calibrated:false,offsetM:0,sampleCount:0,medianAbsoluteDeviationM:null,reason:'terrain sampler unavailable'};
  const differences=[];
  for(const f of features){
    if(Number(f.FeatureType)!==1||!Array.isArray(f.coordinates))continue;
    for(let i=0;i<f.coordinates.length;i+=2){
      const p=f.coordinates[i];if(!Array.isArray(p)||p.length<3||!p.every(Number.isFinite))continue;
      const y=sampleTerrain(p[0],p[2]);if(!Number.isFinite(y))continue;
      const d=y-p[1];if(Math.abs(d)<=25)differences.push(d);
      if(differences.length>=maxSamples)break;
    }
    if(differences.length>=maxSamples)break;
  }
  const offset=median(differences);
  if(offset===null)return{calibrated:false,offsetM:0,sampleCount:0,medianAbsoluteDeviationM:null,reason:'no overlapping DEM samples'};
  const mad=median(differences.map(v=>Math.abs(v-offset)));
  const calibrated=differences.length>=minSamples&&mad<=maxMad&&Math.abs(offset)<=maxOffset;
  return{calibrated,offsetM:calibrated?offset:0,sampleCount:differences.length,medianAbsoluteDeviationM:mad,rawMedianDifferenceM:offset,reason:calibrated?'robust local DEM offset from ground footway samples':'vertical datum not calibrated: insufficient or inconsistent overlap'};
}
function addQuad(pos,idx,pts){const base=pos.length/3;for(const p of pts)pos.push(p[0],p[1],p[2]);idx.push(base,base+2,base+1,base,base+3,base+2);}
function addRibbon(pos,idx,a,b,width,lift){
  const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);if(len<.015)return;
  const nx=-dz/len,nz=dx/len,h=width*.5;
  addQuad(pos,idx,[[a[0]+nx*h,a[1]+lift,a[2]+nz*h],[a[0]-nx*h,a[1]+lift,a[2]-nz*h],[b[0]-nx*h,b[1]+lift,b[2]-nz*h],[b[0]+nx*h,b[1]+lift,b[2]+nz*h]]);
}
const TYPE_COLOR=new Map([[1,0xbec6c8],[2,0x83bedb],[4,0x778caa],[6,0xd0d2bd],[7,0xa7adb0],[11,0xe0bf84],[12,0xd3ad72],[23,0x9fbd91],[24,0xbec6c8],[25,0xc7b89a],[26,0x9eaa8e],[30,0xf1e9d2],[31,0xf7f4e9],[32,0xe8e0c9],[33,0xd9d2be]]);
export function buildSaiKungPedestrianGroup(THREE,payload,sampleTerrain=null,options={}){
  const{cx,cz}=options;if(!validatePedestrianChunk(payload,cx,cz))throw new Error('Invalid Sai Kung pedestrian chunk payload');
  const group=new THREE.Group(),calibration=estimatePedestrianVerticalOffset(payload.features,sampleTerrain,options.calibration),offset=calibration.offsetM,buckets=new Map();let renderedSegments=0;
  for(const feature of payload.features){
    const type=Number(feature.FeatureType),width=Number.isFinite(feature.symbolWidthM)?Math.max(.12,Math.min(.8,feature.symbolWidthM)):.24,color=TYPE_COLOR.get(type)||0xb5bdc0;
    if(!buckets.has(color))buckets.set(color,{positions:[],indices:[]});const target=buckets.get(color),points=Array.isArray(feature.coordinates)?feature.coordinates:[];
    for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];if(![a,b].every(p=>Array.isArray(p)&&p.length>=3&&p.every(Number.isFinite)))continue;
      addRibbon(target.positions,target.indices,[a[0],a[1]+offset,a[2]],[b[0],b[1]+offset,b[2]],width,.06);renderedSegments++;}
  }
  for(const[color,data]of buckets){if(!data.indices.length)continue;const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));g.setIndex(data.indices);g.computeVertexNormals();
    const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color,roughness:.9,metalness:.02,side:THREE.DoubleSide}));mesh.receiveShadow=true;mesh.userData.source='LandsD 3D Pedestrian Network';group.add(mesh);}
  group.userData.saiKungPedestrian={chunk:[cx,cz],featureCount:payload.features.length,renderedSegments,sourceVerticalDatum:'HKPD',verticalCalibration:calibration,symbolWidthsArePhysicalMeasurements:false};
  return group;
}