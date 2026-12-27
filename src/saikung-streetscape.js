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
