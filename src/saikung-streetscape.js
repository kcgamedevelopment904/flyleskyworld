export const SAI_KUNG_LANDMARKS = Object.freeze([
  { id: 'pier', name: '西貢碼頭', subtitle: 'SAI KUNG PIER', lat: 22.381733, lon: 114.27345, offsetX: 7, offsetZ: -5 },
  { id: 'town-hall', name: '西貢大會堂', subtitle: 'SAI KUNG TOWN HALL', lat: 22.382708, lon: 114.271088, offsetX: 7, offsetZ: 4 }
]);

export function buildSaiKungSidewalks(segments, center, radius = 680) {
  if (!Array.isArray(segments) || !center || !Number.isFinite(center.x) || !Number.isFinite(center.z)) return [];
  const paths = [];
  for (const s of segments) {
    const dx = s.bx - s.ax, dz = s.bz - s.az, length = Math.hypot(dx, dz);
    if (length < 8 || !Number.isFinite(s.w) || s.w < 5.2 || s.w > 9.5) continue;
    const mx = (s.ax + s.bx) * 0.5, mz = (s.az + s.bz) * 0.5;
    if (Math.hypot(mx - center.x, mz - center.z) > radius) continue;
    const nx = -dz / length, nz = dx / length, halfWidth = 0.62;
    for (const side of [-1, 1]) {
      const offset = s.w * 0.5 + 0.72;
      const curbOffset = s.w * 0.5 + 1.38;
      paths.push({
        ax: s.ax + nx * offset * side, az: s.az + nz * offset * side,
        bx: s.bx + nx * offset * side, bz: s.bz + nz * offset * side,
        curbAx: s.ax + nx * curbOffset * side, curbAz: s.az + nz * curbOffset * side,
        curbBx: s.bx + nx * curbOffset * side, curbBz: s.bz + nz * curbOffset * side,
        halfWidth, source: s
      });
    }
  }
  return paths;
}

export function saiKungLandmarksForChunk(cx, cz, toWorld, chunkSize = 800) {
  if (typeof toWorld !== 'function' || !Number.isFinite(cx) || !Number.isFinite(cz)) return [];
  return SAI_KUNG_LANDMARKS.filter(site => {
    const p = toWorld(site.lat, site.lon);
    return p && Math.floor(p.x / chunkSize) === cx && Math.floor(p.z / chunkSize) === cz;
  });
}

export function buildSaiKungWindowPlacements(building, project, baseY, options = {}) {
  if (!building || !Array.isArray(building.p) || building.p.length < 3 || typeof project !== 'function' || !Number.isFinite(baseY)) return [];
  const height = Number.isFinite(options.height) ? options.height : Number(building.h || 0);
  const floorHeight = Number.isFinite(options.floorHeight) ? options.floorHeight : 3.15;
  const maxWindows = Number.isFinite(options.maxWindows) ? Math.max(0, Math.floor(options.maxWindows)) : 96;
  if (height < 3.2 || maxWindows === 0) return [];
  const points = building.p.map(p => {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
    const w = project(p[0], p[1]);
    return w && Number.isFinite(w.x) && Number.isFinite(w.z) ? w : null;
  });
  if (points.some(p => !p)) return [];
  if (points.length > 3 && Math.hypot(points[0].x - points[points.length - 1].x, points[0].z - points[points.length - 1].z) < 0.05) points.pop();
  if (points.length < 3) return [];
  const center = points.reduce((s,p)=>({x:s.x+p.x/points.length,z:s.z+p.z/points.length}),{x:0,z:0});
  const floors = Math.min(32, Math.max(1, Math.floor((height - 0.8) / floorHeight)));
  const placements = [];
  for (let edge = 0; edge < points.length && placements.length < maxWindows; edge++) {
    const a = points[edge], b = points[(edge + 1) % points.length];
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
    if (length < 3.8) continue;
    const count = Math.max(1, Math.min(10, Math.floor(length / 2.7)));
    const midX = (a.x + b.x) * 0.5, midZ = (a.z + b.z) * 0.5;
    let outX = midX - center.x, outZ = midZ - center.z;
    const outLength = Math.hypot(outX, outZ) || 1;
    outX /= outLength; outZ /= outLength;
    let yaw = Math.atan2(-dz, dx);
    const localNormalX = -dz / length, localNormalZ = dx / length;
    if (localNormalX * outX + localNormalZ * outZ < 0) yaw += Math.PI;
    const width = Math.min(1.35, length / (count + 1) * 0.56);
    for (let floor = 0; floor < floors && placements.length < maxWindows; floor++) {
      const y = baseY + floor * floorHeight + floorHeight * 0.54;
      if (y + 0.68 > baseY + height) continue;
      for (let index = 0; index < count && placements.length < maxWindows; index++) {
        const t = (index + 1) / (count + 1);
        placements.push({ x: a.x + dx * t + outX * 0.035, y, z: a.z + dz * t + outZ * 0.035, yaw, width, height: 1.28, normalX: outX, normalZ: outZ });
      }
    }
  }
  return placements;
}
