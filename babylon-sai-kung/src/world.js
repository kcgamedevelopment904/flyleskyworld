export function buildWorld(B, scene, data) {
  const material=(name,hex,roughness=.82,metallic=0)=>{
    const m=new B.PBRMaterial(name,scene);
    m.albedoColor=B.Color3.FromHexString(hex);m.roughness=roughness;m.metallic=metallic;return m;
  };
  const ground=new B.Mesh('sai-kung-terrain',scene);
  const vertexData=new B.VertexData();
  vertexData.positions=Array.from(data.positions);
  vertexData.indices=Array.from(data.indices);
  const normals=[];
  B.VertexData.ComputeNormals(vertexData.positions,vertexData.indices,normals);
  vertexData.normals=normals;vertexData.applyToMesh(ground);
  ground.material=material('hillside-material','#66866a',.98);
  const sea=B.MeshBuilder.CreateGround('sai-kung-bay',{width:900,height:900},scene);
  sea.position.y=-4.2;sea.material=material('bay-water','#327e9a',.28,.08);
  const road=B.MeshBuilder.CreateGround('coastal-road',{width:15,height:360},scene);
  road.position.set(8,3.1,0);road.rotation.y=.18;road.material=material('road-asphalt','#343b40',.94);
  const marking=material('road-markings','#e8e2c9',.8);
  for(let z=-160;z<170;z+=18){const dash=B.MeshBuilder.CreateBox('road-dash',{width:.28,height:.08,depth:7},scene);dash.position.set(8,3.2,z);dash.rotation.y=.18;dash.material=marking;}
  const facades=['#d7d0c2','#b8c5c9','#d4b98e','#9cabb0'].map((c,i)=>material('building-'+i,c,.72,.05));
  const glass=material('window-glass','#527b8c',.22,.38);
  for(const [i,item] of data.buildings.entries()){
    const h=item.floors*3.1;
    const b=B.MeshBuilder.CreateBox('building-'+i,{width:item.width,height:h,depth:item.depth},scene);
    b.position.set(item.x,h/2+3,item.z);b.material=facades[i%facades.length];
    for(let f=1;f<item.floors;f++){
      const band=B.MeshBuilder.CreateBox('window-band',{width:item.width*.82,height:.48,depth:.05},scene);
      band.position.set(item.x,3+f*3.1,item.z-item.depth/2-.04);band.material=glass;
    }
  }
  const villa=B.MeshBuilder.CreateBox('sai-kung-villa-marker',{width:22,height:7,depth:18},scene);
  villa.position.set(-25,9,-125);villa.material=material('villa-facade','#e7dfce',.66);
  const pool=B.MeshBuilder.CreateBox('villa-pool',{width:15,height:.35,depth:8},scene);
  pool.position.set(-25,5.45,-112);pool.material=material('pool-water','#48a7b5',.16,.18);
  const base=B.MeshBuilder.CreateBox('villa-base',{width:27,height:.5,depth:23},scene);
  base.position.set(-25,5.1,-125);base.material=material('villa-base-material','#bca77d',.9);
  const sunDisc=B.MeshBuilder.CreateSphere('sun-disc',{diameter:18,segments:16},scene);
  sunDisc.position.set(-170,135,190);sunDisc.material=material('sun-material','#fff0c2',.35);
  return { meshCount: scene.meshes.length };
}
