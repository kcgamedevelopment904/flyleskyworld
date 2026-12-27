// Project mapped building polygons into a local footprint around their centroid.
export function projectBuildingFootprint(building, project) {
  if (!building || !Array.isArray(building.p) || building.p.length < 3 || typeof project !== 'function') return null;
  const world = building.p.map(point => {
    if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
    const p = project(point[0], point[1]);
    return p && Number.isFinite(p.x) && Number.isFinite(p.z) ? p : null;
  });
  if (world.some(p => !p)) return null;
  const center = world.reduce((s,p)=>({x:s.x+p.x/world.length,z:s.z+p.z/world.length}),{x:0,z:0});
  const points = world.map(p=>({x:p.x-center.x,y:-(p.z-center.z)}));
  if (points.length>3 && Math.hypot(points[0].x-points[points.length - 1].x,points[0].y-points[points.length - 1].y)<0.05) points.pop();
  if (points.length<3) return null;
  let area2=0,minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area2+=a.x*b.y-b.x*a.y;minX=Math.min(minX,a.x);maxX=Math.max(maxX,a.x);minY=Math.min(minY,a.y);maxY=Math.max(maxY,a.y);}
  if(Math.abs(area2)<1||maxX-minX>160||maxY-minY>160)return null;
  return {center,points,area:Math.abs(area2)/2};
}
