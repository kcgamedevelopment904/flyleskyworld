// Detect crossings between non-adjacent polygon edges in local 2D coordinates.
export function polygonSelfIntersects(points) {
  if (!Array.isArray(points) || points.length < 4 ||
      points.some(point => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
    return false;
  }

  let scale = 1;
  for (const point of points) scale = Math.max(scale, Math.abs(point.x), Math.abs(point.y));
  const coordinateEpsilon = scale * 1e-10;
  const crossEpsilon = scale * scale * 1e-10;

  const orientation = (a, b, c) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const onSegment = (a, b, point) =>
    Math.abs(orientation(a, b, point)) <= crossEpsilon &&
    point.x >= Math.min(a.x, b.x) - coordinateEpsilon &&
    point.x <= Math.max(a.x, b.x) + coordinateEpsilon &&
    point.y >= Math.min(a.y, b.y) - coordinateEpsilon &&
    point.y <= Math.max(a.y, b.y) + coordinateEpsilon;

  const segmentsIntersect = (a, b, c, d) => {
    const abC = orientation(a, b, c);
    const abD = orientation(a, b, d);
    const cdA = orientation(c, d, a);
    const cdB = orientation(c, d, b);
    const opposite = (left, right) =>
      (left > crossEpsilon && right < -crossEpsilon) ||
      (left < -crossEpsilon && right > crossEpsilon);

    if (opposite(abC, abD) && opposite(cdA, cdB)) return true;
    return (Math.abs(abC) <= crossEpsilon && onSegment(a, b, c)) ||
      (Math.abs(abD) <= crossEpsilon && onSegment(a, b, d)) ||
      (Math.abs(cdA) <= crossEpsilon && onSegment(c, d, a)) ||
      (Math.abs(cdB) <= crossEpsilon && onSegment(c, d, b));
  };

  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    for (let j = i + 1; j < points.length; j++) {
      // Consecutive edges (including the closing pair) share a vertex by design.
      if (j === i + 1 || (i === 0 && j === points.length - 1)) continue;
      const c = points[j];
      const d = points[(j + 1) % points.length];
      if (segmentsIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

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
