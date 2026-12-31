// Official TD road markings and railing overlays. 2D source lines drape to game terrain.
// Railing geometry contains no surveyed height: 0.82 m is only a display proxy.
export function validateSaiKungTransportChunk(p,cx,cz){return!!p&&p.schemaVersion===1&&Array.isArray(p.chunk)&&p.chunk[0]===cx&&p.chunk[1]===cz&&Array.isArray(p.markings)&&Array.isArray(p.railings);}
function quad(out,idx,pts){const b=out.length/3;for(const p of pts)out.push(...p);idx.push(b,b+2,b+1,b,b+3,b+2);}
function groundRibbon(out,idx,terrain,a,b,width,lift,offset=0){
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.015)return;const nx=-dz/len,nz=dx/len,h=width*.5;
  const ax=a[0]+nx*offset,az=a[1]+nz*offset,bx=b[0]+nx*offset,bz=b[1]+nz*offset;
  quad(out,idx,[[ax+nx*h,terrain(ax+nx*h,az+nz*h)+lift,az+nz*h],[ax-nx*h,terrain(ax-nx*h,az-nz*h)+lift,az-nz*h],[bx-nx*h,terrain(bx-nx*h,bz-nz*h)+lift,bz-nz*h],[bx+nx*h,terrain(bx+nx*h,bz+nz*h)+lift,bz+nz*h]]);
}
function boxMesh(out,idx,x,y,z,sx,sy,sz){const x0=x-sx/2,x1=x+sx/2,y0=y-sy/2,y1=y+sy/2,z0=z-sz/2,z1=z+sz/2,v=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],faces=[[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]];for(const f of faces){const b=out.length/3;for(const i of f)out.push(...v[i]);idx.push(b,b+1,b+2,b,b+2,b+3);}}
function mat(THREE,color,opt={}){return new THREE.MeshStandardMaterial({color,roughness:opt.roughness??.82,metalness:opt.metalness??.02,side:THREE.DoubleSide});}
export function buildSaiKungOfficialTransportGroup(THREE,payload,terrainHeight,options={}){
  const{cx,cz}=options;if(!validateSaiKungTransportChunk(payload,cx,cz))throw new Error('Invalid Sai Kung official transport chunk payload');if(typeof terrainHeight!=='function')throw new TypeError('terrainHeight callback is required');
  const group=new THREE.Group(),wp=[],wi=[],yp=[],yi=[],rp=[],ri=[],lineTypes={};
  for(const f of payload.markings){const pts=f.coordinates;if(!Array.isArray(pts)||pts.length<2)continue;const type=String(f.lineType||''),style=String(f.renderStyle||'source_geometry'),yellow=type==='RM1040'||type==='RM1041',out=yellow?yp:wp,idx=yellow?yi:wi,width=.095,dashed=style.includes('broken')||type.endsWith('_DASH'),pair=style.startsWith('parallel_pair'),solidBroken=style==='parallel_pair_solid_broken',brokenSolid=style==='parallel_pair_broken_solid';
    for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];if(![a,b].every(p=>Array.isArray(p)&&p.length>=2&&p.every(Number.isFinite)))continue;
      if(pair){if(solidBroken)groundRibbon(out,idx,terrainHeight,a,b,width,.145,-.13);else if(brokenSolid)groundRibbon(out,idx,terrainHeight,a,b,width,.145,.13);else{groundRibbon(out,idx,terrainHeight,a,b,width,.145,-.13);groundRibbon(out,idx,terrainHeight,a,b,width,.145,.13);}}
      else if(dashed){const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.03)continue;for(let d=0;d<len;d+=4.8){const t0=d/len,t1=Math.min(1,(d+2.6)/len);if(t1>t0)groundRibbon(out,idx,terrainHeight,[a[0]+dx*t0,a[1]+dz*t0],[a[0]+dx*t1,a[1]+dz*t1],width,.145);}}
      else groundRibbon(out,idx,terrainHeight,a,b,width,.145);
    }lineTypes[type]=(lineTypes[type]||0)+1;
  }
  const railingHeight=Number.isFinite(options.railingHeightM)?options.railingHeightM:.82;
  for(const f of payload.railings){const pts=f.coordinates;if(!Array.isArray(pts)||pts.length<2)continue;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];if(![a,b].every(p=>Array.isArray(p)&&p.length>=2&&p.every(Number.isFinite)))continue;const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.12)continue;
      groundRibbon(rp,ri,terrainHeight,[a[0],a[1]],[b[0],b[1]],.055,railingHeight-.025);const count=Math.max(1,Math.floor(len/2.1));for(let j=0;j<=count;j++){const t=Math.min(1,j*2.1/len),x=a[0]+dx*t,z=a[1]+dz*t;boxMesh(rp,ri,x,terrainHeight(x,z)+railingHeight/2,z,.055,railingHeight,.055);}
    }}
  function mesh(out,idx,color,opts={}){if(!idx.length)return;const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(out,3));g.setIndex(idx);g.computeVertexNormals();const m=new THREE.Mesh(g,mat(THREE,color,opts));m.renderOrder=3;m.castShadow=!!opts.castShadow;m.receiveShadow=!!opts.receiveShadow;group.add(m);}
  mesh(wp,wi,0xf1f0e9,{roughness:.88});mesh(yp,yi,0xffd52a,{roughness:.88});mesh(rp,ri,0x9ba4a8,{roughness:.68,metalness:.45,castShadow:true,receiveShadow:true});
  group.userData.saiKungOfficialTransport={chunk:[cx,cz],markingFeatureSegments:payload.markings.length,railingFeatureSegments:payload.railings.length,railingHeightProxyM:railingHeight,railingHeightIsSurveyed:false,markingLineTypeCounts:lineTypes};
  return group;
}