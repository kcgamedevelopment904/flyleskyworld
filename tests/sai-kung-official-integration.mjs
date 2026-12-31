import assert from 'node:assert/strict';
import {estimatePedestrianVerticalOffset,buildSaiKungPedestrianGroup,validatePedestrianChunk} from '../src/sai-kung-pedestrian.js';
import {buildSaiKungOfficialTransportGroup,validateSaiKungTransportChunk} from '../src/sai-kung-official-transport.js';
class Group{constructor(){this.children=[];this.userData={};}add(x){this.children.push(x);}}
class Geometry{constructor(){this.attributes={};}setAttribute(k,v){this.attributes[k]=v;}setIndex(v){this.index=v;}computeVertexNormals(){}}
class Attr{constructor(a,s){this.array=Float32Array.from(a);this.itemSize=s;this.count=this.array.length/s;}}
class Mesh{constructor(g,m){this.geometry=g;this.material=m;this.userData={};}}
class Material{constructor(o){Object.assign(this,o);}}
const THREE={Group,BufferGeometry:Geometry,Float32BufferAttribute:Attr,Mesh,MeshStandardMaterial:Material,DoubleSide:2};
const ped={schemaVersion:1,chunk:[0,0],features:[{FeatureType:1,symbolWidthM:.26,coordinates:Array.from({length:70},(_,i)=>[i*4,16+i*.01,10])},{FeatureType:12,coordinates:[[0,17,20],[4,18,20]]}]};
assert.equal(validatePedestrianChunk(ped,0,0),true);
const calibration=estimatePedestrianVerticalOffset(ped.features,()=>17.2,{minSamples:30});
assert.ok(calibration.calibrated&&Math.abs(calibration.offsetM-.85)<.02);
const pedestrianGroup=buildSaiKungPedestrianGroup(THREE,ped,()=>17.2,{cx:0,cz:0});
assert.ok(pedestrianGroup.children.length>0);
const transport={schemaVersion:1,chunk:[0,0],markings:[{lineType:'RM1001',renderStyle:'parallel_pair',coordinates:[[0,0],[20,0]]},{lineType:'RM1040',coordinates:[[0,4],[20,4]]}],railings:[{lineType:'CRAIL1',coordinates:[[0,8],[12,8]]}]};
assert.equal(validateSaiKungTransportChunk(transport,0,0),true);
const transportGroup=buildSaiKungOfficialTransportGroup(THREE,transport,()=>10,{cx:0,cz:0});
assert.ok(transportGroup.children.length>=3);
assert.equal(transportGroup.userData.saiKungOfficialTransport.railingHeightIsSurveyed,false);
console.log(JSON.stringify({status:'passed',pedestrianMeshes:pedestrianGroup.children.length,transportMeshes:transportGroup.children.length,calibration,transport:transportGroup.userData.saiKungOfficialTransport},null,2));